const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const config = require('../src/config');
const geminiService = require('../src/services/geminiService');
const urgencyService = require('../src/services/urgencyService');

const ROOT = path.resolve(__dirname, '..');
const SAMPLE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

function cleanWorkspaceArtifacts() {
  fs.mkdirSync(config.dataDir, { recursive: true });
  fs.writeFileSync(
    config.dataFile,
    JSON.stringify({ items: [], claims: [], notifications: [], activityLog: [] }, null, 2),
    'utf8'
  );
  fs.rmSync(config.uploadsDir, { recursive: true, force: true });
}

test('translation JSON files exist for all 5 languages with identical keys', () => {
  const langs = ['en', 'kn', 'hi', 'ta', 'te'];
  const enBundle = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'public', 'i18n', 'en.json'), 'utf8')
  );
  const enKeys = Object.keys(enBundle).sort();

  for (const lang of langs) {
    const bundle = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'public', 'i18n', `${lang}.json`), 'utf8')
    );
    assert.deepEqual(Object.keys(bundle).sort(), enKeys, `Keys mismatch in ${lang}.json`);
    assert.ok(bundle.caseSolvedStamp && bundle.scanningClues && bundle.caseTimelineTitle);
    assert.ok(bundle.heroHeadline && bundle.howItWorksTitle && bundle.wizardStep1Label);
  }
});

test('CSS, HTML, icons, and nightCityBg include multi-page routing, 4-layer night city, victory game, reduced-motion, and accessibility', () => {
  const css = fs.readFileSync(path.join(ROOT, 'public', 'css', 'styles.css'), 'utf8');
  const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
  const bgJs = fs.readFileSync(path.join(ROOT, 'public', 'js', 'nightCityBg.js'), 'utf8');
  const gameJs = fs.readFileSync(path.join(ROOT, 'public', 'js', 'victoryGame.js'), 'utf8');
  const appJs = fs.readFileSync(path.join(ROOT, 'public', 'js', 'app.js'), 'utf8');
  const iconsJs = fs.readFileSync(path.join(ROOT, 'public', 'js', 'icons.js'), 'utf8');
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /@media \(min-width: 640px\)/);
  assert.match(css, /@media \(min-width: 980px\)/);
  assert.match(css, /overflow-wrap:\s*anywhere/);
  assert.match(css, /backdrop-filter:\s*blur/);
  assert.match(css, /:focus-visible/);
  assert.match(css, /\.bg-aurora/);
  assert.match(css, /\.bg-constellation/);
  assert.match(css, /\.bg-flashlight/);
  assert.match(css, /\.bg-skyline-wrap/);
  assert.match(css, /\.scanner-panel/);
  assert.match(css, /\.radar-sweep/);
  assert.match(css, /\.score-ring/);
  assert.match(css, /\.timeline-step/);
  assert.match(css, /\.solved-stamp/);
  assert.match(css, /\.confetti-piece/);
  assert.match(css, /\.victory-unlock-card/);
  assert.match(css, /\.site-footer/);
  assert.match(css, /\.mobile-nav-drawer/);
  assert.match(css, /\.state-panel/);
  assert.match(css, /\.safety-grid/);
  assert.match(css, /#F8FAFC/i);
  assert.match(css, /#FFFFFF/i);
  assert.match(css, /#2563EB/i);
  assert.match(css, /#0F172A/i);
  assert.match(css, /#475569/i);
  assert.match(css, /#16A34A/i);
  assert.match(css, /#F59E0B/i);
  assert.match(html, /class="skip-link"/);
  assert.match(html, /id="mainContent"/);
  assert.match(html, /aria-pressed="true"/);
  assert.match(html, /aria-selected="true"/);
  assert.match(html, /id="nightCityBg"/);
  assert.match(html, /rel="icon"[^>]*href="\/favicon\.svg"/);
  assert.ok(fs.existsSync(path.join(ROOT, 'public', 'favicon.svg')));
  assert.match(html, /data-icon="brandLogo"/);
  assert.match(iconsJs, /export function brandLogoSvg/);
  assert.match(html, /id="clueConstellationCanvas"/);
  assert.match(html, /id="victoryGameModal"/);
  assert.match(html, /id="victoryGameCanvas"/);
  assert.match(html, /class="hero /);
  assert.match(html, /class="how-section /);
  assert.match(html, /id="wizardProgressFill"/);
  assert.match(html, /id="confettiLayer"/);
  assert.match(html, /id="mobileMenuBtn"/);
  assert.match(html, /id="mobileNavDrawer"/);
  assert.match(html, /class="site-footer"/);
  assert.match(html, /id="clearMyCasesBtn"/);
  assert.match(html, /id="clearConfirmBox"/);
  for (const page of ['home', 'report', 'cases', 'my-cases', 'notifications', 'activity', 'safety']) {
    assert.ok(html.includes(`data-page="${page}"`), `Missing page section for ${page}`);
  }
  assert.match(bgJs, /visibilitychange/);
  assert.match(bgJs, /prefers-reduced-motion: reduce/);
  assert.match(gameJs, /ArrowLeft/);
  assert.match(gameJs, /touchmove/);
  assert.match(gameJs, /pointermove/);
  assert.match(gameJs, /prefers-reduced-motion: reduce/);
  assert.match(appJs, /hasRedeemedHandover/);
  assert.match(appJs, /hashchange/);
  assert.match(appJs, /hydrateSvgIcons/);
  assert.match(iconsJs, /export function iconSvg/);
  assert.match(iconsJs, /export function hydrateSvgIcons/);

  const publicFilesToCheck = [
    path.join(ROOT, 'public', 'index.html'),
    ...fs.readdirSync(path.join(ROOT, 'public', 'js')).map((f) => path.join(ROOT, 'public', 'js', f)),
    ...fs.readdirSync(path.join(ROOT, 'public', 'i18n')).map((f) => path.join(ROOT, 'public', 'i18n', f)),
  ];
  for (const filePath of publicFilesToCheck) {
    const content = fs.readFileSync(filePath, 'utf8');
    assert.equal(content.includes('GEMINI_API_KEY'), false, `Developer wording leaked in ${filePath}`);
  }
});

test('urgencyService flags ID cards, medicines, and keys across languages', () => {
  assert.equal(urgencyService.detectUrgency('Lost my Aadhaar ID card').isUrgent, true);
  assert.equal(urgencyService.detectUrgency('Found diabetes medicine inhaler').urgencyCategory, 'medicine');
  assert.equal(urgencyService.detectUrgency('Bike keys with keychain').urgencyCategory, 'keys');
  assert.equal(urgencyService.detectUrgency('ನನ್ನ ಗುರುತಿನ ಚೀಟಿ ಕಳೆದಿದೆ').isUrgent, true);
  assert.equal(urgencyService.detectUrgency('मेरी दवा की बोतल').isUrgent, true);
  assert.equal(urgencyService.detectUrgency('Blue cotton umbrella').isUrgent, false);
});

test('end-to-end multilingual matching, urgency ordering, PII hiding, 3-question verifier, handover, and mark-as-returned', async () => {
  cleanWorkspaceArtifacts();

  // Stub Gemini calls deterministically so tests verify translation, PII detection,
  // matching, 3-question verification, and never leaking privateDetails.
  const originalIsConfigured = geminiService.isConfigured;
  const originalGenerateJson = geminiService.generateJson;
  const geminiPromptsSeen = [];

  geminiService.isConfigured = () => true;
  geminiService.generateJson = async ({ systemPrompt, userPrompt }) => {
    geminiPromptsSeen.push({ systemPrompt, userPrompt });

    if (systemPrompt.includes('translate public Lost & Found')) {
      const input = JSON.parse(userPrompt);
      if (input.description.includes('ಕಪ್ಪು')) {
        return {
          detectedLanguage: 'kn',
          descriptionEn: 'Lost black leather wallet with keys',
          locationEn: 'Central Library Desk',
        };
      }
      return {
        detectedLanguage: input.hintLanguage || 'en',
        descriptionEn: input.description,
        locationEn: input.location,
      };
    }

    if (systemPrompt.includes('Translate each string')) {
      const arr = JSON.parse(userPrompt);
      return { translations: arr.map((s) => `[kn] ${s}`) };
    }

    if (systemPrompt.includes('Intake Profiler Agent')) {
      const showsCard = userPrompt.includes('bank card') || userPrompt.includes('phone number');
      const isUrgent = /key|medicine|id card/i.test(userPrompt);
      return {
        category: showsCard ? 'Document' : isUrgent ? 'Keys' : 'Accessory',
        itemName: showsCard ? 'Bank Card Photo' : isUrgent ? 'Wallet & Keys' : 'Blue Scarf',
        colors: ['black'],
        brandOrModel: 'Generic',
        publicClues: ['Reported on campus'],
        summary: 'Summary of reported item',
        isUrgent,
        urgencyCategory: isUrgent ? 'keys' : null,
        sensitiveMedia: {
          detected: showsCard,
          types: showsCard ? ['bank_card'] : [],
          warning: showsCard ? 'Contains bank card details.' : '',
        },
      };
    }

    if (systemPrompt.includes('Matcher Agent')) {
      const payload = JSON.parse(userPrompt);
      const firstCand = payload.candidates[0];
      return {
        matches: firstCand
          ? [
              {
                candidateId: firstCand.id,
                score: 92,
                confidenceLabel: 'High',
                reasons: [
                  'Image: Similar dark item shape.',
                  'Text: Both describe a black leather wallet with keys.',
                  'Time: Found shortly after lost time.',
                  'Location: Both at Central Library Desk.',
                ],
                reasoning: 'Strong match across image, text, time, and location.',
                matchingClues: ['black', 'wallet', 'library'],
                discrepancies: [],
              },
            ]
          : [],
      };
    }

    if (systemPrompt.includes('Generate EXACTLY 3 targeted ownership verification questions')) {
      return {
        questions: [
          'What physical mark or scratch is on the exterior?',
          'What small item is kept inside?',
          'Are there any initials or custom tag?',
        ],
      };
    }

    if (systemPrompt.includes('Score a claimant\'s answers')) {
      const payload = JSON.parse(userPrompt);
      const joined = payload.claimantResponses.map((r) => r.claimantAnswer).join(' ').toLowerCase();
      const matched = joined.includes('scratch') && joined.includes('keychain') && joined.includes('mk');
      const score = matched ? 95 : 20;
      return {
        score,
        verdict: matched ? 'verified' : 'mismatch',
        questionScores: payload.claimantResponses.map((_, i) => ({
          score,
          feedback: matched ? `Q${i + 1} matches confidential record.` : `Q${i + 1} did not match.`,
        })),
        feedback: matched
          ? 'All 3 answers align with confidential details.'
          : 'Answers did not match confidential details.',
      };
    }

    throw new Error('Unexpected Gemini prompt in test');
  };

  const app = require('../server');
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));

  try {
    const { port } = server.address();
    const base = `http://127.0.0.1:${port}`;
    const secret = 'Scratch near clasp, red keychain inside, initials MK';

    // 1. Non-urgent found item first
    const scarfFd = new FormData();
    scarfFd.append('type', 'found');
    scarfFd.append('description', 'Blue wool scarf left on bench');
    scarfFd.append('location', 'North Park');
    scarfFd.append('eventTime', '2026-12-10T08:00');
    const scarfRes = await fetch(`${base}/api/items`, { method: 'POST', body: scarfFd });
    assert.equal(scarfRes.status, 201);

    // 2. Urgent found item with privateDetails
    const foundFd = new FormData();
    foundFd.append('type', 'found');
    foundFd.append('description', 'Black leather wallet with house keys');
    foundFd.append('location', 'Central Library Desk');
    foundFd.append('eventTime', '2026-12-10T10:30');
    foundFd.append('reporterName', 'Sam');
    foundFd.append('privateDetails', secret);
    foundFd.append('image', new Blob([SAMPLE_PNG], { type: 'image/png' }), 'wallet.png');
    const foundRes = await fetch(`${base}/api/items`, { method: 'POST', body: foundFd });
    assert.equal(foundRes.status, 201);
    const foundJson = await foundRes.json();
    assert.equal(foundJson.item.isUrgent, true);
    assert.equal(foundJson.item.hasPrivateDetails, true);
    assert.equal(foundJson.item.privateDetails, undefined);

    // Verify privateDetails was NEVER sent to translation prompt
    const translationCalls = geminiPromptsSeen.filter((p) =>
      p.systemPrompt.includes('translate public Lost & Found')
    );
    assert.equal(
      translationCalls.some((c) => c.userPrompt.includes('Scratch near clasp')),
      false,
      'privateDetails must never be translated'
    );

    // 3. Sensitive photo report -> public imageUrl hidden & warning set
    const bankFd = new FormData();
    bankFd.append('type', 'found');
    bankFd.append('description', 'Found bank card near ATM');
    bankFd.append('location', 'Main Gate ATM');
    bankFd.append('eventTime', '2026-12-10T10:40');
    bankFd.append('image', new Blob([SAMPLE_PNG], { type: 'image/png' }), 'card.png');
    const bankRes = await fetch(`${base}/api/items`, { method: 'POST', body: bankFd });
    assert.equal(bankRes.status, 201);
    const bankJson = await bankRes.json();
    assert.equal(bankJson.item.sensitiveImageDetected, true);
    assert.equal(bankJson.item.publicImageHidden, true);
    assert.equal(bankJson.item.imageUrl, null);

    // 4. Urgent Kannada lost report -> translated to English for matching, original kept
    const lostFd = new FormData();
    lostFd.append('type', 'lost');
    lostFd.append('sourceLanguage', 'kn');
    lostFd.append('description', 'ಕಪ್ಪು ಚರ್ಮದ ಪರ್ಸ್ ಮತ್ತು ಕೀಲಿ ಕಳೆದಿದೆ');
    lostFd.append('location', 'ಕೇಂದ್ರ ಗ್ರಂಥಾಲಯ');
    lostFd.append('eventTime', '2026-12-10T09:45');
    lostFd.append('image', new Blob([SAMPLE_PNG], { type: 'image/png' }), 'lost.png');
    const lostRes = await fetch(`${base}/api/items`, { method: 'POST', body: lostFd });
    assert.equal(lostRes.status, 201);
    const lostJson = await lostRes.json();
    assert.equal(lostJson.item.description, 'ಕಪ್ಪು ಚರ್ಮದ ಪರ್ಸ್ ಮತ್ತು ಕೀಲಿ ಕಳೆದಿದೆ');
    assert.equal(lostJson.item.descriptionEn, 'Lost black leather wallet with keys');
    assert.equal(lostJson.matches[0].score, 92);

    // 5. GET /api/items?lang=kn returns urgent open items BEFORE non-urgent open items
    const listRes = await fetch(`${base}/api/items?lang=kn`);
    const listJson = await listRes.json();
    const firstNonUrgentIdx = listJson.items.findIndex((i) => !i.isUrgent);
    const lastUrgentIdx = listJson.items.reduce((acc, i, idx) => (i.isUrgent ? idx : acc), -1);
    assert.ok(lastUrgentIdx < firstNonUrgentIdx, 'Urgent items must appear before non-urgent items');

    // Detail in Kannada localizes match reasons while hiding privateDetails
    const detailRes = await fetch(`${base}/api/items/${lostJson.item.id}?lang=kn`);
    const detailText = await detailRes.text();
    assert.equal(detailText.includes('Scratch near clasp'), false);
    const detailJson = JSON.parse(detailText);
    assert.ok(detailJson.matches[0].reasons[0].startsWith('[kn] '));

    // 6. 3-question Verifier + Notifier one-time handover code
    const startRes = await fetch(`${base}/api/items/${foundJson.item.id}/claims/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ claimantName: 'Pat' }),
    });
    assert.equal(startRes.status, 201);
    const startJson = await startRes.json();
    assert.equal(startJson.claim.questions.length, 3);

    const ansRes = await fetch(
      `${base}/api/items/${foundJson.item.id}/claims/${startJson.claim.id}/answer`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          answers: ['Scratch near clasp', 'Red keychain inside', 'Initials MK'],
        }),
      }
    );
    assert.equal(ansRes.status, 200);
    const ansJson = await ansRes.json();
    assert.equal(ansJson.claim.verdict, 'verified');
    assert.match(ansJson.handoverCode, /^HND-/);

    // 7. Redeem one-time code once, reject reuse
    const redeem1 = await fetch(`${base}/api/items/${foundJson.item.id}/handover/redeem`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ handoverCode: ansJson.handoverCode }),
    });
    assert.equal(redeem1.status, 200);

    const redeem2 = await fetch(`${base}/api/items/${foundJson.item.id}/handover/redeem`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ handoverCode: ansJson.handoverCode }),
    });
    assert.equal(redeem2.status, 409);

    // 8. Mark as returned closes the case
    const returnRes = await fetch(`${base}/api/items/${foundJson.item.id}/return`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        reporterToken: foundJson.reporterToken,
        returnNote: 'Returned at front desk',
      }),
    });
    assert.equal(returnRes.status, 200);
    const returnJson = await returnRes.json();
    assert.equal(returnJson.item.status, 'returned');

    // 9. Notifications & Activity log contain all agents and zero privateDetails
    const [notifText, actText] = await Promise.all([
      fetch(`${base}/api/notifications`).then((r) => r.text()),
      fetch(`${base}/api/activity`).then((r) => r.text()),
    ]);
    assert.equal(notifText.includes('Scratch near clasp'), false);
    assert.equal(actText.includes('Scratch near clasp'), false);

    const agents = new Set(JSON.parse(actText).activities.map((a) => a.agent));
    for (const expectedAgent of ['Intake', 'Orchestrator', 'Matcher', 'Verifier', 'Notifier']) {
      assert.ok(agents.has(expectedAgent), `Missing activity log for ${expectedAgent}`);
    }
  } finally {
    geminiService.isConfigured = originalIsConfigured;
    geminiService.generateJson = originalGenerateJson;
    server.close();
    cleanWorkspaceArtifacts();
  }
});

test('privacyService detects high-value categories and redacts ID numbers', () => {
  const privacyService = require('../src/services/privacyService');
  assert.equal(privacyService.detectHighValue('22k Gold ring').highValueCategory, 'gold');
  assert.equal(privacyService.detectHighValue('Diamond necklace jewellery').highValueCategory, 'jewellery');
  assert.equal(privacyService.detectHighValue('Envelope with cash 5000').highValueCategory, 'cash');
  assert.equal(privacyService.detectHighValue('MacBook Pro laptop').highValueCategory, 'electronics');
  assert.equal(privacyService.detectHighValue('Original Passport document').highValueCategory, 'documents');
  assert.equal(privacyService.detectHighValue('Blue umbrella').isHighValue, false);

  const redacted = privacyService.redactIdNumbers('Aadhaar 1234 5678 9012 PAN ABCDE1234F Passport No: Z9988776');
  assert.equal(redacted.includes('1234'), false);
  assert.equal(redacted.includes('ABCDE1234F'), false);
  assert.equal(redacted.includes('Z9988776'), false);
});

test('privacy-protected high-value mode enforces server redaction, hidden matches, 3-attempt limit, in-person desk gate, no ID storage, and proof deletion', async () => {
  cleanWorkspaceArtifacts();

  const originalIsConfigured = geminiService.isConfigured;
  geminiService.isConfigured = () => false;

  const app = require('../server');
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));

  try {
    const { port } = server.address();
    const base = `http://127.0.0.1:${port}`;
    const forbiddenValues = [
      'Cartier',
      'Room 302',
      'Floor 3',
      '14:25',
      'priya-finder@example.com',
      'AR 2024',
      '18.5g',
      '1234 5678 9012',
      'ABCDE1234F',
      '/uploads/item-',
    ];

    // 1. Report high-value gold item (auto-detected) with sensitive details & attempted ID numbers
    const foundFd = new FormData();
    foundFd.append('type', 'found');
    foundFd.append('description', '22k Cartier gold bangle with Aadhaar 1234 5678 9012');
    foundFd.append('location', 'Science Block, Floor 3, Room 302');
    foundFd.append('eventTime', '2026-12-10T14:25');
    foundFd.append('reporterName', 'priya-finder@example.com');
    foundFd.append('privateDetails', 'Engraved AR 2024, weight 18.5g, floral clasp, PAN ABCDE1234F');
    foundFd.append('image', new Blob([SAMPLE_PNG], { type: 'image/png' }), 'bangle.png');

    const foundRes = await fetch(`${base}/api/items`, { method: 'POST', body: foundFd });
    assert.equal(foundRes.status, 201);
    const foundText = await foundRes.text();
    const foundJson = JSON.parse(foundText);
    const foundId = foundJson.item.id;

    assert.equal(foundJson.item.privacyProtected, true);
    assert.equal(foundJson.item.highValueCategory, 'gold');
    assert.equal(foundJson.item.imageUrl, null);
    assert.equal(foundJson.item.publicImageHidden, true);
    assert.equal(foundJson.item.reporterName, 'Protected Reporter');
    assert.equal(foundJson.item.eventTime, '2026-12-10');
    assert.ok(foundJson.item.broadArea.includes('Science Block'));
    assert.equal(foundJson.item.broadArea.includes('302'), false);

    // Report matching lost gold bangle (manual flag too)
    const lostFd = new FormData();
    lostFd.append('type', 'lost');
    lostFd.append('privacyProtected', 'true');
    lostFd.append('description', 'Lost Cartier gold bangle');
    lostFd.append('location', 'Science Block Lobby');
    lostFd.append('eventTime', '2026-12-10T13:00');
    lostFd.append('reporterName', 'owner@example.com');
    const lostRes = await fetch(`${base}/api/items`, { method: 'POST', body: lostFd });
    assert.equal(lostRes.status, 201);
    const lostJson = await lostRes.json();
    assert.deepEqual(lostJson.matches, []);
    assert.equal(lostJson.item.matchesHiddenUntilVerified, true);

    // Search oracle must NOT return protected item when searching distinctive/exact words
    const searchSecretRes = await fetch(`${base}/api/items?q=Cartier`);
    const searchSecretJson = await searchSecretRes.json();
    assert.equal(searchSecretJson.items.length, 0);

    const searchRoomRes = await fetch(`${base}/api/items?q=302`);
    const searchRoomJson = await searchRoomRes.json();
    assert.equal(searchRoomJson.items.length, 0);

    // 2. Verify NO private fields appear across any API endpoint
    const endpointsToCheck = [
      foundText,
      await fetch(`${base}/api/items`).then((r) => r.text()),
      await fetch(`${base}/api/items/${foundId}`).then((r) => r.text()),
      await fetch(`${base}/api/items/${foundId}/investigate`, { method: 'POST' }).then((r) => r.text()),
      await fetch(`${base}/api/items/${foundId}/claims`).then((r) => r.text()),
      await fetch(`${base}/api/notifications`).then((r) => r.text()),
      await fetch(`${base}/api/activity`).then((r) => r.text()),
    ];

    for (const payload of endpointsToCheck) {
      for (const forbidden of forbiddenValues) {
        assert.equal(
          payload.includes(forbidden),
          false,
          `Forbidden private value "${forbidden}" leaked in API response`
        );
      }
    }

    // Confirm raw store JSON never saved raw ID numbers either
    const rawStoreText = fs.readFileSync(config.dataFile, 'utf8');
    assert.equal(rawStoreText.includes('1234 5678 9012'), false);
    assert.equal(rawStoreText.includes('ABCDE1234F'), false);

    // 3. Attempt 1 (wrong answers with proof) -> mismatch
    const start1 = await fetch(`${base}/api/items/${foundId}/claims/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ claimantName: 'Wrong Claimant' }),
    }).then((r) => r.json());
    assert.equal(start1.claim.questions.length, 3);

    const wrongFd = new FormData();
    wrongFd.append('answers', JSON.stringify(['No engraving', '10 grams', 'Plain band']));
    wrongFd.append('proofNote', 'Lost my bill');
    const ans1 = await fetch(`${base}/api/items/${foundId}/claims/${start1.claim.id}/answer`, {
      method: 'POST',
      body: wrongFd,
    }).then((r) => r.json());
    assert.equal(ans1.claim.verdict, 'mismatch');
    assert.equal(ans1.handoverCode, null);

    // 4. Attempt 2: missing proof -> rejected 400; with proof file + matching answers -> pending_in_person
    const start2 = await fetch(`${base}/api/items/${foundId}/claims/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ claimantName: 'Owner Ananya' }),
    }).then((r) => r.json());

    const noProofRes = await fetch(`${base}/api/items/${foundId}/claims/${start2.claim.id}/answer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answers: ['Engraved AR 2024', '18.5g', 'Floral clasp'] }),
    });
    assert.equal(noProofRes.status, 400);

    const goodFd = new FormData();
    goodFd.append('answers', JSON.stringify(['Engraved AR 2024', 'Weight 18.5g', 'Floral clasp design']));
    goodFd.append('proofNote', 'Original jeweller bill');
    goodFd.append('proofFile', new Blob([SAMPLE_PNG], { type: 'image/png' }), 'bill.png');
    const ans2Res = await fetch(`${base}/api/items/${foundId}/claims/${start2.claim.id}/answer`, {
      method: 'POST',
      body: goodFd,
    });
    assert.equal(ans2Res.status, 200);
    const ans2Json = await ans2Res.json();
    assert.equal(ans2Json.claim.verdict, 'pending_in_person');
    assert.equal(ans2Json.handoverCode, null);

    // Verify proof file was written to uploads/ and item is now pending_in_person
    const proofFilesBeforeClose = fs.readdirSync(config.uploadsDir).filter((f) => f.startsWith('proof-'));
    assert.equal(proofFilesBeforeClose.length, 1);

    const detailPending = await fetch(`${base}/api/items/${foundId}`).then((r) => r.json());
    assert.equal(detailPending.item.status, 'pending_in_person');

    // 5. In-person desk verification (Police Station / Campus Security Desk) releases handover code
    const deskRes = await fetch(
      `${base}/api/items/${foundId}/claims/${start2.claim.id}/in-person-verify`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deskType: 'campus_security',
          officerName: 'Officer Rao',
          ownershipProofChecked: true,
          idVerified: true,
          idNumber: '9999-8888-7777',
          deskNotes: 'Checked original bill and ID; PAN ABCDE1234F not stored',
        }),
      }
    );
    assert.equal(deskRes.status, 200);
    const deskJson = await deskRes.json();
    assert.equal(deskJson.claim.verdict, 'verified');
    assert.equal(deskJson.claim.inPersonVerified, true);
    assert.match(deskJson.handoverCode, /^HND-/);

    const storeAfterDesk = fs.readFileSync(config.dataFile, 'utf8');
    assert.equal(storeAfterDesk.includes('9999-8888-7777'), false);
    assert.equal(storeAfterDesk.includes('ABCDE1234F'), false);

    // 6. Complete one-time handover -> closes case and DELETES uploaded proof file
    const redeemRes = await fetch(`${base}/api/items/${foundId}/handover/redeem`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ handoverCode: deskJson.handoverCode }),
    });
    assert.equal(redeemRes.status, 200);
    const redeemJson = await redeemRes.json();
    assert.equal(redeemJson.item.status, 'resolved');
    assert.equal(redeemJson.purgedProofCount, 1);

    const proofFilesAfterClose = fs.readdirSync(config.uploadsDir).filter((f) => f.startsWith('proof-'));
    assert.equal(proofFilesAfterClose.length, 0, 'Uploaded proof must be deleted when case closes');

    // 7. Enforce maximum 3 verification attempts (4th returns 429)
    const lockFd = new FormData();
    lockFd.append('type', 'found');
    lockFd.append('description', 'Lost cash pouch');
    lockFd.append('location', 'Bus Stand');
    lockFd.append('eventTime', '2026-12-10T11:00');
    lockFd.append('privateDetails', 'Blue zip pouch');
    const lockItem = await fetch(`${base}/api/items`, { method: 'POST', body: lockFd }).then((r) => r.json());

    for (let i = 1; i <= 3; i += 1) {
      const s = await fetch(`${base}/api/items/${lockItem.item.id}/claims/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ claimantName: `Attempt ${i}` }),
      });
      assert.equal(s.status, 201);
    }
    const fourth = await fetch(`${base}/api/items/${lockItem.item.id}/claims/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ claimantName: 'Attempt 4' }),
    });
    assert.equal(fourth.status, 429);
  } finally {
    geminiService.isConfigured = originalIsConfigured;
    server.close();
    cleanWorkspaceArtifacts();
  }
});

test('secure contact exchange enforces secret tokens, verification, in-person desk gate for high-value, and mutual consent', async () => {
  cleanWorkspaceArtifacts();

  const originalIsConfigured = geminiService.isConfigured;
  geminiService.isConfigured = () => false;

  const app = require('../server');
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));

  try {
    const { port } = server.address();
    const base = `http://127.0.0.1:${port}`;
    const finderPhone = 'finder-secret-9876500011@example.com';
    const ownerPhone = 'owner-secret-9123400022@example.com';
    const strangerToken = 'ffffffffffffffffffffffff';

    // A. Standard item flow: contacts never appear in listings/matches/notifications/activity
    const fd = new FormData();
    fd.append('type', 'found');
    fd.append('description', 'Red water bottle with sticker');
    fd.append('location', 'Sports Complex');
    fd.append('eventTime', '2026-12-10T09:00');
    fd.append('reporterName', 'Finder A');
    fd.append('contactDetails', finderPhone);
    fd.append('privateDetails', 'Blue star sticker on base');
    const foundRes = await fetch(`${base}/api/items`, { method: 'POST', body: fd });
    assert.equal(foundRes.status, 201);
    const foundJson = await foundRes.json();
    const finderToken = foundJson.accessToken;
    assert.ok(finderToken);
    assert.equal(foundJson.item.contactDetails, undefined);

    // Lost item to generate a match — match results must never leak finderPhone
    const lostFd = new FormData();
    lostFd.append('type', 'lost');
    lostFd.append('description', 'Lost red water bottle');
    lostFd.append('location', 'Sports Complex');
    lostFd.append('eventTime', '2026-12-10T08:30');
    lostFd.append('contactDetails', 'lost-reporter-private@example.com');
    const lostJson = await fetch(`${base}/api/items`, { method: 'POST', body: lostFd }).then((r) => r.json());
    const otherReportToken = lostJson.accessToken;

    const publicPayloads = [
      await fetch(`${base}/api/items`).then((r) => r.text()),
      await fetch(`${base}/api/items?q=${encodeURIComponent(finderPhone)}`).then((r) => r.text()),
      await fetch(`${base}/api/items/${foundJson.item.id}`).then((r) => r.text()),
      JSON.stringify(lostJson),
      await fetch(`${base}/api/notifications`).then((r) => r.text()),
      await fetch(`${base}/api/activity`).then((r) => r.text()),
    ];
    for (const p of publicPayloads) {
      assert.equal(p.includes(finderPhone), false, 'Finder contact leaked publicly');
      assert.equal(p.includes('lost-reporter-private@example.com'), false, 'Lost reporter contact leaked');
    }

    // Start claim -> claimant receives claimAccessToken
    const startJson = await fetch(`${base}/api/items/${foundJson.item.id}/claims/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ claimantName: 'Owner B', claimantContact: ownerPhone }),
    }).then((r) => r.json());
    const ownerToken = startJson.claimAccessToken;
    assert.ok(ownerToken);

    const claimsTextBefore = await fetch(`${base}/api/items/${foundJson.item.id}/claims`).then((r) => r.text());
    assert.equal(claimsTextBefore.includes(ownerPhone), false);
    assert.equal(claimsTextBefore.includes(ownerToken), false);

    // Before verification passes, contact consent and contact fetch are forbidden (403)
    const preVerifyConsent = await fetch(
      `${base}/api/items/${foundJson.item.id}/claims/${startJson.claim.id}/contact-consent`,
      { method: 'POST', headers: { 'X-Access-Token': finderToken } }
    );
    assert.equal(preVerifyConsent.status, 403);

    // Pass verification
    const ansJson = await fetch(
      `${base}/api/items/${foundJson.item.id}/claims/${startJson.claim.id}/answer`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answers: ['Blue star sticker', 'On the base', 'Sticker'] }),
      }
    ).then((r) => r.json());
    assert.equal(ansJson.claim.verdict, 'verified');

    // Stranger / wrong-report token CANNOT access contacts or give consent
    for (const badToken of ['', strangerToken, otherReportToken]) {
      const badGet = await fetch(
        `${base}/api/items/${foundJson.item.id}/claims/${startJson.claim.id}/contact`,
        { headers: badToken ? { 'X-Access-Token': badToken } : {} }
      );
      assert.equal(badGet.status, 403);

      const badConsent = await fetch(
        `${base}/api/items/${foundJson.item.id}/claims/${startJson.claim.id}/contact-consent`,
        { method: 'POST', headers: badToken ? { 'X-Access-Token': badToken } : {} }
      );
      assert.equal(badConsent.status, 403);
    }

    // Finder agrees alone -> NOT unlocked yet
    const c1 = await fetch(
      `${base}/api/items/${foundJson.item.id}/claims/${startJson.claim.id}/contact-consent`,
      { method: 'POST', headers: { 'X-Access-Token': finderToken } }
    ).then((r) => r.json());
    assert.equal(c1.unlocked, false);

    const partialGet = await fetch(
      `${base}/api/items/${foundJson.item.id}/claims/${startJson.claim.id}/contact`,
      { headers: { 'X-Access-Token': finderToken } }
    ).then((r) => r.json());
    assert.equal(partialGet.unlocked, false);
    assert.equal(partialGet.contacts, null);

    // Owner also agrees -> UNLOCKED for finderToken and ownerToken ONLY, with safetyTip
    const c2 = await fetch(
      `${base}/api/items/${foundJson.item.id}/claims/${startJson.claim.id}/contact-consent`,
      { method: 'POST', headers: { 'X-Access-Token': ownerToken } }
    ).then((r) => r.json());
    assert.equal(c2.unlocked, true);

    for (const validToken of [finderToken, ownerToken]) {
      const okGet = await fetch(
        `${base}/api/items/${foundJson.item.id}/claims/${startJson.claim.id}/contact`,
        { headers: { 'X-Access-Token': validToken } }
      ).then((r) => r.json());
      assert.equal(okGet.unlocked, true);
      assert.equal(okGet.contacts.finderContact, finderPhone);
      assert.equal(okGet.contacts.ownerContact, ownerPhone);
      assert.match(okGet.safetyTip, /public place|campus security desk/i);
      assert.match(okGet.safetyTip, /never pay money/i);
    }

    // Even after unlocked, another user changing URL/ID with wrong token or sibling claim token is rejected (403/404)
    const afterUnlockStranger = await fetch(
      `${base}/api/items/${foundJson.item.id}/claims/${startJson.claim.id}/contact`,
      { headers: { 'X-Access-Token': otherReportToken } }
    );
    assert.equal(afterUnlockStranger.status, 403);

    const claim2Start = await fetch(`${base}/api/items/${foundJson.item.id}/claims/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ claimantName: 'Other Claimant' }),
    }).then((r) => r.json());
    const crossClaimGet = await fetch(
      `${base}/api/items/${foundJson.item.id}/claims/${startJson.claim.id}/contact`,
      { headers: { 'X-Access-Token': claim2Start.claimAccessToken } }
    );
    assert.equal(crossClaimGet.status, 403);

    const tamperedItemUrlGet = await fetch(
      `${base}/api/items/${lostJson.item.id}/claims/${startJson.claim.id}/contact`,
      { headers: { 'X-Access-Token': ownerToken } }
    );
    assert.equal(tamperedItemUrlGet.status, 404);

    // B. High-value item: stays locked even after passing online check until desk confirms in-person verification
    const hvFd = new FormData();
    hvFd.append('type', 'found');
    hvFd.append('description', 'Gold pendant found');
    hvFd.append('location', 'Hostel Gate');
    hvFd.append('eventTime', '2026-12-10T12:00');
    hvFd.append('contactDetails', 'hv-finder@example.com');
    hvFd.append('privateDetails', 'Engraved Om 22k');
    const hvFound = await fetch(`${base}/api/items`, { method: 'POST', body: hvFd }).then((r) => r.json());

    const hvStart = await fetch(`${base}/api/items/${hvFound.item.id}/claims/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ claimantName: 'Owner HV', claimantContact: 'hv-owner@example.com' }),
    }).then((r) => r.json());

    const hvAnsFd = new FormData();
    hvAnsFd.append('answers', JSON.stringify(['Engraved Om', '22k gold', 'Pendant']));
    hvAnsFd.append('proofNote', 'Gold shop bill');
    const hvAns = await fetch(`${base}/api/items/${hvFound.item.id}/claims/${hvStart.claim.id}/answer`, {
      method: 'POST',
      body: hvAnsFd,
    }).then((r) => r.json());
    assert.equal(hvAns.claim.verdict, 'pending_in_person');

    // Before desk verification, contact consent & contact view are forbidden (403)
    const beforeDeskConsent = await fetch(
      `${base}/api/items/${hvFound.item.id}/claims/${hvStart.claim.id}/contact-consent`,
      { method: 'POST', headers: { 'X-Access-Token': hvFound.accessToken } }
    );
    assert.equal(beforeDeskConsent.status, 403);

    // Desk confirms in-person verification -> now mutual consent unlocks contacts
    const deskOk = await fetch(
      `${base}/api/items/${hvFound.item.id}/claims/${hvStart.claim.id}/in-person-verify`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deskType: 'police_station',
          officerName: 'Inspector Verma',
          ownershipProofChecked: true,
          idVerified: true,
        }),
      }
    );
    assert.equal(deskOk.status, 200);

    await fetch(`${base}/api/items/${hvFound.item.id}/claims/${hvStart.claim.id}/contact-consent`, {
      method: 'POST',
      headers: { 'X-Access-Token': hvFound.accessToken },
    });
    await fetch(`${base}/api/items/${hvFound.item.id}/claims/${hvStart.claim.id}/contact-consent`, {
      method: 'POST',
      headers: { 'X-Access-Token': hvStart.claimAccessToken },
    });

    const hvContact = await fetch(
      `${base}/api/items/${hvFound.item.id}/claims/${hvStart.claim.id}/contact`,
      { headers: { 'X-Access-Token': hvStart.claimAccessToken } }
    ).then((r) => r.json());
    assert.equal(hvContact.unlocked, true);
    assert.equal(hvContact.contacts.finderContact, 'hv-finder@example.com');
  } finally {
    geminiService.isConfigured = originalIsConfigured;
    server.close();
    cleanWorkspaceArtifacts();
  }
});

test('security headers, upload validation, private /uploads guard, closed-case claim lock, and rate limiting', async () => {
  cleanWorkspaceArtifacts();

  const originalIsConfigured = geminiService.isConfigured;
  geminiService.isConfigured = () => false;

  const appModule = require('../server');
  const tightApp = appModule.createApp({ apiRateLimitMax: 40, writeRateLimitMax: 12 });
  const server = tightApp.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));

  try {
    const { port } = server.address();
    const base = `http://127.0.0.1:${port}`;

    // 1. Security headers check & no x-powered-by
    const healthRes = await fetch(`${base}/api/health`);
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.headers.get('x-powered-by'), null);
    assert.equal(healthRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(healthRes.headers.get('x-frame-options'), 'DENY');
    assert.ok(healthRes.headers.get('content-security-policy').includes("default-src 'self'"));

    // 2. Input validation & ID validation
    const badIdRes = await fetch(`${base}/api/items/bad$id`);
    assert.equal(badIdRes.status, 400);

    const invalidDateFd = new FormData();
    invalidDateFd.append('type', 'lost');
    invalidDateFd.append('description', 'Lost umbrella');
    invalidDateFd.append('location', 'Library');
    invalidDateFd.append('eventTime', 'not-a-real-date');
    const invalidDateRes = await fetch(`${base}/api/items`, { method: 'POST', body: invalidDateFd });
    assert.equal(invalidDateRes.status, 400);

    // 3. Disguised image (bad magic bytes) and unsupported MIME rejected without orphan files
    const spoofedFd = new FormData();
    spoofedFd.append('type', 'found');
    spoofedFd.append('description', 'Found notebook');
    spoofedFd.append('location', 'Hall A');
    spoofedFd.append('eventTime', '2026-12-10T10:00');
    spoofedFd.append('image', new Blob(['<svg onload=alert(1)></svg>'], { type: 'image/png' }), 'xss.svg');
    const spoofedRes = await fetch(`${base}/api/items`, { method: 'POST', body: spoofedFd });
    assert.equal(spoofedRes.status, 400);

    const svgMimeFd = new FormData();
    svgMimeFd.append('type', 'found');
    svgMimeFd.append('description', 'Found notebook');
    svgMimeFd.append('location', 'Hall A');
    svgMimeFd.append('eventTime', '2026-12-10T10:00');
    svgMimeFd.append('image', new Blob(['<svg></svg>'], { type: 'image/svg+xml' }), 'icon.svg');
    const svgMimeRes = await fetch(`${base}/api/items`, { method: 'POST', body: svgMimeFd });
    assert.equal(svgMimeRes.status, 400);

    // Verify no orphan files written
    const uploadFilesAfterRejects = fs.existsSync(config.uploadsDir) ? fs.readdirSync(config.uploadsDir) : [];
    assert.equal(uploadFilesAfterRejects.length, 0);

    // 4. Privacy-protected image and proof-* files blocked via /uploads HTTP requests
    const hvFd = new FormData();
    hvFd.append('type', 'found');
    hvFd.append('description', 'Found iPhone 15 Pro');
    hvFd.append('location', 'Cafeteria Table 4');
    hvFd.append('eventTime', '2026-12-10T11:00');
    hvFd.append('privateDetails', 'Blue silicone case with crack on bottom left');
    hvFd.append('image', new Blob([SAMPLE_PNG], { type: 'image/png' }), 'phone.png');
    const hvRes = await fetch(`${base}/api/items`, { method: 'POST', body: hvFd });
    assert.equal(hvRes.status, 201);
    const hvJson = await hvRes.json();
    assert.equal(hvJson.item.imageUrl, null);

    const uploadedOnDisk = fs.readdirSync(config.uploadsDir).filter((f) => f.startsWith('item-'));
    assert.equal(uploadedOnDisk.length, 1);
    const directProtectedFetch = await fetch(`${base}/uploads/${uploadedOnDisk[0]}`);
    assert.equal(directProtectedFetch.status, 403);

    // Proof upload works for verification and is blocked from direct /uploads download
    const startClaim = await fetch(`${base}/api/items/${hvJson.item.id}/claims/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ claimantName: 'Owner Sam' }),
    }).then((r) => r.json());

    const ansFd = new FormData();
    ansFd.append('answers', JSON.stringify(['Blue silicone case', 'Crack bottom left', 'iPhone 15 Pro']));
    ansFd.append('proofFile', new Blob([SAMPLE_PNG], { type: 'image/png' }), 'receipt.png');
    const ansRes = await fetch(`${base}/api/items/${hvJson.item.id}/claims/${startClaim.claim.id}/answer`, {
      method: 'POST',
      body: ansFd,
    });
    assert.equal(ansRes.status, 200);

    const proofOnDisk = fs.readdirSync(config.uploadsDir).filter((f) => f.startsWith('proof-'));
    assert.equal(proofOnDisk.length, 1);
    const directProofFetch = await fetch(`${base}/uploads/${proofOnDisk[0]}`);
    assert.equal(directProofFetch.status, 403);

    // 5. Mark item returned -> further claim attempts blocked with 409
    const retRes = await fetch(`${base}/api/items/${hvJson.item.id}/return`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reporterToken: hvJson.reporterToken, returnNote: 'Returned safely' }),
    });
    assert.equal(retRes.status, 200);

    const closedClaimRes = await fetch(`${base}/api/items/${hvJson.item.id}/claims/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ claimantName: 'Late Claimant' }),
    });
    assert.equal(closedClaimRes.status, 409);

    // 6. Rate limiting triggers 429 on burst POSTs
    let hit429 = false;
    for (let i = 0; i < 15; i += 1) {
      const burst = await fetch(`${base}/api/items`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'invalid' }),
      });
      if (burst.status === 429) {
        hit429 = true;
        assert.ok(burst.headers.get('retry-after'));
        break;
      }
    }
    assert.equal(hit429, true, 'Write rate limiter must return HTTP 429 on bursts');
  } finally {
    geminiService.isConfigured = originalIsConfigured;
    server.close();
    cleanWorkspaceArtifacts();
  }
});

test('My Cases returns only token-owned reports with Open/Matched/Verification/Recovered status and zero cross-user leaks', async () => {
  cleanWorkspaceArtifacts();

  const originalIsConfigured = geminiService.isConfigured;
  geminiService.isConfigured = () => false;

  const app = require('../server');
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));

  try {
    const { port } = server.address();
    const base = `http://127.0.0.1:${port}`;

    // Another user's report (should NEVER be returned to browser A)
    const otherFd = new FormData();
    otherFd.append('type', 'found');
    otherFd.append('description', 'Found silver watch near pool');
    otherFd.append('location', 'Swimming Pool');
    otherFd.append('eventTime', '2026-12-10T09:00');
    otherFd.append('contactDetails', 'other-user@example.com');
    otherFd.append('privateDetails', 'Secret band clasp');
    const otherRes = await fetch(`${base}/api/items`, { method: 'POST', body: otherFd }).then((r) => r.json());

    // User A files two reports: a standalone lost item (open) and a found item (progresses matched -> verification -> recovered)
    const lostOpenFd = new FormData();
    lostOpenFd.append('type', 'lost');
    lostOpenFd.append('description', 'Red insulated water bottle');
    lostOpenFd.append('location', 'Gymnasium');
    lostOpenFd.append('eventTime', '2026-12-10T08:30');
    const lostOpenJson = await fetch(`${base}/api/items`, { method: 'POST', body: lostOpenFd }).then((r) => r.json());

    const foundFd = new FormData();
    foundFd.append('type', 'found');
    foundFd.append('description', 'Black leather backpack with books');
    foundFd.append('location', 'Library Study Hall');
    foundFd.append('eventTime', '2026-12-10T10:30');
    foundFd.append('contactDetails', 'usera@example.com');
    foundFd.append('privateDetails', 'Blue enamel pin inside front pocket');
    const foundJson = await fetch(`${base}/api/items`, { method: 'POST', body: foundFd }).then((r) => r.json());

    // Opposite-type match triggers Matched state on a matching report
    const matchingLostFd = new FormData();
    matchingLostFd.append('type', 'lost');
    matchingLostFd.append('description', 'Lost black leather backpack');
    matchingLostFd.append('location', 'Library Study Hall');
    matchingLostFd.append('eventTime', '2026-12-10T10:00');
    const matchingLostJson = await fetch(`${base}/api/items`, { method: 'POST', body: matchingLostFd }).then((r) => r.json());

    // Send User A tokens PLUS a forged guess for otherRes.item.id
    const res1Text = await fetch(`${base}/api/items/my-cases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tokens: {
          [lostOpenJson.item.id]: lostOpenJson.reporterToken,
          [foundJson.item.id]: foundJson.reporterToken,
          [matchingLostJson.item.id]: matchingLostJson.reporterToken,
          [otherRes.item.id]: 'forged-wrong-token',
          'invalid$id': 'abc',
        },
        lang: 'en',
      }),
    }).then((r) => r.text());

    assert.equal(res1Text.includes(otherRes.item.id), false);
    assert.equal(res1Text.includes('other-user@example.com'), false);
    assert.equal(res1Text.includes('Secret band clasp'), false);
    assert.equal(res1Text.includes('Blue enamel pin inside front pocket'), false);
    assert.equal(res1Text.includes('usera@example.com'), false);

    const res1 = JSON.parse(res1Text);
    assert.equal(res1.items.length, 3);
    const byId1 = new Map(res1.items.map((i) => [i.id, i]));
    assert.equal(byId1.get(lostOpenJson.item.id).myStatus, 'open');
    assert.equal(byId1.get(matchingLostJson.item.id).myStatus, 'matched');

    // Start verification on User A's found item -> myStatus becomes 'verification'
    await fetch(`${base}/api/items/${foundJson.item.id}/claims/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ claimantName: 'Owner Sam' }),
    });

    const res2 = await fetch(`${base}/api/items/my-cases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tokens: { [foundJson.item.id]: foundJson.reporterToken },
        lang: 'en',
      }),
    }).then((r) => r.json());
    assert.equal(res2.items[0].myStatus, 'verification');

    // Mark returned -> myStatus becomes 'recovered'
    await fetch(`${base}/api/items/${foundJson.item.id}/return`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reporterToken: foundJson.reporterToken }),
    });

    const res3 = await fetch(`${base}/api/items/my-cases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tokens: { [foundJson.item.id]: foundJson.reporterToken },
        lang: 'en',
      }),
    }).then((r) => r.json());
    assert.equal(res3.items[0].myStatus, 'recovered');

    // Empty tokens -> empty array
    const resEmpty = await fetch(`${base}/api/items/my-cases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tokens: {} }),
    }).then((r) => r.json());
    assert.deepEqual(resEmpty.items, []);
  } finally {
    geminiService.isConfigured = originalIsConfigured;
    server.close();
    cleanWorkspaceArtifacts();
  }
});

test('Vercel config resolves /tmp storage, conditional listen, vercel.json routes, and serves public + normal uploaded images', async () => {
  cleanWorkspaceArtifacts();

  const vercelPaths = config.resolvePaths({ VERCEL: '1' });
  assert.equal(vercelPaths.isVercel, true);
  assert.equal(vercelPaths.dataDir, '/tmp/data');
  assert.equal(vercelPaths.dataFile, '/tmp/data/items.json');
  assert.equal(vercelPaths.uploadsDir, '/tmp/uploads');

  const localPaths = config.resolvePaths({});
  assert.equal(localPaths.isVercel, false);
  assert.equal(localPaths.dataDir, path.join(ROOT, 'data'));
  assert.equal(localPaths.uploadsDir, path.join(ROOT, 'uploads'));

  const serverSrc = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  assert.match(serverSrc, /!config\.isVercel/);
  assert.match(serverSrc, /module\.exports = app;/);

  const vercelConfig = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
  const routeDests = new Set(vercelConfig.routes.map((r) => `${r.src}=>${r.dest || ''}`));
  assert.ok(routeDests.has('/api/(.*)=>/server.js'));
  assert.ok(routeDests.has('/uploads/(.*)=>/server.js'));
  assert.ok(routeDests.has('^/$=>/public/index.html'));

  const originalIsConfigured = geminiService.isConfigured;
  geminiService.isConfigured = () => false;

  const app = require('../server');
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));

  try {
    const { port } = server.address();
    const base = `http://127.0.0.1:${port}`;

    // Normal uploaded item image must display (HTTP 200 with matching PNG bytes)
    const fd = new FormData();
    fd.append('type', 'lost');
    fd.append('description', 'Blue canvas tote bag');
    fd.append('location', 'West Courtyard');
    fd.append('eventTime', '2026-12-10T10:00');
    fd.append('image', new Blob([SAMPLE_PNG], { type: 'image/png' }), 'tote.png');

    const createdRes = await fetch(`${base}/api/items`, { method: 'POST', body: fd });
    assert.equal(createdRes.status, 201);
    const createdJson = await createdRes.json();
    assert.match(createdJson.item.imageUrl, /^\/uploads\/item-/);

    const imgRes = await fetch(`${base}${createdJson.item.imageUrl}`);
    assert.equal(imgRes.status, 200);
    const imgBuf = Buffer.from(await imgRes.arrayBuffer());
    assert.deepEqual(imgBuf, SAMPLE_PNG);
  } finally {
    geminiService.isConfigured = originalIsConfigured;
    server.close();
    cleanWorkspaceArtifacts();
  }
});
