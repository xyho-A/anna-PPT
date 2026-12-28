import {VERSION_LIMIT} from '../data/repository.js';
import {paginate} from '../deck/layout.js';
import {renderSlide} from '../deck/render.js';
import {download} from '../deck/export.js';

export function replayPanel(studio,onRestore) {
  const $ = id=>document.getElementById(id);
  const dialog = $('replay'), timeline = $('timeline'), preview = $('version-preview');
  const scrub = $('scrub'), error = $('replay-error'), confirm = $('recover-confirm');
  let entries, original, snapshot, pages, index, page, timer;
  let request = 0, playing = false, saving = false;
  function pause() {
    playing = false;
    clearTimeout(timer);
    $('play').textContent = '自动回放';
  }
  function showPage(i) {
    const count = pages.slides.length;
    page = Math.max(0,Math.min(i,count-1));
    preview.replaceChildren();
    if (count) renderSlide(preview,pages,page);
    else preview.textContent = '空白文稿';
    $('version-page').textContent = (count ? page+1 : 0)+' / '+count;
    $('older-page').disabled = page === 0;
    $('newer-page').disabled = page >= count-1;
  }
  async function select(i,auto=false) {
    if (saving || !entries[i]) return;
    if (!auto) pause();
    const token = ++request;
    index = i;
    snapshot = null;
    const entry = entries[i];
    confirm.hidden = true;
    error.textContent = '';
    $('version-label').textContent = 'V'+entry.revision+' · '+entry.source;
    $('version-page').textContent = '';
    preview.textContent = '读取中…';
    $('recover').disabled = $('version-export').disabled = true;
    $('older-page').disabled = $('newer-page').disabled = true;
    $('older').disabled = i===0;
    $('newer').disabled = i===entries.length-1;
    scrub.value = i;
    for (const button of timeline.children) {
      const active = Number(button.dataset.index) === i;
      button.setAttribute('aria-pressed',String(active));
      if (active) button.scrollIntoView({block:'nearest',inline:'nearest'});
    }
    try {
      const result = await studio.repo.snapshot(entry.revision);
      if (token !== request || !dialog.open) return;
      snapshot = result;
      pages = paginate(snapshot);
      showPage(pages.slides.findIndex(s=>s.slideId === entry.focus));
      $('recover').disabled = snapshot.revision === original.revision;
      $('version-export').disabled = !snapshot.slides.length;
      if (playing && index < entries.length-1) timer = setTimeout(()=>select(index+1,true),1800);
      else pause();
    } catch (e) {
      if (token !== request) return;
      pause();
      preview.textContent = '无法预览';
      error.textContent = e.message;
    }
  }
  $('versions').onclick = ()=>{
    original = studio.state.deck;
    entries = studio.repo.versions();
    $('retention').textContent = '只读预览 · 保留最近 '+VERSION_LIMIT+' 版';
    scrub.max = entries.length-1;
    scrub.disabled = $('play').disabled = entries.length<2;
    const buttons = entries.map((entry,i)=>{
      const button = document.createElement('button');
      button.dataset.index = i;
      const title = document.createElement('strong');
      title.textContent = 'V'+entry.revision+(i===entries.length-1 ? ' · 当前' : '')+(entry.stopped ? ' · 已停止' : '');
      const source = document.createElement('span');
      source.textContent = entry.source;
      const meta = document.createElement('small');
      meta.textContent = entry.count+' 页 · '+new Date(entry.createdAt).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'});
      button.append(title,source,meta);
      button.onclick = ()=>select(i);
      return button;
    });
    timeline.replaceChildren(...buttons.reverse());
    dialog.showModal();
    select(entries.length-1);
  };
  dialog.oncancel = e=>{ if (saving) e.preventDefault(); };
  dialog.onclose = ()=>{ request++; pause(); };
  $('close-replay').onclick = ()=>{ if (!saving) dialog.close(); };
  $('older-page').onclick = ()=>{ pause(); showPage(page-1); };
  $('newer-page').onclick = ()=>{ pause(); showPage(page+1); };
  $('older').onclick = ()=>select(index-1);
  $('newer').onclick = ()=>select(index+1);
  scrub.oninput = ()=>select(Number(scrub.value));
  $('play').onclick = ()=>{
    if (playing) return pause();
    playing = true;
    $('play').textContent = '暂停';
    select(index===entries.length-1 ? 0 : index,true);
  };
  $('version-export').onclick = async()=>{
    pause();
    try { await download(snapshot); }
    catch (e) { error.textContent = '导出失败：'+e.message; }
  };
  $('recover').onclick = ()=>{
    pause();
    $('recover-note').textContent = '将 V'+snapshot.revision+' 恢复为 V'+(original.revision+1)+
      '，当前 V'+original.revision+' 仍可回看。'+(entries.length>=VERSION_LIMIT ? '最早的 V'+entries[0].revision+' 将过期。' : '');
    confirm.hidden = false;
    $('apply-version').focus();
  };
  $('back-replay').onclick = ()=>{ confirm.hidden = true; };
  $('apply-version').onclick = async()=>{
    if (saving || confirm.hidden || !snapshot) return;
    saving = true;
    dialog.inert = true;
    error.textContent = '';
    try {
      await studio.restoreVersion(snapshot.revision,original);
      dialog.close();
      onRestore();
    } catch (e) { error.textContent = '恢复失败：'+e.message; }
    finally { saving = false; dialog.inert = false; }
  };
}
