import {renderSlide} from '../deck/render.js';
import {download} from '../deck/export.js';

export function historyPanel(studio,onOpen) {
  const $ = s => document.querySelector(s);
  const dialog = $('#library'), search = $('#search'), files = $('#files');
  let working = false, selected = null, quotaRequest = 0;
  function confirm(item) {
    selected = item;
    $('#delete-session').hidden = !item;
    search.hidden = files.hidden = !!item;
    $('#retry-cleanup').hidden = !!item || !studio.repo.pendingCleanup();
    $('#library-error').textContent = '';
    if (item) {
      $('#delete-question').textContent = '删除「'+item.title+'」（'+item.count+' 页）？';
      $('#keep-session').focus();
    }
  }
  $('#keep-session').onclick = ()=>{ if (!working) confirm(null); };
  async function clean(item) {
    if (working) return;
    working = true;
    const status = $('#library-error');
    const controls = [$('#keep-session'),$('#confirm-delete-session'),$('#retry-cleanup'),$('#close-library')];
    for (const button of controls) button.disabled = true;
    let committed = false;
    try {
      if (item) {
        status.textContent = '正在删除会话…';
        const active = item.id===studio.state.deck.deckId;
        await studio.deleteSession(item.id);
        committed = true;
        if (active) onOpen();
        confirm(null);
        list();
      }
      status.textContent = '正在清理存储…';
      await studio.repo.cleanup();
      status.textContent = studio.repo.pendingCleanup() ? '部分记录尚未清理，请重试。' : '';
    } catch (error) {
      status.textContent = (committed ? '会话已移除，清理未完成。' : '')+error.message;
    } finally {
      working = false;
      for (const button of controls) button.disabled = false;
      $('#retry-cleanup').hidden = !!selected || !studio.repo.pendingCleanup();
      showStorage();
    }
  }
  $('#confirm-delete-session').onclick = ()=>{ if (selected) clean(selected); };
  $('#retry-cleanup').onclick = ()=>clean(null);
  dialog.oncancel = e => { if (working) e.preventDefault(); };
  $('#close-library').onclick = () => { if (!working) dialog.close(); };
  async function access(item,exporting) {
    if (working) return;
    working = true;
    $('#library-error').textContent = '';
    try {
      if (exporting) await download((await studio.repo.get(item.id)).deck);
      else {
        if (item.id !== studio.state.deck.deckId) {
          await studio.open(item.id);
          onOpen();
        }
        dialog.close();
      }
    } catch (e) { $('#library-error').textContent = e.message; }
    finally { working = false; }
  }
  function list() {
    const needle = search.value.trim().toLowerCase();
    const records = studio.repo.list().filter(item=>
      (item.title+' '+item.prompt).toLowerCase().includes(needle));
    files.replaceChildren();
    if (!records.length) files.textContent = '没有匹配的文稿';
    for (const item of records) {
      const row = document.createElement('div');
      row.className = 'file-row';
      const open = document.createElement('button');
      const thumb = document.createElement('div');
      thumb.className = 'slide';
      if (item.cover) renderSlide(thumb,{slides:[item.cover]},0);
      const info = document.createElement('span');
      const title = document.createElement('strong');
      title.textContent = item.title+'.pptx';
      const meta = document.createElement('small');
      meta.textContent = (item.id === studio.state.deck.deckId ? '当前 · ' : '')+
        item.count+' 页 · '+new Date(item.updatedAt).toLocaleString('zh-CN',{dateStyle:'short',timeStyle:'short'});
      const prompt = document.createElement('small');
      prompt.textContent = item.prompt;
      info.append(title,meta,prompt);
      open.append(thumb,info);
      open.onclick = () => access(item,false);
      const save = document.createElement('button');
      save.textContent = '导出';
      save.disabled = !item.count;
      save.onclick = () => access(item,true);
      const remove = document.createElement('button');
      remove.className = 'remove-session';
      remove.textContent = '删除';
      remove.setAttribute('aria-label','删除会话「'+item.title+'」');
      remove.onclick = ()=>{ if (!working) confirm(item); };
      row.append(open,save,remove);
      files.append(row);
    }
  }
  search.oninput = list;
  async function showStorage() {
    const request = ++quotaRequest;
    const info = $('#storage-info');
    const {offline,temporary,storage} = studio.host;
    info.textContent = offline ? '保存在此浏览器' : temporary ? '调试环境 · 建议导出备份' : 'Anna · 当前账号的应用私有空间';
    if (offline || temporary || !storage?.quota) return;
    try {
      const {used_bytes,quota_bytes} = await storage.quota({});
      if (request!==quotaRequest || !Number.isFinite(used_bytes)) return;
      const mb = bytes => (bytes/1048576).toLocaleString('zh-CN',{maximumFractionDigits:2})+' MB';
      info.textContent = 'Anna 账号总用量 '+mb(used_bytes)+(quota_bytes>0 ? ' / '+mb(quota_bytes) : '');
    } catch { /* Quota is optional and must not block access to a document. */ }
  }
  $('#history').onclick = () => {
    confirm(null);
    showStorage();
    search.value = '';
    $('#library-error').textContent = '';
    list();
    dialog.showModal();
    search.focus();
  };
}

export function renderMessages(el,messages) {
  el.replaceChildren();
  for (const {input,direction,result} of messages) {
    const turn = document.createElement('article');
    if (input) {
      const prompt = document.createElement('strong');
      prompt.textContent = input;
      turn.append(prompt);
    }
    if (direction) {
      const note = document.createElement('p');
      note.textContent = '整稿要求 · '+direction;
      turn.append(note);
    }
    const reply = document.createElement('p');
    reply.textContent = result;
    turn.append(reply);
    el.append(turn);
  }
}
