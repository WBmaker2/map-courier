// Browser locale boot and a live translator. Rules never carry localized copy.
(() => {
  const SUPPORTED = ['ko-KR', 'en'];
  const params = new URLSearchParams(location.search);
  let saved = null;
  try { saved = localStorage.getItem('map-courier.lang'); } catch { /* storage may be unavailable */ }
  let lang = params.get('lang') || saved || 'ko-KR';
  if (!SUPPORTED.includes(lang)) lang = 'ko-KR';
  let table = {};
  const source = document.currentScript ? document.currentScript.src : location.href;

  async function load(code) {
    const response = await fetch(new URL(`i18n/${code}.json`, source), { cache: 'no-store' });
    if (!response.ok) throw new Error(`Cannot load locale ${code}: HTTP ${response.status}`);
    return response.json();
  }

  function t(key, vars = {}) {
    const value = table[key];
    if (typeof value !== 'string') {
      if (console && console.warn) console.warn(`Missing ${lang} translation: ${key}`);
      return key;
    }
    return value.replace(/\{(\w+)\}/g, (_, name) => String(vars[name] ?? `{${name}}`));
  }
  t.lang = lang;
  t.supported = SUPPORTED.slice();

  function apply(root = document) {
    for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
    for (const el of root.querySelectorAll('[data-i18n-label]')) el.setAttribute('aria-label', t(el.dataset.i18nLabel));
    if (root === document) document.title = t('title');
  }

  t.apply = apply;
  t.setLang = async (code) => {
    const next = SUPPORTED.includes(code) ? code : 'ko-KR';
    table = await load(next);
    lang = next;
    t.lang = next;
    document.documentElement.lang = next;
    try { localStorage.setItem('map-courier.lang', next); } catch { /* storage may be unavailable */ }
    try {
      const url = new URL(location.href);
      url.searchParams.set('lang', next);
      history.replaceState(null, '', url);
    } catch { /* history may be unavailable */ }
    apply();
    return t;
  };

  window.GAI18n = (async () => {
    table = await load(lang);
    document.documentElement.lang = lang;
    apply();
    return t;
  })();
})();
