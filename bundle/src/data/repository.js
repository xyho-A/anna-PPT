import {paginate} from '../deck/layout.js';
import {documentStorage} from './storage.js';

export const VERSION_LIMIT = 30;

function sourceOf(record) {
  if (record.restoredFrom != null) return '恢复自 V'+record.restoredFrom;
  if (record.plan && record.done) {
    const op = record.steps[record.done-1];
    const label = {add_slide:'新增',update_slide:'修改',delete_slide:'删除'}[op.method];
    return 'AI '+label+' · '+record.done+'/'+record.steps.length+' · '+op.title.slice(0,50);
  }
  const last = record.messages?.at(-1)?.result;
  if (last?.startsWith('手动')) return last.slice(0,80);
  return record.deck.revision === 0 ? '新建文稿' : '已有文稿';
}

const primary = 'deck-studio:current:v1';

export function summary(record) {
  const {deck,updatedAt,input,messages} = record;
  return {id:deck.deckId, title:deck.slides[0]?.title || '未命名演示文稿',
    prompt:messages?.find(m=>m.input)?.input.slice(0,80) || input?.slice(0,80) || '',
    count:paginate(deck).slides.length, cover:paginate(deck).slides[0], updatedAt:updatedAt || Date.now()};
}

export function repository(host) {
  const {read,write,remove} = documentStorage(host,primary);
  function snapshotKey(root,id,entry) {
    return root+':v:'+id+':'+entry.revision+(entry.ref ? ':'+entry.ref : '');
  }
  function fileKey(entry) {
    return primary+':file:'+entry.id+(entry.ref ? ':'+entry.ref : '');
  }
  async function discard(name) {
    try {
      await remove(name);
    } catch (error) { console.warn('未清理旧记录',error.message); }
  }
  // Keep the active record and the archive index together. On a switch, copy
  // the outgoing document first so a failed switch never loses the current one.
  const current = new Map();
  return {
    pendingCleanup() {
      return current.get(primary)?.cleanup?.length ?? 0;
    },
    async cleanup() {
      const record = current.get(primary);
      if (!record?.cleanup?.length) return;
      const failed = [];
      // Bound simultaneous SDK calls, and keep failed keys for a future retry.
      for (let i=0;i<record.cleanup.length;i+=4) {
        await Promise.all(record.cleanup.slice(i,i+4).map(async key=>{
          try {
            if (!key.startsWith(primary+':file:') && !key.startsWith(primary+':v:'))
              throw Error('清理范围无效');
            await remove(key);
          } catch (error) {
            if (Number(error.code)!==-32022 && !/HTTP 404\b/.test(error.message)) failed.push(key);
          }
        }));
      }
      const {cleanup,...next} = record;
      if (failed.length) next.cleanup = failed;
      await write(primary,next);
      current.set(primary,next);
      if (!next.versions?.length) await this.save(next,true);
    },
    async deleteSession(id) {
      const previous = current.get(primary);
      const target = await this.get(id);
      const archive = [...(previous.archive || [])];
      const keys = new Set(previous.cleanup || []);
      for (const entry of target.versions || []) keys.add(snapshotKey(primary,id,entry));
      let next = previous;
      if (id===previous.deck.deckId) {
        const first = archive.sort((a,b)=>b.updatedAt-a.updatedAt).shift();
        if (first) {
          next = await this.get(first.id);
          keys.add(fileKey(first));
        } else {
          const deck = await host.invoke('create_deck',{deckId:crypto.randomUUID()});
          next = {deck,steps:[],done:0,input:'',messages:[],updatedAt:Date.now()};
        }
      } else {
        const [entry] = archive.splice(archive.findIndex(item=>item.id===id),1);
        keys.add(fileKey(entry));
      }
      // Commit the index before deleting any data. A rejected ETag check
      // leaves every previous document and version readable.
      const committed = {...next,archive,cleanup:[...keys]};
      await write(primary,committed);
      current.set(primary,committed);
      return committed;
    },
    async load() {
      const root = primary;
      const value = await read(root);
      if (value && (!value.deck?.deckId || !Array.isArray(value.deck.slides)))
        throw Error('文稿索引损坏，未覆盖原数据。');
      current.set(root,value);
      if (value && !value.versions?.length) await this.save(value,true);
      return current.get(root);
    },
    versions() {
      return (current.get(primary)?.versions ?? []).map(entry=>({...entry}));
    },
    async snapshot(revision) {
      const root = primary;
      const record = current.get(root);
      const entry = record?.versions?.find(v=>v.revision === revision);
      if (!entry) throw Error('未找到该版本，请重新打开版本记录');
      const deckId = record.deck.deckId;
      const snapshot = await read(snapshotKey(root,deckId,entry));
      if (!snapshot) throw Error('该版本快照缺失，当前文稿未更改');
      return host.invoke('read_snapshot',{snapshot,deckId,revision,digest:entry.digest});
    },
    list() {
      const record = current.get(primary);
      return record ? [summary(record),...(record.archive || [])].sort((a,b)=>b.updatedAt-a.updatedAt) : [];
    },
    async get(id) {
      const root = primary;
      const record = current.get(root);
      if (record?.deck.deckId === id) return record;
      const entry = record?.archive?.find(item=>item.id === id);
      if (!entry) throw Error('找不到会话');
      const saved = await read(fileKey(entry));
      if (saved?.deck?.deckId !== id) throw Error('无法读取文稿，当前会话未更改');
      return saved;
    },
    async save(value, opening = false) {
      const root = primary;
      const previous = current.get(root);
      let archive = previous?.archive || [];
      const reopened = archive.find(item=>item.id===value.deck.deckId);
      const staged = [];
      if (previous && previous.deck.deckId !== value.deck.deckId) {
        const {archive:unused,cleanup:pending,...record} = previous;
        const entry = {...summary(record),ref:crypto.randomUUID()};
        const key = fileKey(entry);
        await write(key,record);
        staged.push(key);
        archive = [entry,...archive.filter(item=>item.id !== value.deck.deckId)];
      }
      const {deck} = value;
      const same = previous?.deck.deckId === deck.deckId;
      let versions = [...(same ? previous.versions || [] : value.versions || [])];
      const last = versions.at(-1);
      if (last && deck.revision < last.revision) throw Error('拒绝覆盖较新的文稿');
      if (last?.revision !== deck.revision) {
        const snapshot = await host.invoke('create_snapshot',{deck,source:sourceOf(value)});
        const {revision,createdAt,source,digest} = snapshot;
        if (snapshot.deckId !== deck.deckId || revision !== deck.revision || !digest)
          throw Error('快照返回的版本无效');
        const ref = crypto.randomUUID();
        const key = snapshotKey(root,deck.deckId,{revision,ref});
        await write(key,snapshot);
        staged.push(key);
        versions.push({revision,ref,createdAt,source,digest,count:paginate(deck).slides.length,
          focus:value.steps?.[value.done-1]?.slideId ?? value.focus ?? null});
      }
      if (value.stopped) versions[versions.length-1] = {...versions.at(-1),stopped:true};
      const expired = versions.slice(0,-VERSION_LIMIT);
      const next = {...value,archive,versions:versions.slice(-VERSION_LIMIT),
        updatedAt:opening && value.updatedAt || Date.now()};
      if (previous?.cleanup?.length) next.cleanup = previous.cleanup;
      else delete next.cleanup;
      // Immutable references keep stale windows from replacing a winning snapshot.
      try {
        await write(root,next);
      } catch (error) {
        // A lost response may still mean success. Only discard on definite rejection.
        if (error.rejected) await Promise.all(staged.map(discard));
        throw error;
      }
      current.set(root,next);
      if (reopened?.ref) await discard(fileKey(reopened));
      for (const item of expired) await discard(snapshotKey(root,deck.deckId,item));
    }
  };
}
