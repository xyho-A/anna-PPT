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
  let anna;
  if (!offline) {
    const { AnnaAppRuntime } = await import('/static/anna-apps/_sdk/latest/index.js');
    anna = await AnnaAppRuntime.connect();
    if (anna.onThemeChange) anna.onThemeChange(applyTheme);
    else anna.on('theme.changed',applyTheme);
  } else {
    system.addEventListener('change',localTheme);
  }
  return {
    offline,
    development:!offline && /\/dev\//.test(location.pathname),
    storage: anna?.storage,
    stream(request) {
      if (!anna?.llm?.stream) throw Error('当前宿主不支持流式生成');
      return anna.llm.stream(request);
    },
    async invoke(method, args) {
      const result = offline
        ? await (await fetch('/tools', {method:'POST', headers:{'Content-Type':'application/json'},
            body: JSON.stringify({method, args})})).json()
        : await anna.tools.invoke({tool_id:'tool-dev-ai-deck-studio', method, args});
      if (result?.success === false) throw Error(result.error);
      const deck = result?.data ?? result;
      if (!deck?.deckId || !Array.isArray(deck.slides)) throw Error('文稿工具响应无效');
      return deck;
    }
  };
}
