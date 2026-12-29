import test from 'node:test';
import assert from 'node:assert/strict';
import {Studio} from '../../bundle/src/agent/run.js';

const page = {title:'手动创建',layout:'cover',blocks:['第一版']};
const step = {action:'add',page:0,title:'规划页',layout:'cover',goal:'介绍'};
function deferred() {
  let resolve;
  const promise = new Promise(r=>{resolve=r;});
  return {promise,resolve};
}
async function setup() {
  const memory = new Map();
  const host = {
    stream:()=>assert.fail('must not call model'),
    storage:{get:async({key})=>({value:memory.get(key)}),
      set:async({key,value})=>memory.set(key,structuredClone(value))},
    async invoke(method,{deck,deckId,slide,slideId}) {
      if (method === 'create_snapshot') return {...deck,digest:'mock'};
      if (method === 'create_deck') return {deckId,slides:[],revision:0};
      const slides = deck.slides.filter(s=>s.slideId !== slideId);
      if (slide) slides.push(slide);
      return {...deck,slides,revision:deck.revision+1};
    }
  };
  const app = new Studio(host,()=>{});
  await app.init();
  app.ai.plan = async()=>[step];
  app.ai.execute = ()=>[{step:1,blocks:['内容']}];
  return {app,host,memory};
}

test('custom design persists across text edits and is released on layout change',async()=>{
  const {app} = await setup();
  const design = {bg:'FFFFFF',art:[],boxes:[[20,30,710,120,42,'000000',1],[20,200,710,200,24,'333333',0]]};
  app.ai.execute = ()=>[{step:1,blocks:['内容'],design}];
  await app.submit('自由设计',false);
  await app.execute();
  await app.manual('update',1,page,1);
  assert.deepEqual(app.state.deck.slides[0].design,design);
  await app.manual('update',1,{...page,layout:'points'},2);
  assert.equal(app.state.deck.slides[0].design,undefined);
});

test('archives preserve conversations, edits and original IDs',async()=>{
  const {app,host} = await setup();
  await app.submit('整理材料',false);
  await app.execute();
  const id = app.state.deck.deckId;
  await app.manual('update',1,page,1);
  await assert.rejects(app.manual('delete',1,{},1),/文稿已变化/);
  await app.create();
  assert.equal(app.repo.list().length,2);
  assert.equal(app.repo.list().find(s=>s.id===id).title,page.title);
  await app.open(id);
  const refresh = new Studio(host,()=>{});
  await refresh.init();
  assert.equal(refresh.state.deck.slides[0].title,page.title);
  assert.equal(refresh.state.messages[0].input,'整理材料');
  assert.equal(refresh.state.messages.length,2);
  assert.equal(refresh.repo.list().length,2);
  assert.equal(refresh.state.deck.deckId,id);
});

test('queued requests plan in FIFO order against committed revisions',async()=>{
  const {app} = await setup();
  const seen = [];
  app.ai.execute = input=>[{step:1,title:input,blocks:['正文']}];
  app.ai.plan = async(input,deck)=>{seen.push([input,deck.revision]);return [step];};
  const first = app.submit('一',false);
  const queued = [app.submit('二',false)];
  queued.push(app.submit('跳过',false));
  app.remove(app.state.pending.at(-1).id);
  queued.push(app.submit('三',false));
  await Promise.all([first,...queued]);
  await app.execute();
  assert.equal(app.state.phase,'review');
  await app.execute();
  assert.deepEqual(seen,[['一',0],['二',1],['三',2]]);
  assert.equal(app.state.pending.length,0);
});

test('stop invalidates late plans and tool results before a manual edit',async()=>{
  const {app,host} = await setup();
  const plan = deferred();
  app.ai.plan = ()=>plan.promise;
  const first = app.submit('第一条',false);
  await app.stop();
  plan.resolve([step]);
  await first;
  assert.equal(app.state.phase,'stopped');
  app.ai.plan = async()=>[step];
  await app.submit('第二条',false);
  const tool = deferred(), started = deferred();
  const invoke = host.invoke;
  host.invoke = async(...args)=>{started.resolve();await tool.promise;return invoke(...args);};
  const work = app.execute();
  await started.promise;
  await assert.rejects(app.manual('add',0,page,0));
  await app.stop();
  host.invoke = invoke;
  await app.manual('add',0,page,0);
  tool.resolve();
  await work;
  assert.equal(app.state.deck.slides.length,1);
  assert.equal(app.state.deck.slides[0].title,page.title);
});

test('stop waits for an in-flight save, leaves queue paused and never replays on reload',async()=>{
  const {app,host} = await setup();
  const saved = deferred(), started = deferred();
  const save = app.repo.save;
  app.repo.save = async data=>{started.resolve();await saved.promise;await save(data);};
  await app.submit('首条',false);
  const work = app.execute();
  await started.promise;
  await app.submit('排队',false);
  const stop = app.stop();
  assert.equal(app.state.phase,'stopping');
  saved.resolve();
  await Promise.all([work,stop]);
  assert.equal(app.state.deck.revision,1);
  assert.equal(app.state.pending.length,1);
  const refresh = new Studio(host,()=>{});
  await refresh.init();
  assert.equal(refresh.state.phase,'stopped');
  assert.equal(refresh.state.deck.revision,1);
});

test('failed save does not replace current deck or archive pointer',async()=>{
  const {app,host} = await setup();
  await app.manual('add',0,page,0);
  const old = app.state.deck;
  const set = host.storage.set;
  host.storage.set = async request=>{
    if (request.key.includes(':file:')) return set(request);
    throw Error('断网');
  };
  await assert.rejects(app.create(),/断网/);
  await app.init();
  assert.deepEqual(app.state.deck,old);
  await assert.rejects(app.manual('delete',1,{},1),/断网/);
  assert.deepEqual(app.state.deck,old);
});

test('stopping a waiting stream returns immediately without another request',async()=>{
  const {host} = await setup();
  const waiting = deferred();
  let calls = 0;
  host.stream = () => {
    calls++;
    return {[Symbol.asyncIterator](){ return this; },next:()=>waiting.promise};
  };
  const streaming = new Studio(host,()=>{});
  await streaming.init();
  const work = streaming.submit('等待模型',false);
  await streaming.stop();
  await work;
  assert.equal(streaming.state.phase,'stopped');
  assert.equal(calls,1);
  waiting.resolve({done:true});
});

test('automatic continuation is bounded and stops immediately when cancelled',async()=>{
  for (const action of ['limit','stop','empty']) {
    const {app} = await setup();
    let requests = 0, stopping;
    app.ai.plan = async()=>[step,step,step,step];
    app.ai.execute = ()=>{
      requests++;
      return requests===2 && action==='empty' ? [] : [{step:1,blocks:['正文'+requests]}];
    };
    app.render = state=>{
      if (action==='stop' && state.phase==='writing' && state.continuing) stopping=app.stop();
    };
    await app.submit('四页',false);
    if (action==='stop') {
      await app.execute();
      await stopping;
      assert.equal(app.state.phase,'stopped');
      assert.equal(requests,1);
    } else {
      await assert.rejects(app.execute(),action==='limit' ? /自动续写两次/ : /未生成新页面/);
      assert.equal(requests,action==='limit'?3:2);
    }
    assert.equal(app.state.done,action==='limit'?3:1);
  }
});

test('compact an existing five-point comparison and reject duplicate inserts',async()=>{
  const {app} = await setup();
  const blocks = ['行前检查','规划路线','路口礼让','途中补给','结伴返程'];
  await app.manual('add',0,{layout:'compare',title:'骑行提示',blocks},0);
  const id = app.state.deck.slides[0].slideId;
  app.ai.plan = async()=>[{action:'update',page:1,brief:'保留所有要点'}];
  app.ai.execute = ()=>[{step:1,title:'骑行提示',blocks,layout:'compare'}];
  await app.submit('五点放在一页',false);
  await app.execute();
  assert.equal(app.state.deck.slides[0].layout,'points');
  assert.equal(app.state.deck.slides[0].slideId,id);
  app.ai.plan = async()=>[{action:'add',page:1,brief:'补充信息'}];
  app.ai.execute = ()=>[{step:1,title:'骑行提示。',blocks:[...blocks].reverse()}];
  await app.submit('补充信息',false);
  await assert.rejects(app.execute(),/重复/);
  assert.equal(app.state.deck.revision,2);
  assert.equal(app.state.deck.slides.length,1);
});

test('a failed stream does not start queued work or discard the last page',async()=>{
  const {app} = await setup();
  app.ai.plan = async()=>[step,step];
  app.ai.execute = async function*(){
    yield {step:1,blocks:['第一条']};
    throw Error('网络断开');
  };
  await app.submit('两页',false);
  const work = app.execute();
  await app.submit('排队',true);
  await assert.rejects(work,/网络断开/);
  assert.equal(app.state.deck.revision,1);
  assert.equal(app.state.pending[0].input,'排队');
});
