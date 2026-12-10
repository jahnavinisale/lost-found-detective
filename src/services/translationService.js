const geminiService = require('./geminiService');

const SUPPORTED_LANGUAGES = {
  en: 'English',
  kn: 'Kannada',
  hi: 'Hindi',
  ta: 'Tamil',
  te: 'Telugu',
};

const MAX_TRANSLATION_CACHE_SIZE = 200;
const translationCache = new Map();

/**
 * Normalizes a language code to a supported locale key (`en` fallback).
 * @param {string} lang
 * @returns {string}
 */
function normalizeLang(lang) {
  const code = String(lang || 'en').trim().toLowerCase();
  return SUPPORTED_LANGUAGES[code] ? code : 'en';
}

/**
 * Translates public report text (description & location) into English for cross-language matching.
 * Never accepts or translates private ownership details.
 */
async function translatePublicReport({ description, location, sourceLanguage = 'en' }) {
  const srcLang = normalizeLang(sourceLanguage);
  const cleanDesc = String(description || '').trim();
  const cleanLoc = String(location || '').trim();

  if (!geminiService.isConfigured() || (!cleanDesc && !cleanLoc)) {
    return {
      sourceLanguage: srcLang,
      descriptionEn: cleanDesc,
      locationEn: cleanLoc,
      translated: false,
    };
  }

  try {
    const result = await geminiService.generateJson({
      systemPrompt: `You translate public Lost & Found item descriptions and locations into clear English.
Detect the input language among: en (English), kn (Kannada), hi (Hindi), ta (Tamil), te (Telugu).
Return valid JSON:
{
  "detectedLanguage": "en | kn | hi | ta | te",
  "descriptionEn": "English translation of description",
  "locationEn": "English translation of location"
}`,
      userPrompt: JSON.stringify({
        hintLanguage: srcLang,
        description: cleanDesc,
        location: cleanLoc,
      }),
    });

    const detected = normalizeLang(result.detectedLanguage || srcLang);
    return {
      sourceLanguage: detected,
      descriptionEn: String(result.descriptionEn || cleanDesc),
      locationEn: String(result.locationEn || cleanLoc),
      translated: true,
    };
  } catch {
    return {
      sourceLanguage: srcLang,
      descriptionEn: cleanDesc,
      locationEn: cleanLoc,
      translated: false,
    };
  }
}

async function translateBatchTexts(texts, targetLang) {
  const lang = normalizeLang(targetLang);
  const entries = texts.filter((t) => typeof t === 'string' && t.trim().length > 0);
  if (!entries.length || !geminiService.isConfigured()) {
    return new Map();
  }

  const cacheKey = `${lang}:${JSON.stringify(entries)}`;
  if (translationCache.has(cacheKey)) {
    return translationCache.get(cacheKey);
  }

  try {
    const result = await geminiService.generateJson({
      systemPrompt: `Translate each string in the JSON array into ${SUPPORTED_LANGUAGES[lang]} (${lang}).
Keep numbers, scores, and identifiers intact.
Return valid JSON: { "translations": ["..."] } with the exact same length and order as the input array.`,
      userPrompt: JSON.stringify(entries),
    });

    const translatedList = Array.isArray(result.translations) ? result.translations : [];
    const map = new Map();
    entries.forEach((orig, idx) => {
      map.set(orig, String(translatedList[idx] || orig));
    });
    if (translationCache.size > MAX_TRANSLATION_CACHE_SIZE) {
      translationCache.clear();
    }
    translationCache.set(cacheKey, map);
    return map;
  } catch {
    return new Map();
  }
}

/**
 * Localizes public items and matches for the viewer's language while preserving originals.
 * Never touches privateDetails.
 */
async function localizeItemsForViewer(items, targetLang) {
  const lang = normalizeLang(targetLang);
  if (lang === 'en' && items.every((i) => (i.sourceLanguage || 'en') === 'en')) {
    return items;
  }

  const stringsToTranslate = [];
  for (const item of items) {
    if (lang === 'en') {
      if (item.descriptionEn && item.sourceLanguage !== 'en') continue;
    }
    if (item.sourceLanguage !== lang) {
      stringsToTranslate.push(item.description, item.location);
      if (item.aiProfile?.itemName) stringsToTranslate.push(item.aiProfile.itemName);
    }
  }

  const uniqueTexts = [...new Set(stringsToTranslate)];
  const map = lang === 'en' ? new Map() : await translateBatchTexts(uniqueTexts, lang);

  return items.map((item) => {
    let localizedDescription = item.description;
    let localizedLocation = item.location;
    let localizedItemName = item.aiProfile?.itemName || '';

    if (lang === 'en') {
      localizedDescription = item.descriptionEn || item.description;
      localizedLocation = item.locationEn || item.location;
    } else if (item.sourceLanguage !== lang) {
      localizedDescription = map.get(item.description) || item.description;
      localizedLocation = map.get(item.location) || item.location;
      if (localizedItemName) {
        localizedItemName = map.get(localizedItemName) || localizedItemName;
      }
    }

    return {
      ...item,
      localizedDescription,
      localizedLocation,
      localizedItemName,
      viewerLanguage: lang,
    };
  });
}

async function localizeMatchesForViewer(matches, targetLang) {
  const lang = normalizeLang(targetLang);
  if (!matches.length || lang === 'en') {
    return matches;
  }

  const texts = [];
  for (const m of matches) {
    if (m.reasoning) texts.push(m.reasoning);
    if (Array.isArray(m.reasons)) {
      m.reasons.forEach((r) => texts.push(r));
    }
    if (m.candidate?.description && m.candidate.sourceLanguage !== lang) {
      texts.push(m.candidate.description);
    }
    if (m.candidate?.location && m.candidate.sourceLanguage !== lang) {
      texts.push(m.candidate.location);
    }
    if (m.candidate?.aiProfile?.itemName && m.candidate.sourceLanguage !== lang) {
      texts.push(m.candidate.aiProfile.itemName);
    }
  }

  const map = await translateBatchTexts([...new Set(texts)], lang);
  return matches.map((m) => ({
    ...m,
    reasons: Array.isArray(m.reasons)
      ? m.reasons.map((r) => map.get(r) || r)
      : m.reasons,
    reasoning: map.get(m.reasoning) || m.reasoning,
    candidate: m.candidate
      ? {
          ...m.candidate,
          localizedDescription:
            m.candidate.sourceLanguage === lang
              ? m.candidate.description
              : map.get(m.candidate.description) || m.candidate.description,
          localizedLocation:
            m.candidate.sourceLanguage === lang
              ? m.candidate.location
              : map.get(m.candidate.location) || m.candidate.location,
          localizedItemName:
            m.candidate.sourceLanguage === lang
              ? m.candidate.aiProfile?.itemName
              : map.get(m.candidate.aiProfile?.itemName) || m.candidate.aiProfile?.itemName,
        }
      : null,
  }));
}

module.exports = {
  SUPPORTED_LANGUAGES,
  normalizeLang,
  translatePublicReport,
  localizeItemsForViewer,
  localizeMatchesForViewer,
};
