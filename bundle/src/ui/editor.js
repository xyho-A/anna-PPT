import {paginate} from '../deck/layout.js';
import {layouts} from '../deck/store.js';
import {idle} from '../agent/run.js';



export function pageEditor(studio,index) {
  const $ = s=>document.querySelector(s);
  const dialog = $('#editor'), title = $('#page-title'), body = $('#page-body');
  const layout = $('#page-layout'), save = $('#save-page'), error = $('#edit-error');
  for (const [key,label] of Object.entries(layouts)) layout.add(new Option(label,key));
  let saving = false;
  dialog.oncancel = e=>{ if (saving) e.preventDefault(); };
  $('#close-editor').onclick = $('#discard').onclick = ()=>{ if (!saving) dialog.close(); };
  function describe() {
    $('#capacity').textContent = (layout.value === 'compare' ? '建议每行写一个对比项。' : '')+'内容较长时自动换行、缩放或生成续页。';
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
    const parts = paginate(deck).slides.filter(s=>s.source===i).length;
    if (paginate(deck).slides.length !== deck.slides.length && parts === 1) {
      const displayed = paginate(deck).slides.findIndex(s=>s.source===i)+1;
      $('#editor-title').textContent = deleting ? '删除第 '+displayed+' 页' : edit ? '编辑第 '+displayed+' 页' : '添加页面';
      if (action === 'add') $('#edit-description').textContent = '将插入第 '+displayed+' 页之后。';
    }
    if (parts > 1) {
      $('#editor-title').textContent = deleting ? '删除整个主题？' : edit ? '编辑整个主题' : '添加页面';
      $('#edit-description').textContent = action === 'add' ? '插入该主题全部续页之后。' :
        '「'+slide.title+'」共 '+parts+' 页，将一起'+(deleting ? '删除，无法撤销。' : '编辑并重新分页。');
    }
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
      if (!deleting && (!title.value.trim() || !blocks.length)) {
        error.textContent = '请填写标题和正文';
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
