// Share transport only while a plain GET is pending; each caller owns its JSON.
export function createApi({ fetch: fetchImpl = globalThis.fetch, timeoutMs = 18000 } = {}) {
  const pendingGets = new Map();

  async function request(path, options) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(path, { ...options, signal: controller.signal, cache: 'no-store', headers: { 'Content-Type': 'application/json', ...options.headers } });
      let data;
      try { data = await response.json(); } catch { throw new Error('本机服务没有返回有效数据，请重新连接。'); }
      if (!response.ok) { const error = new Error(data.error || '请求未能完成（' + response.status + '）。'); error.status = response.status; throw error; }
      return data;
    } catch (error) {
      if (error.name === 'AbortError') throw new Error('本机服务响应超时，请重试。');
      if (error instanceof TypeError) throw new Error('无法连接本机服务，请确认程序仍在运行。');
      throw error;
    } finally { clearTimeout(timeout); }
  }

  return function api(path, options = {}) {
    const shareable = typeof path === 'string' && options && Object.getPrototypeOf(options) === Object.prototype && Reflect.ownKeys(options).length === 0;
    if (shareable) {
      let pending = pendingGets.get(path);
      if (!pending) {
        pending = request(path, options);
        pendingGets.set(path, pending);
        const forget = () => { if (pendingGets.get(path) === pending) pendingGets.delete(path); };
        pending.then(forget, forget);
      }
      // applyState and profile editing may mutate nested values after delivery.
      return pending.then(data => structuredClone(data));
    }
    const write = options?.method && !['GET', 'HEAD'].includes(String(options.method).toUpperCase());
    if (write) pendingGets.clear();
    const pending = request(path, options);
    if (write) pending.then(() => pendingGets.clear(), () => pendingGets.clear());
    return pending;
  };
}
