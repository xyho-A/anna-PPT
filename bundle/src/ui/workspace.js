import {Studio} from '../agent/run.js';
import {renderSlide} from '../deck/render.js';
import {download} from '../deck/export.js';
import {renderPlan} from './plan.js';
import {progress} from './progress.js';

export async function workspace(host) {
  const $ = s => document.querySelector(s);
  const input = $('textarea'), mode = $('select'), rail = $('#rail');
  const studio = new Studio(host, render);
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
      studio.set({phase:'failed',error:error.message});
      input.value = studio.state.input || '';
      input.oninput();
    }
  }
  function select(i) {
    const deck = studio.state.deck, count = deck.slides.length;
    selected = Math.max(0, Math.min(count-1, i));
    $('#empty').hidden = count > 0;
    $('#slide').replaceChildren();
    if (count) renderSlide($('#slide'),deck,selected);
    if (count && $('#slide').clientWidth && Array.from($('#slide').children).some(el =>
      el.scrollHeight > el.clientHeight+2 || el.scrollWidth > el.clientWidth+2)) {
      $('#position').textContent = '第 '+(selected+1)+' 页 · 内容溢出，请精简或拆页';
    } else $('#position').textContent = count ? '第 '+(selected+1)+' 页' : '空白画布';
    $('#counter').textContent = (count ? selected+1 : 0)+' / '+count;
    $('#prev').disabled = !selected;
    $('#next').disabled = selected+1 >= count;
    Array.from(rail.children).forEach((b,j) => b.classList.toggle('selected',!!count && j === selected));
    rail.children[selected]?.scrollIntoView({block:'nearest'});
  }
  function render(state) {
    const {deck, phase, active, steps, done} = state;
    const busy = !['ready','complete','failed','interrupted'].includes(phase);
    $('#demo').disabled = $('#new').disabled = busy;
    $('#example').disabled = busy;
    input.disabled = mode.disabled = busy;
    $('#send').textContent = deck.slides.length ? '提交修改 ↑' : '生成大纲 ↑';
    input.placeholder = deck.slides.length ? '例如：把第 2 页改为对比页…' : '输入主题或粘贴材料…';
    input.oninput();
    $('#intro').hidden = !!steps.length || busy || !!deck.slides.length;
    $('#message').hidden = !state.input;
    $('#message').textContent = state.input || '';
    $('#progress').textContent = progress(state);
    $('#review').hidden = phase !== 'review';
    $('#retry').hidden = phase !== 'unsaved';
    $('#export').disabled = exporting || !deck.slides.length;
    showError(state.error);
    renderPlan($('#plan'), state);
    if (deck !== lastDeck) {
      $('#name').textContent = deck.slides[0]?.title || '未命名演示文稿';
      $('#total').textContent = deck.slides.length;
      rail.replaceChildren(...deck.slides.map((slide, i) => {
        const button = document.createElement('button');
        const num = document.createElement('small'), thumb = document.createElement('div');
        num.textContent = String(i+1).padStart(2,'0');
        thumb.className = 'slide';
        renderSlide(thumb,deck,i);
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
      const index = deck.slides.findIndex(s => s.slideId === active);
      select(index >= 0 ? index : selected);
      lastDeck = deck;
    }
    if (phase === 'complete') { changeTab('canvas'); $('#feed').scrollTop = 0; }
    if (phase === 'review' || phase === 'planning') $('#feed').scrollTop = 0;
    if (phase === 'ready' && done === 0) $('#feed').scrollTop = 0;
  }
  $('#demo').hidden = host.offline;
  $('#demo').onclick = () => {
    studio.set({phase:'loading'});
    input.value = '';
    host.demo = !host.demo;
    configureMode();
    perform(async () => {
      try { await studio.init(); }
      catch (e) {
        host.demo = !host.demo;
        configureMode();
        throw e;
      }
    });
  };
  function configureMode() {
    const demo = host.offline || host.demo;
    $('#demo').textContent = demo ? '返回 AI' : '离线试用';
    $('#samples').replaceChildren();
    $('#mode').textContent = demo ? '离线示例' : 'Anna AI';
    $('#hint').textContent = demo ? '仅使用城市骑行样本，不调用模型' : '调用 Anna AI 将消耗额度 · Ctrl + Enter 发送';
    const examples = demo ? ['制作 5 页城市骑行计划','制作 3 页城市骑行计划','制作 1 页城市骑行封面'] :
      ['为团队制作 5 页城市骑行计划','制作 6 页季度项目进展汇报','用 4 页介绍新产品的核心价值'];
    function fill(text) {
      changeTab('assistant');
      input.value = text;
      input.oninput();
      input.focus();
    }
    examples.forEach((title,i) => {
      const btn = document.createElement('button');
      const icon = document.createElement('b'), arrow = document.createElement('span');
      icon.textContent = ['◎','▥','◈'][i];
      arrow.textContent = '↗';
      btn.append(icon, title, arrow);
      btn.onclick = () => fill(title);
      $('#samples').append(btn);
    });
    $('#example').onclick = () => fill(examples[0]);
  }
  configureMode();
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
    perform(() => studio.submit(prompt, mode.value === 'direct'));
  };
  $('#confirm').onclick = () => perform(() => studio.execute());
  $('#cancel').onclick = () => { input.value = studio.state.input; studio.cancel(); input.focus(); };
  $('#retry').onclick = () => studio.retry?.();
  $('#new').onclick = () => {
    if (studio.state.deck.slides.length) $('dialog').showModal();
    else startNew();
  };
  $('#keep').onclick = () => $('dialog').close();
  $('#replace').onclick = () => { $('dialog').close(); startNew(); };
  async function startNew() {
    studio.set({phase:'loading'});
    input.value = '';
    await perform(() => studio.create());
  };
  $('#export').onclick = async () => {
    exporting = true;
    $('#export').disabled = true;
    try { await download(studio.state.deck); }
    catch (e) { showError('导出失败：'+e.message); }
    finally { exporting = false; $('#export').disabled = !studio.state.deck.slides.length; }
  };
  await studio.init();
}
