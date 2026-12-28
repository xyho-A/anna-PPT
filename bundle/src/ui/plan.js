import {layouts} from '../deck/store.js';

function node(tag, text, cls) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (cls) el.className = cls;
  return el;
}

function button(text, label, click, disabled) {
  const btn = node('button',text);
  btn.title = label;
  btn.setAttribute('aria-label',label);
  btn.disabled = !!disabled;
  btn.onclick = click;
  return btn;
}

function choice(label, options, selected, change) {
  const el = node('select');
  el.setAttribute('aria-label',label);
  for (const [value,text] of options) el.add(new Option(text,value));
  el.value = String(selected);
  el.onchange = () => change(el.value);
  return el;
}

function editor(row, index, state, edit) {
  const item = node('li',null,'step-editor');
  const n = index+1;
  const label = '第 '+n+' 步';
  const count = state.plan.draft.length;
  const slides = state.deck.slides;
  const head = node('div',null,'step-head');
  const send = (field,value) => edit({type:'field',index,field,value});
  const move = value => edit({type:'move',index,value});
  head.append(node('b',String(n).padStart(2,'0')));
  if (slides.length) {
    head.append(choice('操作类型',[['add','新增'],['update','修改'],['delete','删除']],row.action,v=>send('action',v)));
    const positions = slides.map((_,i)=>[i+1,'第 '+(i+1)+' 页'+(row.action === 'add' ? '后' : '')]);
    if (row.action === 'add') positions.unshift([0,'最前面']);
    head.append(choice('原稿位置',positions,row.page,v=>send('page',Number(v))));
  } else head.append(node('small','新增页面'));
  head.append(button('↑','上移'+label,()=>move(-1),index===0),
    button('↓','下移'+label,()=>move(1),index===count-1),
    button('×','移除'+label,()=>edit({type:'remove',index})));
  item.append(head);
  if (row.action === 'delete') {
    item.append(node('p','确认后删除「'+slides[row.page-1].title+'」','delete-target'));
    return item;
  }
  const line = node('div',null,'step-title');
  const title = node('input');
  title.setAttribute('aria-label',label+'标题');
  title.placeholder = '页面标题';
  title.maxLength = 26;
  title.value = row.title;
  title.oninput = () => send('title',title.value);
  line.append(title,choice(label+'布局',Object.entries(layouts),row.layout,v=>send('layout',v)));
  const goal = node('textarea');
  goal.setAttribute('aria-label',label+'要点');
  goal.placeholder = '填写页面目的与要点';
  goal.maxLength = 240;
  goal.rows = 2;
  goal.value = row.goal;
  goal.oninput = () => send('goal',goal.value);
  item.append(line,goal);
  return item;
}

export function renderPlan(list, state, edit) {
  const {steps,done,phase,plan} = state;
  if (phase === 'review') {
    list.replaceChildren(...plan.draft.map((s,i)=>editor(s,i,state,edit)));
    return;
  }
  list.replaceChildren(...steps.map((s,i) => {
    const item = node('li');
    const label = s.method === 'add_slide' ? (s.page ? '第 '+s.page+' 页后新增' : '新增') :
      (s.method === 'delete_slide' ? '删除' : '修改') + '第 '+s.page+' 页';
    item.classList.toggle('done',i < done);
    item.append(node('small',(i < done ? '✓ ' : (i+1)+' · ') + label + ' / ' + layouts[s.layout]),
      node('strong',s.title),node('p',s.goal));
    return item;
  }));
  if (phase === 'writing') list.children[done]?.scrollIntoView({block:'nearest'});
}
