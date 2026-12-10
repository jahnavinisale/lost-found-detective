import { t } from './i18n.js';

const ITEM_TYPES = ['key', 'wallet', 'phone', 'bag'];
const GAME_DURATION_SECONDS = 30;

/** Creates the optional post-recovery Celebration Catch mini-game controller. */
export function createVictoryGameController() {
  const modal = document.getElementById('victoryGameModal');
  const backdrop = document.getElementById('victoryGameBackdrop');
  const closeBtn = document.getElementById('closeVictoryGameBtn');
  const canvas = document.getElementById('victoryGameCanvas');
  const scoreEl = document.getElementById('gameScoreValue');
  const timeEl = document.getElementById('gameTimeValue');
  const overPanel = document.getElementById('victoryGameOver');
  const finalScoreEl = document.getElementById('gameFinalScore');
  const playAgainBtn = document.getElementById('playAgainBtn');
  const closeOverBtn = document.getElementById('closeGameOverBtn');

  if (!modal || !canvas) {
    return { open: () => {}, close: () => {} };
  }

  const ctx = canvas.getContext('2d');
  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

  let width = 480;
  let height = 340;
  let score = 0;
  let timeLeft = GAME_DURATION_SECONDS;
  let running = false;
  let rafId = null;
  let timerInterval = null;
  let stepInterval = null;
  let spawnCounter = 0;
  let falling = [];

  const bag = {
    x: 240,
    width: 82,
    height: 36,
    speed: 6.5,
  };

  const keys = { left: false, right: false };

  function resizeCanvas() {
    const rect = canvas.parentElement.getBoundingClientRect();
    width = Math.max(280, Math.min(540, Math.floor(rect.width || 460)));
    height = width < 380 ? 300 : 340;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    bag.x = Math.max(bag.width / 2, Math.min(width - bag.width / 2, bag.x));
  }

  function spawnItem() {
    const kind = ITEM_TYPES[Math.floor(Math.random() * ITEM_TYPES.length)];
    const reduced = reducedMotionQuery.matches;
    falling.push({
      x: 28 + Math.random() * (width - 56),
      y: -18,
      vy: reduced ? 30 : 2.0 + Math.random() * 1.5,
      kind,
      r: 18,
    });
  }

  function updateHud() {
    if (scoreEl) scoreEl.textContent = String(score);
    if (timeEl) timeEl.textContent = `${timeLeft}s`;
  }

  function moveBagToClientX(clientX) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width) return;
    const relX = ((clientX - rect.left) / rect.width) * width;
    bag.x = Math.max(bag.width / 2, Math.min(width - bag.width / 2, relX));
  }

  function drawVectorItem(kind, x, y) {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = '#0F172A';
    ctx.fillStyle = 'rgba(37, 99, 235, 0.14)';
    ctx.lineWidth = 1.8;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (kind === 'key') {
      ctx.beginPath();
      ctx.arc(-5, 3, 4.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-1, 0);
      ctx.lineTo(8, -8);
      ctx.moveTo(4, -4);
      ctx.lineTo(7, -1);
      ctx.stroke();
    } else if (kind === 'wallet') {
      ctx.beginPath();
      ctx.roundRect(-9, -6, 18, 12, 2.5);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(3, 0);
      ctx.lineTo(9, 0);
      ctx.stroke();
    } else if (kind === 'phone') {
      ctx.beginPath();
      ctx.roundRect(-6, -10, 12, 20, 2.5);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-2, 6);
      ctx.lineTo(2, 6);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.roundRect(-9, -4, 18, 13, 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -4, 5, Math.PI, 0);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawScene() {
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#F1F5F9';
    ctx.fillRect(0, 0, width, height);

    for (const item of falling) {
      ctx.beginPath();
      ctx.arc(item.x, item.y, item.r, 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = '#BFDBFE';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      drawVectorItem(item.kind, item.x, item.y);
    }

    // Detective's satchel catcher
    const bagY = height - 42;
    const left = bag.x - bag.width / 2;
    ctx.fillStyle = '#DBEAFE';
    ctx.strokeStyle = '#2563EB';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(left, bagY, bag.width, bag.height, 9);
    ctx.fill();
    ctx.stroke();

    // Satchel flap & clasp detail
    ctx.beginPath();
    ctx.moveTo(left + 12, bagY + 12);
    ctx.lineTo(left + bag.width - 12, bagY + 12);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(bag.x, bagY + 14, 3, 0, Math.PI * 2);
    ctx.fillStyle = '#F59E0B';
    ctx.fill();
  }

  function stepPhysics(isDiscreteStep = false) {
    if (!running) return;

    if (keys.left) {
      bag.x = Math.max(bag.width / 2, bag.x - (isDiscreteStep ? 34 : bag.speed));
    }
    if (keys.right) {
      bag.x = Math.min(width - bag.width / 2, bag.x + (isDiscreteStep ? 34 : bag.speed));
    }

    spawnCounter += 1;
    if ((isDiscreteStep && spawnCounter % 2 === 1) || (!isDiscreteStep && spawnCounter % 42 === 0)) {
      spawnItem();
    }

    const bagTop = height - 44;
    const bagLeft = bag.x - bag.width / 2 - 10;
    const bagRight = bag.x + bag.width / 2 + 10;

    const remaining = [];
    for (const item of falling) {
      item.y += item.vy;
      const caught =
        item.y + item.r >= bagTop &&
        item.y - item.r <= bagTop + bag.height &&
        item.x >= bagLeft &&
        item.x <= bagRight;

      if (caught) {
        score += 10;
        updateHud();
        continue;
      }
      if (item.y - item.r <= height) {
        remaining.push(item);
      }
    }
    falling = remaining;
    drawScene();
  }

  function tickLoop() {
    if (!running) return;
    stepPhysics(false);
    rafId = requestAnimationFrame(tickLoop);
  }

  function stopLoops() {
    running = false;
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (timerInterval !== null) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
    if (stepInterval !== null) {
      clearInterval(stepInterval);
      stepInterval = null;
    }
  }

  function endGame() {
    stopLoops();
    if (finalScoreEl) {
      finalScoreEl.textContent = `${t('gameScore')}: ${score}`;
    }
    if (overPanel) {
      overPanel.classList.remove('hidden');
    }
  }

  function startGame() {
    stopLoops();
    resizeCanvas();
    score = 0;
    timeLeft = GAME_DURATION_SECONDS;
    falling = [];
    spawnCounter = 0;
    bag.x = width / 2;
    running = true;
    if (overPanel) overPanel.classList.add('hidden');
    updateHud();
    spawnItem();
    drawScene();

    timerInterval = setInterval(() => {
      if (!running) return;
      timeLeft -= 1;
      updateHud();
      if (timeLeft <= 0) {
        endGame();
      }
    }, 1000);

    if (reducedMotionQuery.matches) {
      stepInterval = setInterval(() => stepPhysics(true), 600);
    } else {
      rafId = requestAnimationFrame(tickLoop);
    }
  }

  function open() {
    modal.classList.remove('hidden');
    startGame();
    if (closeBtn) closeBtn.focus();
  }

  function close() {
    stopLoops();
    modal.classList.add('hidden');
  }

  canvas.addEventListener('pointermove', (e) => {
    if (running) moveBagToClientX(e.clientX);
  });

  canvas.addEventListener('touchstart', (e) => {
    if (!running) return;
    const touch = e.touches?.[0];
    if (touch) {
      e.preventDefault();
      moveBagToClientX(touch.clientX);
    }
  }, { passive: false });

  canvas.addEventListener('touchmove', (e) => {
    if (!running) return;
    const touch = e.touches?.[0];
    if (touch) {
      e.preventDefault();
      moveBagToClientX(touch.clientX);
    }
  }, { passive: false });

  window.addEventListener('keydown', (e) => {
    if (modal.classList.contains('hidden')) return;
    if (e.key === 'ArrowLeft') {
      keys.left = true;
      if (reducedMotionQuery.matches && running) {
        bag.x = Math.max(bag.width / 2, bag.x - 28);
        drawScene();
      }
    } else if (e.key === 'ArrowRight') {
      keys.right = true;
      if (reducedMotionQuery.matches && running) {
        bag.x = Math.min(width - bag.width / 2, bag.x + 28);
        drawScene();
      }
    } else if (e.key === 'Escape') {
      close();
    }
  });

  window.addEventListener('keyup', (e) => {
    if (e.key === 'ArrowLeft') keys.left = false;
    if (e.key === 'ArrowRight') keys.right = false;
  });

  window.addEventListener('resize', () => {
    if (!modal.classList.contains('hidden')) {
      resizeCanvas();
      drawScene();
    }
  });

  if (closeBtn) closeBtn.addEventListener('click', close);
  if (backdrop) backdrop.addEventListener('click', close);
  if (closeOverBtn) closeOverBtn.addEventListener('click', close);
  if (playAgainBtn) playAgainBtn.addEventListener('click', startGame);

  return { open, close };
}
