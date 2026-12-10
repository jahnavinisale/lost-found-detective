const geminiService = require('../services/geminiService');

const SYSTEM_PROMPT = `You are the Intake Profiler Agent for "Lost & Found Detective".
Analyze the submitted item photo (if provided) and public report details.
Extract strictly observable, public identification traits to help match lost and found items.
Return valid JSON with this exact shape:
{
  "category": "string (e.g. Electronics, Wallet, Keys, Bag, Jewelry, Document, Clothing, Other)",
  "itemName": "short concise item title",
  "colors": ["array of primary colors"],
  "brandOrModel": "brand or model if visible/mentioned, else Unknown",
  "publicClues": ["3 to 5 concise observable clues"],
  "summary": "1-2 sentence neutral detective summary of the item"
}`;

function buildFallbackProfile(item) {
  return {
    category: 'Unclassified',
    itemName: item.description.slice(0, 48),
    colors: [],
    brandOrModel: 'Unknown',
    publicClues: [
      `Reported at ${item.location}`,
      `Event time: ${item.eventTime}`,
    ],
    summary: item.description,
    aiAnalyzed: false,
    note: geminiService.isConfigured()
      ? 'AI profiling unavailable for this request; saved basic report.'
      : 'Set GEMINI_API_KEY in .env to enable visual & semantic AI profiling.',
  };
}

async function analyzeItem({ type, description, location, eventTime, imageDiskPath }) {
  if (!geminiService.isConfigured()) {
    return buildFallbackProfile({ description, location, eventTime });
  }

  const userPrompt = [
    `Report Type: ${type.toUpperCase()}`,
    `Public Description: ${description}`,
    `Location: ${location}`,
    `Time: ${eventTime}`,
    imageDiskPath ? 'An image of the item is attached.' : 'No image was attached.',
  ].join('\n');

  try {
    const result = await geminiService.generateJson({
      systemPrompt: SYSTEM_PROMPT,
      userPrompt,
      imagePath: imageDiskPath,
    });

    return {
      category: String(result.category || 'Other'),
      itemName: String(result.itemName || description.slice(0, 48)),
      colors: Array.isArray(result.colors) ? result.colors.map(String).slice(0, 5) : [],
      brandOrModel: String(result.brandOrModel || 'Unknown'),
      publicClues: Array.isArray(result.publicClues) ? result.publicClues.map(String).slice(0, 6) : [],
      summary: String(result.summary || description),
      aiAnalyzed: true,
    };
  } catch (error) {
    return {
      ...buildFallbackProfile({ description, location, eventTime }),
      note: `AI profiling fallback: ${error.message}`,
    };
  }
}

module.exports = {
  analyzeItem,
};
