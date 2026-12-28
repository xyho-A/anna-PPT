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
  let goal = raw.goal ?? raw.points;
  if (Array.isArray(goal) && goal.every(p => typeof p === 'string')) goal = goal.join('；');
  if (typeof goal !== 'string' || !goal.trim()) throw Error(prefix+'缺少页面目的或要点（goal）');
  if (goal.trim().length > 240) throw Error(prefix+'页面要点超过 240 字，请精简');
  return {action,page,title:raw.title,layout:raw.layout,goal:goal.trim()};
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
    if (action !== 'delete') {
      if (typeof layout !== 'string' || !Object.hasOwn(layouts, layout)) throw Error(prefix+'布局应为 cover、points、compare 或 closing');
      if (typeof title !== 'string' || !title.trim() || title.length > 26 || /[\r\n]/.test(title))
        throw Error(prefix+'需要 26 字以内的单行标题');
    }
    const op = {method:methods[action], page, goal, title, layout, slideId:target};
    if (action === 'add') {
      op.afterId = tails.get(target) ?? target;
      op.slideId = crypto.randomUUID();
      tails.set(target, op.slideId);
      if (++size > 20) throw Error('文稿最多 20 页');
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

export function argumentsFor(deck, approved, blocks, opId) {
  const {slideId, title, layout, method, afterId} = approved;
  const args = {deck, approved, slideId, opId, expectedRevision:deck.revision};
  if (method === 'add_slide') args.afterId = afterId;
  if (method !== 'delete_slide') args.slide = {slideId,title,layout,blocks};
  return args;
}
