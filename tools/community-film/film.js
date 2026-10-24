/* All filmed pixels are functions of absolute time. Preview controls never enter the capture. */
(() => {
  const F = window.FILM, canvas = document.getElementById('film'), ctx = canvas.getContext('2d', { alpha: false });
  const W = F.width, H = F.height, images = new Map(), artwork = new Map(window.ARTWORKS.map(a => [a.id, a]));
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const smooth = x => { x = clamp(x); return x * x * x * (10 + x * (-15 + x * 6)); };
  const progress = (t, a, b) => smooth((t - a) / (b - a));
  const lerp = (a, b, t) => a + (b - a) * t;
  let ready = false;
  const image = key => images.get(key);
  const load = async (key, src) => { const img = new Image(); img.src = src; await img.decode(); images.set(key, img); };
  const proxy = { time: 0 };
  const timeline = window.gsap.timeline({ paused: true });
  timeline.to(proxy, { time: F.duration, duration: F.duration, ease: 'none', onUpdate: () => render(proxy.time) }, 0);
  window.__timelines = { 'community-film': timeline };

  function text(value, x, y, size, { color = F.ink, alpha = 1, align = 'left', family = 'FilmSans', weight = 400, tracking = 0 } = {}) {
    ctx.save(); ctx.globalAlpha *= alpha; ctx.fillStyle = color; ctx.font = `${weight} ${size}px ${family}`;
    ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.letterSpacing = `${tracking}px`; ctx.fillText(value, x, y); ctx.restore();
  }
  function backdrop() {
    ctx.fillStyle = F.background; ctx.fillRect(0, 0, W, H);
    const g = ctx.createRadialGradient(960, 520, 100, 960, 520, 1020);
    g.addColorStop(0, 'rgba(31,43,67,0.25)'); g.addColorStop(1, 'rgba(11,14,26,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  function art(id, variant = 'full', { size = 990, x = 960, y = 540, angle = 0, alpha = 1, focusX = 0, focusY = 0 } = {}) {
    const img = image(`${id}/${variant}`); if (!img || alpha <= 0) return;
    const radius = artwork.get(id).radius;
    ctx.save(); ctx.globalAlpha *= clamp(alpha); ctx.translate(x, y); ctx.rotate(angle);
    ctx.translate(-focusX * size / (radius * 2), focusY * size / (radius * 2));
    ctx.drawImage(img, -size / 2, -size / 2, size, size); ctx.restore();
  }
  function label(title, t, subtitle) {
    const a = progress(t, .15, .95);
    ctx.save(); ctx.globalAlpha *= a;
    ctx.strokeStyle = '#947c50'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(143, 400); ctx.lineTo(199, 400); ctx.stroke();
    text(title, 140, 474, title === 'Bad Apple' ? 48 : 68, { family: 'FilmSerif', weight: 500, tracking: title === 'Bad Apple' ? 0 : 5 });
    if (subtitle) text(subtitle, 143, 551, 27, { color: '#c8bfab', tracking: 1 });
    ctx.restore();
  }
  function title(t) {
    const img = image('title'), scale = lerp(1, 1.03, smooth(t / 5));
    const w = 1600 * scale, h = w * img.height / img.width;
    ctx.drawImage(img, (W - w) / 2, 495 - h / 2, w, h);
    text('法阵工学 · 玩家投稿集锦', 960, 958, 32, { align: 'center', tracking: 6, alpha: lerp(.35, 1, progress(t, 0, 1.3)) });
  }
  function scene(s, t) {
    const opts = { size: 995 };
    switch (s.mode) {
      case 'title': title(t); break;
      case 'build': {
        opts.size = 908;
        art(s.id, 'ward', { ...opts, alpha: progress(t, 0, .7) });
        // Original shape indices: two triangles, two isosceles triangles, then inner circle.
        for (let i = 0; i < 5; i++) art(s.id, `shape${i}`, { ...opts, alpha: progress(t, .35 + i * .36, 1.05 + i * .36) });
        break;
      }
      case 'nested': {
        const zoom = progress(t, 2.2, 5.3);
        opts.size = lerp(908, 1570, zoom);
        const r = artwork.get(s.id).radius, hole = lerp(.52, 0, progress(t, .1, 2.5)) * opts.size / (2 * r);
        ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.arc(960, 540, hole, 0, Math.PI * 2, true); ctx.clip('evenodd');
        art(s.id, 'full', opts); ctx.restore();
        break;
      }
      case 'hollow': {
        opts.size = lerp(1610, 1010, progress(t, .4, 3.2));
        art(s.id, 'body', opts);
        for (let i = 0; i < 12; i++) art(s.id, `ray${i}`, { ...opts, alpha: progress(t, .55 + i * .065, 1.55 + i * .065) });
        art(s.id, 'inscription', { ...opts, alpha: progress(t, .6, 1.7) });
        break;
      }
      case 'spindle': art(s.id, 'full', { size: 1015, angle: lerp(-.105, 0, progress(t, 0, 3.9)) }); break;
      case 'sun': {
        opts.size = 1015; art(s.id, 'body', opts);
        for (let i = 0; i < 12; i++) art(s.id, `ray${i}`, { ...opts, alpha: progress(t, .15 + i * .12, .65 + i * .12) });
        art(s.id, 'inscription', { ...opts, alpha: progress(t, 1.5, 2.4) });
        break;
      }
      case 'dense': {
        const z = progress(t, .25, 1.7) * (1 - progress(t, 2.1, 4.4));
        art(s.id, 'full', { size: lerp(1015, 2020, z) }); break;
      }
      case 'sentries': {
        const drop = progress(t, 1.3, 3.5), wide = progress(t, 4.4, 6.5);
        const y = lerp(.49, -.58, drop) * (1 - wide);
        art(s.id, 'full', { x: 1175, y: 540, size: lerp(1840, 940, wide), focusY: y });
        label(s.displayTitle, t, '杀戮尖塔还在追我'); break;
      }
      case 'lucky': {
        const push = progress(t, 1.0, 3.9), pull = progress(t, 6.1, 8.3);
        const size = lerp(945, 3600, push) - 1200 * pull;
        art(s.id, 'full', { x: 1190, y: 540, size });
        // The enlarged star can cross the title column; keep the caption on a quiet foreground.
        const shade = ctx.createLinearGradient(0, 0, 690, 0);
        shade.addColorStop(0, 'rgba(11,14,26,.99)'); shade.addColorStop(.62, 'rgba(11,14,26,.98)'); shade.addColorStop(1, 'rgba(11,14,26,0)');
        ctx.fillStyle = shade; ctx.fillRect(0, 0, 690, H);
        label(s.displayTitle, t); break;
      }
      case 'thanks': {
        const a = progress(t, 0, 1);
        art('sun', 'full', { x: 120, y: 540, size: 890, angle: -.05, alpha: .19 * a });
        art('spindle', 'full', { x: 1800, y: 540, size: 890, angle: .05, alpha: .19 * a });
        text('感谢投稿', 960, 397, 40, { align: 'center', tracking: 10, alpha: a });
        const names = F.contributors, positions = [452, 780, 1100, 1450];
        names.forEach((name, i) => text(name, positions[i], 534, name === 'FrokKILLET' ? 51 : 53,
          { align: 'center', family: 'FilmSerif', weight: 500, alpha: progress(t, .28 + i * .12, 1 + i * .12) }));
        ctx.strokeStyle = 'rgba(232,196,122,.24)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(570, 653); ctx.lineTo(1350, 653); ctx.stroke();
        text('法阵工学 · 玩家投稿集锦', 960, 713, 25, { align: 'center', color: '#afa68f', tracking: 4, alpha: a });
        break;
      }
      case 'badapple': {
        const img = image(`badapple/${Math.min(119, Math.floor(clamp(t, 0, 12) * 10 + 1e-6))}`);
        const z = progress(t, 2, 3.65);
        const crop = { x: lerp(0, 115, z), y: lerp(0, 149, z), w: lerp(1280, 740, z), h: lerp(900, 740, z) };
        const h = 958, w = h * crop.w / crop.h, center = lerp(1060, 1150, z);
        ctx.save(); ctx.filter = 'brightness(1.25)';
        ctx.drawImage(img, crop.x, crop.y, crop.w, crop.h, center - w / 2, 61, w, h);
        ctx.restore();
        label(s.displayTitle, t);
        break;
      }
    }
  }
  function render(time) {
    if (!ready) return;
    const t = clamp(time, 0, F.duration), index = Math.max(0, F.scenes.findLastIndex(s => t >= s.start));
    const s = F.scenes[index], local = t - s.start;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    backdrop();
    const blendTime = s.id === 'sentries' ? .5 : s.id === 'badapple' ? .4 : .42;
    if (index > 0 && local < blendTime) {
      const p = progress(local, 0, blendTime), previous = F.scenes[index - 1];
      ctx.save(); ctx.globalAlpha = 1 - p; scene(previous, previous.end - previous.start - .001); ctx.restore();
      ctx.save(); ctx.globalAlpha = p; scene(s, local); ctx.restore();
    } else scene(s, local);
    if (t > F.duration - .8) { ctx.globalAlpha = progress(t, F.duration - .8, F.duration); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
    window.__filmTime = t;
    window.__filmScene = s.id;
  }
  window.renderFilm = render;
  window.renderCover = () => { render(3.5); };
  window.__filmAssets = images;
  const jobs = [load('title', 'generated/title.png')];
  const usedArt = new Set(F.scenes.filter(s => s.file).map(s => s.id));
  window.ARTWORKS.filter(a => usedArt.has(a.id)).forEach(a => Object.entries(a.variants).forEach(([key, src]) => jobs.push(load(`${a.id}/${key}`, src))));
  for (let i = 0; i < 120; i++) jobs.push(load(`badapple/${i}`, `generated/badapple/${String(i + 1).padStart(4, '0')}.png`));
  const initialize = async () => {
    await Promise.all(jobs);
    await Promise.all([document.fonts.load('400 32px FilmSans'), document.fonts.load('500 68px FilmSerif')]);
    await document.fonts.ready;
    ready = true; render(0); window.__filmReady = true;
  };
  initialize().catch(error => { window.__filmError = String(error); console.error(error); });

  if (new URLSearchParams(location.search).has('preview')) document.body.classList.remove('recording');
  const audio = document.getElementById('score'), button = document.getElementById('play'), scrub = document.getElementById('scrub');
  audio.volume = .6;
  scrub.max = F.duration - 1 / F.fps; scrub.step = 1 / F.fps;
  document.querySelectorAll('[data-duration]').forEach(node => { node.dataset.duration = F.duration; });
  const clockText = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  const display = t => { scrub.value = t; document.getElementById('clock').textContent = `${clockText(t)} / ${clockText(F.duration)}`; };
  display(0);
  button.addEventListener('click', async () => {
    if (!ready) return;
    if (audio.paused) { if (audio.currentTime >= F.duration - .05) audio.currentTime = 0; await audio.play(); button.textContent = '暂停'; }
    else { audio.pause(); button.textContent = '播放'; }
  });
  scrub.addEventListener('input', () => { audio.currentTime = Number(scrub.value); render(audio.currentTime); display(audio.currentTime); });
  document.getElementById('volume').addEventListener('input', e => { audio.volume = Number(e.target.value); });
  audio.addEventListener('ended', () => { button.textContent = '播放'; });
  const tick = () => { if (!audio.paused && !document.body.classList.contains('recording')) { render(audio.currentTime); display(audio.currentTime); } requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
})();
