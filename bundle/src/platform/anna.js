export async function connect() {
  const offline = window === window.top && ['localhost','127.0.0.1'].includes(location.hostname);
  const applyTheme = ({theme})=>{
    document.documentElement.dataset.theme = theme === 'dark' ? 'dark' : 'light';
  };
  const system = window.matchMedia('(prefers-color-scheme: dark)');
  const localTheme = ()=>applyTheme({theme:system.matches ? 'dark' : 'light'});
  const initial = new URLSearchParams(location.search).get('theme');
  if (initial) applyTheme({theme:initial});
  else localTheme();
  let anna, toolId;
  if (!offline) {
    const { AnnaAppRuntime } = await import('/static/anna-apps/_sdk/latest/index.js');
    anna = await AnnaAppRuntime.connect();
    await import('../../anna-tool-ids.js');
    toolId = window.__ANNA_TOOL_IDS__?.deck;
    if (!toolId) throw Error('未找到文稿工具，请重启 Anna 调试器或检查发布包。');
    if (anna.onThemeChange) anna.onThemeChange(applyTheme);
    else anna.on('theme.changed',applyTheme);
  } else {
    system.addEventListener('change',localTheme);
  }
  const development = !offline && /\/dev\//.test(location.pathname);
  // The CLI uses the same /dev/ URL for legacy RAM and real APS.
  // Only APS implements quota; never infer persistence from the URL alone.
  let temporary = development;
  if (development && anna.storage?.quota) {
    try {
      const quota = await anna.storage.quota({});
      if (Number.isFinite(quota?.used_bytes)) temporary = false;
    } catch { /* Legacy harness or unavailable quota. Keep the backup reminder. */ }
  }
  return {
    offline,
    temporary,
    storage: anna?.storage,
    stream(request) {
      if (!anna?.llm?.stream) throw Error('当前宿主不支持流式生成');
      return anna.llm.stream(request);
    },
    async invoke(method, args) {
      const result = offline
        ? await (await fetch('/tools', {method:'POST', headers:{'Content-Type':'application/json'},
            body: JSON.stringify({method, args})})).json()
        : await anna.tools.invoke({tool_id:toolId, method, args});
      if (result?.success === false) throw Error(result.error);
      const deck = result?.data ?? result;
      if (!deck?.deckId || !Array.isArray(deck.slides)) throw Error('文稿工具响应无效');
      return deck;
    }
  };
}
