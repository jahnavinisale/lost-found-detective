const HIGH_VALUE_RULES = [
  {
    category: 'gold',
    label: 'Gold',
    patterns: [
      /\bgold\b/i,
      /\b22k\b|\b24k\b|\b18k\b/i,
      /\bmangalsutra\b/i,
      /\bsovereign\b/i,
      /\bbullion\b/i,
      /ಚಿನ್ನ/,
      /सोना|स्वर्ण/,
      /தங்கம்/,
      /బంగారం/,
    ],
  },
  {
    category: 'jewellery',
    label: 'Jewellery',
    patterns: [
      /\bjeweller?y\b/i,
      /\bdiamond\b/i,
      /\bplatinum\b/i,
      /\bnecklace\b/i,
      /\bbracelet\b/i,
      /\bbangle\b/i,
      /\bearring\b/i,
      /\bpendant\b/i,
      /\bwedding\s*ring\b|\bengag\w*\s*ring\b|\bgold\s*ring\b|\bring\b/i,
      /\brolex\b|\bomega\b|\bluxury\s*watch\b/i,
      /ಆಭರಣ/,
      /गहने|आभूषण/,
      /நகை/,
      /ఆభరణాలు/,
    ],
  },
  {
    category: 'cash',
    label: 'Cash',
    patterns: [
      /\bcash\b/i,
      /\bcurrency\b/i,
      /\bbanknotes?\b/i,
      /\brupees\b|\brs\.?\s*\d+|\₹\s*\d+|\$\s*\d+/i,
      /\bwad\s+of\s+notes\b/i,
      /ನಗದು/,
      /नकद|रुपये/,
      /பணம்|ரொக்கம்/,
      /నగదు/,
    ],
  },
  {
    category: 'electronics',
    label: 'Electronics',
    patterns: [
      /\blaptop\b|\bmacbook\b|\bthinkpad\b/i,
      /\biphone\b|\bipad\b|\bsmartphone\b|\bmobile\s*phone\b|\bphone\b/i,
      /\bcamera\b|\bdslr\b|\bgopro\b/i,
      /\btablet\b|\bkindle\b/i,
      /\bairpods\b|\bearbuds\b|\bsmartwatch\b|\bapple\s*watch\b/i,
      /ಲ್ಯಾಪ್‌ಟಾಪ್|ಮೊಬೈಲ್/,
      /लैपटॉप|फ़ोन|मोबाइल/,
      /மடிக்கணினி|கைபேசி/,
      /ల్యాప్‌టాప్|ఫోన్/,
    ],
  },
  {
    category: 'documents',
    label: 'Documents',
    patterns: [
      /\bpassport\b/i,
      /\baadhaar\b|\badhar\b/i,
      /\bpan\s*card\b/i,
      /\bdriver'?s?\s*licen[cs]e\b|\bdriving\s*licen[cs]e\b/i,
      /\bvoter\s*id\b/i,
      /\bvisa\b/i,
      /\btitle\s*deed\b|\bproperty\s*deed\b/i,
      /\bdegree\s*certificate\b|\bcertificate\b/i,
      /\bcheque\s*book\b|\bcheckbook\b|\bpassbook\b/i,
      /\bid\s*card\b|\bidentity\s*card\b/i,
      /ಪಾಸ್‌ಪೋರ್ಟ್|ಗುರುತಿನ\s*ಚೀಟಿ/,
      /पासपोर्ट|आधार|पहचान\s*पत्र/,
      /கடவுச்சீட்டு|அடையாள\s*அட்டை/,
      /పాస్‌పోర్ట్|గుర్తింపు\s*కార్డు/,
    ],
  },
];

const CATEGORY_LABELS = {
  gold: 'Gold',
  jewellery: 'Jewellery',
  cash: 'Cash',
  electronics: 'Electronics',
  documents: 'Documents',
  high_value: 'High-Value Item',
};

const ID_NUMBER_PATTERNS = [
  // Labeled ID numbers (Passport, Aadhaar, PAN, DL, SSN, Voter ID, Employee ID, etc.)
  /\b(?:id|aadhaar|adhar|pan|passport|dl|licen[cs]e|voter|ssn|national\s*id)\s*(?:no\.?|num\.?|number|id|#)?\s*[:=\-]?\s*[A-Z0-9][A-Z0-9\-]{4,}\b/gi,
  // 12-digit Aadhaar-like numbers
  /\b\d{4}[\s\-]?\d{4}[\s\-]?\d{4}\b/g,
  // Indian PAN format: 5 letters + 4 digits + 1 letter
  /\b[A-Z]{5}\d{4}[A-Z]\b/g,
  // US SSN format
  /\b\d{3}-\d{2}-\d{4}\b/g,
  // 13-19 digit card/account numbers
  /\b(?:\d[\s\-]?){13,19}\b/g,
];

/**
 * Detects high-value categories (gold, jewellery, cash, electronics, documents) from text.
 * @param {...string} texts
 * @returns {{ isHighValue: boolean, highValueCategory: string|null, highValueLabel: string|null }}
 */
function detectHighValue(...texts) {
  const combined = texts.filter(Boolean).join(' ');
  for (const rule of HIGH_VALUE_RULES) {
    if (rule.patterns.some((re) => re.test(combined))) {
      return {
        isHighValue: true,
        highValueCategory: rule.category,
        highValueLabel: rule.label,
      };
    }
  }
  return {
    isHighValue: false,
    highValueCategory: null,
    highValueLabel: null,
  };
}

/**
 * Returns the human-readable label for a high-value category key.
 * @param {string} category
 * @returns {string}
 */
function getCategoryLabel(category) {
  return CATEGORY_LABELS[category] || 'High-Value Item';
}

/**
 * Strips exact floor, room, flat, street number, or pinpoint descriptors
 * so only a broad area remains for public display.
 */
function toBroadArea(locationText) {
  const raw = String(locationText || '').trim();
  if (!raw) return 'General area';

  const firstSegment = raw.split(',')[0].trim();
  const cleaned = firstSegment
    .replace(/\b(?:room|rm|flat|apt|suite|floor|flr|locker|desk|counter|seat|bench|gate|door)\s*#?\s*[a-z0-9\-]+\b/gi, '')
    .replace(/\b\d+(?:st|nd|rd|th)?\s*(?:floor|flr|lane|cross|main|sector|block|street|st)\b/gi, '')
    .replace(/#\s*[a-z0-9\-]+/gi, '')
    .replace(/\b\d{2,}\b/g, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s,\-]+|[\s,\-]+$/g, '')
    .trim();

  if (!cleaned || cleaned.length < 3) {
    return 'Reported campus / city zone';
  }
  return /\barea\b|\bzone\b|\bvicinity\b/i.test(cleaned)
    ? cleaned
    : `${cleaned} area`;
}

function toDateOnly(eventTime) {
  const raw = String(eventTime || '').trim();
  if (!raw) return 'Date withheld';
  const isoMatch = raw.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) return isoMatch[1];
  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return 'Date recorded';
}

/**
 * Redacts government/identity/card numbers so ID numbers are never stored.
 */
function redactIdNumbers(text) {
  let result = String(text || '');
  for (const pattern of ID_NUMBER_PATTERNS) {
    result = result.replace(pattern, '[ID_REDACTED]');
  }
  return result;
}

function sanitizeArrayNoIds(values) {
  if (!Array.isArray(values)) return [];
  return values.map((v) => redactIdNumbers(String(v || '')));
}

module.exports = {
  HIGH_VALUE_RULES,
  detectHighValue,
  getCategoryLabel,
  toBroadArea,
  toDateOnly,
  redactIdNumbers,
  sanitizeArrayNoIds,
};
