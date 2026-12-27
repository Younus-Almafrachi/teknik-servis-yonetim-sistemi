(function () {
  const SUPPORTED_LANGS = ['tr', 'en', 'de', 'fr'];
  const LOCALE_MAP = {
    tr: 'tr-TR',
    en: 'en-US',
    de: 'de-DE',
    fr: 'fr-FR'
  };
  const LANG_LABELS = {
    tr: 'TR - Türkçe',
    en: 'EN - English',
    de: 'DE - Deutsch',
    fr: 'FR - Français'
  };

  const cache = {};
  let currentLang = localStorage.getItem('fixpro_lang');
  if (!SUPPORTED_LANGS.includes(currentLang)) {
    currentLang = 'tr';
    localStorage.setItem('fixpro_lang', 'tr');
  }
  let currentCurrency = 'TRY';

  async function loadLang(lang) {
    const safeLang = SUPPORTED_LANGS.includes(lang) ? lang : 'tr';
    if (!cache[safeLang]) {
      const res = await fetch(`/locales/${safeLang}.json`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`Failed to load locale ${safeLang}`);
      cache[safeLang] = await res.json();
    }
    currentLang = safeLang;
    document.documentElement.lang = safeLang;
    document.title = `${t('app.brand')} — ${t('app.tagline')}`;
    return cache[safeLang];
  }

  function getNested(obj, path) {
    return path.split('.').reduce((acc, part) => (acc && acc[part] !== undefined ? acc[part] : undefined), obj);
  }

  function t(key, params) {
    const dict = cache[currentLang] || cache.tr || {};
    let val = getNested(dict, key);
    if (val === undefined && cache.tr) {
      val = getNested(cache.tr, key);
    }
    if (typeof val !== 'string') return key;
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        val = val.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
      }
    }
    return val;
  }

  function formatDate(dateStr, includeTime = true) {
    if (!dateStr) return '—';
    const normalized = dateStr.includes('T') ? dateStr : `${dateStr.replace(' ', 'T')}Z`;
    const date = new Date(normalized);
    if (Number.isNaN(date.getTime())) return dateStr;
    const locale = LOCALE_MAP[currentLang] || 'tr-TR';
    const options = includeTime
      ? { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }
      : { year: 'numeric', month: '2-digit', day: '2-digit' };
    return new Intl.DateTimeFormat(locale, options).format(date);
  }

  function formatCurrency(amount) {
    const num = Number(amount || 0);
    const locale = LOCALE_MAP[currentLang] || 'tr-TR';
    try {
      return new Intl.NumberFormat(locale, {
        style: 'currency',
        currency: currentCurrency || 'TRY',
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      }).format(num);
    } catch {
      return `${num.toFixed(2)} ${currentCurrency}`;
    }
  }

  function setCurrency(currency) {
    if (currency) currentCurrency = currency;
  }

  function getLang() {
    return currentLang;
  }

  async function setLang(lang) {
    if (!SUPPORTED_LANGS.includes(lang)) return;
    localStorage.setItem('fixpro_lang', lang);
    await loadLang(lang);
    try {
      await fetch('/api/auth/language', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lang })
      });
    } catch {
      // ignore offline/unauthenticated error
    }
  }

  function renderLanguageSelector(extraClass = '') {
    const options = SUPPORTED_LANGS.map((code) =>
      `<option value="${code}" ${code === currentLang ? 'selected' : ''}>${LANG_LABELS[code]}</option>`
    ).join('');
    return `
      <div class="lang-select-wrap ${extraClass}">
        <select class="lang-select" data-lang-switcher aria-label="${t('app.language')}">
          ${options}
        </select>
      </div>
    `;
  }

  window.I18n = {
    SUPPORTED_LANGS,
    loadLang,
    t,
    formatDate,
    formatCurrency,
    setCurrency,
    getLang,
    setLang,
    renderLanguageSelector
  };
})();
