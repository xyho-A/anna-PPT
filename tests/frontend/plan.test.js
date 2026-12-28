import test from 'node:test';
import assert from 'node:assert/strict';
import {Studio} from '../../bundle/src/agent/run.js';
import {planMessage, revise, validateDraft} from '../../bundle/src/agent/plan.js';
import {compile} from '../../bundle/src/deck/store.js';

async function setup() {
  const saved = [], writes = [];
  const host = {
    demo:true,stream:()=>assert.fail('unexpected model request'),
    storage:{get:async()=>null,set:async({value})=>value.deck && saved.push(value)},
    invoke:async(method,args)=>{
      if (method === 'create_snapshot') return {...args.deck,digest:'mock'};
      if (method === 'create_deck') return {deckId:'test',revision:0,slides:[]};
      writes.push(args);
      return {...args.deck,revision:args.expectedRevision+1,slides:[...args.deck.slides,args.slide]};
    }
  };
  const app = new Studio(host,()=>{});
  await app.init();
  return {app,saved,writes};
}
const field = (index,field,value)=>({type:'field',index,field,value});

test('only the latest edited plan can write and retains its original', async()=>{
  const {app,saved,writes} = await setup();
  await app.submit('制作 3 页城市骑行计划',false);
  const original = app.state.plan;
  app.edit({type:'remove',index:1});
  app.edit(field(0,'title','周六出行'));
  app.edit(field(0,'goal','外滩出发；公园集合'));
  app.edit(field(0,'layout','compare'));
  app.edit({type:'move',index:1,value:-1});
  await app.execute(original);
  assert.equal(writes.length,0);
  assert.equal(saved.length,1);
  assert.equal(app.state.phase,'review');
  await app.execute();
  assert.equal(writes.length,2);
  assert.equal(writes[1].afterId,writes[0].slideId);
  assert.equal(writes[1].slide.title,'周六出行');
  assert.equal(writes[1].slide.layout,'compare');
  assert.equal(writes[1].slide.blocks.length,2);
  assert.equal(saved.at(-1).plan.draft[1].goal,'外滩出发；公园集合');
  assert.ok(!writes[1].slide.blocks.includes('外滩出发；公园集合'));
  assert.equal(saved.at(-1).plan.original[0].title,'城市骑行计划');
  assert.equal(saved.at(-1).plan.edits.length,5);
  assert.equal(saved.at(-1).plan.draft.length,2);
});

test('invalid drafts block confirmation and can be restored or cancelled',async()=>{
  const {app,writes} = await setup();
  await app.submit('制作 1 页城市骑行计划',false);
  app.edit({type:'append',value:0});
  await app.execute();
  assert.equal(writes.length,0);
  assert.match(app.state.error,/第 2 步/);
  app.edit(field(1,'title','行前准备'));
  app.edit(field(1,'goal','头盔；水'));
  assert.equal(app.state.steps.length,2);
  app.edit({type:'restore'});
  assert.equal(app.state.steps.length,1);
  assert.equal(app.state.error,null);
  app.cancel();
  assert.equal(app.state.plan,null);
  assert.equal(app.state.deck.revision,0);
});

test('editing revokes automatic execution',async()=>{
  const {app,writes} = await setup();
  const pending = app.submit('制作 1 页城市骑行计划',true);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(app.state.phase,'approved');
  app.edit(field(0,'title','新路线'));
  await pending;
  assert.equal(app.state.phase,'review');
  assert.equal(writes.length,0);
});

test('a changed operation is validated against original slide IDs',()=>{
  const deck = {slides:[{slideId:'a',title:'原始页',layout:'cover'}]};
  const plan = planMessage(compile(deck,[{action:'update',page:1,title:'新版',layout:'points',goal:'内容'}]));
  const deletion = revise(plan,field(0,'action','delete'));
  assert.equal(validateDraft(deck,deletion).steps[0].slideId,'a');
  let conflict = revise(deletion,{type:'append',value:1});
  conflict = revise(conflict,field(1,'goal','增加说明'));
  conflict = revise(conflict,field(1,'title','说明'));
  assert.match(validateDraft(deck,conflict).error,/待删除/);
});

test('a long brief reaches execution intact, with model wording and automatic layout',async()=>{
  const {app,writes} = await setup();
  const requests = [];
  const brief = '请结合队员的经验讨论三条路线的适用人群与安全注意事项。'.repeat(20);
  app.host.demo = false;
  app.host.stream = req=>{
    requests.push(req);
    const response = requests.length === 1
      ? {steps:[{topic:'路线安排',brief:'为团队选择路线'}]}
      : {step:1,title:'按经验选择合适路线',layout:'compare',blocks:['休闲线','进阶线','挑战线'],method:'delete_slide'};
    return [{event:'complete',content:{text:JSON.stringify(response)}}];
  };
  await app.submit('做一页骑行介绍',false);
  app.edit(field(0,'goal',brief));
  assert.equal(app.state.steps[0].layout,'auto');
  assert.equal(requests.length,1);
  await app.execute();
  assert.equal(requests.length,2);
  assert.equal(JSON.parse(requests[1].messages[0].content.text).plan[0].brief,brief);
  assert.equal(writes[0].approved.method,'add_slide');
  assert.equal(writes[0].slide.title,'按经验选择合适路线');
  assert.equal(writes[0].slide.layout,'compare');
  assert.equal(app.state.plan.draft[0].title,'路线安排');
  assert.ok(!writes[0].slide.blocks.includes(brief));
});

test('manual layout choice wins over generated layout',async()=>{
  const {app,writes} = await setup();
  await app.submit('制作 1 页城市骑行计划',false);
  app.edit(field(0,'layout','points'));
  app.ai.execute = ()=>[{step:1,layout:'compare',blocks:['中文内容'.repeat(60)]}];
  await app.execute();
  assert.equal(writes[0].slide.layout,'points');
  assert.equal(writes[0].slide.blocks[0].length,240);
});
