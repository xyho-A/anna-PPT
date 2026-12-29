import test from 'node:test';
import assert from 'node:assert/strict';
import {session} from '../../bundle/src/agent/session.js';
import {Studio} from '../../bundle/src/agent/run.js';
import {planMessage, revise, validateDraft} from '../../bundle/src/agent/plan.js';
import {compile} from '../../bundle/src/deck/store.js';
import {coverPlan} from '../../bundle/src/deck/cover.js';
import {shapes} from '../../bundle/src/deck/render.js';

async function setup() {
  const saved = [], writes = [];
  const host = {
    stream:()=>assert.fail('unexpected model request'),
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
  app.ai = session({offline:true});
  return {app,saved,writes};
}
const editText = (index,value)=>({type:'text',index,value});

test('explicit Nanjing cover request corrects missed target before approval and matches body colors',async()=>{
  const {app,writes} = await setup();
  const cover = {slideId:'a',layout:'cover',style:'classic',title:'南京',blocks:['金陵印象']};
  const body = {slideId:'b',layout:'points',style:'forest',title:'秦淮河',blocks:['夜游']};
  const deck = {...app.state.deck,slides:[cover,body]};
  app.set({deck});
  const missed = [{action:'update',page:2,brief:'调整正文配色'}];
  assert.deepEqual(coverPlan(deck,missed,'参考封面修改正文配色'),missed);
  assert.deepEqual(coverPlan(deck,missed,'全稿统一风格，封面不变'),missed);
  assert.equal(coverPlan(deck,missed,'全稿统一风格')[0].page,1);
  app.ai.plan = async()=>missed;
  app.ai.execute = ()=>[{step:1,title:'南京',blocks:['模型擅自添加的内容'],layout:'points'}];
  await app.submit('为封面加入南京地标剪影图形增强识别，并且统一成和后续页一样的风格',false);
  assert.deepEqual(app.state.steps.map(op=>op.slideId),['a']);
  assert.equal(writes.length,0);
  await app.execute();
  const slide = writes[0].slide;
  assert.equal(slide.layout,'cover');
  assert.equal(slide.style,'forest');
  assert.deepEqual(slide.blocks,cover.blocks);
  assert.equal(shapes(slide,0,2)[0].color,shapes(body,1,2)[0].color);
  assert.equal(slide.design.art.length,16);
  assert.equal(shapes(slide,0,2).filter(p=>p.circle).length,2);
});

test('global feedback revises the edited outline without writing until approval',async()=>{
  const {app,writes,saved} = await setup();
  const calls = [];
  const responses = [
    {steps:[{brief:'介绍南京'},{brief:'科教产业'}],question:'偏好手账还是地图风？'},
    {steps:[{brief:'地铁周末游'},{brief:'美食路线'}],question:'偏好什么主色？'},
    {steps:[{brief:'校园周末游'}]},
    {step:1,title:'校园周末游',blocks:['地铁出发'],suggestions:['用路线图展示地铁换乘','增加雨天备选路线']}
  ];
  app.ai = session(app.host);
  app.host.stream = req=>{
    calls.push(JSON.parse(req.messages[0].content.text));
    return [{event:'complete',content:{text:JSON.stringify(responses.shift())}}];
  };
  await app.submit('制作PPT介绍南京',false);
  assert.equal(app.state.plan.question,'偏好手账还是地图风？');
  app.edit(editText(0,'从地铁出发'));
  app.edit({type:'remove',index:1});
  app.edit({type:'direction',value:'面向大学生，做成旅行手账'});
  const original = app.state.plan;
  await Promise.all([app.replan(),app.replan()]);
  assert.equal(calls.length,2);
  assert.equal(calls[1].direction,original.direction);
  assert.deepEqual(calls[1].draft.map(s=>s.brief),['从地铁出发']);
  assert.equal(app.state.plan.question,'偏好什么主色？');
  app.edit({type:'direction',value:'面向大学生，缩到一页，用暖色'});
  await app.replan();
  assert.deepEqual(calls[2].draft.map(s=>s.brief),['地铁周末游','美食路线']);
  await app.execute(original);
  assert.equal(writes.length,0);
  assert.equal(app.state.phase,'review');
  assert.equal(saved.length,1);
  await app.execute();
  assert.equal(calls.length,4);
  assert.equal(calls[3].direction,'面向大学生，缩到一页，用暖色');
  assert.equal(calls[3].plan[0].brief,'校园周末游');
  assert.equal(writes.length,1);
  assert.deepEqual(saved.at(-1).messages[0].suggestions,['用路线图展示地铁换乘','增加雨天备选路线']);
});

test('undo, failure and cancellation preserve user edits and direct generation honors notes',async()=>{
  const {app,writes} = await setup();
  await app.submit('制作 1 页城市骑行计划',false);
  app.edit(editText(0,'手动调整'));
  app.edit({type:'direction',value:'改为 3 页'});
  const original = app.state.plan;
  await app.replan();
  assert.equal(app.state.steps.length,3);
  app.undoReplan();
  assert.equal(app.state.plan,original);
  app.ai.plan = async()=>[];
  await app.replan();
  assert.equal(app.state.plan,original);
  assert.ok(app.state.revisionError);
  let finish;
  app.ai.plan = ()=>new Promise(resolve=>{finish=resolve});
  const pending = app.replan();
  app.cancelReplan();
  finish([{brief:'迟到的草稿'}]);
  await pending;
  assert.equal(app.state.plan,original);
  app.edit({type:'direction',value:'使用绿色'});
  app.ai = session(app.host);
  app.host.stream = req=>{
    assert.equal(JSON.parse(req.messages[0].content.text).direction,'使用绿色');
    return [{event:'complete',content:{text:'{"step":1,"blocks":["正文"]}'}}];
  };
  await app.execute();
  assert.equal(writes.length,1);
});

test('only the latest edited plan can write and retains its original', async()=>{
  const {app,saved,writes} = await setup();
  await app.submit('制作 3 页城市骑行计划',false);
  const original = app.state.plan;
  app.edit({type:'remove',index:1});
  app.edit(editText(0,'周六出行\n对比外滩出发与公园集合两种方案'));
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
  assert.equal(saved.at(-1).plan.draft[1].text,'周六出行\n对比外滩出发与公园集合两种方案');
  assert.ok(!writes[1].slide.blocks.includes('外滩出发；公园集合'));
  assert.equal(saved.at(-1).plan.original[0].title,'城市骑行计划');
  assert.equal(saved.at(-1).plan.edits.length,3);
  assert.equal(saved.at(-1).plan.draft.length,2);
});

test('invalid drafts block confirmation and can be restored or cancelled',async()=>{
  const {app,writes} = await setup();
  await app.submit('制作 1 页城市骑行计划',false);
  app.edit({type:'append',value:0});
  await app.execute();
  assert.equal(writes.length,0);
  assert.match(app.state.error,/第 2 步/);
  app.edit(editText(1,'提醒大家带好头盔和水'));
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
  app.edit(editText(0,'新路线'));
  await pending;
  assert.equal(app.state.phase,'review');
  assert.equal(writes.length,0);
});

test('text edits cannot change a target or turn an update into a deletion',()=>{
  const deck = {slides:[{slideId:'a',title:'原始页',layout:'cover'}]};
  const plan = planMessage(compile(deck,[{action:'update',page:1,title:'新版',layout:'points',goal:'内容'}]));
  const edited = revise(plan,editText(0,'说明如何删除旧路线'));
  const [op] = validateDraft(deck,edited).steps;
  assert.equal(op.slideId,'a');
  assert.equal(op.method,'update_slide');
  const deletion = planMessage(compile(deck,[{action:'delete',page:1}]));
  assert.equal(revise(deletion,editText(0,'修改目标')),deletion);
  const extra = revise(revise(deletion,{type:'append',value:1}),editText(1,'增加说明'));
  assert.equal(validateDraft(deck,extra).steps[1].afterId,null);
});

test('a long brief reaches execution intact, with model wording and automatic layout',async()=>{
  const {app,writes} = await setup();
  const requests = [];
  const brief = '请结合队员的经验讨论三条路线的适用人群与安全注意事项。'.repeat(20);
  app.ai = session(app.host);
  app.host.stream = req=>{
    requests.push(req);
    const response = requests.length === 1
      ? {steps:[{topic:'路线安排',brief:'为团队选择路线'}]}
      : {step:1,title:'按经验选择合适路线',layout:'compare',blocks:['休闲线','进阶线','挑战线'],method:'delete_slide'};
    return [{event:'complete',content:{text:JSON.stringify(response)}}];
  };
  await app.submit('做一页骑行介绍',false);
  app.edit(editText(0,brief));
  assert.equal(app.state.steps[0].layout,'auto');
  assert.equal(requests.length,1);
  await app.execute();
  assert.equal(requests.length,2);
  assert.equal(JSON.parse(requests[1].messages[0].content.text).plan[0].brief,brief);
  assert.equal(writes[0].approved.method,'add_slide');
  assert.equal(writes[0].slide.title,'按经验选择合适路线');
  assert.equal(writes[0].slide.layout,'compare');
  assert.equal(app.state.plan.draft[0].text,brief);
  assert.ok(!writes[0].slide.blocks.includes(brief));
});

test('a single freeform brief can run with no layout or title fields',async()=>{
  const {app,writes} = await setup();
  await app.submit('制作 1 页城市骑行计划',false);
  app.edit(editText(0,'请对比两条不同的路线'));
  app.ai.execute = ()=>[{step:1,layout:'compare',blocks:['中文内容'.repeat(60)]}];
  await app.execute();
  assert.equal(writes[0].slide.layout,'compare');
  assert.equal(writes[0].slide.blocks[0].length,240);
});
