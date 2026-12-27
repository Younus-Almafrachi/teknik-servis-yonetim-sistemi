(function () {
  async function request(url, options = {}) {
    const isFormData = options.body instanceof FormData;
    const headers = isFormData ? { ...(options.headers || {}) } : { 'Content-Type': 'application/json', ...(options.headers || {}) };

    let res;
    try {
      res = await fetch(url, {
        credentials: 'same-origin',
        ...options,
        headers
      });
    } catch {
      const err = new Error(I18n.t('errors.NETWORK_ERROR'));
      err.errorCode = 'NETWORK_ERROR';
      throw err;
    }

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const code = data.errorCode || 'SERVER_ERROR';
      const err = new Error(I18n.t(`errors.${code}`));
      err.status = res.status;
      err.errorCode = code;
      throw err;
    }
    return data;
  }

  window.Api = {
    get: (url) => request(url, { method: 'GET' }),
    post: (url, body) => request(url, { method: 'POST', body: body instanceof FormData ? body : JSON.stringify(body) }),
    put: (url, body) => request(url, { method: 'PUT', body: JSON.stringify(body) }),
    del: (url) => request(url, { method: 'DELETE' })
  };
})();
