import {layouts} from '../deck/store.js';

export function renderPlan(list, {steps, done, phase}) {
  list.replaceChildren(...steps.map((s,i) => {
    const item = document.createElement('li');
    const tag = document.createElement('small');
    const title = document.createElement('strong');
    const goal = document.createElement('p');
    const label = s.method === 'add_slide' ? (s.page ? '第 '+s.page+' 页后新增' : '新增') :
      (s.method === 'delete_slide' ? '删除' : '修改') + '第 '+s.page+' 页';
    item.classList.toggle('done',i < done);
    tag.textContent = (i < done ? '✓ ' : (i+1)+' · ') + label + ' / ' + layouts[s.layout];
    title.textContent = s.title;
    goal.textContent = s.goal;
    item.append(tag,title,goal);
    return item;
  }));
  if (phase === 'writing') list.children[done]?.scrollIntoView({block:'nearest'});
}
