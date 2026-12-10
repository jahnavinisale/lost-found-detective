const geminiService = require('../services/geminiService');

const MIN_MATCH_SCORE = 25;
const MAX_MATCH_RESULTS = 5;
const MAX_AI_CANDIDATES = 12;
const MAX_AI_CANDIDATE_IMAGES = 5;
const HIGH_CONFIDENCE_SCORE = 70;
const MEDIUM_CONFIDENCE_SCORE = 45;
const RECENT_TIME_HOURS = 48;
const WEEK_TIME_HOURS = 168;
const TIME_RECENT_POINTS = 20;
const TIME_WEEK_POINTS = 12;
const TIME_UNKNOWN_POINTS = 5;
const MAX_TEXT_POINTS = 45;
const TEXT_HIT_POINTS = 15;
const MAX_LOC_POINTS = 25;
const LOC_HIT_POINTS = 13;
const IMAGE_BOTH_POINTS = 10;

function scoreToConfidenceLabel(score) {
  if (score >= HIGH_CONFIDENCE_SCORE) return 'High';
  if (score >= MEDIUM_CONFIDENCE_SCORE) return 'Medium';
  return 'Low';
}

const SYSTEM_PROMPT = `You are the Matcher Agent for "Lost & Found Detective".
Compare ONE source report against opposite-type candidate reports (lost vs found).
Use the English translated descriptions/locations (plus original text if needed) and evaluate EACH candidate across FOUR signals:
1. Image: visual similarity if images are attached (note if one or both lack images).
2. Text: description, category, brand, color, and clues.
3. Time: plausibility and proximity between lost time and found time.
4. Location: geographic or venue proximity.

NEVER invent or assume hidden private details. Use only the public fields and attached images.
Return valid JSON with this exact shape:
{
  "matches": [
    {
      "candidateId": "id from candidate list",
      "score": 0,
      "confidenceLabel": "High | Medium | Low",
      "reasons": [
        "Image: ...",
        "Text: ...",
        "Time: ...",
        "Location: ..."
      ],
      "reasoning": "concise 1-2 sentence overall match summary",
      "matchingClues": ["shared clues"],
      "discrepancies": ["notable differences if any"]
    }
  ]
}
Score every plausible candidate from 0 to 100 and include candidates with score >= 25, sorted highest score first.`;

function serializeForPrompt(item) {
  return {
    id: item.id,
    type: item.type,
    hasImage: Boolean(item.imageDiskPath || item.imageUrl),
    sourceLanguage: item.sourceLanguage || 'en',
    description: item.descriptionEn || item.description,
    originalDescription: item.description,
    location: item.locationEn || item.location,
    eventTime: item.eventTime,
    isUrgent: Boolean(item.isUrgent),
    aiProfile: item.aiProfile ? {
      category: item.aiProfile.category,
      itemName: item.aiProfile.itemName,
      colors: item.aiProfile.colors,
      brandOrModel: item.aiProfile.brandOrModel,
      publicClues: item.aiProfile.publicClues,
    } : null,
  };
}

function tokenize(text) {
  return new Set(
    String(text || '')
      .toLowerCase()
      .split(/\W+/)
      .filter((w) => w.length > 2)
  );
}

function computeTimeSignal(sourceItem, candidate) {
  const srcDate = new Date(sourceItem.eventTime);
  const candDate = new Date(candidate.eventTime);
  if (Number.isNaN(srcDate.getTime()) || Number.isNaN(candDate.getTime())) {
    return { points: TIME_UNKNOWN_POINTS, reason: 'Time: timestamps provided but could not be compared precisely.' };
  }

  const lostTime = sourceItem.type === 'lost' ? srcDate : candDate;
  const foundTime = sourceItem.type === 'found' ? srcDate : candDate;
  const diffHours = (foundTime - lostTime) / (1000 * 60 * 60);

  if (diffHours >= -1 && diffHours <= RECENT_TIME_HOURS) {
    return {
      points: TIME_RECENT_POINTS,
      reason: `Time: found time aligns within ${Math.max(0, Math.round(diffHours))}h of lost time.`,
    };
  }
  if (diffHours > RECENT_TIME_HOURS && diffHours <= WEEK_TIME_HOURS) {
    return {
      points: TIME_WEEK_POINTS,
      reason: `Time: found ${Math.round(diffHours / 24)} day(s) after lost report.`,
    };
  }
  return {
    points: 0,
    reason: diffHours < -1
      ? 'Time: found timestamp appears earlier than lost timestamp.'
      : 'Time: large time gap between reports.',
  };
}

function fallbackMatch(sourceItem, candidates) {
  const srcDesc = `${sourceItem.descriptionEn || sourceItem.description} ${sourceItem.description} ${sourceItem.aiProfile?.itemName || ''}`;
  const srcTextWords = tokenize(srcDesc);
  const srcLocWords = tokenize(`${sourceItem.locationEn || sourceItem.location} ${sourceItem.location}`);

  return candidates
    .map((candidate) => {
      const candText = `${candidate.descriptionEn || candidate.description} ${candidate.description} ${candidate.aiProfile?.itemName || ''}`.toLowerCase();
      const textHits = [...srcTextWords].filter((w) => candText.includes(w));
      const textPoints = Math.min(MAX_TEXT_POINTS, textHits.length * TEXT_HIT_POINTS);

      const candLoc = `${candidate.locationEn || candidate.location} ${candidate.location}`.toLowerCase();
      const locHits = [...srcLocWords].filter((w) => candLoc.includes(w));
      const locPoints = Math.min(MAX_LOC_POINTS, locHits.length * LOC_HIT_POINTS);

      const timeSignal = computeTimeSignal(sourceItem, candidate);

      const bothHaveImages = Boolean(
        (sourceItem.imageDiskPath || sourceItem.imageUrl) &&
        (candidate.imageDiskPath || candidate.imageUrl)
      );
      const imagePoints = bothHaveImages ? IMAGE_BOTH_POINTS : 0;
      const imageReason = bothHaveImages
        ? 'Image: both reports include photos (configure GEMINI_API_KEY for visual comparison).'
        : 'Image: visual comparison skipped because at least one report lacks a photo.';

      const score = Math.max(0, Math.min(100, textPoints + locPoints + timeSignal.points + imagePoints));
      const reasons = [
        imageReason,
        textHits.length
          ? `Text: shared terms (${textHits.slice(0, 4).join(', ')}).`
          : 'Text: minimal keyword overlap.',
        timeSignal.reason,
        locHits.length
          ? `Location: matching place terms (${locHits.slice(0, 3).join(', ')}).`
          : 'Location: different location wording.',
      ];

      return {
        candidateId: candidate.id,
        score,
        confidenceLabel: scoreToConfidenceLabel(score),
        reasons,
        reasoning: reasons.join(' '),
        matchingClues: [...textHits.slice(0, 3), ...locHits.slice(0, 2)],
        discrepancies: [],
        aiAnalyzed: false,
      };
    })
    .filter((m) => m.score >= MIN_MATCH_SCORE)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_MATCH_RESULTS);
}

/**
 * Compares a source report against open opposite-type reports using Gemini AI or keyword fallback.
 * @param {object} sourceItem
 * @param {object[]} allRawItems
 * @returns {Promise<{ matches: object[], candidatesChecked: number, aiAnalyzed: boolean, note?: string }>}
 */
async function findMatches(sourceItem, allRawItems) {
  const oppositeType = sourceItem.type === 'lost' ? 'found' : 'lost';
  const candidates = allRawItems.filter(
    (item) =>
      item.id !== sourceItem.id &&
      item.type === oppositeType &&
      item.status !== 'resolved' &&
      item.status !== 'returned'
  );

  if (candidates.length === 0) {
    return { matches: [], candidatesChecked: 0, aiAnalyzed: geminiService.isConfigured() };
  }

  if (!geminiService.isConfigured()) {
    return {
      matches: fallbackMatch(sourceItem, candidates),
      candidatesChecked: candidates.length,
      aiAnalyzed: false,
    };
  }

  const topCandidates = candidates.slice(0, MAX_AI_CANDIDATES);
  const images = [];
  if (sourceItem.imageDiskPath) {
    images.push({ label: `Source report ${sourceItem.id}`, path: sourceItem.imageDiskPath });
  }
  for (const cand of topCandidates.slice(0, MAX_AI_CANDIDATE_IMAGES)) {
    if (cand.imageDiskPath) {
      images.push({ label: `Candidate ${cand.id}`, path: cand.imageDiskPath });
    }
  }

  const userPrompt = JSON.stringify(
    {
      sourceItem: serializeForPrompt(sourceItem),
      candidates: topCandidates.map(serializeForPrompt),
    },
    null,
    2
  );

  try {
    const result = await geminiService.generateJson({
      systemPrompt: SYSTEM_PROMPT,
      userPrompt,
      images,
    });

    const validIds = new Set(topCandidates.map((c) => c.id));
    const matches = (Array.isArray(result.matches) ? result.matches : [])
      .filter((m) => validIds.has(m.candidateId))
      .map((m) => {
        const score = Math.max(0, Math.min(100, Number(m.score) || 0));
        const reasons = Array.isArray(m.reasons) ? m.reasons.map(String).slice(0, 6) : [];
        return {
          candidateId: String(m.candidateId),
          score,
          confidenceLabel: ['High', 'Medium', 'Low'].includes(m.confidenceLabel)
            ? m.confidenceLabel
            : scoreToConfidenceLabel(score),
          reasons,
          reasoning: String(m.reasoning || reasons.join(' ')),
          matchingClues: Array.isArray(m.matchingClues) ? m.matchingClues.map(String) : [],
          discrepancies: Array.isArray(m.discrepancies) ? m.discrepancies.map(String) : [],
          aiAnalyzed: true,
        };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_MATCH_RESULTS);

    return { matches, candidatesChecked: topCandidates.length, aiAnalyzed: true };
  } catch (error) {
    return {
      matches: fallbackMatch(sourceItem, candidates),
      candidatesChecked: candidates.length,
      aiAnalyzed: false,
      note: error.message,
    };
  }
}

module.exports = {
  findMatches,
};
