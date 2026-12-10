const geminiService = require('../services/geminiService');
const translationService = require('../services/translationService');
const urgencyService = require('../services/urgencyService');
const privacyService = require('../services/privacyService');

const SYSTEM_PROMPT = `You are the Intake Profiler Agent for "Lost & Found Detective".
Analyze the submitted item photo (if provided) and public report details.
Also check:
1. Urgency: Is this item an ID card (passport, Aadhaar, license, badge), medicine/medication, or keys/keychain?
2. High-value privacy check: Is this item gold, jewellery, cash, electronics, or official documents?
3. Sensitive photo check: If an image is attached, does the photo visibly show an ID card, a bank/payment card, or a phone number?

Never store or echo government/identity numbers.
Return valid JSON with this exact shape:
{
  "category": "string (e.g. Gold, Jewellery, Cash, Electronics, Documents, Wallet, Keys, ID Card, Medicine, Bag, Clothing, Other)",
  "itemName": "short concise English item title",
  "colors": ["array of primary colors"],
  "brandOrModel": "brand or model if visible/mentioned, else Unknown",
  "publicClues": ["3 to 5 concise observable clues in English"],
  "summary": "1-2 sentence neutral English summary of the item",
  "isUrgent": false,
  "urgencyCategory": "id_card | medicine | keys | null",
  "isHighValue": false,
  "highValueCategory": "gold | jewellery | cash | electronics | documents | null",
  "broadArea": "general area/campus/neighborhood without street numbers, floors, or rooms",
  "sensitiveMedia": {
    "detected": false,
    "types": [],
    "warning": ""
  }
}`;

function buildFallbackProfile({ description, descriptionEn, location, eventTime, imageDiskPath, originalFilename }) {
  const urgency = urgencyService.detectUrgency(description, descriptionEn);
  const highValue = privacyService.detectHighValue(description, descriptionEn);
  const sensitiveMedia = urgencyService.detectSensitiveFallback({
    hasImage: Boolean(imageDiskPath),
    description,
    descriptionEn,
    originalFilename,
  });

  return {
    category: highValue.isHighValue
      ? highValue.highValueLabel
      : urgency.urgencyCategory === 'id_card'
        ? 'ID Card'
        : urgency.urgencyCategory === 'medicine'
          ? 'Medicine'
          : urgency.urgencyCategory === 'keys'
            ? 'Keys'
            : 'Unclassified',
    itemName: (descriptionEn || description).slice(0, 48),
    colors: [],
    brandOrModel: 'Unknown',
    publicClues: [
      `Reported at ${location}`,
      `Event time: ${eventTime}`,
    ],
    summary: descriptionEn || description,
    isUrgent: urgency.isUrgent,
    urgencyCategory: urgency.urgencyCategory,
    isHighValue: highValue.isHighValue,
    highValueCategory: highValue.highValueCategory,
    broadArea: privacyService.toBroadArea(location),
    sensitiveMedia,
    aiAnalyzed: false,
    note: geminiService.isConfigured()
      ? 'AI profiling unavailable for this request; saved basic report.'
      : 'Set GEMINI_API_KEY in .env to enable visual & semantic AI profiling.',
  };
}

/**
 * Profiles a new report for urgency, high-value privacy, sensitive media, and English translation.
 * @param {object} params
 * @returns {Promise<object>}
 */
async function analyzeItem({
  type,
  description,
  location,
  eventTime,
  sourceLanguage = 'en',
  privacyProtectedManual = false,
  imageDiskPath = null,
  originalFilename = '',
}) {
  const cleanDescription = privacyService.redactIdNumbers(description);
  const cleanLocation = privacyService.redactIdNumbers(location);

  const rawTranslation = await translationService.translatePublicReport({
    description: cleanDescription,
    location: cleanLocation,
    sourceLanguage,
  });

  const translation = {
    ...rawTranslation,
    descriptionEn: privacyService.redactIdNumbers(rawTranslation.descriptionEn),
    locationEn: privacyService.redactIdNumbers(rawTranslation.locationEn),
  };

  const fallback = buildFallbackProfile({
    description: cleanDescription,
    descriptionEn: translation.descriptionEn,
    location: translation.locationEn,
    eventTime,
    imageDiskPath,
    originalFilename,
  });

  if (!geminiService.isConfigured()) {
    const privacyProtected = Boolean(privacyProtectedManual || fallback.isHighValue);
    return {
      cleanDescription,
      cleanLocation,
      aiProfile: fallback,
      translation,
      isUrgent: fallback.isUrgent,
      urgencyCategory: fallback.urgencyCategory,
      privacyProtected,
      highValueCategory: fallback.highValueCategory || (privacyProtected ? 'high_value' : null),
      broadArea: fallback.broadArea,
      eventDate: privacyService.toDateOnly(eventTime),
      sensitiveMedia: fallback.sensitiveMedia,
    };
  }

  const userPrompt = [
    `Report Type: ${type.toUpperCase()}`,
    `Original Description (${translation.sourceLanguage}): ${cleanDescription}`,
    `English Description: ${translation.descriptionEn}`,
    `Location: ${translation.locationEn}`,
    `Time: ${eventTime}`,
    imageDiskPath ? 'An image of the item is attached. Inspect it for visual traits, high-value category (gold, jewellery, cash, electronics, documents), and sensitive PII (ID card, bank card, phone number).' : 'No image was attached.',
  ].join('\n');

  try {
    const result = await geminiService.generateJson({
      systemPrompt: SYSTEM_PROMPT,
      userPrompt,
      imagePath: imageDiskPath,
    });

    const allowedSensitive = new Set(['id_card', 'bank_card', 'phone_number']);
    const aiSensitiveTypes = Array.isArray(result.sensitiveMedia?.types)
      ? result.sensitiveMedia.types.map(String).filter((t) => allowedSensitive.has(t))
      : [];
    const mergedTypes = [...new Set([...aiSensitiveTypes, ...fallback.sensitiveMedia.types])];
    const sensitiveDetected = Boolean(
      imageDiskPath && (result.sensitiveMedia?.detected || mergedTypes.length > 0)
    );

    const allowedUrgent = new Set(['id_card', 'medicine', 'keys']);
    const aiUrgentCat = allowedUrgent.has(result.urgencyCategory) ? result.urgencyCategory : null;
    const isUrgent = Boolean(result.isUrgent || fallback.isUrgent || aiUrgentCat);
    const urgencyCategory = aiUrgentCat || fallback.urgencyCategory;

    const allowedHighValue = new Set(['gold', 'jewellery', 'cash', 'electronics', 'documents']);
    const aiHighValueCat = allowedHighValue.has(result.highValueCategory)
      ? result.highValueCategory
      : null;
    const highValueCategory = aiHighValueCat || fallback.highValueCategory || (privacyProtectedManual ? 'high_value' : null);
    const privacyProtected = Boolean(
      privacyProtectedManual || result.isHighValue || aiHighValueCat || fallback.isHighValue
    );

    const broadArea = privacyService.toBroadArea(result.broadArea || translation.locationEn || cleanLocation);
    const eventDate = privacyService.toDateOnly(eventTime);

    const sensitiveMedia = {
      detected: sensitiveDetected,
      types: mergedTypes,
      warning: sensitiveDetected
        ? privacyService.redactIdNumbers(
            String(
              result.sensitiveMedia?.warning ||
              fallback.sensitiveMedia.warning ||
              `Photo may show sensitive information (${mergedTypes.join(', ') || 'ID/card/phone'}). Public preview hidden.`
            )
          )
        : '',
    };

    const aiProfile = {
      category: String(result.category || fallback.category),
      itemName: privacyService.redactIdNumbers(String(result.itemName || fallback.itemName)),
      colors: Array.isArray(result.colors) ? result.colors.map(String).slice(0, 5) : [],
      brandOrModel: privacyService.redactIdNumbers(String(result.brandOrModel || 'Unknown')),
      publicClues: privacyService.sanitizeArrayNoIds(
        Array.isArray(result.publicClues) ? result.publicClues.slice(0, 6) : []
      ),
      summary: privacyService.redactIdNumbers(String(result.summary || translation.descriptionEn || cleanDescription)),
      isUrgent,
      urgencyCategory,
      isHighValue: privacyProtected,
      highValueCategory,
      sensitiveMedia,
      aiAnalyzed: true,
    };

    return {
      cleanDescription,
      cleanLocation,
      aiProfile,
      translation,
      isUrgent,
      urgencyCategory,
      privacyProtected,
      highValueCategory,
      broadArea,
      eventDate,
      sensitiveMedia,
    };
  } catch (error) {
    const privacyProtected = Boolean(privacyProtectedManual || fallback.isHighValue);
    return {
      cleanDescription,
      cleanLocation,
      aiProfile: {
        ...fallback,
        note: `AI profiling fallback: ${error.message}`,
      },
      translation,
      isUrgent: fallback.isUrgent,
      urgencyCategory: fallback.urgencyCategory,
      privacyProtected,
      highValueCategory: fallback.highValueCategory || (privacyProtected ? 'high_value' : null),
      broadArea: fallback.broadArea,
      eventDate: privacyService.toDateOnly(eventTime),
      sensitiveMedia: fallback.sensitiveMedia,
    };
  }
}

module.exports = {
  analyzeItem,
};
