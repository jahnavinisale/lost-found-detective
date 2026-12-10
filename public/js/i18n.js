const LANG_STORAGE_KEY = 'lfd_language';
const SUPPORTED_LANGS = ['en', 'kn', 'hi', 'ta', 'te'];
const SPEECH_LOCALES = {
  en: 'en-IN',
  kn: 'kn-IN',
  hi: 'hi-IN',
  ta: 'ta-IN',
  te: 'te-IN',
};

const bundles = {};
let currentLang = SUPPORTED_LANGS.includes(localStorage.getItem(LANG_STORAGE_KEY))
  ? localStorage.getItem(LANG_STORAGE_KEY)
  : 'en';

export function getLanguage() {
  return currentLang;
}

export function getSpeechLocale() {
  return SPEECH_LOCALES[currentLang] || 'en-US';
}

export async function loadLanguage(lang) {
  const target = SUPPORTED_LANGS.includes(lang) ? lang : 'en';
  if (!bundles.en) {
    const enRes = await fetch('/i18n/en.json');
    bundles.en = await enRes.json();
  }
  if (!bundles[target]) {
    const res = await fetch(`/i18n/${target}.json`);
    bundles[target] = res.ok ? await res.json() : bundles.en;
  }
  currentLang = target;
  localStorage.setItem(LANG_STORAGE_KEY, target);
  applyStaticTranslations();
  return target;
}

export function t(key, vars = {}) {
  const active = bundles[currentLang] || {};
  const fallback = bundles.en || {};
  let text = active[key] ?? fallback[key] ?? key;
  for (const [k, v] of Object.entries(vars)) {
    text = text.replaceAll(`{${k}}`, String(v ?? ''));
  }
  return text;
}

export function applyStaticTranslations() {
  document.documentElement.lang = currentLang;

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    el.placeholder = t(el.dataset.i18nPlaceholder);
  });
  document.querySelectorAll('[data-i18n-title]').forEach((el) => {
    el.title = t(el.dataset.i18nTitle);
  });
}
