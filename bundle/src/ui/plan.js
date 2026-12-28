import {paginate} from '../deck/layout.js';

function node(tag, text, cls) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (cls) el.className = cls;
  return el;
}

function button(text, label, click) {
  const btn = node('button',text);
  btn.title = label;
  btn.setAttribute('aria-label',label);
  btn.onclick = click;
  return btn;
}

function target(row,pages) {
  if (!pages.length) return '';
  if (!row.page) return '在开头新增';
  const first = pages.findIndex(p=>p.source===row.page-1);
  const count = pages[first].parts;
  const range = '第 '+(first+1)+(count>1 ? '–'+(first+count) : '')+' 页';
  if (row.action === 'add') return range+'后新增';
  return (row.action === 'delete' ? '删除' : '修改')+range;
}

function editor(row,index,draft,pages,edit) {
  const item = node('li',null,'step-editor');
  const label = '第 '+(index+1)+' 项';
  const head = node('div',null,'step-head');
  head.append(node('b',String(index+1).padStart(2,'0')));
  if (pages.length) head.append(node('small',target(row,pages)));
  if (index>0) head.append(button('↑','上移'+label,()=>edit({type:'move',index,value:-1})));
  if (index<draft.length-1) head.append(button('↓','下移'+label,()=>edit({type:'move',index,value:1})));
  head.append(button('×','移除'+label,()=>edit({type:'remove',index})));
  item.append(head);
  if (row.action === 'delete') {
    item.append(node('p','确认后删除「'+row.title+'」','delete-target'));
    return item;
  }
  const text = node('textarea');
  text.setAttribute('aria-label',label+'规划');
  text.placeholder = '这一页想讲什么？';
  text.rows = 1;
  text.value = row.text;
  function resize() {
    text.style.height = 'auto';
    text.style.height = Math.min(250,text.scrollHeight+3)+'px';
  }
  requestAnimationFrame(resize);
  text.oninput = () => { resize(); edit({type:'text',index,value:text.value}); };
  item.append(text);
  return item;
}

export function renderPlan(list,state,edit) {
  const {steps,done,phase,plan} = state;
  if (phase === 'review') {
    const {draft} = plan;
    const pages = paginate(state.deck).slides;
    list.replaceChildren(...draft.map((row,i)=>editor(row,i,draft,pages,edit)));
    return;
  }
  list.replaceChildren(...steps.map((step,i)=>{
    const item = node('li');
    const action = {add_slide:'新增',update_slide:'修改',delete_slide:'删除'}[step.method];
    item.classList.toggle('done',i<done);
    item.append(node('small',(i<done ? '✓ ' : (i+1)+' · ')+action));
    if (i<done || step.method === 'delete_slide') item.append(node('strong',step.title));
    else item.append(node('p',step.goal.startsWith(step.title) ? step.goal : step.title+' · '+step.goal));
    return item;
  }));
  if (phase === 'writing') list.children[done]?.scrollIntoView({block:'nearest'});
}
