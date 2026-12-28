// APS scopes keys to the authenticated user and app. Never substitute a
// browser copy when an authenticated read fails.
export function documentStorage(host,primary) {
  const scope = 'app';
  let etag;
  const rejected = message => Object.assign(Error(message),{rejected:true});
  return {
    async read(key) {
      if (host.offline) return JSON.parse(localStorage.getItem(key));
      let result;
      try {
        result = await host.storage.get({scope,key});
      } catch (error) {
        if (Number(error.code)!==-32022) throw error;
        result = {exists:false};
      }
      if (result?.exists===false) {
        // APS returns 412 if if_match is supplied for a missing entry.
        if (key===primary) etag = undefined;
        return null;
      }
      if (result?.deck || result?.deckId) return result; // legacy harness
      if (result?.exists===true && !result.value) throw Error('Anna 存储记录异常，已停止写入。');
      if (key===primary && result?.exists===true) {
        if (!result.etag && !host.temporary) throw Error('无法确认 Anna 文稿版本，请刷新重试。');
        etag = result.etag || undefined;
      }
      return result?.value ?? null;
    },
    async write(key,value) {
      if (host.offline) return localStorage.setItem(key,JSON.stringify(value));
      const conditional = key===primary && etag!==undefined;
      try {
        const result = await host.storage.set({scope,key,value,...(conditional ? {if_match:etag} : {})});
        if (key===primary) {
          if (conditional && !result?.etag && !host.temporary)
            throw Error('Anna 未返回文稿版本，请刷新确认保存结果。');
          etag = result?.etag || undefined;
        }
      } catch (error) {
        if (Number(error.code)===-32023 || /HTTP (409|412)|precondition_failed|if_match mismatch/i.test(error.message))
          throw rejected('文稿已在其他窗口更新，请刷新后再编辑。');
        if (/quota|HTTP 413|too large/i.test(error.message))
          throw rejected('Anna 存储空间不足或文稿过大，请先导出备份。');
        throw error;
      }
    },
    async remove(key) {
      if (host.offline) localStorage.removeItem(key);
      else await host.storage.delete({scope,key});
    }
  };
}
