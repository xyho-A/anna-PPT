export const layouts = {cover:'封面', points:'要点', compare:'对比', closing:'结论'};
const methods = {add:'add_slide', update:'update_slide', delete:'delete_slide'};

export function compile(deck, steps) {
  if (!Array.isArray(steps) || !steps.length || steps.length > 20) throw Error('计划需包含 1–20 步');
  const original = [null, ...deck.slides.map(s => s.slideId)];
  const touched = new Set(), tails = new Map();
  let size = deck.slides.length;
  return steps.map(({action, page, title, layout, goal}) => {
    const target = original[page];
    if (!Object.hasOwn(methods, action) || !Number.isInteger(page) || target === undefined ||
        typeof goal !== 'string' || !goal.trim() || goal.length > 72) throw Error('计划步骤或页码无效');
    if (action !== 'delete' && (!Object.hasOwn(layouts, layout) || typeof title !== 'string' ||
        !title.trim() || title.length > 26 || /[\r\n]/.test(title))) throw Error('请使用 26 字以内的标题和支持的布局');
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
        if (steps.some(s => s.action === 'add' && s.page === page)) throw Error('不能以待删除页为插入位置');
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
