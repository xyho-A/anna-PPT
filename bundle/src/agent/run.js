import {compile, argumentsFor, resolveContent} from '../deck/store.js';
import {repository} from '../data/repository.js';
import {planMessage, revise, revisedOutline, validateDraft} from './plan.js';
import {session} from './session.js';
import {Tasks, untilStopped} from './queue.js';
import {IncompletePage} from './events.js';
import {checkGeneratedPage} from '../deck/consistency.js';
import {applyCover,coverPlan} from '../deck/cover.js';

const MAX_CONTINUATIONS = 2;
const outline = (deck,raw,input)=>compile(deck,coverPlan(deck,Array.isArray(raw) ? raw : raw?.steps,input));

export const running = phase => ['planning','approved','writing'].includes(phase);
export const idle = phase => ['ready','complete','failed','interrupted','stopped'].includes(phase);

export class Studio {
  constructor(host, render) {
    this.host = host;
    this.repo = repository(host);
    this.ai = session(host);
    this.tasks = new Tasks();
    this.render = render;
    this.state = {phase:'loading',done:0,steps:[],messages:[],pending:[]};
  }
  set(patch) {
    this.state = {...this.state,...patch,pending:[...this.tasks.pending]};
    this.render(this.state);
  }
  restore(record) {
    this.tasks.reset(record.deck.deckId);
    const {deck, done, steps, input, stopped} = record;
    const messages = record.messages ?? (input ? [{input,result:'已保存 '+done+' 项操作'}] : []);
    this.set({deck,done,steps,input,messages,plan:record.plan ?? null,error:null,active:null,previousPlan:null,revisionError:null,
      phase:stopped ? 'stopped' : done < steps.length ? 'interrupted' : 'ready'});
  }
  async init() {
    const saved = await this.repo.load();
    if (!saved) return this.create();
    this.restore(saved);
  }
  async open(id) {
    const saved = await this.repo.get(id);
    await this.repo.save(saved,true);
    this.restore(saved);
  }
  async deleteSession(id) {
    if (!idle(this.state.phase) || this.tasks.pending.length) throw Error('请先结束当前任务并清空队列。');
    const active = this.state.deck.deckId===id;
    const saved = await this.repo.deleteSession(id);
    if (active) this.restore(saved);
    try { globalThis.sessionStorage?.removeItem('deck-studio:pending:'+id); } catch {}
  }
  async create() {
    const deck = await this.host.invoke('create_deck',{deckId:crypto.randomUUID()});
    const blank = {deck,steps:[],done:0,input:'',messages:[]};
    await this.repo.save(blank);
    this.restore(blank);
  }
  async submit(input,direct,fromQueue = false) {
    const {deck,phase} = this.state;
    if (!input.trim()) return;
    if (running(phase) || (idle(phase) && this.tasks.pending.length && !fromQueue)) {
      this.tasks.add(input,direct);
      this.tasks.remember(deck.deckId);
      this.set({});
      return;
    }
    if (!idle(phase)) return;
    const signal = this.tasks.start();
    this.beforeRun = this.state.messages;
    this.set({phase:'planning',plan:null,batch:false,steps:[],done:0,input,error:null,previousPlan:null,revisionError:null});
    let raw;
    try { raw = await this.ai.plan(input,deck,signal); }
    catch (error) { if (!signal.aborted) throw error; }
    if (signal.aborted) return;
    const steps = outline(deck,raw,input);
    const plan = planMessage(steps,raw?.question);
    this.set({phase:direct ? 'approved' : 'review',steps,plan,base:deck.revision});
    if (direct) {
      await new Promise(resolve=>setTimeout(resolve,2500));
      if (!signal.aborted && this.state.phase === 'approved') await this.execute(plan);
    }
  }
  async next() {
    if (!idle(this.state.phase)) return;
    const task = this.tasks.pending.shift();
    if (task) {
      this.tasks.remember(this.state.deck.deckId);
      await this.submit(task.input,task.direct,true);
    }
  }
  remove(id) {
    this.tasks.remove(id);
    this.tasks.remember(this.state.deck.deckId);
    this.set({});
  }
  pauseForReview() {
    if (this.state.phase === 'approved') this.set({phase:'review'});
  }
  edit(change) {
    const {phase,plan,deck} = this.state;
    if (!['approved','review'].includes(phase)) return;
    const next = revise(plan,change);
    if (next === plan) return;
    this.set({phase:'review',plan:next,revisionError:null,...validateDraft(deck,next)});
  }
  async replan() {
    const {phase,plan,deck,input,error} = this.state;
    if (phase!=='review' || error || !plan.direction.trim()) return;
    const signal = this.tasks.start();
    const draft = plan.draft.map(({action,page,text})=>({action,page,brief:text}));
    this.set({phase:'replanning',revisionError:null});
    try {
      const raw = await this.ai.plan(input,deck,signal,{direction:plan.direction.trim(),draft});
      if (signal.aborted) return;
      const steps = outline(deck,raw,plan.direction);
      const next = revisedOutline(plan,steps,raw?.question);
      this.set({phase:'review',previousPlan:plan,plan:next,steps,error:null});
    } catch (e) {
      if (!signal.aborted) this.set({phase:'review',revisionError:'已保留原大纲。'+e.message});
    }
  }
  cancelReplan() {
    if (this.state.phase!=='replanning') return;
    this.tasks.start();
    this.set({phase:'review'});
  }
  undoReplan() {
    const {phase,previousPlan:plan,deck} = this.state;
    if (phase!=='review' || !plan) return;
    this.set({plan,previousPlan:null,revisionError:null,...validateDraft(deck,plan)});
  }
  cancel() {
    if (this.state.phase === 'review') {
      this.tasks.invalidate();
      this.set({phase:'ready',plan:null,steps:[],done:0,error:null,input:'',previousPlan:null,revisionError:null});
    }
  }
  async stop() {
    if (!running(this.state.phase) && this.state.phase !== 'unsaved') return;
    this.tasks.invalidate();
    this.set({phase:'stopping'});
    this.retry?.();
    // A write already handed to storage must settle before a manual edit can begin.
    if (this.saving) await this.saving.catch(()=>{});
    const {deck,steps,done,input,plan} = this.state;
    const messages = [...this.beforeRun,{input,result:'已停止，保存 '+done+' 项操作'}];
    const record = {deck,steps,done,input,plan,messages,stopped:true};
    try { await this.repo.save(record); }
    catch (error) {
      this.set({phase:'stopped',error:'已停止，停止记录未保存：'+error.message,messages});
      return;
    }
    this.set({phase:'stopped',messages,error:null});
  }
  async manual(action,page,values,revision) {
    if (!this.state.deck.slides.length && action !== 'add') throw Error('当前没有可编辑的页面');
    if (!idle(this.state.phase) || revision !== this.state.deck.revision) throw Error('文稿已变化，请重新打开编辑器');
    const {deck,messages,phase} = this.state;
    const [op] = compile(deck,[{...values,action,page,goal:'手动编辑'}]);
    if (action==='update' && deck.slides[page-1].layout===op.layout)
      op.design = deck.slides[page-1].design;
    this.tasks.invalidate();
    this.set({phase:'saving',error:null});
    try {
      const next = await this.host.invoke(op.method,argumentsFor(deck,op,values.blocks,crypto.randomUUID()));
      if (next.revision !== revision+1 || next.deckId !== deck.deckId) throw Error('文稿版本不符');
      const result = '手动'+({add:'新增',update:'修改',delete:'删除'})[action]+'「'+op.title+'」';
      const record = {deck:next,focus:op.slideId,steps:[],done:0,input:'',plan:null,messages:[...messages,{result}]};
      await this.repo.save(record);
      this.set({...record,phase:'ready',active:op.slideId});
    } catch (error) {
      this.set({phase});
      throw error;
    }
  }
  async restoreVersion(revision,expected) {
    const {deck,phase,messages} = this.state;
    if (!idle(phase) || this.tasks.pending.length || deck !== expected || revision >= deck.revision)
      throw Error('文稿已变化或仍有任务，请重新选择历史版本');
    this.tasks.invalidate();
    this.set({phase:'saving',error:null});
    try {
      const snapshot = await this.repo.snapshot(revision);
      const next = await this.host.invoke('restore_snapshot',{
        deck,snapshot,revision,expectedRevision:deck.revision,digest:snapshot.digest,opId:crypto.randomUUID()
      });
      if (next.deckId !== deck.deckId || next.revision !== deck.revision+1) throw Error('恢复版本不符');
      const result = '已将 V'+revision+' 恢复为 V'+next.revision;
      const record = {deck:next,steps:[],done:0,input:'',plan:null,restoredFrom:revision,
        messages:[...messages,{result}]};
      await this.repo.save(record);
      this.set({...record,phase:'ready',active:next.slides[0]?.slideId ?? null});
    } catch (error) {
      this.set({phase});
      throw error;
    }
  }
  canContinue() {
    const {phase,failedAt,steps,done,plan} = this.state;
    return !!plan && done<steps.length && (phase==='interrupted' ||
      (phase==='failed' && failedAt==='writing'));
  }
  async continueWriting() {
    if (!this.canContinue()) return;
    const {messages,done,deck} = this.state;
    this.beforeRun = done ? messages.slice(0,-1) : messages;
    this.tasks.start();
    this.set({phase:'approved',base:deck.revision-done,error:null,batch:false});
    await this.execute();
  }
  // The consumer commits each page before asking for another row. Only a
  // finished response with newly saved work can trigger another request.
  async *content(input,steps,signal) {
    for (let round=0; !signal.aborted; round++) {
      const {deck,done:offset} = this.state;
      if (round) {
        this.set({continuing:true,batch:false});
        if (signal.aborted) return;
      }
      const positions = new Map(deck.slides.map((s,i)=>[s.slideId,i+1]));
      const remaining = steps.slice(offset).map(op=>{
        if (!offset) return op;
        const id = op.method==='add_slide' ? op.afterId : op.slideId;
        const page = positions.get(id) ?? 0;
        if (op.method==='add_slide') positions.set(op.slideId,page);
        return {...op,page};
      });
      const source = this.ai.execute(input,deck,remaining,()=>{
        if (!signal.aborted) this.set({batch:true});
      },signal,offset,this.state.plan?.direction?.trim());
      try {
        for await (const row of untilStopped(source,signal)) {
          if (signal.aborted) return;
          const index = this.state.done;
          if (row.step!==index-offset+1 || !steps[index]) throw Error('步骤顺序异常，已暂停写入');
          yield row;
          if (signal.aborted) return;
        }
      } catch (error) {
        if (!(error instanceof IncompletePage) || this.state.done===offset || this.state.done===steps.length)
          throw error;
      }
      if (signal.aborted || this.state.done===steps.length) return;
      if (this.state.done===offset) throw Error('本次未生成新页面，已暂停续写。');
      if (round>=MAX_CONTINUATIONS) throw Error('已自动续写两次，仍有未完成的步骤。已保存的页面会保留。');
    }
  }
  async execute(confirmed = this.state.plan) {
    const {phase,deck,steps,input,base} = this.state;
    if (!['review','approved'].includes(phase)) return;
    if (confirmed !== this.state.plan || !steps.length || this.state.error) return;
    const offset = this.state.done;
    if (deck.revision !== base+offset) throw Error('文稿已变化，请重新规划');
    const signal = this.tasks.controller.signal;
    this.set({phase:'writing',continuing:false,revisionError:null,previousPlan:null});
    const runId = crypto.randomUUID();
    const written = steps.slice(0,offset);
    let count = offset;
    try {
      for await (const row of this.content(input,steps,signal)) {
        if (signal.aborted) return;
        const {op,blocks} = resolveContent(steps[count],row);
        const instruction = [input,confirmed.direction,op.goal].join('\n');
        const original = op.method==='update_slide' && this.state.deck.slides.find(s=>s.slideId===op.slideId);
        if (original && !row.layout && steps[count].layout==='auto') op.layout = original.layout;
        if (blocks.length>=4 && /紧凑|压缩到一页|放在?同一页|放在?一页|合并?成一页|合并到一页|fit (?:on|onto) one slide/i.test(instruction)) {
          op.layout = 'points';
          delete op.design;
        }
        applyCover(this.state.deck,op,blocks,instruction);
        const args = argumentsFor(this.state.deck,op,blocks,runId+':'+count);
        if (original && ['title','blocks','layout','design','style'].every(k=>
            JSON.stringify(original[k])===JSON.stringify(args.slide[k])))
          throw Error('「'+op.title.slice(0,36)+'」的内容和设计没有变化，未创建重复版本。请补充具体修改要求。');
        checkGeneratedPage(this.state.deck,args.slide,steps.slice(count+1),instruction);
        const next = await this.host.invoke(op.method,args);
        if (signal.aborted) return;
        if (next.revision !== base+count+1 || next.deckId !== deck.deckId) throw Error('页面版本不符');
        written.push(op);
        count++;
        const result = written.map(s=>({add_slide:'新增',update_slide:'修改',delete_slide:'删除'})[s.method]+'「'+s.title+'」').join('、');
        const turn = {input,result};
        if (confirmed.direction?.trim()) turn.direction = confirmed.direction.trim();
        if (count===steps.length && Array.isArray(row.suggestions)) {
          turn.suggestions = [...new Set(row.suggestions.filter(s=>typeof s==='string' && s.trim() && s.length<=120)
            .map(s=>s.trim()))].slice(0,2);
        }
        const checkpoint = {deck:next,done:count,steps:[...written,...steps.slice(count)],input,plan:confirmed,messages:[...this.beforeRun,turn]};
        while (!signal.aborted) {
          try {
            this.saving = this.repo.save(checkpoint);
            await this.saving;
            this.set({...checkpoint,active:op.slideId});
            break;
          } catch (e) {
            if (signal.aborted) return;
            await new Promise(resolve=>{
              this.retry = resolve;
              this.set({phase:'unsaved',error:'保存失败：'+e.message});
            });
            this.retry = null;
            if (signal.aborted) return;
            this.set({phase:'writing',error:null});
          } finally { this.saving = null; }
        }
      }
    } catch (error) { if (!signal.aborted) throw error; }
    if (signal.aborted) return;
    this.set({phase:'complete',continuing:false});
    await this.next();
  }
}
