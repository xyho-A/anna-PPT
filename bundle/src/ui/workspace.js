import {Studio, idle, running} from '../agent/run.js';
import {historyPanel, renderMessages} from './history.js';
import {replayPanel} from './replay.js';
import {pageEditor} from './editor.js';
import {paginate} from '../deck/layout.js';
import {renderSlide} from '../deck/render.js';
import {download} from '../deck/export.js';
import {renderPlan} from './plan.js';
import {progress} from './progress.js';

export async function workspace(host) {
  const $ = s => document.querySelector(s);
  const input = $('form textarea'), mode = $('#execution'), rail = $('#rail');
  const studio = new Studio(host, render);
  const downloads = new Map();
  function updateBackup(deck) {
    $('#backup').hidden = !host.temporary || !deck.slides.length || downloads.get(deck.deckId) === deck.revision;
  }
  let selected = 0, lastDeck, exporting = false;
  const changeTab = view => {
    $('main').dataset.view = view;
    for (const tab of document.querySelectorAll('[data-tab]')) tab.classList.toggle('current',tab.dataset.tab === view);
  };
  function showError(message) {
    $('#notice').hidden = !message;
    $('#notice').textContent = message || '';
    if (message) changeTab('assistant');
  }
  async function perform(action) {
    try { await action(); }
    catch (error) {
      studio.set({phase:'failed',failedAt:studio.state.phase,error:error.message});
      input.value = studio.state.input || '';
      input.oninput();
    }
  }
  function select(i) {
    const deck = paginate(studio.state.deck), count = deck.slides.length;
    selected = Math.max(0, Math.min(count-1, i));
    $('#empty').hidden = count > 0;
    $('#slide').replaceChildren();
    if (count) renderSlide($('#slide'),deck,selected);
    const page = deck.slides[selected];
    const grouped = count !== studio.state.deck.slides.length;
    const label = grouped ? '第 '+(selected+1)+' 页 · 主题 '+(page.source+1)+' ('+page.part+'/'+page.parts+')' : '第 '+(selected+1)+' 页';
    $('#position').textContent = count ? label : '空白画布';
    $('#position').title = grouped ? '编辑和删除作用于该主题的全部续页' : '';
    $('#counter').textContent = (count ? selected+1 : 0)+' / '+count;
    $('#prev').disabled = !selected;
    $('#next').disabled = selected+1 >= count;
    Array.from(rail.children).forEach((b,j) => b.classList.toggle('selected',!!count && j === selected));
    rail.children[selected]?.scrollIntoView({block:'nearest'});
  }
  let typing = false;
  function edit(change) {
    typing = change.type === 'text';
    try { studio.edit(change); } finally { typing = false; }
    const cards = $('#plan').children;
    if (change.type === 'append') cards[cards.length-1]?.querySelector('textarea')?.focus();
    if (change.type === 'move') cards[change.index+change.value]?.scrollIntoView({block:'nearest'});
    if (change.type === 'restore') $('#feed').scrollTop = 0;
  }
  $('#append').onclick = () => edit({type:'append',value:studio.state.deck.slides.length});
  $('#restore').onclick = () => edit({type:'restore'});
  $('#pause').onclick = () => studio.pauseForReview();
  historyPanel(studio,()=>{
    input.value = '';
    input.oninput();
    changeTab('canvas');
  });
  replayPanel(studio,()=>{ changeTab('canvas'); select(0); });
  pageEditor(studio,()=>paginate(studio.state.deck).slides[selected]?.source ?? 0);
  $('#stop').onclick = () => perform(()=>studio.stop());
  $('#resume').onclick = () => perform(()=>studio.next());
  function renderTasks({pending,phase}) {
    const stoppable = running(phase) || phase === 'unsaved';
    $('#tasks').hidden = !pending.length && !stoppable;
    $('#stop').hidden = !stoppable;
    $('#resume').hidden = !pending.length || !idle(phase);
    $('#queue').replaceChildren(...pending.map(({id,input,direct},i)=>{
      const row = document.createElement('div');
      const label = document.createElement('span');
      label.textContent = (i+1)+' · '+(direct ? '直接' : '确认')+' · '+input;
      label.title = input;
      const remove = document.createElement('button');
      remove.textContent = '×';
      remove.setAttribute('aria-label','移除排队任务 '+(i+1));
      remove.onclick = ()=>studio.remove(id);
      row.append(label,remove);
      return row;
    }));
  }
  function render(state) {
    const {deck, phase, active, steps, done} = state;
    const busy = !idle(phase);
    const pending = state.pending.length > 0;
    const queuing = running(phase) || (pending && !busy);
    $('#versions').disabled = $('#new').disabled = $('#history').disabled = busy || pending;
    $('#example').hidden = busy;
    $('#example').disabled = busy;
    $('#page-tools').hidden = busy && !deck.slides.length;
    $('#empty h1').textContent = phase === 'review' ? '确认规划后开始制作' : busy ? '正在准备演示文稿' : '从一个想法开始';
    $('#empty p').hidden = busy;
    $('#edit-page').hidden = $('#delete-page').hidden = !deck.slides.length;
    updateBackup(deck);
    $('footer').hidden = !deck.slides.length;
    $('#edit-page').disabled = $('#delete-page').disabled = busy || !deck.slides.length;
    $('#add-page').disabled = busy || deck.slides.length >= 20;
    $('#page-tools').title = busy ? '请先停止或取消当前任务，再手动编辑' : '';
    input.disabled = mode.disabled = busy && !queuing;
    $('#send').textContent = queuing ? '追加任务 ↑' : deck.slides.length ? '提交修改 ↑' : '生成大纲 ↑';
    input.placeholder = queuing ? '追加指令，当前任务完成后按顺序处理…' : deck.slides.length ? '例如：把第 2 页改为对比页…' : '输入主题或粘贴材料…';
    renderTasks(state);
    $('#turns').hidden = !state.messages.length;
    $('#turns summary').textContent = '会话记录 · '+state.messages.length;
    renderMessages($('#records'),state.messages);
    input.oninput();
    $('#intro').hidden = !!steps.length || busy || !!deck.slides.length;
    $('#message').hidden = !state.input;
    $('#message').textContent = state.input || '';
    $('#progress').textContent = progress(state);
    if (phase === 'stopped') $('#feed').scrollTop = 0;
    if (phase === 'stopped' && !host.offline) {
      $('#progress').textContent += '。已停止本地写入，远端状态未知。';
    }
    const review = phase === 'review';
    $('#review').hidden = $('#edit-tools').hidden = !review;
    $('#pause').hidden = phase !== 'approved';
    $('form').hidden = review;
    $('#save-status').textContent = phase === 'unsaved' ? '未保存，请重试' :
      phase === 'saving' ? '保存中…' :
      review ? '规划尚未保存' :
      queuing || phase === 'stopping' ? '任务进行中，关闭会中断' :
      !deck.slides.length ? '' :
      host.offline ? '已保存到此浏览器' :
      host.temporary ? '调试环境 · 建议导出备份' : '已保存到 Anna';
    if (review) {
      $('#restore').hidden = !state.plan.planRevision;
      $('#append').disabled = state.plan.draft.length >= 20;
      $('#confirm').disabled = !!state.error || !steps.length;
      $('#confirm').onclick = () => perform(() => studio.execute(state.plan));
    }
    $('#retry').hidden = phase !== 'unsaved';
    $('#continue-writing').hidden = !studio.canContinue();
    $('#continue-writing').textContent = done ? '继续生成剩余 '+(steps.length-done)+' 步' : '沿用大纲重新生成';
    $('#export').disabled = exporting || !deck.slides.length;
    showError(state.error);
    if (!typing) renderPlan($('#plan'), state, edit);
    if (deck !== lastDeck) {
      $('#name').textContent = deck.slides[0]?.title || '未命名演示文稿';
      const pages = paginate(deck);
      $('#total').textContent = pages.slides.length;
      rail.replaceChildren(...pages.slides.map((slide, i) => {
        const button = document.createElement('button');
        const num = document.createElement('small'), thumb = document.createElement('div');
        num.textContent = String(i+1).padStart(2,'0')+(slide.part>1 ? ' · 续页' : '');
        thumb.className = 'slide';
        renderSlide(thumb,pages,i);
        button.append(num,thumb);
        button.onclick = () => select(i);
        return button;
      }));
      if (!deck.slides.length) {
        const empty = document.createElement('div');
        empty.className = 'placeholder';
        empty.textContent = '暂无页面';
        rail.append(empty);
      }
      const index = pages.slides.findIndex(s => s.slideId === active);
      select(index >= 0 ? index : selected);
      lastDeck = deck;
    }
    if (phase === 'complete' && !pending) { changeTab('canvas'); $('#feed').scrollTop = 0; }
    if (phase === 'planning' || (phase === 'ready' && pending)) { changeTab('assistant'); $('#feed').scrollTop = 0; }
    if (phase === 'ready' && done === 0) $('#feed').scrollTop = 0;
  }
  function configureExamples() {
    $('#mode').textContent = host.offline ? '本地预览' : 'Anna AI';
    const examples = host.offline
      ? ['制作 5 页城市骑行计划','制作 3 页城市骑行计划','制作 1 页城市骑行封面']
      : ['为团队制作 5 页城市骑行计划','制作 6 页季度项目进展汇报','用 4 页介绍新产品的核心价值'];
    examples.forEach((title,i) => {
      const btn = document.createElement('button');
      const icon = document.createElement('b'), arrow = document.createElement('span');
      icon.textContent = ['◎','▥','◈'][i];
      arrow.textContent = '↗';
      btn.append(icon, title, arrow);
      btn.onclick = () => {
        input.value = title;
        input.oninput();
        input.focus();
      };
      $('#samples').append(btn);
    });
    $('#example').onclick = () => { changeTab('assistant'); input.focus(); };
  }
  input.disabled = mode.disabled = true;
  for (const tab of document.querySelectorAll('[data-tab]')) tab.onclick = () => changeTab(tab.dataset.tab);
  changeTab('canvas');
  $('#prev').onclick = () => select(selected-1);
  $('#next').onclick = () => select(selected+1);
  input.oninput = () => { $('#send').disabled = input.disabled || !input.value.trim(); };
  input.onkeydown = e => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) $('form').requestSubmit();
  };
  $('form').onsubmit = e => {
    e.preventDefault();
    if ($('#send').disabled) return;
    const prompt = input.value.trim();
    input.value = '';
    perform(() => studio.submit(prompt, mode.querySelector(':checked').value === 'direct'));
  };
  $('#cancel').onclick = () => { input.value = studio.state.input; studio.cancel(); input.focus(); };
  $('#retry').onclick = () => studio.retry?.();
  $('#continue-writing').onclick = () => {
    if (input.value===studio.state.input) input.value = '';
    perform(()=>studio.continueWriting());
  };
  $('#new').onclick = async () => {
    studio.set({phase:'loading'});
    input.value = '';
    await perform(() => studio.create());
    changeTab('canvas');
  };
  $('#export').onclick = async () => {
    exporting = true;
    $('#export').disabled = true;
    const deck = studio.state.deck;
    try {
      await download(deck);
      downloads.set(deck.deckId,deck.revision);
      updateBackup(studio.state.deck);
    }
    catch (e) { showError('导出失败：'+e.message); }
    finally { exporting = false; $('#export').disabled = !studio.state.deck.slides.length; }
  };
  await studio.init();
  configureExamples();
}
