import {paginate} from './layout.js';
import {shapes} from './render.js';
import {readable} from './design.js';

const coverTarget = /封面|首页|标题页|第一张|第\s*1\s*页|第[一壹]页/;
const exclude = /(?:不要|不改|不动|保留|除去|跳过|排除|略过|除了?).{0,6}(?:封面|首页|第一页)|(?:封面|首页|第一页).{0,4}(?:不动|不变|不改|除外|保持原样)/;
const visual = /风格|配色|视觉|设计|背景|样式|剪影|图形|排版|色调|插画|美化/;
const matchBody = /(?:后续|正文|内页|其他页|其余页|后面|下几页)/;

// Correct an omitted target before review, never after the user edits the plan.
export function coverPlan(deck,rows,input) {
  if (!deck.slides.length || !Array.isArray(rows) || exclude.test(input) || !visual.test(input)) return rows;
  const explicit = coverTarget.test(input) && !/(参考|按照|仿照|模仿|沿用|匹配|以)封面|与封面一致|和封面一样/.test(input);
  const global = /全篇|整份|整稿|全稿|全部页面|所有页|每一页/.test(input);
  if (!explicit && !global) return rows;
  if (/(删除|移除|新建|新增|增加一页|添加一页).{0,5}封面/.test(input)) return rows;
  const update = {action:'update',page:1,brief:input};
  // In a cover-only request the body is a reference, not an editing target.
  const moreTargets = /第\s*[2-9二三四五六七八九十]|(?:修改|调整|更新|删除|重做|改写|新增|添加).{0,4}(?:后续|正文|内页)|增加一页|添加一页|新增一页|封面[和与及、](?:正文|内页|结尾|目录|封底)/;
  if (explicit && !global && !moreTargets.test(input) && /^(?:请|帮我|只|给|为|把|将|修改|调整|重新设计|优化|美化|一下|的|\s)*(?:封面|首页|标题页)/.test(input)) {
    if (!rows.length || rows.some(s=>Number(s?.page)!==1 || s.action!=='update')) return [update];
  }
  if (rows.some(s=>Number(s?.page)===1 && ['update','delete','update_slide','delete_slide'].includes(s.action ?? s.method))) return rows;
  return [update,...rows];
}

function reference(deck) {
  const body = deck.slides.slice(1).find(s=>!['cover','closing'].includes(s.layout)) ?? deck.slides[1] ?? deck.slides[0];
  if (!body) return {};
  const parts = shapes(paginate({slides:[body]}).slides[0],0,1);
  const bg = parts[0].color;
  const titles = parts.filter(p=>p.value && readable(p.color,bg)).sort((a,b)=>b.size-a.size);
  const ink = titles[0]?.color ?? (readable('FFFFFF',bg) ? 'FFFFFF' : '121826');
  const accent = parts.slice(1).find(p=>!p.value && p.color!==ink && readable(p.color,bg))?.color ??
    titles.find(p=>p.color!==ink)?.color ?? ink;
  return {style:body.style,bg,ink,accent};
}

// Zifeng Tower's stepped crown, the city wall and arched gate. Keep the
// 16-shape contract so the same geometry survives snapshots and PPTX export.
function skyline({bg,ink,accent},count) {
  const art = [];
  const rect = (x,y,w,h,color=ink)=>art.push(['rect',x,y,w,h,color]);
  const sun = accent===ink ? ink.match(/../g).map((v,i)=>
    Math.round((parseInt(v,16)+parseInt(bg.slice(i*2,i*2+2),16)*3)/4).toString(16).padStart(2,'0')).join('') : accent;
  art.push(['ellipse',625,125,245,245,sun]);
  rect(777,55,3,125);
  rect(762,109,21,294);
  rect(744,146,45,257);
  rect(735,195,62,208);
  rect(682,275,40,128);
  rect(819,237,39,166);
  rect(872,303,30,100);
  rect(588,354,372,135);
  for (let i=0;i<5;i++) rect(588+i*30,338,17,18);
  art.push(['ellipse',632,389,50,50,bg]);
  rect(632,414,50,75,bg);
  const h = Math.floor(168/count);
  return {bg,art,boxes:[[52,70,514,194,54,ink,1],
    ...Array.from({length:count},(_,i)=>[54,286+i*h,505,h,23,ink,0])]};
}

export function applyCover(deck,op,blocks,instruction) {
  const current = deck.slides[0];
  const editing = op.method==='update_slide' && current?.slideId===op.slideId;
  if (!editing && !(op.method==='add_slide' && !current)) return;
  if (exclude.test(instruction)) return;
  const cover = op.layout==='cover' || current?.layout==='cover' || coverTarget.test(instruction);
  if (!cover) return;
  const align = visual.test(instruction) && matchBody.test(instruction);
  if (editing && visual.test(instruction) && !align && ['classic','forest','signal','editorial'].includes(op.style))
    op.styleOverride = op.style;
  const landmark = /南京|金陵|紫峰/.test(instruction+op.title+(current?.title ?? '')) &&
    /剪影|天际线|地标图形/.test(instruction) && !/(去掉|不要|移除|删除|取消).{0,10}(剪影|天际线|地标)/.test(instruction);
  if (!landmark && !align) return;
  if (editing && landmark && !/文案|标题|文字|改写|内容|重写/.test(instruction)) {
    op.title = current.title;
    blocks.splice(0,blocks.length,...current.blocks);
  }
  const ref = reference(align ? deck : {slides:deck.slides.slice(0,1)});
  op.layout = 'cover';
  op.styleOverride = ref.style;
  if (landmark) {
    const colors = ref.bg ? ref : {bg:'FFF6E8',ink:'372922',accent:'AC351C'};
    op.design = skyline(colors,blocks.length);
    if (!paginate({slides:[{...op,blocks}]}).slides[0].composition)
      throw Error('封面文字过长，无法同时放下地标剪影。请精简封面后重试。');
  } else if (op.design && ref.bg) {
    const design = {...op.design,bg:ref.bg,boxes:op.design.boxes.map(([x,y,w,h,size,,bold])=>
      [x,y,w,h,size,ref.ink,bold])};
    if (paginate({slides:[{...op,blocks,design}]}).slides[0].composition) op.design = design;
  } else if (ref.bg && blocks.length<=6) {
    const h = Math.floor(168/blocks.length);
    op.design = {bg:ref.bg,art:[['rect',60,88,125,8,ref.accent]],
      boxes:[[60,106,840,160,54,ref.ink,1],
        ...blocks.map((_,i)=>[62,290+i*h,830,h,23,ref.ink,0])]};
  }
}
