import {validDesign} from './design.js';

export const layouts = {cover:'封面', points:'要点', compare:'对比', closing:'结论'};
const methods = {add:'add_slide', update:'update_slide', delete:'delete_slide'};
const actions = new Map(Object.entries(methods).flatMap(([action, method]) =>
  [[action, action], [method, action]]));

function normalize(raw, index, empty) {
  const prefix = '大纲第 '+(index+1)+' 步：';
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error(prefix+'需要页面对象');
  const verb = raw.action ?? raw.method ?? (empty ? 'add' : '');
  const action = typeof verb === 'string' && actions.get(verb.trim().toLowerCase());
  if (!action) throw Error(prefix+'操作类型应为 add、update 或 delete');
  if (empty && action !== 'add') throw Error(prefix+'空文稿只能新增页面');
  // A first draft is ordered by the array. Page numbers are not insertion anchors.
  let page = empty ? 0 : raw.page;
  if (typeof page === 'string' && /^\d+$/.test(page.trim())) page = Number(page);
  let goal = raw.brief ?? raw.goal ?? raw.points;
  if (action === 'delete' && !goal) goal = '删除指定页面';
  if (Array.isArray(goal) && goal.every(p => typeof p === 'string')) goal = goal.join('；');
  if (typeof goal !== 'string' || !goal.trim()) throw Error(prefix+'请填写规划');
  goal = goal.trim();
  const title = raw.topic?.trim?.() || raw.title?.trim?.() || goal.split(/\r?\n/)[0];
  return {action,page,title,layout:Object.hasOwn(layouts,raw.layout) ? raw.layout : 'auto',goal};
}

export function compile(deck, steps) {
  if (!Array.isArray(steps) || !steps.length || steps.length > 20) throw Error('计划需包含 1–20 步');
  const original = [null, ...deck.slides.map(s => s.slideId)];
  const touched = new Set(), tails = new Map();
  let size = deck.slides.length;
  const normalized = steps.map((s,i) => normalize(s,i,!deck.slides.length));
  return normalized.map(({action, page, title, layout, goal},i) => {
    const prefix = '大纲第 '+(i+1)+' 步：';
    const min = action === 'add' ? 0 : 1;
    if (!Number.isInteger(page) || page < min || page > deck.slides.length)
      throw Error(prefix+'原稿页码应为 '+min+' 至 '+deck.slides.length+' 的整数');
    const target = original[page];
    const op = {method:methods[action], page, goal, title, layout, slideId:target};
    if (action === 'add') {
      op.afterId = tails.get(target) ?? target;
      op.slideId = crypto.randomUUID();
      tails.set(target, op.slideId);
      if (++size > 20) throw Error('文稿最多 20 个主题（续页不计入）');
    } else {
      if (!target || touched.has(target)) throw Error('目标页不存在或被重复修改');
      touched.add(target);
      if (action === 'delete') {
        op.title = deck.slides[page-1].title;
        op.layout = deck.slides[page-1].layout;
        if (normalized.some(s => s.action === 'add' && s.page === page)) throw Error(prefix+'不能以待删除页为插入位置');
        size--;
      }
    }
    return op;
  });
}

// Content can supply wording and an automatic layout, never a target or method.
export function resolveContent(op,row) {
  if (op.method === 'delete_slide') return {op,blocks:[]};
  if (!Array.isArray(row.blocks) || row.blocks.some(b=>typeof b !== 'string'))
    throw Error('未收到有效的正文段落');
  const blocks = row.blocks.flatMap(b=>b.split(/\r?\n/)).map(b=>b.trim()).filter(Boolean);
  if (!blocks.length) throw Error('页面正文为空');
  const title = typeof row.title === 'string' && row.title.trim()
    ? row.title.replace(/\s+/g,' ').trim() : op.title;
  const suggested = typeof row.layout === 'string' && Object.hasOwn(layouts,row.layout)
    ? row.layout : 'points';
  const design = validDesign(row.design,blocks.length)
    ? {bg:row.design.bg,art:row.design.art,boxes:row.design.boxes} : undefined;
  return {op:{...op,title,design,style:row.style,layout:op.layout === 'auto' ? suggested : op.layout},blocks};
}

function chooseStyle(style,title) {
  if (['classic','forest','signal','editorial'].includes(style)) return style;
  if (/骑行|户外|环保|自然|生态|旅行|运动|cycling|travel|nature/i.test(title)) return 'forest';
  if (/科技|智能|技术|数据|算法|软件|机器人|人工智能|\b(ai|tech|data)\b/i.test(title)) return 'signal';
  if (/文化|艺术|教育|课程|设计|阅读|历史|art|design|education/i.test(title)) return 'editorial';
  return 'classic';
}

export function argumentsFor(deck, approved, blocks, opId) {
  const {slideId, title, layout, method, afterId} = approved;
  const scope = {method,slideId,title,layout};
  if (method === 'add_slide') scope.afterId = afterId;
  const args = {deck, approved:scope, slideId, opId, expectedRevision:deck.revision};
  if (method === 'add_slide') args.afterId = afterId;
  if (method !== 'delete_slide') {
    const existing = deck.slides.find(s=>s.slideId===slideId);
    const style = approved.styleOverride ?? existing?.style ?? deck.slides[0]?.style ?? chooseStyle(approved.style,title);
    args.slide = {slideId,title,layout,blocks,style};
    if (validDesign(approved.design,blocks.length)) args.slide.design = approved.design;
  }
  return args;
}
