import {layouts} from '../deck/store.js';
import {idle} from '../agent/run.js';

const limits = {cover:[1,1,52],points:[2,4,46],compare:[2,2,56],closing:[1,2,46]};

export function pageEditor(studio,index) {
  const $ = s=>document.querySelector(s);
  const dialog = $('#editor'), title = $('#page-title'), body = $('#page-body');
  const layout = $('#page-layout'), save = $('#save-page'), error = $('#edit-error');
  for (const [key,label] of Object.entries(layouts)) layout.add(new Option(label,key));
  let saving = false;
  dialog.oncancel = e=>{ if (saving) e.preventDefault(); };
  $('#close-editor').onclick = $('#discard').onclick = ()=>{ if (!saving) dialog.close(); };
  function describe() {
    const [low,high,max] = limits[layout.value];
    $('#capacity').textContent = (low===high ? low : low+'–'+high)+' 条正文，每条最多 '+max+' 字';
  }
  layout.onchange = describe;
  async function open(action) {
    if (!idle(studio.state.phase)) return;
    const {deck} = studio.state;
    const i = index(), slide = deck.slides[i];
    const page = slide ? i+1 : 0;
    const edit = action === 'update', deleting = action === 'delete';
    $('#editor-title').textContent = deleting ? '删除第 '+page+' 页' : edit ? '编辑第 '+page+' 页' : '添加页面';
    $('#edit-description').textContent = deleting ? '确定删除「'+slide.title+'」？此操作无法撤销。' :
      edit ? '直接修改当前页，不调用 AI。' : page ? '将插入第 '+page+' 页之后。' : '创建第一页。';
    $('#page-fields').hidden = deleting;
    title.value = edit ? slide.title : '';
    layout.value = edit ? slide.layout : page ? 'points' : 'cover';
    body.value = edit ? slide.blocks.join('\n') : '';
    error.textContent = '';
    save.textContent = deleting ? '确认删除' : '保存页面';
    describe();
    dialog.showModal();
    if (!deleting) title.focus();
    save.onclick = async()=>{
      if (saving) return;
      const blocks = body.value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
      const [low,high,max] = limits[layout.value];
      if (!deleting && (!title.value.trim() || blocks.length<low || blocks.length>high ||
          blocks.some(s=>s.length>max))) {
        error.textContent = '请填写标题并检查正文条数与字数';
        return;
      }
      saving = save.disabled = true;
      try {
        await studio.manual(action,page,{title:title.value.trim(),layout:layout.value,blocks},deck.revision);
        dialog.close();
      } catch (e) { error.textContent = e.message; }
      finally { saving = save.disabled = false; }
    };
  }
  $('#edit-page').onclick = ()=>open('update');
  $('#add-page').onclick = ()=>open('add');
  $('#delete-page').onclick = ()=>open('delete');
  $('#slide').ondblclick = ()=>{ if (!$('#edit-page').disabled) open('update'); };
}
