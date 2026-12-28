import {compile, argumentsFor} from '../deck/store.js';
import {repository} from '../data/repository.js';
import {session} from './session.js';

export class Studio {
  constructor(host, render) {
    this.host = host;
    this.repo = repository(host);
    this.ai = session(host);
    this.render = render;
    this.state = {phase:'loading', done:0, steps:[]};
  }
  set(patch) {
    this.state = {...this.state, ...patch};
    this.render(this.state);
  }
  async init() {
    const saved = await this.repo.load();
    if (!saved) return this.create();
    const {deck, done, steps, input} = saved;
    this.set({deck, done, steps, input, error:null, active:null, phase:done < steps.length ? 'interrupted' : 'ready'});
  }
  async create() {
    const deck = await this.host.invoke('create_deck', {deckId:crypto.randomUUID()});
    const blank = {deck, steps:[], done:0, input:''};
    await this.repo.save(blank);
    this.set({...blank, phase:'ready', active:null, error:null});
  }
  async submit(input, direct) {
    const {deck, phase} = this.state;
    if (!input.trim() || !['ready','complete','failed','interrupted'].includes(phase)) return;
    this.set({phase:'planning', batch:false, steps:[], done:0, input, error:null});
    const steps = compile(deck, await this.ai.plan(input, deck));
    this.set({phase:direct ? 'approved' : 'review', steps, base:deck.revision});
    if (direct) {
      await new Promise(resolve => setTimeout(resolve, 180));
      await this.execute();
    }
  }
  cancel() {
    if (this.state.phase === 'review') this.set({phase:'ready', steps:[], done:0});
  }
  async execute() {
    const {phase, deck, steps, input, base} = this.state;
    if (!['review','approved'].includes(phase)) return;
    if (deck.revision !== base) throw Error('文稿已变化，请重新规划');
    this.set({phase:'writing'});
    const runId = crypto.randomUUID();
    let count = 0;
    for await (const row of this.ai.execute(input, deck, steps, () => this.set({batch:true}))) {
      if (row.step !== count + 1 || !steps[count]) throw Error('步骤顺序异常，已暂停写入');
      const op = steps[count];
      const args = argumentsFor(this.state.deck, op, row.blocks, runId + ':' + count);
      const next = await this.host.invoke(op.method, args);
      if (next.revision !== base + count + 1 || next.deckId !== deck.deckId) throw Error('页面版本不符');
      const checkpoint = {deck:next, done:++count, steps, input};
      // Retain the exact payload on failure. Retrying only repeats storage.set.
      while (true) {
        try {
          await this.repo.save(checkpoint);
          break;
        } catch (e) {
          await new Promise(resolve => {
            this.retry = resolve;
            this.set({phase:'unsaved', error:'保存失败：' + e.message});
          });
          this.retry = null;
          this.set({phase:'writing', error:null});
        }
      }
      this.set({...checkpoint, active:op.slideId});
    }
    if (count !== steps.length) throw Error('生成提前结束，请重新提交剩余要求');
    this.set({phase:'complete'});
  }
}
