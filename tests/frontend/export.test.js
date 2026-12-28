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
