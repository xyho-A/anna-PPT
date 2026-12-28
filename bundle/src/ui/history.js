import {renderSlide} from '../deck/render.js';
import {download} from '../deck/export.js';

export function historyPanel(studio,onOpen) {
  const $ = s => document.querySelector(s);
  const dialog = $('#library'), search = $('#search'), files = $('#files');
  let working = false;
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
      row.append(open,save);
      files.append(row);
    }
  }
  search.oninput = list;
  $('#history').onclick = () => {
    search.value = '';
    $('#library-error').textContent = '';
    list();
    dialog.showModal();
    search.focus();
  };
}

export function renderMessages(el,messages) {
  el.replaceChildren();
  for (const {input,result} of messages) {
    const turn = document.createElement('article');
    if (input) {
      const prompt = document.createElement('strong');
      prompt.textContent = input;
      turn.append(prompt);
    }
    const reply = document.createElement('p');
    reply.textContent = result;
    turn.append(reply);
    el.append(turn);
  }
}
