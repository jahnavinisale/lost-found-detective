const geminiService = require('../services/geminiService');
const privacyService = require('../services/privacyService');

const QUESTION_SYSTEM_PROMPT = `You are the Verifier Agent for "Lost & Found Detective".
Generate EXACTLY 3 targeted ownership verification questions for a claimant trying to claim a FOUND item.
Base your questions on the confidential private details (marks, contents, engraving, weight, design, hidden traits) and optional item photo.

CRITICAL SECURITY RULES:
- NEVER reveal, quote, hint at, or leak any answer or specific secret detail inside the questions!
- If the item is high-value/privacy-protected, focus questions on engraving, weight, design/pattern, serial/hallmark traits, or specific hidden contents.
- Return valid JSON with this exact shape:
{
  "questions": [
    "Question 1...",
    "Question 2...",
    "Question 3..."
  ]
}`;

const SCORING_SYSTEM_PROMPT = `You are the Verifier Agent for "Lost & Found Detective".
Score a claimant's answers to 3 verification questions AND any submitted ownership proof (bill/receipt/old photo or proof description) against the finder's confidential private details and optional item photo.

CRITICAL SECURITY RULES:
- NEVER reveal, quote, hint at, or expose ANY of the finder's private details in any feedback!
- Never output any government ID numbers.
- Score each question 0-100 and give an overall score 0-100.
- Verdict rules: "verified" if overall score >= 70, "partial" if 40-69, "mismatch" if < 40.

Return valid JSON with this exact shape:
{
  "score": 0,
  "verdict": "verified | partial | mismatch",
  "questionScores": [
    { "score": 0, "feedback": "short non-leaking assessment for Q1" },
    { "score": 0, "feedback": "short non-leaking assessment for Q2" },
    { "score": 0, "feedback": "short non-leaking assessment for Q3" }
  ],
  "feedback": "1-2 sentence non-leaking summary"
}`;

function buildFallbackQuestions(foundItem) {
  if (foundItem.privacyProtected) {
    return [
      'Describe any hidden engraving, inscription, hallmark, or custom marking on the item.',
      'State the approximate weight, denomination, storage capacity, or exact material/edition.',
      'Describe the specific design pattern, inner lining/contents, or attach/describe a bill or old photo.',
    ];
  }

  const hasPrivate = Boolean((foundItem.privateDetails || '').trim());
  if (hasPrivate) {
    return [
      'Describe any specific physical marks, scratches, or wear on the item and exactly where they are located.',
      'List any contents, accessories, or items kept inside or attached to it (including colors or types).',
      'Mention any personalized identifiers such as initials, stickers, engravings, cards, or custom marks.',
    ];
  }

  return [
    'Describe the exact area or circumstance where you believe this item was lost.',
    'What distinguishing brand, wear pattern, or accessory helps identify this item as yours?',
    'Name any personal details or items associated with it that are not obvious at a glance.',
  ];
}

function fallbackScoreAnswers(foundItem, questions, answers, { proofFileDiskPath = null, proofNote = '' } = {}) {
  const secretText = String(foundItem.privateDetails || '').toLowerCase();
  const secretTokens = new Set(
    secretText
      .split(/\W+/)
      .filter((w) => w.length >= 3)
  );

  if (!secretTokens.size) {
    return {
      score: 50,
      verdict: 'partial',
      questionScores: questions.map((question) => ({
        question,
        score: 50,
        feedback: 'Answer recorded; finder did not register secret marks for automatic comparison.',
      })),
      feedback: 'No confidential marks were registered by the finder. Manual confirmation is recommended.',
      aiAnalyzed: false,
    };
  }

  const combinedAnswerTokens = new Set(
    `${answers.join(' ')} ${proofNote}`
      .toLowerCase()
      .split(/\W+/)
      .filter((w) => w.length >= 3)
  );

  const totalHits = [...secretTokens].filter((t) => combinedAnswerTokens.has(t)).length;
  const proofBonus = foundItem.privacyProtected && (proofFileDiskPath || proofNote.trim()) ? 12 : 0;
  const overallScore = Math.min(
    100,
    Math.round((totalHits / Math.max(2, secretTokens.size * 0.6)) * 100) + (totalHits > 0 ? proofBonus : 0)
  );

  const questionScores = questions.map((question, idx) => {
    const qTokens = new Set(
      String(answers[idx] || '')
        .toLowerCase()
        .split(/\W+/)
        .filter((w) => w.length >= 3)
    );
    const hits = [...secretTokens].filter((t) => qTokens.has(t)).length;
    const qScore = hits > 0 ? Math.min(100, hits * 35 + 30) : 15;
    return {
      question,
      score: qScore,
      feedback: hits > 0
        ? 'Details provided align with the confidential record.'
        : 'Answer did not match recorded confidential traits.',
    };
  });

  const verdict = overallScore >= 70 ? 'verified' : overallScore >= 40 ? 'partial' : 'mismatch';
  const feedback = verdict === 'verified'
    ? 'Your answers strongly align with the finder’s confidential record.'
    : verdict === 'partial'
      ? 'Some details match, while other confidential specifics could not be confirmed.'
      : 'Your answers did not sufficiently match the confidential marks and contents.';

  return {
    score: overallScore,
    verdict,
    questionScores,
    feedback,
    aiAnalyzed: false,
  };
}

async function generateQuestions(foundItem) {
  const privateDetails = (foundItem.privateDetails || '').trim();
  if (!geminiService.isConfigured()) {
    return {
      questions: buildFallbackQuestions(foundItem),
      aiAnalyzed: false,
    };
  }

  const userPrompt = [
    `Found Item Category: ${foundItem.aiProfile?.category || foundItem.highValueCategory || 'Item'}`,
    `Privacy-Protected High-Value Mode: ${foundItem.privacyProtected ? 'YES (ask about engraving, weight, design, or hidden traits)' : 'NO'}`,
    `Found Item Description: ${foundItem.description}`,
    `Location: ${foundItem.location}`,
    `Time: ${foundItem.eventTime}`,
    privateDetails
      ? `CONFIDENTIAL PRIVATE DETAILS (DO NOT REVEAL IN QUESTIONS): ${privateDetails}`
      : 'No confidential private details provided; base 3 questions on public description and photo.',
  ].join('\n');

  try {
    const result = await geminiService.generateJson({
      systemPrompt: QUESTION_SYSTEM_PROMPT,
      userPrompt,
      imagePath: foundItem.imageDiskPath || null,
    });

    const questions = Array.isArray(result.questions)
      ? result.questions.map((q) => privacyService.redactIdNumbers(String(q || '').trim())).filter(Boolean).slice(0, 3)
      : [];

    if (questions.length < 3) {
      const defaults = buildFallbackQuestions(foundItem);
      while (questions.length < 3) {
        questions.push(defaults[questions.length]);
      }
    }

    return { questions, aiAnalyzed: true };
  } catch {
    return {
      questions: buildFallbackQuestions(foundItem),
      aiAnalyzed: false,
    };
  }
}

async function scoreAnswers(foundItem, questions, answers, { proofFileDiskPath = null, proofNote = '' } = {}) {
  const privateDetails = (foundItem.privateDetails || '').trim();

  if (!privateDetails || !geminiService.isConfigured()) {
    return fallbackScoreAnswers(foundItem, questions, answers, { proofFileDiskPath, proofNote });
  }

  const qaPairs = questions.map((q, i) => ({
    question: q,
    claimantAnswer: answers[i] || '',
  }));

  const userPrompt = JSON.stringify(
    {
      privacyProtected: Boolean(foundItem.privacyProtected),
      publicDescription: foundItem.privacyProtected ? 'Hidden high-value item' : foundItem.description,
      location: foundItem.broadArea || foundItem.location,
      eventTime: foundItem.eventDate || foundItem.eventTime,
      confidentialFinderPrivateDetails: privateDetails,
      claimantResponses: qaPairs,
      claimantProofNote: proofNote || 'None',
      claimantProofImageAttached: Boolean(proofFileDiskPath),
    },
    null,
    2
  );

  const images = [];
  if (foundItem.imageDiskPath) {
    images.push({ label: 'Found item photo (confidential)', path: foundItem.imageDiskPath });
  }
  if (proofFileDiskPath) {
    images.push({ label: 'Claimant ownership proof (bill or old photo)', path: proofFileDiskPath });
  }

  try {
    const result = await geminiService.generateJson({
      systemPrompt: SCORING_SYSTEM_PROMPT,
      userPrompt,
      images,
    });

    const score = Math.max(0, Math.min(100, Math.round(Number(result.score) || 0)));
    const verdict = score >= 70 ? 'verified' : score >= 40 ? 'partial' : 'mismatch';

    const questionScores = questions.map((question, idx) => {
      const entry = Array.isArray(result.questionScores) ? result.questionScores[idx] : null;
      return {
        question,
        score: Math.max(0, Math.min(100, Math.round(Number(entry?.score) || score))),
        feedback: privacyService.redactIdNumbers(String(entry?.feedback || 'Assessed against confidential record.')),
      };
    });

    return {
      score,
      verdict,
      questionScores,
      feedback: privacyService.redactIdNumbers(String(result.feedback || 'Verification scoring complete.')),
      aiAnalyzed: true,
    };
  } catch {
    return fallbackScoreAnswers(foundItem, questions, answers, { proofFileDiskPath, proofNote });
  }
}

module.exports = {
  generateQuestions,
  scoreAnswers,
};
