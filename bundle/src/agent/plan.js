import {compile} from '../deck/store.js';

// Keep targets fixed while the user edits the narrative.
export function planMessage(steps,question='') {
  const original = steps.map(({method,page,title,goal}) => ({
    action:method.replace('_slide',''),page,title,
    text:title && !goal.startsWith(title) ? title+'\n'+goal : goal
  }));
  return {id:crypto.randomUUID(),planRevision:0,original,draft:original,edits:[],
    direction:'',question:typeof question==='string' ? question.trim().slice(0,120) : ''};
}

export function revise(plan,change) {
  const {type,index,value} = change;
  let draft = plan.draft.slice();
  const current = draft[index];
  if (type==='direction') {
    if (typeof value!=='string' || value===plan.direction) return plan;
    return {...plan,direction:value,planRevision:plan.planRevision+1};
  }
  if (type === 'restore') draft = plan.original;
  else if (type === 'append') {
    if (draft.length >= 20) return plan;
    const deleted = new Set(draft.filter(s=>s.action==='delete').map(s=>s.page));
    let page = value;
    while (page>0 && deleted.has(page)) page--;
    draft.push({action:'add',page,text:''});
  } else if (!current) return plan;
  else if (type === 'remove') draft.splice(index,1);
  else if (type === 'move') {
    if (Math.abs(value)!==1 || !draft[index+value]) return plan;
    draft.splice(index,1);
    draft.splice(index+value,0,current);
  } else if (type === 'text' && current.action !== 'delete' && typeof value === 'string') {
    if (current.text===value) return plan;
    draft[index] = {...current,text:value};
  } else return plan;

  const edits = plan.edits.slice();
  const last = edits.at(-1);
  if (type==='text' && last?.type===type && last.index===index) edits.pop();
  const planRevision = plan.planRevision+1;
  edits.push({...change,planRevision});
  return {...plan,planRevision,draft,edits,direction:type==='restore' ? '' : plan.direction};
}

export function revisedOutline(plan,steps,question) {
  const revised = planMessage(steps,question);
  const planRevision = plan.planRevision+1;
  const change = {type:'replan',planRevision,direction:plan.direction,draft:revised.draft};
  return {...plan,planRevision,draft:revised.draft,question:revised.question,edits:[...plan.edits,change]};
}

export function validateDraft(deck,plan) {
  try {
    const rows = plan.draft.map(({action,page,text})=>({action,page,brief:text}));
    return {steps:compile(deck,rows),error:null};
  } catch (error) {
    return {steps:[],error:error.message};
  }
}
