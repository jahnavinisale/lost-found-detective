const fs = require('fs/promises');
const path = require('path');
const config = require('../config');

const GEMINI_TEMPERATURE = 0.2;

const MIME_BY_EXT = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

/**
 * Checks whether a real Gemini API key is configured.
 * @returns {boolean}
 */
function isConfigured() {
  return Boolean(
    config.geminiApiKey &&
    config.geminiApiKey !== 'your_gemini_api_key_here'
  );
}

async function readImageInlineData(imagePath) {
  if (!imagePath) return null;
  try {
    const buffer = await fs.readFile(imagePath);
    const ext = path.extname(imagePath).toLowerCase();
    return {
      inlineData: {
        mimeType: MIME_BY_EXT[ext] || 'image/jpeg',
        data: buffer.toString('base64'),
      },
    };
  } catch {
    return null;
  }
}

function parseJsonResponse(text) {
  const cleaned = String(text || '')
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(cleaned);
}

/**
 * Sends a structured JSON generation request to Gemini.
 * Accepts either a single `imagePath` or an array of `{ label, path }` via `images`.
 */
async function generateJson({ systemPrompt, userPrompt, imagePath = null, images = [] }) {
  if (!isConfigured()) {
    const err = new Error('GEMINI_API_KEY is not configured in .env');
    err.code = 'GEMINI_NOT_CONFIGURED';
    throw err;
  }

  const parts = [{ text: userPrompt }];
  const imageEntries = [
    ...(imagePath ? [{ label: 'Attached image', path: imagePath }] : []),
    ...images,
  ];

  for (const entry of imageEntries) {
    if (!entry?.path) continue;
    const imagePart = await readImageInlineData(entry.path);
    if (imagePart) {
      if (entry.label) {
        parts.push({ text: `[Image: ${entry.label}]` });
      }
      parts.push(imagePart);
    }
  }

  const model = encodeURIComponent(config.geminiModel);
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`;

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: systemPrompt }],
      },
      contents: [
        {
          role: 'user',
          parts,
        },
      ],
      generationConfig: {
        temperature: GEMINI_TEMPERATURE,
        responseMimeType: 'application/json',
      },
    }),
  });

  if (!response.ok) {
    const bodyText = await response.text();
    const err = new Error(`Gemini API error (${response.status}): ${bodyText}`);
    err.code = 'GEMINI_API_ERROR';
    throw err;
  }

  const data = await response.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error('Gemini API returned an empty response.');
  }

  return parseJsonResponse(text);
}

module.exports = {
  isConfigured,
  generateJson,
};
