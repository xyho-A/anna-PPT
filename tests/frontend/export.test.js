import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {shapes} from '../../bundle/src/deck/render.js';
import {presentation} from '../../bundle/src/deck/export.js';

test('actual PPTX contains editable text in order',async()=>{
  const context = {setTimeout,clearTimeout,setImmediate,console,Buffer,Uint8Array,ArrayBuffer,TextEncoder};
  vm.runInNewContext(readFileSync(new URL('../../bundle/vendor/pptxgen.bundle.js',import.meta.url),'utf8'), context);
  globalThis.PptxGenJS = context.PptxGenJS;
  const slides = ['cover','points','compare','closing'].map((layout,i)=>({
    layout,title:'第 '+(i+1)+' 页', blocks:i ? ['中文要点','第二项'] : ['副标题']
  }));
  const data = await presentation({slides}).write({outputType:'uint8array'});
  const zip = await context.JSZip.loadAsync(data);
  for (const [i,slide] of slides.entries()) {
    const xml = await zip.file('ppt/slides/slide'+(i+1)+'.xml').async('string');
    assert.ok(xml.includes('<a:t>'+slide.title+'</a:t>'));
    for (const block of slide.blocks) assert.ok(xml.includes(block));
    for (const {x,y,w,h} of shapes(slide,i,4)) {
      assert.ok(x>=0 && y>=0 && w+x<=960 && h+y<=540);
    }
  }
});

import {paginate} from '../../bundle/src/deck/layout.js';

test('five points share one physical page in preview and PPTX',async()=>{
  const blocks = Array.from({length:5},(_,i)=>'要点'+i+'重点内容'.repeat(10));
  const deck = {slides:[{title:'五项措施',layout:'points',blocks}]};
  const pages = paginate(deck).slides;
  assert.equal(pages.length,1);
  assert.equal(pages[0].items.length,5);
  assert.ok(pages[0].size<23);
  const context = {setTimeout,clearTimeout,setImmediate,console,Buffer,Uint8Array,ArrayBuffer,TextEncoder};
  vm.runInNewContext(readFileSync(new URL('../../bundle/vendor/pptxgen.bundle.js',import.meta.url),'utf8'),context);
  globalThis.PptxGenJS = context.PptxGenJS;
  const zip = await context.JSZip.loadAsync(await presentation(deck).write({outputType:'uint8array'}));
  assert.equal(zip.file('ppt/slides/slide2.xml'),null);
  const xml = await zip.file('ppt/slides/slide1.xml').async('string');
  for (let i=0;i<5;i++) assert.ok(xml.includes('要点'+i));
});

test('designed slides keep native graphics and text, unsafe layouts use the template',async()=>{
  const design = {bg:'182735',art:[['ellipse',610,40,300,300,'EE6622']],
    boxes:[[50,50,490,140,48,'FFFFFF',1],[50,240,490,90,24,'EEEEEE',0]]};
  const slide = {layout:'cover',title:'自由构图',blocks:['正文'],design};
  const deck = {slides:[slide]};
  const parts = shapes(paginate(deck).slides[0],0,1);
  assert.equal(parts[2].value,slide.title);
  assert.equal(parts[2].x,50);
  const context = {setTimeout,clearTimeout,setImmediate,console,Buffer,Uint8Array,ArrayBuffer,TextEncoder};
  vm.runInNewContext(readFileSync(new URL('../../bundle/vendor/pptxgen.bundle.js',import.meta.url),'utf8'),context);
  globalThis.PptxGenJS = context.PptxGenJS;
  const zip = await context.JSZip.loadAsync(await presentation(deck).write({outputType:'uint8array'}));
  const xml = await zip.file('ppt/slides/slide1.xml').async('string');
  for (const value of ['ellipse','182735','<a:t>自由构图</a:t>','<a:t>正文</a:t>']) assert.ok(xml.includes(value));
  for (const change of [{bg:'FFFFFF'},{boxes:[design.boxes[0],design.boxes[0]]},
    {art:[['rect',920,0,200,200,'EE6622']]},{boxes:[]},{bg:'url()'}]) {
    assert.deepEqual(shapes({...slide,design:{...design,...change}},0,1),shapes({...slide,design:null},0,1));
  }
  const long = '不截断正文'.repeat(200);
  const pages = paginate({slides:[{...slide,blocks:[long]}]}).slides;
  assert.ok(pages.length>1);
  assert.equal(pages.flatMap(p=>p.items.map(i=>i.value)).join('').replaceAll('\n',''),long);
});

test('all layouts wrap, scale and paginate without losing characters or editing the source',()=>{
  for (const layout of ['cover','closing','compare','points']) {
    const body = '中英混排 Team ride 🚲，沿途补给。'.repeat(55)+'尾段';
    const slide = {layout,title:'长正文检验',blocks:[body]};
    const pages = paginate({slides:[slide]}).slides;
    assert.ok(pages.length>1);
    assert.equal(pages.flatMap(p=>p.items.map(b=>b.value)).join('').replaceAll('\n',''),body);
    assert.equal(slide.blocks[0],body);
    for (const p of pages) {
      assert.ok(p.size>=18);
      for (const s of shapes(p,0,pages.length).filter(s=>s.value)) {
        assert.ok(s.value.split('\n').length*s.size*1.25<=s.h+0.01);
      }
    }
  }
  const slides = [{layout:'compare',title:'路线',blocks:['新手','进阶','挑战']}];
  assert.equal(paginate({slides}).slides[0].items.length,3);
  const medium = paginate({slides:[{title:'试验',layout:'cover',blocks:['字'.repeat(130)]}]}).slides;
  assert.equal(medium.length,1);
  assert.ok(medium[0].size<23);
});

test('continuation pages in the PPTX use native text and preserve the final paragraph',async()=>{
  const context = {setTimeout,clearTimeout,setImmediate,console,Buffer,Uint8Array,ArrayBuffer,TextEncoder};
  vm.runInNewContext(readFileSync(new URL('../../bundle/vendor/pptxgen.bundle.js',import.meta.url),'utf8'),context);
  globalThis.PptxGenJS = context.PptxGenJS;
  const body = '沿河骑行提前检查车辆。'.repeat(110)+'终点集合';
  const deck = {slides:[{layout:'points',title:'出行',blocks:[body]}]};
  const zip = await context.JSZip.loadAsync(await presentation(deck).write({outputType:'uint8array'}));
  const files = zip.file(/^ppt\/slides\/slide\d+\.xml$/);
  assert.equal(files.length,paginate(deck).slides.length);
  assert.ok(files.length>1);
  const text = [];
  for (const file of files) {
    const xml = await file.async('string');
    for (const [,line] of xml.matchAll(/<a:t>(.*?)<\/a:t>/g)) {
      if (!line.startsWith('KEY POINTS') && line!=='出行' && !/^[0-9 /]+$/.test(line)) text.push(line);
    }
  }
  assert.equal(text.join(''),body);
});


import {argumentsFor,resolveContent} from '../../bundle/src/deck/store.js';

test('first page selects the visual style and subsequent edits preserve it',()=>{
  const op = {method:'add_slide',layout:'auto',slideId:'one'};
  const art = new Set();
  for (const style of ['classic','forest','signal','editorial']) {
    const row = {style,title:'年度回顾',layout:'cover',blocks:['第一季度']};
    const content = resolveContent(op,row);
    const {slide} = argumentsFor({slides:[]},content.op,content.blocks,'first');
    assert.equal(slide.style,style);
    const deck = {slides:[slide]};
    const next = argumentsFor(deck,{...content.op,method:'update_slide',style:'classic'},['第二季度'],'second');
    assert.equal(next.slide.style,style);
    const items = shapes(paginate(deck).slides[0],0,1);
    art.add(JSON.stringify(items.map(({x,y,w,h})=>[x,y,w,h])));
    for (const {x,y,w,h} of items) assert.ok(x>=0 && y>=0 && x+w<=960 && y+h<=540);
  }
  assert.equal(art.size,4);
  assert.equal(argumentsFor({slides:[]},{...op,title:'城市骑行',style:'unknown'},[],'fallback').slide.style,'forest');
});
