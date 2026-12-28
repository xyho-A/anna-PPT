import {paginate} from '../deck/layout.js';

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
      return r?.deck ? r : r?.value ?? null;
    } catch (error) {
      if (Number(error.code) === -32022) return null;
      throw error;
    }
  }
  async function write(key,value) {
    if (host.offline) localStorage.setItem(key,JSON.stringify(value));
    else await host.storage.set({key,value});
  }
  // Keep the active record and the archive index together. On a switch, copy
  // the outgoing document first so a failed switch never loses the current one.
  const current = new Map();
  return {
    async load() {
      const root = key();
      const value = await read(root);
      current.set(root,value);
      return value;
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
      const next = {...value,archive,updatedAt:opening && value.updatedAt || Date.now()};
      await write(root,next);
      current.set(root,next);
    }
  };
}
