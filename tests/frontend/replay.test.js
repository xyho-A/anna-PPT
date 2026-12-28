import test from 'node:test';
import assert from 'node:assert/strict';
import {Studio} from '../../bundle/src/agent/run.js';
import {VERSION_LIMIT} from '../../bundle/src/data/repository.js';

function fixture() {
  const memory = new Map();
  const host = {
    stream(){ assert.fail('Unexpected model request'); },
    storage:{
      get:async({key})=>({value:structuredClone(memory.get(key))}),
      set:async({key,value})=>memory.set(key,structuredClone(value)),
      delete:async({key})=>memory.delete(key)
    },
    async invoke(method,{deck,deckId,source,snapshot,digest,slide,slideId}) {
      if (method==='create_deck') return {deckId,revision:0,slides:[],applied:[]};
      if (method==='create_snapshot') return {...deck,source,createdAt:new Date().toISOString(),digest:crypto.randomUUID()};
      if (method==='read_snapshot') {
        assert.equal(snapshot.deckId,deckId);
        assert.equal(snapshot.digest,digest);
        return snapshot;
      }
      if (method==='restore_snapshot') return {...deck,slides:snapshot.slides,revision:deck.revision+1};
      const slides = deck.slides.filter(s=>s.slideId!==slideId);
      if (slide) slides.push(slide);
      return {...deck,slides,revision:deck.revision+1};
    }
  };
  return {app:new Studio(host,()=>{}),host,memory};
}
const page = title=>({title,layout:'cover',blocks:['内容']});

test('restore appends a new version, preserving history across switching and refresh',async()=>{
  const {app,host} = fixture();
  await app.init();
  const id = app.state.deck.deckId;
  await app.manual('add',0,page('初稿'),0);
  const stale = app.state.deck;
  await app.manual('update',1,page('修订'),1);
  await assert.rejects(app.restoreVersion(0,stale));
  const before = app.repo.versions();
  await app.restoreVersion(1,app.state.deck);
  assert.deepEqual(app.repo.versions().slice(0,3),before);
  assert.equal(app.state.deck.slides[0].title,'初稿');
  assert.equal(app.state.deck.revision,3);
  assert.equal(app.repo.versions().at(-1).source,'恢复自 V1');
  await app.create();
  assert.equal(app.repo.versions().length,1);
  await app.open(id);
  const reloaded = new Studio(host,()=>{});
  await reloaded.init();
  assert.equal((await reloaded.repo.snapshot(2)).slides[0].title,'修订');
  await reloaded.restoreVersion(0,reloaded.state.deck);
  assert.equal(reloaded.state.deck.slides.length,0);
  assert.equal(reloaded.state.deck.revision,4);
});

test('keep only latest versions and reject stale/missing snapshots',async()=>{
  const {app,memory} = fixture();
  await app.init();
  for (let i=0;i<VERSION_LIMIT+2;i++) await app.manual(i?'update':'add',i?1:0,page('文稿'+i),i);
  const versions = app.repo.versions();
  assert.equal(versions.length,VERSION_LIMIT);
  assert.equal(versions[0].revision,3);
  const keys = [...memory.keys()].filter(k=>k.includes(':v:'));
  assert.equal(keys.length,VERSION_LIMIT);
  await assert.rejects(app.repo.snapshot(1));
  memory.delete(keys[0]);
  const previous = app.state.deck;
  await assert.rejects(app.restoreVersion(3,previous),/缺失/);
  assert.equal(app.state.deck,previous);
});

test('snapshot and index write failures preserve prior revision and allow safe retry',async()=>{
  const {app,host} = fixture();
  await app.init();
  await app.manual('add',0,page('初稿'),0);
  const old = app.state.deck;
  const save = host.storage.set;
  for (const failSnapshot of [true,false]) {
    host.storage.set = async args=>{
      if (args.key.includes(':v:')===failSnapshot) throw Error('空间不足');
      await save(args);
    };
    await assert.rejects(app.restoreVersion(0,old),/空间不足/);
    assert.equal(app.state.deck,old);
    assert.equal(app.repo.versions().length,2);
    assert.equal((await app.repo.snapshot(1)).slides[0].title,'初稿');
  }
  host.storage.set = save;
  await app.restoreVersion(0,old);
  assert.equal(app.state.deck.revision,2);
});

test('legacy deck gets a baseline without fabricating older history',async()=>{
  const {app,memory} = fixture();
  memory.set('deck-studio:current:v1',{deck:{deckId:'existing',revision:9,slides:[]},input:'',steps:[],done:0});
  await app.init();
  assert.deepEqual(app.repo.versions().map(v=>v.revision),[9]);
  await app.manual('add',0,page('新稿'),9);
  assert.equal((await app.repo.snapshot(9)).slides.length,0);
});

test('stopping between generated pages retains the baseline and last committed page',async()=>{
  const {app} = fixture();
  await app.init();
  app.ai.plan = async()=>[1,2].map(i=>({topic:'主题'+i,brief:'说明',page:0,action:'add'}));
  app.ai.execute = async function*(){
    yield {step:1,title:'首页',layout:'cover',blocks:['已写入']};
    await app.stop();
    yield {step:2,title:'末页',layout:'closing',blocks:['迟到']};
  };
  await app.submit('创建两页',false);
  await app.execute();
  assert.equal(app.state.phase,'stopped');
  const versions = app.repo.versions();
  assert.equal(versions.length,2);
  assert.equal(versions[1].stopped,true);
  assert.equal((await app.repo.snapshot(0)).slides.length,0);
  assert.equal((await app.repo.snapshot(1)).slides[0].title,'首页');
});
