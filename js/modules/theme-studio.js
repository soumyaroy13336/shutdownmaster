(function (w) {
  'use strict';

  const HR = w.HR;
  const $ = HR.$;
  const LS_KEY = 'theme-studio-v4';
  const IDB_NAME = 'ms-wallpaper-db';
  const IDB_STORE = 'custom';

  const THEMES = [
    { id: 'default', name: 'Minimal Clean', sub: 'Calm paper / slate', mode: 'auto', grad: 'linear-gradient(135deg,#e7e5df,#252a33)' },
    { id: 'gta6', name: 'GTA-6', sub: 'Vice sunset & palms', mode: 'dark', accent: '#f472b6', grad: 'linear-gradient(135deg,#2b1055,#ff4d8d 55%,#ffb84d)' },
    { id: 'anime', name: 'Anime', sub: 'Twilight sky & sakura', mode: 'dark', accent: '#f9a8d4', grad: 'linear-gradient(135deg,#1d2b53,#5b4b8a 55%,#f4b6c2)' },
    { id: 'nfs', name: 'Need for Speed', sub: 'Midnight highway', mode: 'dark', accent: '#38bdf8', grad: 'linear-gradient(135deg,#070b14,#0e3a5c 55%,#f59e0b)' },
    { id: 'moneyheist', name: 'Money Heist', sub: 'Crimson embers', mode: 'dark', accent: '#ef4444', grad: 'linear-gradient(135deg,#1a0608,#7f1d1d 60%,#b91c1c)' },
    { id: 'nature', name: 'Nature', sub: 'Mist & fireflies', mode: 'dark', accent: '#6ee7b7', grad: 'linear-gradient(135deg,#0f2027,#203a43 55%,#2c5364)' },
    { id: 'sea', name: 'Sea', sub: 'Ocean waves & glow', mode: 'dark', accent: '#67e8f9', grad: 'linear-gradient(135deg,#082032,#0b4f6c 55%,#1b7a96)' },
    { id: 'volcano', name: 'Volcano', sub: 'Lava & rising embers', mode: 'dark', accent: '#fb923c', grad: 'linear-gradient(135deg,#170a08,#5c1d0e 55%,#c2410c)' },
    { id: 'desert', name: 'Desert', sub: 'Golden dusk dunes', mode: 'dark', accent: '#fbbf24', grad: 'linear-gradient(135deg,#2b1d14,#7c4d25 55%,#d49a5a)' },
    { id: 'greenery', name: 'Greenery', sub: 'Emerald canopy', mode: 'dark', accent: '#86efac', grad: 'linear-gradient(135deg,#0c1f17,#1b4332 55%,#2d6a4f)' },
    { id: 'world', name: 'World', sub: 'Global pulse arcs', mode: 'dark', accent: '#60a5fa', grad: 'linear-gradient(135deg,#0a1628,#143052 60%,#1e4d7b)' },
    { id: 'space', name: 'Space', sub: 'Nebula & starfield', mode: 'dark', accent: '#a78bfa', grad: 'linear-gradient(135deg,#090915,#1e1b4b 55%,#3b0764)' }
  ];

  const PHOTO_WALLPAPERS = [
    { id: 'img-gta6', name: 'GTA-6 Vice', src: 'assets/wallpapers/wp-gta6.jpg', accent: '#f472b6' },
    { id: 'img-anime', name: 'Anime Sky', src: 'assets/wallpapers/wp-anime.jpg', accent: '#f9a8d4' },
    { id: 'img-nfs', name: 'Night Highway', src: 'assets/wallpapers/wp-nfs.jpg', accent: '#38bdf8' },
    { id: 'img-nature', name: 'Misty Peaks', src: 'assets/wallpapers/wp-nature.jpg', accent: '#6ee7b7' },
    { id: 'img-sea', name: 'Moonlit Sea', src: 'assets/wallpapers/wp-sea.jpg', accent: '#67e8f9' },
    { id: 'img-volcano', name: 'Volcano Night', src: 'assets/wallpapers/wp-volcano.jpg', accent: '#fb923c' },
    { id: 'img-desert', name: 'Desert Dunes', src: 'assets/wallpapers/wp-desert.jpg', accent: '#fbbf24' },
    { id: 'img-space', name: 'Deep Space', src: 'assets/wallpapers/wp-space.jpg', accent: '#a78bfa' },
    { id: 'img-lake', name: 'Crystal Lake', src: 'assets/wallpapers/wp-lake.jpg', accent: '#2dd4bf' },
    { id: 'img-canyon', name: 'Slot Canyon', src: 'assets/wallpapers/wp-canyon.jpg', accent: '#f97316' },
    { id: 'img-jellyfish', name: 'Jellyfish Glow', src: 'assets/wallpapers/wp-jellyfish.jpg', accent: '#818cf8' },
    { id: 'img-forest', name: 'Forest Trail', src: 'assets/wallpapers/wp-forest.jpg', accent: '#86efac' }
  ];

  let STATE = loadState();
  let customUrl = null;
  let customKind = ''; // 'image' | 'video'
  let rafId = 0;
  let lastFrameTs = 0;
  let canvas = null;
  let ctx = null;
  let particles = [];
  let W = 0, H = 0, T = 0;
  const isCanvasTheme = (th) => !!th && th !== 'default' && th !== 'custom' && !String(th).startsWith('img-');

  function loadState() {
    const def = { theme: 'default', dim: 22, blur: 2, brightness: 105, paused: false, hasCustom: false };
    try {
      const raw = JSON.parse(localStorage.getItem(LS_KEY) || '{}');
      return { ...def, ...raw };
    } catch (e) { return def; }
  }

  function saveState() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(STATE)); } catch (e) {}
  }

  // IndexedDB for custom wallpaper image/video persistence
  function openIdb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => { req.result.createObjectStore(IDB_STORE); };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function saveCustomBlob(blob, kind) {
    const idb = await openIdb();
    return new Promise((resolve, reject) => {
      const tx = idb.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put({ blob, kind }, 'wall');
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function loadCustomBlob() {
    try {
      const idb = await openIdb();
      return new Promise((resolve) => {
        const tx = idb.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get('wall');
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      });
    } catch (e) { return null; }
  }

  async function clearCustomBlob() {
    try {
      const idb = await openIdb();
      return new Promise((resolve) => {
        const tx = idb.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).delete('wall');
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      });
    } catch (e) { return false; }
  }

  function seedParticles(theme) {
    particles = [];
    const n = theme === 'space' ? 110 : theme === 'nfs' ? 45 : theme === 'world' ? 32 : 52;
    for (let i = 0; i < n; i++) {
      particles.push({
        x: Math.random() * W,
        y: Math.random() * H,
        r: Math.random() * 2.6 + 0.8,
        vx: (Math.random() - 0.5) * 0.9,
        vy: Math.random() * 0.8 + 0.25,
        a: Math.random() * 0.7 + 0.2,
        ph: Math.random() * Math.PI * 2
      });
    }
  }

  function resizeCanvas() {
    if (!canvas) return;
    const dpr = Math.min(w.devicePixelRatio || 1, 1.5);
    W = w.innerWidth;
    H = w.innerHeight;
    canvas.width = Math.floor(W * dpr);
    canvas.height = Math.floor(H * dpr);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    seedParticles(STATE.theme);
  }

  function drawFrame(now) {
    if (!ctx || !isCanvasTheme(STATE.theme)) { rafId = 0; return; }
    if (document.hidden || STATE.paused) { rafId = 0; return; }
    // Throttle animated wallpaper to ~30fps to cut CPU/GPU load in half
    if (typeof now === 'number' && lastFrameTs && (now - lastFrameTs) < 33) {
      rafId = w.requestAnimationFrame(drawFrame);
      return;
    }
    lastFrameTs = typeof now === 'number' ? now : 0;
    T += 0.022;
    const th = STATE.theme;

    // 1. Base Gradient Sky
    const g = ctx.createLinearGradient(0, 0, W * 0.3, H);
    if (th === 'gta6') {
      g.addColorStop(0, '#1e0b36'); g.addColorStop(0.42, '#7b2869'); g.addColorStop(0.72, '#ff5e8e'); g.addColorStop(1, '#ffb357');
    } else if (th === 'anime') {
      g.addColorStop(0, '#19264a'); g.addColorStop(0.48, '#4e4884'); g.addColorStop(0.82, '#c58ea8'); g.addColorStop(1, '#f2c6c2');
    } else if (th === 'nfs') {
      g.addColorStop(0, '#050811'); g.addColorStop(0.55, '#0b1e36'); g.addColorStop(1, '#111827');
    } else if (th === 'moneyheist') {
      g.addColorStop(0, '#160507'); g.addColorStop(0.55, '#4c0f14'); g.addColorStop(1, '#220608');
    } else if (th === 'nature') {
      g.addColorStop(0, '#0e1d22'); g.addColorStop(0.55, '#1d363e'); g.addColorStop(1, '#274c4c');
    } else if (th === 'sea') {
      g.addColorStop(0, '#071b2b'); g.addColorStop(0.55, '#0b445f'); g.addColorStop(1, '#0f5c73');
    } else if (th === 'volcano') {
      g.addColorStop(0, '#140907'); g.addColorStop(0.6, '#3d150c'); g.addColorStop(1, '#8c2d0b');
    } else if (th === 'desert') {
      g.addColorStop(0, '#2a1d14'); g.addColorStop(0.5, '#7a4b26'); g.addColorStop(1, '#c98e4e');
    } else if (th === 'greenery') {
      g.addColorStop(0, '#0b1c14'); g.addColorStop(0.55, '#183d2c'); g.addColorStop(1, '#24583f');
    } else if (th === 'world') {
      g.addColorStop(0, '#081220'); g.addColorStop(0.6, '#10243d'); g.addColorStop(1, '#0b1a2e');
    } else if (th === 'space') {
      g.addColorStop(0, '#070712'); g.addColorStop(0.5, '#18143d'); g.addColorStop(1, '#2b0d47');
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // 2. Theme-Specific Live Scene Elements
    if (th === 'gta6') {
      // Vice sunset retro sun + shimmering ocean band + palm silhouettes
      const sx = W * 0.52, sy = H * 0.46, sr = Math.min(W, H) * 0.16;
      const sg = ctx.createLinearGradient(sx, sy - sr, sx, sy + sr);
      sg.addColorStop(0, '#ffe066'); sg.addColorStop(0.6, '#ff6b9d'); sg.addColorStop(1, '#c026d3');
      ctx.fillStyle = sg;
      ctx.beginPath(); ctx.arc(sx, sy, sr, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(30,11,54,0.45)';
      for (let i = 0; i < 6; i++) {
        const y = sy + i * (sr * 0.17) + (Math.sin(T * 1.4 + i) * 1.5);
        ctx.fillRect(sx - sr, y, sr * 2, 2 + i * 1.3);
      }
      // Ocean horizon reflections
      ctx.fillStyle = 'rgba(255,105,180,0.18)';
      for (let i = 0; i < 16; i++) {
        const ry = H * 0.63 + i * 18;
        const rw = (sr * 2.2) * (1 - i * 0.04) + Math.sin(T * 2 + i) * 28;
        ctx.fillRect(sx - rw / 2, ry, rw, 3);
      }
    } else if (th === 'anime') {
      // Soft glowing clouds + drifting sakura petals
      ctx.fillStyle = 'rgba(255,235,245,0.14)';
      for (let i = 0; i < 5; i++) {
        const cx = ((i * W * 0.28 + T * (14 + i * 3)) % (W + 280)) - 140;
        const cy = H * (0.2 + (i % 3) * 0.12);
        ctx.beginPath(); ctx.ellipse(cx, cy, 130, 34, 0, 0, Math.PI * 2); ctx.fill();
      }
      particles.forEach((p) => {
        p.x += Math.sin(T + p.ph) * 0.8 + 0.55;
        p.y += p.vy * 1.1;
        if (p.y > H + 12) { p.y = -12; p.x = Math.random() * W; }
        if (p.x > W + 12) p.x = -12;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(T * 0.8 + p.ph);
        ctx.fillStyle = `rgba(255,196,214,${p.a})`;
        ctx.beginPath(); ctx.ellipse(0, 0, p.r * 2.1, p.r, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      });
    } else if (th === 'nfs') {
      // Perspective highway grid + speed streaks
      const hy = H * 0.52;
      ctx.strokeStyle = 'rgba(56,189,248,0.22)';
      ctx.lineWidth = 1;
      for (let i = -10; i <= 10; i++) {
        ctx.beginPath(); ctx.moveTo(W / 2, hy); ctx.lineTo(W / 2 + i * W * 0.12, H); ctx.stroke();
      }
      for (let j = 0; j < 12; j++) {
        const prog = ((j / 12) + (T * 0.22)) % 1;
        const y = hy + Math.pow(prog, 2.2) * (H - hy);
        ctx.strokeStyle = `rgba(56,189,248,${prog * 0.35})`;
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
      }
      particles.forEach((p) => {
        p.x += (p.x < W / 2 ? -1 : 1) * (p.vy * 4.2);
        p.y += (p.y - hy) * 0.04;
        if (p.x < -50 || p.x > W + 50 || p.y > H + 50) {
          p.x = W / 2 + (Math.random() - 0.5) * 160;
          p.y = hy + Math.random() * 20;
        }
        ctx.strokeStyle = p.ph > 3 ? `rgba(245,158,11,${p.a})` : `rgba(56,189,248,${p.a})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + (p.x < W / 2 ? 18 : -18), p.y - 4); ctx.stroke();
      });
    } else if (th === 'moneyheist') {
      // Crimson volumetric beam + floating golden embers/notes
      ctx.fillStyle = 'rgba(220,38,38,0.12)';
      ctx.beginPath();
      ctx.moveTo(W * 0.2 + Math.sin(T * 0.5) * 80, 0);
      ctx.lineTo(W * 0.45 + Math.sin(T * 0.5) * 80, 0);
      ctx.lineTo(W * 0.72, H);
      ctx.lineTo(W * 0.32, H);
      ctx.closePath(); ctx.fill();
      particles.forEach((p) => {
        p.y -= p.vy * 0.9;
        p.x += Math.sin(T + p.ph) * 0.6;
        if (p.y < -10) { p.y = H + 10; p.x = Math.random() * W; }
        ctx.fillStyle = p.ph > 3.5 ? `rgba(251,191,36,${p.a * 0.65})` : `rgba(239,68,68,${p.a * 0.7})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
      });
    } else if (th === 'nature' || th === 'greenery') {
      // Layered hills + glowing fireflies / falling leaves
      const col1 = th === 'greenery' ? 'rgba(12,35,24,0.65)' : 'rgba(14,29,34,0.6)';
      const col2 = th === 'greenery' ? 'rgba(18,52,35,0.55)' : 'rgba(21,45,50,0.5)';
      ctx.fillStyle = col2;
      ctx.beginPath(); ctx.moveTo(0, H);
      for (let x = 0; x <= W; x += 40) ctx.lineTo(x, H * 0.68 + Math.sin(x * 0.005 + T * 0.2) * 28);
      ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
      ctx.fillStyle = col1;
      ctx.beginPath(); ctx.moveTo(0, H);
      for (let x = 0; x <= W; x += 40) ctx.lineTo(x, H * 0.78 + Math.cos(x * 0.007 - T * 0.15) * 22);
      ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
      particles.forEach((p) => {
        p.x += Math.sin(T * 0.8 + p.ph) * 0.5;
        p.y += th === 'greenery' ? p.vy * 0.6 : Math.cos(T * 0.7 + p.ph) * 0.35;
        if (p.y > H + 10) { p.y = -10; p.x = Math.random() * W; }
        const pulse = 0.4 + 0.6 * Math.abs(Math.sin(T * 1.6 + p.ph));
        ctx.fillStyle = th === 'greenery' ? `rgba(134,239,172,${p.a * 0.65})` : `rgba(250,204,21,${p.a * pulse})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
      });
    } else if (th === 'sea') {
      // Layered animated waves + bubbles
      for (let wIdx = 0; wIdx < 4; wIdx++) {
        ctx.fillStyle = `rgba(34,211,238,${0.05 + wIdx * 0.03})`;
        ctx.beginPath(); ctx.moveTo(0, H);
        const base = H * (0.56 + wIdx * 0.08);
        for (let x = 0; x <= W; x += 28) {
          ctx.lineTo(x, base + Math.sin(x * 0.008 + T * (0.9 + wIdx * 0.25) + wIdx) * (14 + wIdx * 4));
        }
        ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
      }
      particles.forEach((p) => {
        p.y -= p.vy * 0.6;
        if (p.y < -10) { p.y = H + 10; p.x = Math.random() * W; }
        ctx.strokeStyle = `rgba(165,243,252,${p.a * 0.45})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 1.4, 0, Math.PI * 2); ctx.stroke();
      });
    } else if (th === 'volcano') {
      // Glowing magma horizon + rising hot embers
      const mg = ctx.createRadialGradient(W * 0.5, H * 1.05, 40, W * 0.5, H * 1.05, W * 0.55);
      mg.addColorStop(0, `rgba(251,146,60,${0.48 + Math.sin(T * 1.8) * 0.08})`);
      mg.addColorStop(0.5, 'rgba(194,65,12,0.2)');
      mg.addColorStop(1, 'transparent');
      ctx.fillStyle = mg; ctx.fillRect(0, 0, W, H);
      particles.forEach((p) => {
        p.y -= p.vy * 1.5;
        p.x += Math.sin(T * 1.3 + p.ph) * 0.9;
        if (p.y < -10) { p.y = H + 10; p.x = Math.random() * W; }
        ctx.fillStyle = p.ph > 3 ? `rgba(253,186,116,${p.a})` : `rgba(249,115,22,${p.a})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
      });
    } else if (th === 'desert') {
      // Warm dusk sun + layered dunes + wind dust
      const sun = ctx.createRadialGradient(W * 0.72, H * 0.36, 10, W * 0.72, H * 0.36, 170);
      sun.addColorStop(0, 'rgba(254,240,138,0.65)');
      sun.addColorStop(0.45, 'rgba(251,146,60,0.25)');
      sun.addColorStop(1, 'transparent');
      ctx.fillStyle = sun; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(120,65,24,0.45)';
      ctx.beginPath(); ctx.moveTo(0, H);
      for (let x = 0; x <= W; x += 40) ctx.lineTo(x, H * 0.72 + Math.sin(x * 0.004) * 32);
      ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
      particles.forEach((p) => {
        p.x += p.vy * 1.4;
        if (p.x > W + 10) { p.x = -10; p.y = Math.random() * H; }
        ctx.fillStyle = `rgba(253,230,138,${p.a * 0.35})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 0.8, 0, Math.PI * 2); ctx.fill();
      });
    } else if (th === 'world') {
      // Subtle pulsing network nodes & connecting arcs
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.x += p.vx * 0.3; p.y += Math.sin(T * 0.4 + p.ph) * 0.15;
        if (p.x < 0) p.x = W; if (p.x > W) p.x = 0;
        for (let j = i + 1; j < particles.length; j++) {
          const q = particles[j];
          const dx = p.x - q.x, dy = p.y - q.y;
          const distSq = dx * dx + dy * dy;
          if (distSq < 22500) {
            const dist = Math.sqrt(distSq);
            ctx.strokeStyle = `rgba(96,165,250,${(1 - dist / 150) * 0.22})`;
            ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
          }
        }
        ctx.fillStyle = `rgba(147,197,253,${p.a})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 1.2, 0, Math.PI * 2); ctx.fill();
      }
    } else if (th === 'space') {
      // Nebula glows + twinkling starfield
      const n1 = ctx.createRadialGradient(W * 0.3, H * 0.3, 20, W * 0.3, H * 0.3, W * 0.35);
      n1.addColorStop(0, 'rgba(139,92,246,0.22)'); n1.addColorStop(1, 'transparent');
      ctx.fillStyle = n1; ctx.fillRect(0, 0, W, H);
      const n2 = ctx.createRadialGradient(W * 0.78, H * 0.68, 20, W * 0.78, H * 0.68, W * 0.32);
      n2.addColorStop(0, 'rgba(56,189,248,0.16)'); n2.addColorStop(1, 'transparent');
      ctx.fillStyle = n2; ctx.fillRect(0, 0, W, H);
      particles.forEach((p) => {
        const tw = 0.3 + 0.7 * Math.abs(Math.sin(T * 1.4 + p.ph));
        ctx.fillStyle = `rgba(226,232,240,${p.a * tw})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 0.75, 0, Math.PI * 2); ctx.fill();
      });
    }

    if (!STATE.paused && !document.hidden && isCanvasTheme(STATE.theme)) {
      rafId = w.requestAnimationFrame(drawFrame);
    } else {
      rafId = 0;
    }
  }

  function startLoop() {
    if (rafId) w.cancelAnimationFrame(rafId);
    rafId = 0;
    lastFrameTs = 0;
    if (!isCanvasTheme(STATE.theme) || STATE.paused || document.hidden) return;
    seedParticles(STATE.theme);
    drawFrame();
  }

  function applyWallpaper() {
    const root = document.documentElement;
    const layer = $('#wp-layer');
    const cEl = $('#wp-canvas');
    const imgEl = $('#wp-img');
    const vidEl = $('#wp-video');
    const dimEl = $('#wp-dim');

    if (STATE.theme === 'default') {
      delete root.dataset.wallpaper;
      if (layer) layer.hidden = true;
      if (rafId) { w.cancelAnimationFrame(rafId); rafId = 0; }
    } else {
      root.dataset.wallpaper = STATE.theme;
      root.dataset.theme = 'dark';
      if (layer) layer.hidden = false;

      const isCustom = STATE.theme === 'custom' && customUrl;
      const photoMeta = PHOTO_WALLPAPERS.find((p) => p.id === STATE.theme) || null;
      const showCanvas = !isCustom && !photoMeta;

      if (cEl) cEl.hidden = !showCanvas;
      if (imgEl) {
        if (isCustom && customKind === 'image') {
          imgEl.hidden = false;
          imgEl.src = customUrl;
        } else if (photoMeta) {
          imgEl.hidden = false;
          imgEl.src = photoMeta.src;
        } else {
          imgEl.hidden = true;
        }
      }
      if (vidEl) {
        vidEl.hidden = !(isCustom && customKind === 'video');
        if (!vidEl.hidden) {
          if (vidEl.src !== customUrl) vidEl.src = customUrl;
          if (STATE.paused) vidEl.pause();
          else vidEl.play().catch(() => {});
        } else {
          vidEl.pause();
        }
      }
      if (dimEl) {
        dimEl.style.background = `rgba(10, 14, 22, ${Math.min(0.88, Math.max(0, STATE.dim / 100))})`;
      }
      const bri = Math.min(2.0, Math.max(0.5, (STATE.brightness || 105) / 100));
      const fStr = `blur(${STATE.blur}px) brightness(${bri})`;
      if (cEl) cEl.style.filter = fStr;
      if (imgEl) imgEl.style.filter = fStr;
      if (vidEl) vidEl.style.filter = fStr;

      // Accent color tint per theme or photo wallpaper
      const meta = THEMES.find((t) => t.id === STATE.theme) || photoMeta;
      if (meta?.accent) {
        root.style.setProperty('--pr', meta.accent);
        root.style.setProperty('--ac', meta.accent);
      } else {
        root.style.removeProperty('--pr');
        root.style.removeProperty('--ac');
      }

      if (showCanvas) startLoop();
      else if (rafId) { w.cancelAnimationFrame(rafId); rafId = 0; }
    }

    if (STATE.theme === 'default') {
      root.style.removeProperty('--pr');
      root.style.removeProperty('--ac');
    }

    // Update gallery selection UI
    HR.$$('#ts-grid .ts-card').forEach((btn) => btn.classList.toggle('on', btn.dataset.th === STATE.theme));
    HR.$$('#ts-wp-grid .ts-wp-card').forEach((btn) => btn.classList.toggle('on', btn.dataset.wp === STATE.theme));
    if ($('#ts-dim')) $('#ts-dim').value = STATE.dim;
    if ($('#ts-blur')) $('#ts-blur').value = STATE.blur;
    if ($('#ts-bri')) $('#ts-bri').value = STATE.brightness || 105;
    if ($('#ts-dim-val')) $('#ts-dim-val').textContent = STATE.dim + '%';
    if ($('#ts-blur-val')) $('#ts-blur-val').textContent = STATE.blur + 'px';
    if ($('#ts-bri-val')) $('#ts-bri-val').textContent = (STATE.brightness || 105) + '%';
    if ($('#ts-pause')) $('#ts-pause').checked = !!STATE.paused;
    if ($('#ts-clear-custom')) $('#ts-clear-custom').hidden = !STATE.hasCustom;
  }

  function renderGallery() {
    const grid = $('#ts-grid');
    if (grid) {
      grid.innerHTML = THEMES.map((t) => `
        <button type="button" class="ts-card${STATE.theme === t.id ? ' on' : ''}" data-th="${t.id}">
          <span class="ts-swatch" style="background:${t.grad}"></span>
          <span class="ts-meta"><b>${HR.E(t.name)}</b><small>${HR.E(t.sub)}</small></span>
        </button>
      `).join('');
    }
    const wpGrid = $('#ts-wp-grid');
    if (wpGrid) {
      wpGrid.innerHTML = PHOTO_WALLPAPERS.map((p) => `
        <button type="button" class="ts-wp-card${STATE.theme === p.id ? ' on' : ''}" data-wp="${p.id}" title="${HR.E(p.name)}">
          <img src="${p.src}" alt="${HR.E(p.name)}" loading="lazy">
          <span>${HR.E(p.name)}</span>
        </button>
      `).join('');
    }
  }

  async function init() {
    canvas = $('#wp-canvas');
    if (canvas) ctx = canvas.getContext('2d');
    resizeCanvas();
    w.addEventListener('resize', resizeCanvas);

    renderGallery();

    // Restore custom uploaded wallpaper if any
    if (STATE.hasCustom) {
      const saved = await loadCustomBlob();
      if (saved?.blob) {
        customUrl = URL.createObjectURL(saved.blob);
        customKind = saved.kind || 'image';
      } else {
        STATE.hasCustom = false;
        if (STATE.theme === 'custom') STATE.theme = 'default';
      }
    }

    applyWallpaper();

    $('#ts-grid')?.addEventListener('click', (e) => {
      const card = e.target.closest('[data-th]');
      if (!card) return;
      STATE.theme = card.dataset.th;
      saveState();
      applyWallpaper();
      HR.toast(`Live Theme: ${THEMES.find((t) => t.id === STATE.theme)?.name || STATE.theme}`, 'ok');
    });

    $('#ts-wp-grid')?.addEventListener('click', (e) => {
      const card = e.target.closest('[data-wp]');
      if (!card) return;
      STATE.theme = card.dataset.wp;
      saveState();
      applyWallpaper();
      HR.toast(`Wallpaper: ${PHOTO_WALLPAPERS.find((p) => p.id === STATE.theme)?.name || STATE.theme}`, 'ok');
    });

    const debouncedSave = HR.debounce ? HR.debounce(saveState, 160) : saveState;
    $('#ts-dim')?.addEventListener('input', (e) => {
      STATE.dim = +e.target.value;
      debouncedSave();
      applyWallpaper();
    });
    $('#ts-blur')?.addEventListener('input', (e) => {
      STATE.blur = +e.target.value;
      debouncedSave();
      applyWallpaper();
    });
    $('#ts-bri')?.addEventListener('input', (e) => {
      STATE.brightness = +e.target.value;
      debouncedSave();
      applyWallpaper();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (rafId) { w.cancelAnimationFrame(rafId); rafId = 0; }
      } else if (isCanvasTheme(STATE.theme) && !STATE.paused) {
        startLoop();
      }
    });
    $('#ts-pause')?.addEventListener('change', (e) => {
      STATE.paused = !!e.target.checked;
      saveState();
      applyWallpaper();
    });

    $('#ts-upload-btn')?.addEventListener('click', () => $('#ts-upload-file')?.click());
    $('#ts-upload-file')?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      const isVid = f.type.startsWith('video/');
      const isImg = f.type.startsWith('image/');
      if (!isVid && !isImg) return HR.toast('Please upload an image (JPG/PNG/WEBP/GIF) or video (MP4/WEBM).', 'er');
      try {
        await saveCustomBlob(f, isVid ? 'video' : 'image');
        if (customUrl) URL.revokeObjectURL(customUrl);
        customUrl = URL.createObjectURL(f);
        customKind = isVid ? 'video' : 'image';
        STATE.hasCustom = true;
        STATE.theme = 'custom';
        saveState();
        applyWallpaper();
        HR.toast(`Custom ${customKind} wallpaper applied!`, 'ok');
      } catch (err) {
        HR.toast('Could not save wallpaper in browser storage.', 'er');
      }
      e.target.value = '';
    });

    $('#ts-clear-custom')?.addEventListener('click', async () => {
      await clearCustomBlob();
      if (customUrl) URL.revokeObjectURL(customUrl);
      customUrl = null;
      customKind = '';
      STATE.hasCustom = false;
      if (STATE.theme === 'custom') STATE.theme = 'default';
      saveState();
      applyWallpaper();
      HR.toast('Custom wallpaper removed', 'ok');
    });
  }

  HR.themeStudio = { init, apply: applyWallpaper, themes: THEMES };
})(window);
