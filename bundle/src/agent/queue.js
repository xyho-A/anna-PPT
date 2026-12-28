// An explicit stop invalidates every asynchronous continuation of the current run.
export class Tasks {
  pending = [];
  controller = null;

  start() {
    this.invalidate();
    this.controller = new AbortController();
    return this.controller.signal;
  }
  invalidate() {
    this.controller?.abort();
    this.controller = null;
  }
  add(input,direct) {
    if (input.trim()) this.pending.push({input:input.trim(),direct,id:crypto.randomUUID()});
  }
  remove(id) {
    this.pending = this.pending.filter(task=>task.id !== id);
  }
  // A tab reload may restore waiting instructions, but never start them automatically.
  remember(deckId) {
    try {
      const key = 'deck-studio:pending:'+deckId;
      if (this.pending.length) globalThis.sessionStorage?.setItem(key,JSON.stringify(this.pending));
      else globalThis.sessionStorage?.removeItem(key);
    } catch { /* Restricted iframe storage: keep the queue in memory. */ }
  }
  reset(deckId) {
    this.invalidate();
    this.pending = [];
    try {
      const saved = JSON.parse(globalThis.sessionStorage?.getItem('deck-studio:pending:'+deckId) ?? '[]');
      if (Array.isArray(saved)) this.pending = saved.filter(task=>
        typeof task?.id === 'string' && typeof task.input === 'string' && typeof task.direct === 'boolean');
    } catch { /* Missing or unavailable tab storage. */ }
  }
}

export async function* untilStopped(source, signal) {
  const iterator = source[Symbol.asyncIterator]?.() ?? source[Symbol.iterator]();
  let stop;
  const aborted = new Promise(resolve => { stop = () => resolve({done:true}); });
  signal.addEventListener('abort',stop,{once:true});
  try {
    while (!signal.aborted) {
      const item = await Promise.race([iterator.next(),aborted]);
      if (item.done || signal.aborted) return;
      yield item.value;
    }
  } finally {
    signal.removeEventListener('abort',stop);
    if (signal.aborted) Promise.resolve(iterator.return?.()).catch(()=>{});
  }
}
