import test from 'node:test';
import assert from 'node:assert/strict';
import {Studio} from '../../bundle/src/agent/run.js';
import {tokens, lines} from '../../bundle/src/agent/events.js';
import {compile} from '../../bundle/src/deck/store.js';
import {progress} from '../../bundle/src/ui/progress.js';

const step = {action:'add',page:0,title:'计划',layout:'cover',goal:'介绍'};
const row = '{"step":1,"blocks":["正文"]}\n';
const complete = text => ({event:'complete',content:{text}});
const chunk = text => ({event:'model_token',text});
const collect = async stream => {
  const values = [];
  for await (const value of stream) values.push(value);
  return values;
};

function setup() {
  const calls = [], saved = [];
  const host = {
    storage:{get:async()=>null,set:async ({value})=>value.deck && saved.push(value)},
    stream(req) {
      calls.push(req);
      return calls.length === 1 ? [complete(JSON.stringify({steps:[step]}))] :
        [chunk(row.slice(0,5)),chunk(row.slice(5)),complete(row)];
    },
    async invoke(method, args) {
      if (method === 'create_snapshot') return {...args.deck,digest:'mock'};
      if (method === 'create_deck') return {deckId:'test',revision:0,slides:[]};
      return {deckId:'test',revision:1,slides:[args.slide]};
    }
  };
  return {app:new Studio(host,()=>{}), calls, saved};
}

test('review, cancellation and double confirmation',async()=>{
  const {app,calls,saved} = setup();
  await app.init();
  await app.submit('开始',false);
  assert.equal(app.state.phase,'review');
  assert.equal(calls.length,1);
  assert.equal(saved.length,1);
  app.cancel();
  await app.execute();
  assert.equal(app.state.deck.slides.length,0);
  const next = setup();
  await next.app.init();
  await next.app.submit('开始',false);
  await Promise.all([next.app.execute(), next.app.execute()]);
  assert.equal(next.calls.length,2);
  assert.equal(next.saved.length,2);
  assert.equal(next.app.state.phase,'complete');
});

test('direct mode retries only the failed save',async()=>{
  const {app,calls} = setup();
  await app.init();
  let attempts = 0;
  app.repo.save = async () => { if (!attempts++) throw Error('offline'); };
  app.render = state => {
    if (state.phase === 'unsaved') {
      assert.equal(state.deck.revision,0);
      app.retry();
    }
  };
  await app.submit('开始',true);
  assert.equal(app.state.done,1);
  assert.equal(attempts,2);
  assert.equal(calls.length,2);
});

test('truncated streams, errors, terminal-only delivery',async()=>{
  assert.deepEqual(await collect(lines(tokens([complete(row)]))),[JSON.parse(row)]);
  await assert.rejects(collect(lines(tokens([chunk('{"step":')]))));
  await assert.rejects(collect(tokens([{event:'error',message:'bad'}])),/bad/);
  await assert.rejects(collect(lines(tokens([complete('{')]))));
});

const nanjing = ['封面','城市概览','历史沿革','文化与遗产','现代经济与产业',
  '科教与人才','城市交通','城市生活与美食','旅游与体验','未来展望与结语']
  .map((title,i)=>({step:i+1,title,layout:i?'points':'cover',blocks:['南京 {城} [景] "金陵" \\ 江南'],
    design:{bg:'FFFFFF',art:[['ellipse',680,90,200,200,'FFAB33']],
      boxes:[[60,80,480,150,44,'112233',1],[60,260,480,120,24,'112233',0]]}}));

test('Nanjing deck streams multiline pages, arrays and envelopes across arbitrary token boundaries',async()=>{
  const records = nanjing.map(s=>JSON.stringify(s,null,2));
  for (const text of [records.join('\r\n'),records.join(''),JSON.stringify(nanjing,null,2),
    '\x60\x60\x60json\n'+JSON.stringify({slides:nanjing},null,2)+'\n\x60\x60\x60']) {
    const frames = Array.from(text.slice(0,-9),chunk);
    assert.deepEqual(await collect(lines(tokens([...frames,complete(text)]))),nanjing);
  }
  assert.deepEqual(await collect(lines(['{"step":"1","blocks":["保留,}",],}'])),[{step:1,blocks:['保留,}']}]);
  const pending = lines(['{"steps":['+records[0]+',{"step":2,"blocks":[']);
  assert.deepEqual((await pending.next()).value,nanjing[0]);
  await assert.rejects(pending.next(),/第 2 步/);
  await assert.rejects(collect(lines(['{"step":1,"blocks":[}'])),/括号/);
});

test('Nanjing auto-continues short or truncated output, zero progress requires explicit retry',async()=>{
  for (const offset of [0,3,7]) {
    const {app} = setup();
    const calls = [];
    app.host.stream = req=>{
      calls.push(JSON.parse(req.messages[0].content.text));
      if (calls.length===1) return [complete(JSON.stringify({steps:nanjing.map(s=>({brief:s.title}))}))];
      if (calls.length===2) return [complete(nanjing.slice(0,offset).map(s=>JSON.stringify(s)).join('\n')+(offset===7 ? '' : '{"step":'))];
      return [complete(JSON.stringify(nanjing.slice(offset).map((s,i)=>({...s,step:i+1})),null,2))];
    };
    const invoke = app.host.invoke;
    app.host.invoke = async(method,args)=>{
      if (method!=='add_slide') return invoke(method,args);
      assert.equal(args.afterId,args.deck.slides.at(-1)?.slideId ?? null);
      return {...args.deck,revision:args.deck.revision+1,slides:[...args.deck.slides,args.slide]};
    };
    await app.init();
    await app.submit('制作PPT介绍南京',false);
    if (offset) await app.execute();
    else {
      await assert.rejects(app.execute(),/未接收完整/);
      app.set({phase:'failed',failedAt:'writing',error:'未接收完整'});
      assert.equal(calls.length,2);
      assert.equal(app.state.done,offset);
      await Promise.all([app.continueWriting(),app.continueWriting()]);
    }
    assert.equal(calls.length,3);
    assert.equal(calls[2].plan.length,10-offset);
    assert.equal(calls[2].plan[0].brief,nanjing[offset].title);
    assert.equal(calls[2].plan[0].page,offset);
    assert.equal(app.state.phase,'complete');
    assert.equal(app.state.messages.length,1);
    assert.deepEqual(app.state.deck.slides.map(s=>s.title),nanjing.map(s=>s.title));
  }
});

test('plans use original IDs and stable insertion order',()=>{
  const deck = {slides:[{slideId:'a'}]};
  const pair = compile(deck,[step,step]);
  assert.equal(pair[1].afterId,pair[0].slideId);
  assert.throws(()=>compile(deck,[{...step,action:'delete',page:2}]));
  assert.throws(()=>compile(deck,[{...step,action:'update',page:0}]));
});

test('invalid second row preserves first checkpoint',async()=>{
  const {app,saved} = setup();
  await app.init();
  app.ai.plan = async()=>[step,step];
  app.ai.execute = ()=>[JSON.parse(row),JSON.parse(row)];
  await app.submit('生成',false);
  await assert.rejects(app.execute(),/顺序/);
  assert.equal(saved.at(-1).done,1);
  assert.equal(app.state.deck.revision,1);
});

test('five-page cycling outline accepts numbered pages and unnumbered entries', async()=>{
  const pages = ['城市骑行计划','路线','装备','分工','出发'].map((title,i) =>
    ({title,layout:['cover','points','compare','points','closing'][i],goal:'介绍'+title}));
  for (const outline of [
    {steps:pages},
    {steps:pages.map((s,i)=>({...s,action:'add',page:i+1}))},
    {slides:pages.map((s,i)=>({...s,action:'add_slide',page:String(i)}))}
  ]) {
    const {app,saved} = setup();
    app.host.stream = () => [complete(JSON.stringify(outline))];
    await app.init();
    await app.submit('为团队制作 5 页城市骑行计划',false);
    assert.equal(app.state.phase,'review');
    assert.equal(saved.length,1);
    const {steps} = app.state;
    assert.equal(steps.length,5);
    for (const [i,op] of steps.entries()) {
      assert.equal(op.title,pages[i].title);
      assert.equal(op.afterId,i ? steps[i-1].slideId : null);
    }
  }
});

test('planning errors identify the field and preserve original page checks',()=>{
  const blank = {slides:[]}, existing = {slides:[{slideId:'first'}]};
  assert.throws(()=>compile(blank,[step,{...step,goal:''}]), /第 2 步.*规划/);
  assert.throws(()=>compile(blank,[{...step,action:'delete'}]), /空文稿/);
  assert.throws(()=>compile(existing,[{...step,action:'update',page:'2'}]), /原稿页码/);
  assert.throws(()=>compile(existing,[{...step,action:'delete',page:1},{...step,page:'1'}]), /待删除/);
  assert.equal(compile(existing,[{...step,action:'update',page:'1'}])[0].slideId,'first');
  assert.equal(progress({phase:'failed',failedAt:'planning',steps:[],done:0}),'规划失败 · 文稿未修改');
});
