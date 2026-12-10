const geminiService = require('../services/geminiService');

const SYSTEM_PROMPT = `You are the Matchmaker Agent for "Lost & Found Detective".
Compare ONE source item against a list of opposite-type candidate items (lost vs found).
Use ONLY the provided public descriptions, locations, timestamps, and AI profiles.
Score each candidate from 0 to 100 based on item similarity, location proximity, and plausible timeline (found time should usually be at or after lost time).
Return valid JSON with this exact shape:
{
  "matches": [
    {
      "candidateId": "id from candidate list",
      "score": 0,
      "confidenceLabel": "High | Medium | Low",
      "reasoning": "concise 1-2 sentence explanation",
      "matchingClues": ["shared clues"],
      "discrepancies": ["notable differences if any"]
    }
  ]
}
Only include candidates with score >= 25, sorted highest score first.`;

function serializeForPrompt(item) {
  return {
    id: item.id,
    type: item.type,
    description: item.description,
    location: item.location,
    eventTime: item.eventTime,
    aiProfile: item.aiProfile ? {
      category: item.aiProfile.category,
      itemName: item.aiProfile.itemName,
      colors: item.aiProfile.colors,
      brandOrModel: item.aiProfile.brandOrModel,
      publicClues: item.aiProfile.publicClues,
    } : null,
  };
}

function keywordFallbackMatch(sourceItem, candidates) {
  const sourceWords = new Set(
    `${sourceItem.description} ${sourceItem.location}`
      .toLowerCase()
      .split(/\W+/)
      .filter((w) => w.length > 2)
  );

  return candidates
    .map((candidate) => {
      const candidateText = `${candidate.description} ${candidate.location}`.toLowerCase();
      const hits = [...sourceWords].filter((word) => candidateText.includes(word));
      const score = Math.min(85, hits.length * 18);
      return {
        candidateId: candidate.id,
        score,
        confidenceLabel: score >= 65 ? 'High' : score >= 40 ? 'Medium' : 'Low',
        reasoning: hits.length
          ? `Keyword overlap on: ${hits.slice(0, 4).join(', ')}. (Keyword fallback — configure GEMINI_API_KEY for full AI matching.)`
          : 'Low keyword overlap.',
        matchingClues: hits.slice(0, 4),
        discrepancies: [],
        aiAnalyzed: false,
      };
    })
    .filter((m) => m.score >= 25)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);
}

async function findMatches(sourceItem, allPublicItems) {
  const oppositeType = sourceItem.type === 'lost' ? 'found' : 'lost';
  const candidates = allPublicItems.filter(
    (item) => item.id !== sourceItem.id && item.type === oppositeType && item.status !== 'resolved'
  );

  if (candidates.length === 0) {
    return { matches: [], aiAnalyzed: geminiService.isConfigured() };
  }

  if (!geminiService.isConfigured()) {
    return {
      matches: keywordFallbackMatch(sourceItem, candidates),
      aiAnalyzed: false,
    };
  }

  const userPrompt = JSON.stringify(
    {
      sourceItem: serializeForPrompt(sourceItem),
      candidates: candidates.slice(0, 20).map(serializeForPrompt),
    },
    null,
    2
  );

  try {
    const result = await geminiService.generateJson({
      systemPrompt: SYSTEM_PROMPT,
      userPrompt,
      imagePath: sourceItem.imageDiskPath || null,
    });

    const validIds = new Set(candidates.map((c) => c.id));
    const matches = (Array.isArray(result.matches) ? result.matches : [])
      .filter((m) => validIds.has(m.candidateId))
      .map((m) => ({
        candidateId: String(m.candidateId),
        score: Math.max(0, Math.min(100, Number(m.score) || 0)),
        confidenceLabel: ['High', 'Medium', 'Low'].includes(m.confidenceLabel)
          ? m.confidenceLabel
          : 'Medium',
        reasoning: String(m.reasoning || ''),
        matchingClues: Array.isArray(m.matchingClues) ? m.matchingClues.map(String) : [],
        discrepancies: Array.isArray(m.discrepancies) ? m.discrepancies.map(String) : [],
        aiAnalyzed: true,
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);

    return { matches, aiAnalyzed: true };
  } catch (error) {
    return {
      matches: keywordFallbackMatch(sourceItem, candidates),
      aiAnalyzed: false,
      note: error.message,
    };
  }
}

module.exports = {
  findMatches,
};
