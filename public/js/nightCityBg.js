const HIDDEN_CLUES = [
  { icon: '🔑', label: 'Keys', x: 12, y: 18 },
  { icon: '📱', label: 'Phone', x: 82, y: 22 },
  { icon: '👛', label: 'Wallet', x: 24, y: 52 },
  { icon: '👜', label: 'Bag', x: 74, y: 56 },
  { icon: '🪪', label: 'ID Card', x: 48, y: 34 },
  { icon: '🔑', label: 'Keys', x: 90, y: 74 },
  { icon: '📱', label: 'Phone', x: 10, y: 78 },
  { icon: '👛', label: 'Wallet', x: 58, y: 76 },
  { icon: '👜', label: 'Bag', x: 36, y: 16 },
  { icon: '🪪', label: 'ID Card', x: 64, y: 40 },
];

export function initNightCityBackground() {
  const root = document.getElementById('nightCityBg');
  const canvas = document.getElementById('clueConstellationCanvas');
  const iconsLayer = document.getElementById('bgHiddenIcons');
  const skylineBack = document.getElementById('bgSkylineBack');
  const skylineFront = document.getElementById('bgSkylineFront');

  if (!root || !canvas || !iconsLayer) return;

  const ctx = canvas.getContext('2d');
  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reducedMotion = reducedMotionQuery.matches;

  let width = window.innerWidth;
  let height = window.innerHeight;
  let particles = [];
  let rafId = null;
  let scrollRaf = null;

  const spot = {
    x: width * 0.62,
    y: height * 0.34,
    radius: Math.min(260, Math.max(165, width * 0.24)),
  };

  // Populate faint hidden clue icons revealed by the flashlight spotlight.
  iconsLayer.innerHTML = '';
  const iconNodes = HIDDEN_CLUES.map((clue) => {
    const el = document.createElement('span');
    el.className = 'bg-hidden-icon';
    el.textContent = clue.icon;
    el.style.left = `${clue.x}%`;
    el.style.top = `${clue.y}%`;
    el.dataset.px = String(clue.x / 100);
    el.dataset.py = String(clue.y / 100);
    iconsLayer.appendChild(el);
    return el;
  });

  function updateSpotlightVisuals() {
    root.style.setProperty('--spot-x', `${Math.round(spot.x)}px`);
    root.style.setProperty('--spot-y', `${Math.round(spot.y)}px`);
    root.style.setProperty('--spot-r', `${Math.round(spot.radius)}px`);

    for (const el of iconNodes) {
      const ix = Number(el.dataset.px) * width;
      const iy = Number(el.dataset.py) * height;
      const dist = Math.hypot(ix - spot.x, iy - spot.y);
      const proximity = Math.max(0, 1 - dist / (spot.radius * 1.15));
      const opacity = 0.04 + proximity * 0.56;
      const scale = 0.94 + proximity * 0.22;
      el.style.opacity = opacity.toFixed(3);
      el.style.transform = `translate(-50%, -50%) scale(${scale.toFixed(3)})`;
    }
  }

  function createParticles() {
    const isMobile = width < 640;
    const count = isMobile ? 28 : 54;
    const palette = [
      'rgba(251, 191, 36, 0.9)',
      'rgba(167, 139, 250, 0.85)',
      'rgba(125, 211, 252, 0.85)',
    ];

    particles = Array.from({ length: count }, (_, idx) => ({
      x: Math.random() * width,
      y: Math.random() * height * 0.88,
      vx: (Math.random() - 0.5) * (isMobile ? 0.28 : 0.38),
      vy: (Math.random() - 0.5) * (isMobile ? 0.28 : 0.38),
      r: 1.4 + Math.random() * 1.8,
      color: palette[idx % palette.length],
    }));
  }

  function resizeCanvas() {
    width = window.innerWidth;
    height = window.innerHeight;
    spot.radius = Math.min(270, Math.max(165, width * 0.24));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    createParticles();
    updateSpotlightVisuals();
    drawFrame(false);
  }

  function drawFrame(advance) {
    ctx.clearRect(0, 0, width, height);
    const maxDist = width < 640 ? 115 : 145;

    for (let i = 0; i < particles.length; i += 1) {
      const p = particles[i];
      if (advance) {
        p.x += p.vx;
        p.y += p.vy;
        if (p.x < 0 || p.x > width) p.vx *= -1;
        if (p.y < 0 || p.y > height * 0.88) p.vy *= -1;
      }

      // Subtle boost if particle is near the detective flashlight
      const spotDist = Math.hypot(p.x - spot.x, p.y - spot.y);
      const inLight = spotDist < spot.radius;

      ctx.beginPath();
      ctx.arc(p.x, p.y, inLight ? p.r + 0.8 : p.r, 0, Math.PI * 2);
      ctx.fillStyle = inLight ? 'rgba(253, 224, 71, 0.95)' : p.color;
      ctx.fill();

      for (let j = i + 1; j < particles.length; j += 1) {
        const q = particles[j];
        const dx = p.x - q.x;
        const dy = p.y - q.y;
        const dist = Math.hypot(dx, dy);
        if (dist < maxDist) {
          const alpha = (1 - dist / maxDist) * (inLight ? 0.55 : 0.28);
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(q.x, q.y);
          ctx.strokeStyle = inLight
            ? `rgba(251, 191, 36, ${alpha.toFixed(3)})`
            : `rgba(167, 139, 250, ${alpha.toFixed(3)})`;
          ctx.lineWidth = inLight ? 1.15 : 0.85;
          ctx.stroke();
        }
      }
    }
  }

  function loop() {
    if (document.hidden || reducedMotion) {
      rafId = null;
      return;
    }
    drawFrame(true);
    rafId = requestAnimationFrame(loop);
  }

  function startAnimation() {
    if (reducedMotion || document.hidden) {
      root.classList.add('bg-paused');
      drawFrame(false);
      return;
    }
    root.classList.remove('bg-paused');
    if (rafId === null) {
      rafId = requestAnimationFrame(loop);
    }
  }

  function stopAnimation() {
    root.classList.add('bg-paused');
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function onPointerMove(clientX, clientY) {
    spot.x = clientX;
    spot.y = clientY;
    updateSpotlightVisuals();
  }

  window.addEventListener(
    'pointermove',
    (e) => onPointerMove(e.clientX, e.clientY),
    { passive: true }
  );

  window.addEventListener(
    'touchmove',
    (e) => {
      const touch = e.touches?.[0];
      if (touch) {
        onPointerMove(touch.clientX, touch.clientY);
      }
    },
    { passive: true }
  );

  window.addEventListener(
    'touchstart',
    (e) => {
      const touch = e.touches?.[0];
      if (touch) {
        onPointerMove(touch.clientX, touch.clientY);
      }
    },
    { passive: true }
  );

  function updateParallax() {
    scrollRaf = null;
    if (reducedMotion) {
      if (skylineBack) skylineBack.style.transform = 'translate3d(0, 0, 0)';
      if (skylineFront) skylineFront.style.transform = 'translate3d(0, 0, 0)';
      return;
    }
    const y = window.scrollY || 0;
    const backOffset = Math.min(24, y * 0.035);
    const frontOffset = Math.min(40, y * 0.065);
    if (skylineBack) {
      skylineBack.style.transform = `translate3d(0, ${backOffset.toFixed(1)}px, 0)`;
    }
    if (skylineFront) {
      skylineFront.style.transform = `translate3d(0, ${frontOffset.toFixed(1)}px, 0)`;
    }
  }

  window.addEventListener(
    'scroll',
    () => {
      if (scrollRaf === null) {
        scrollRaf = requestAnimationFrame(updateParallax);
      }
    },
    { passive: true }
  );

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stopAnimation();
    } else {
      startAnimation();
    }
  });

  reducedMotionQuery.addEventListener('change', (e) => {
    reducedMotion = e.matches;
    if (reducedMotion) {
      stopAnimation();
      updateParallax();
    } else {
      startAnimation();
    }
  });

  window.addEventListener('resize', resizeCanvas, { passive: true });

  resizeCanvas();
  updateParallax();
  startAnimation();
}
