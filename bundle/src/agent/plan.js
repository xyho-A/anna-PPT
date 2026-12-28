import {compile} from '../deck/store.js';

// Store the editable message separately from the operations with generated IDs.
export function planMessage(steps) {
  const original = steps.map(({method,page,title,layout,goal}) => ({
    action:method.replace('_slide',''),page,title,layout,goal
  }));
  return {id:crypto.randomUUID(), planRevision:0, original, draft:original, edits:[]};
}

export function revise(plan, change) {
  const {type,index,field,value} = change;
  let draft = plan.draft.slice();
  const current = draft[index];
  if (type === 'restore') draft = plan.original;
  else if (type === 'append') {
    if (draft.length >= 20) return plan;
    draft.push({action:'add',page:value,title:'',layout:'points',goal:''});
  } else if (!current) return plan;
  else if (type === 'remove') draft.splice(index,1);
  else if (type === 'move') {
    if (Math.abs(value) !== 1 || !draft[index+value]) return plan;
    draft.splice(index,1);
    draft.splice(index+value,0,current);
  } else if (type === 'field' && ['title','layout','goal','action','page'].includes(field)) {
    if (current[field] === value) return plan;
    const next = {...current,[field]:value};
    if (field === 'action' && value !== 'add' && !next.page) next.page = 1;
    draft[index] = next;
  } else return plan;

  // Coalesce consecutive keystrokes in one field into a single edit record.
  const edits = plan.edits.slice();
  const last = edits.at(-1);
  if (type === 'field' && last?.type === type && last.index === index && last.field === field) edits.pop();
  const planRevision = plan.planRevision+1;
  edits.push({...change,planRevision});
  return {...plan, planRevision, draft, edits};
}

export function validateDraft(deck, plan) {
  try {
    const rows = plan.draft.map(s => s.action === 'delete'
      ? {...s,goal:'删除原稿第 '+s.page+' 页'} : {...s,title:s.title.trim()});
    return {steps:compile(deck,rows),error:null};
  } catch (error) {
    return {steps:[],error:error.message};
  }
}
