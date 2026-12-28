const primary = 'deck-studio:current:v1';

export function repository(host) {
  const storageKey = () => host.demo ? primary + ':demo' : primary;
  return {
    async load() {
      const key = storageKey();
      if (host.offline) return JSON.parse(localStorage.getItem(key));
      try {
        const r = await host.storage.get({key});
        return r?.deck ? r : r?.value ?? null;
      } catch (error) {
        if (Number(error.code) === -32022) return null;
        throw error;
      }
    },
    async save(value) {
      const key = storageKey();
      if (host.offline) localStorage.setItem(key, JSON.stringify(value));
      else await host.storage.set({key, value});
    }
  };
}
