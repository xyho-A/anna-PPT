import test from 'node:test';
import assert from 'node:assert/strict';
import {Studio} from '../../bundle/src/agent/run.js';
import {tokens, lines} from '../../bundle/src/agent/events.js';
import {compile} from '../../bundle/src/deck/store.js';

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
    storage:{get:async()=>null,set:async ({value})=>saved.push(value)},
    stream(req) {
      calls.push(req);
      return calls.length === 1 ? [complete(JSON.stringify({steps:[step]}))] :
        [chunk(row.slice(0,5)),chunk(row.slice(5)),complete(row)];
    },
    async invoke(method, args) {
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
