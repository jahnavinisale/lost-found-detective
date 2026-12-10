const URGENT_RULES = [
  {
    category: 'id_card',
    patterns: [
      /\bid\s*card\b/i,
      /\bidentity\s*card\b/i,
      /\baadhaar\b/i,
      /\badhar\b/i,
      /\bpan\s*card\b/i,
      /\bvoter\s*id\b/i,
      /\bdriver'?s?\s*licen[cs]e\b/i,
      /\bpassport\b/i,
      /\bstudent\s*id\b/i,
      /\bemployee\s*(id|badge)\b/i,
      /ಗುರುತಿನ\s*ಚೀಟಿ/,
      /आधार|पहचान\s*पत्र/,
      /அடையாள\s*அட்டை/,
      /గుర్తింపు\s*కార్డు/,
    ],
  },
  {
    category: 'medicine',
    patterns: [
      /\bmedicines?\b/i,
      /\bmedication\b/i,
      /\bpills?\b/i,
      /\btablets?\b/i,
      /\bcapsules?\b/i,
      /\binhaler\b/i,
      /\binsulin\b/i,
      /\bprescription\b/i,
      /\bsyrup\b/i,
      /ಔಷಧಿ/,
      /दवा|औषधि/,
      /மருந்து/,
      /మందులు/,
    ],
  },
  {
    category: 'keys',
    patterns: [
      /\bkeys?\b/i,
      /\bkeychain\b/i,
      /\bkey\s*fob\b/i,
      /\bcar\s*key\b/i,
      /\bhouse\s*key\b/i,
      /\bbike\s*key\b/i,
      /ಕೀಲಿ/,
      /चाबी|चाबियाँ/,
      /சாவி/,
      /తాళం/,
    ],
  },
];

const SENSITIVE_TEXT_RULES = [
  {
    type: 'id_card',
    patterns: [
      /\bid\s*card\b/i,
      /\baadhaar\b/i,
      /\bpan\s*card\b/i,
      /\bpassport\b/i,
      /\bdriver'?s?\s*licen[cs]e\b/i,
      /\bvoter\s*id\b/i,
    ],
  },
  {
    type: 'bank_card',
    patterns: [
      /\bbank\s*card\b/i,
      /\bcredit\s*card\b/i,
      /\bdebit\s*card\b/i,
      /\batm\s*card\b/i,
      /\bvisa\s*card\b/i,
      /\bmastercard\b/i,
      /\brupay\b/i,
    ],
  },
  {
    type: 'phone_number',
    patterns: [
      /(?:\+?\d[\d\s-]{8,}\d)/,
      /\bphone\s*number\b/i,
      /\bmobile\s*number\b/i,
    ],
  },
];

/**
 * Detects whether report text describes an urgent item category (ID card, medicine, keys).
 * @param {...string} texts
 * @returns {{ isUrgent: boolean, urgencyCategory: string|null }}
 */
function detectUrgency(...texts) {
  const combined = texts.filter(Boolean).join(' ');
  for (const rule of URGENT_RULES) {
    if (rule.patterns.some((re) => re.test(combined))) {
      return { isUrgent: true, urgencyCategory: rule.category };
    }
  }
  return { isUrgent: false, urgencyCategory: null };
}

/**
 * Performs rule-based detection of sensitive documents/PII in uploaded report metadata.
 * @param {{ hasImage: boolean, description?: string, descriptionEn?: string, originalFilename?: string }} input
 * @returns {{ detected: boolean, types: string[], warning: string }}
 */
function detectSensitiveFallback({ hasImage, description = '', descriptionEn = '', originalFilename = '' }) {
  if (!hasImage) {
    return { detected: false, types: [], warning: '' };
  }

  const combined = `${description} ${descriptionEn} ${originalFilename}`;
  const foundTypes = [];
  for (const rule of SENSITIVE_TEXT_RULES) {
    if (rule.patterns.some((re) => re.test(combined))) {
      foundTypes.push(rule.type);
    }
  }

  if (!foundTypes.length) {
    return { detected: false, types: [], warning: '' };
  }

  return {
    detected: true,
    types: foundTypes,
    warning: `Photo may show sensitive information (${foundTypes.join(', ')}). Public image preview has been hidden.`,
  };
}

module.exports = {
  detectUrgency,
  detectSensitiveFallback,
};
