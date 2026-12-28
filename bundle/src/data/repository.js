import {paginate} from '../deck/layout.js';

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
  const key = () => host.demo ? primary + ':demo' : primary;
  async function read(key) {
    if (host.offline) return JSON.parse(localStorage.getItem(key));
    try {
      const r = await host.storage.get({key});
      return r?.deck || r?.deckId ? r : r?.value ?? null;
    } catch (error) {
      if (Number(error.code) === -32022) return null;
      throw error;
    }
  }
  async function write(key,value) {
    if (host.offline) localStorage.setItem(key,JSON.stringify(value));
    else await host.storage.set({key,value});
  }
  function snapshotKey(root,id,revision) {
    return root+':v:'+id+':'+revision;
  }
  async function removeSnapshot(root,id,revision) {
    const name = snapshotKey(root,id,revision);
    try {
      if (host.offline) localStorage.removeItem(name);
      else await host.storage.delete({key:name});
    } catch (error) { console.warn('未清理过期快照',error.message); }
  }
  // Keep the active record and the archive index together. On a switch, copy
  // the outgoing document first so a failed switch never loses the current one.
  const current = new Map();
  return {
    async load() {
      const root = key();
      const value = await read(root);
      current.set(root,value);
      if (value && !value.versions?.length) await this.save(value,true);
      return current.get(root);
    },
    versions() {
      return (current.get(key())?.versions ?? []).map(entry=>({...entry}));
    },
    async snapshot(revision) {
      const root = key();
      const record = current.get(root);
      const entry = record?.versions?.find(v=>v.revision === revision);
      if (!entry) throw Error('未找到该版本，请重新打开版本记录');
      const deckId = record.deck.deckId;
      const snapshot = await read(snapshotKey(root,deckId,revision));
      if (!snapshot) throw Error('该版本快照缺失，当前文稿未更改');
      return host.invoke('read_snapshot',{snapshot,deckId,revision,digest:entry.digest});
    },
    list() {
      const record = current.get(key());
      return record ? [summary(record),...(record.archive || [])].sort((a,b)=>b.updatedAt-a.updatedAt) : [];
    },
    async get(id) {
      const root = key();
      const record = current.get(root);
      if (record?.deck.deckId === id) return record;
      if (!record?.archive?.some(item=>item.id === id)) throw Error('找不到会话');
      const saved = await read(root+':file:'+id);
      if (saved?.deck?.deckId !== id) throw Error('无法读取文稿，当前会话未更改');
      return saved;
    },
    async save(value, opening = false) {
      const root = key();
      const previous = current.get(root);
      let archive = previous?.archive || [];
      if (previous && previous.deck.deckId !== value.deck.deckId) {
        const {archive:unused,...record} = previous;
        await write(root+':file:'+previous.deck.deckId,record);
        archive = [summary(record),...archive.filter(item=>item.id !== value.deck.deckId)];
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
        await write(snapshotKey(root,deck.deckId,revision),snapshot);
        versions.push({revision,createdAt,source,digest,count:paginate(deck).slides.length,
          focus:value.steps?.[value.done-1]?.slideId ?? value.focus ?? null});
      }
      if (value.stopped) versions[versions.length-1] = {...versions.at(-1),stopped:true};
      const expired = versions.slice(0,-VERSION_LIMIT);
      const next = {...value,archive,versions:versions.slice(-VERSION_LIMIT),
        updatedAt:opening && value.updatedAt || Date.now()};
      // Only publish an index after the snapshot is durable. A retry reuses the
      // same storage key for any unpublished revision.
      await write(root,next);
      current.set(root,next);
      for (const item of expired) await removeSnapshot(root,deck.deckId,item.revision);
    }
  };
}
