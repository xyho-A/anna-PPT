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
