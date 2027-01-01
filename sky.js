// 제목 줄 배경: 지도에서 보는 지역의 현재 날씨와 시간대를 움직이는 그림으로 보여준다
function makeSky(cv) {
  const g = cv.getContext('2d'), R = Math.random, TAU = Math.PI * 2;
  let W = 0, H = 0, w = null, stars = [], clouds = [], drops = [], city = [], fog = [], flash = 0, nextFlash = 5, star = null, nextStar = 4, last = 0, time = 0;
  const SKY = { day: ['#1767ad', '#4fa3dc'], dawn: ['#3b3f7d', '#e08a5c'], dusk: ['#3a2f6b', '#dc6f4e'], night: ['#070d24', '#223463'] };
  const GRAY = { day: ['#4a5b6b', '#8496a5'], dawn: ['#474a60', '#94807f'], dusk: ['#3d3b54', '#80666b'], night: ['#0c111d', '#2a3344'] };
  const mix = (a, b, t) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.substr(i, 2), 16) * (1 - t) + parseInt(b.substr(i, 2), 16) * t).toString(16).padStart(2, '0')).join('');
  function size() {
    const k = Math.min(2, devicePixelRatio || 1), nw = cv.clientWidth, nh = cv.clientHeight; if (!nw || nw === W && nh === H) return;
    W = nw; H = nh; cv.width = W * k; cv.height = H * k; g.setTransform(k, 0, 0, k, 0, 0); if (w) build();
  }
  function build() {
    const dim = W / 1400, wet = w.kind === 'rain' || w.kind === 'snow', n = Math.round((w.kind === 'rain' ? 90 + 190 * w.power : 70 + 130 * w.power) * Math.max(.35, dim));
    stars = Array.from({ length: Math.round(110 * dim) }, () => ({ x: R() * W, y: R() * H * .8, r: .4 + R() * 1.1, p: R() * TAU, s: .6 + R() * 2 }));
    clouds = Array.from({ length: Math.round((w.cloud < 8 ? 0 : 1 + w.cloud / 100 * 11) * Math.max(.5, dim)) }, () => { const s = .55 + R() * .9; return { x: R() * (W + 300) - 150, y: R() * H * .5, s, v: (3 + w.wind * .5) * (.5 + s * .6), a: .35 + R() * .45, b: Array.from({ length: 6 }, (_, i) => [(i - 2.5) * 17 + R() * 8, -R() * 9, 11 + R() * 9]) }; }).sort((a, b) => a.s - b.s);
    drops = wet ? Array.from({ length: n }, () => ({ x: R() * W, y: R() * H, z: .5 + R() * .8, p: R() * TAU })) : [];
    fog = w.kind === 'fog' ? Array.from({ length: 7 }, (_, i) => ({ x: R() * W, y: H * (.15 + i * .13), v: (i % 2 ? 1 : -1) * (6 + R() * 8), l: W * (.35 + R() * .3) })) : [];
    city = []; for (let x = -5; x < W;) { const b = 16 + R() * 24, h = 7 + R() * 17; city.push({ x, b, h, win: Array.from({ length: Math.floor(b / 6) * Math.floor(h / 6) }, () => R() < .45) }); x += b + 1 + R() * 9; }
  }
  const sunXY = () => [W * (.24 + .5 * w.arc), H * (.72 - .5 * Math.sin(Math.PI * w.arc))];
  function sun() {
    const [x, y] = sunXY(), hide = Math.max(0, 1 - Math.max(0, w.cloud - 50) / 45); if (!hide) return;
    g.save(); g.globalAlpha = hide; g.translate(x, y);
    const c = w.phase === 'day' ? '255,226,120' : '255,178,98', r = g.createRadialGradient(0, 0, 4, 0, 0, 95); r.addColorStop(0, `rgba(${c},.75)`); r.addColorStop(1, `rgba(${c},0)`); g.fillStyle = r; g.fillRect(-95, -95, 190, 190);
    g.rotate(time * .12); g.fillStyle = `rgba(${c},.28)`; for (let i = 0; i < 10; i++) { const l = 30 + 7 * Math.sin(time * 1.3 + i * 2); g.rotate(TAU / 10); g.beginPath(); g.moveTo(-3, 15); g.lineTo(3, 15); g.lineTo(0, l); g.fill(); }
    g.fillStyle = w.phase === 'day' ? '#ffe98a' : '#ffbe7a'; g.beginPath(); g.arc(0, 0, 12, 0, TAU); g.fill(); g.restore();
  }
  function moon() {
    const hide = Math.max(0, 1 - Math.max(0, w.cloud - 60) / 40); if (!hide) return;
    const x = W * .58, y = H * .38, r = 11, k = Math.cos(w.moon * TAU), side = w.moon < .5 ? 1 : -1; // 실제 달 모양
    g.save(); g.globalAlpha = hide; g.translate(x, y); const q = g.createRadialGradient(0, 0, 6, 0, 0, 48); q.addColorStop(0, 'rgba(225,232,255,.4)'); q.addColorStop(1, 'rgba(225,232,255,0)'); g.fillStyle = q; g.fillRect(-48, -48, 96, 96);
    g.fillStyle = 'rgba(190,200,230,.16)'; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fill();
    g.scale(side, 1); g.fillStyle = '#f5f1d8'; g.beginPath(); g.arc(0, 0, r, -Math.PI / 2, Math.PI / 2); g.ellipse(0, 0, Math.abs(k) * r, r, 0, Math.PI / 2, -Math.PI / 2, k > 0); g.fill(); g.restore();
  }
  function cloud(c) {
    const night = w.phase === 'night', dark = w.kind === 'rain' || w.thunder || w.cloud > 85, col = night ? (dark ? '70,80,102' : '120,134,168') : w.phase === 'day' ? (dark ? '176,188,200' : '255,255,255') : (dark ? '165,145,155' : '255,214,196');
    g.save(); g.translate(c.x, c.y + 12); g.scale(c.s, c.s); g.fillStyle = `rgba(${col},${c.a * (night ? .6 : .85)})`; g.beginPath(); c.b.forEach(([x, y, r]) => { g.moveTo(x + r, y); g.arc(x, y, r, 0, TAU); }); g.fill(); g.restore();
  }
  function ground() {
    const night = w.phase !== 'day', snow = w.kind === 'snow';
    city.forEach(b => {
      const y = H - b.h; g.fillStyle = w.phase === 'day' ? 'rgba(18,58,84,.42)' : 'rgba(6,10,24,.66)'; g.fillRect(b.x, y, b.b, b.h);
      if (snow) { g.fillStyle = 'rgba(255,255,255,.88)'; g.fillRect(b.x - 1, y - 2, b.b + 2, 3); }
      if (night) { g.fillStyle = 'rgba(255,214,120,.8)'; const n = Math.floor(b.b / 6); b.win.forEach((on, i) => { if (on) g.fillRect(b.x + 2.5 + i % n * 6, y + 3.5 + Math.floor(i / n) * 6, 2.5, 2.5); }); }
    });
  }
  function frame(dt) {
    size(); if (!w || !W) return; time += dt;
    const t = Math.min(1, Math.max(0, w.cloud - 40) / 55) * (w.kind === 'clear' ? .8 : 1), a = SKY[w.phase], b = GRAY[w.phase], q = g.createLinearGradient(0, 0, 0, H);
    q.addColorStop(0, mix(a[0], b[0], t)); q.addColorStop(1, mix(a[1], b[1], t)); g.fillStyle = q; g.fillRect(0, 0, W, H);
    const open = Math.max(0, 1 - w.cloud / 90);
    if (w.phase !== 'day' && open) stars.forEach(s => { g.fillStyle = `rgba(255,255,255,${open * (w.phase === 'night' ? 1 : .35) * (.35 + .65 * Math.abs(Math.sin(time * s.s * .6 + s.p)))})`; g.beginPath(); g.arc(s.x, s.y, s.r, 0, TAU); g.fill(); });
    if (w.phase === 'night') {
      moon();
      if (w.cloud < 40) { nextStar -= dt; if (nextStar < 0) { star = { x: W * (.2 + R() * .6), y: 2, t: 0 }; nextStar = 7 + R() * 12; } }
      if (star) { star.t += dt; const x = star.x + star.t * 260, y = star.y + star.t * 62, l = g.createLinearGradient(x - 60, y - 14, x, y); l.addColorStop(0, 'rgba(255,255,255,0)'); l.addColorStop(1, `rgba(255,255,255,${Math.max(0, .9 - star.t)})`); g.strokeStyle = l; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x - 60, y - 14); g.lineTo(x, y); g.stroke(); if (star.t > .9) star = null; }
    } else sun();
    clouds.forEach(c => { c.x += c.v * dt; if (c.x > W + 110 * c.s) c.x = -110 * c.s; cloud(c); });
    if (w.thunder) { nextFlash -= dt; if (nextFlash < 0) { flash = 1; nextFlash = 7 + R() * 8; w.bolt = W * (.3 + R() * .45); } if (flash > 0) { g.fillStyle = `rgba(225,230,255,${flash * .22})`; g.fillRect(0, 0, W, H); g.strokeStyle = `rgba(255,246,190,${flash})`; g.lineWidth = 2; g.beginPath(); g.moveTo(w.bolt, 6); g.lineTo(w.bolt - 9, H * .4); g.lineTo(w.bolt + 2, H * .42); g.lineTo(w.bolt - 11, H * .85); g.stroke(); flash -= dt * 1.5; } }
    ground();
    if (w.kind === 'rain') { const sl = Math.min(.6, w.wind * .018); g.strokeStyle = 'rgba(205,228,255,.62)'; g.lineWidth = 1; g.beginPath(); drops.forEach(d => { const v = (230 + 220 * w.power) * d.z; d.y += v * dt; d.x += v * sl * dt; if (d.y > H) { d.y = -12; d.x = R() * (W + 40) - 40; } const l = (6 + 9 * w.power) * d.z; g.moveTo(d.x, d.y); g.lineTo(d.x - l * sl, d.y - l); }); g.stroke(); }
    if (w.kind === 'snow') { g.fillStyle = 'rgba(255,255,255,.92)'; g.beginPath(); drops.forEach(d => { d.y += (13 + 12 * w.power) * d.z * dt; d.x += (Math.sin(time * 1.1 + d.p) * 9 + w.wind * .9) * dt; if (d.y > H + 3) { d.y = -3; d.x = R() * W; } if (d.x > W + 3) d.x = -3; const r = 1.9 * d.z; g.moveTo(d.x + r, d.y); g.arc(d.x, d.y, r, 0, TAU); }); g.fill(); }
    fog.forEach(f => { f.x += f.v * dt; if (f.x > W + f.l) f.x = -f.l; if (f.x < -f.l) f.x = W + f.l; const q = g.createLinearGradient(f.x - f.l, 0, f.x + f.l, 0); q.addColorStop(0, 'rgba(226,232,238,0)'); q.addColorStop(.5, 'rgba(226,232,238,.34)'); q.addColorStop(1, 'rgba(226,232,238,0)'); g.fillStyle = q; g.fillRect(f.x - f.l, f.y - 7, f.l * 2, 15); });
  }
  return { set(x) { w = x; W = 0; size(); build(); frame(.016); }, tick(now) { const dt = Math.min(.1, (now - last) / 1000 || 0); last = now; frame(dt); }, resize() { frame(0); } };
}

// 날씨 코드(WMO)와 구름 양을 화면 상태로 바꾼다
function skyState(c, rise, set, now) {
  const k = c.weather_code, cl = c.cloud_cover ?? 0, H1 = 36e5, rn = now - rise, sn = now - set;
  const phase = Math.abs(rn) < .6 * H1 ? 'dawn' : Math.abs(sn) < .6 * H1 ? 'dusk' : rn > 0 && sn < 0 ? 'day' : 'night', moon = ((now - Date.UTC(2000, 0, 6, 18, 14)) / 864e5 / 29.530588 % 1 + 1) % 1;
  const s = { phase, moon, cloud: cl, wind: c.wind_speed_10m || 0, arc: Math.min(1, Math.max(0, rn / (set - rise))), kind: 'clear', power: .4, thunder: k >= 95 }; let name, ic;
  if (k >= 95) [name, ic, s.kind, s.power] = ['천둥번개', '⛈️', 'rain', .9];
  else if (k === 85 || k === 86 || k >= 71 && k <= 77) { s.kind = 'snow'; s.power = k === 75 || k === 86 ? 1 : k === 73 ? .6 : .3; name = s.power === 1 ? '많은 눈' : s.power > .5 ? '눈' : '약한 눈'; ic = '🌨️'; }
  else if (k >= 80) [name, ic, s.kind, s.power] = ['소나기', '🌦️', 'rain', k === 82 ? 1 : k === 81 ? .7 : .5];
  else if (k >= 61) { s.kind = 'rain'; s.power = k === 65 || k === 67 ? 1 : k === 63 ? .6 : .3; name = k >= 66 ? '어는 비' : s.power === 1 ? '강한 비' : s.power > .5 ? '비' : '약한 비'; ic = '🌧️'; }
  else if (k >= 51) [name, ic, s.kind, s.power] = ['이슬비', '🌦️', 'rain', .1];
  else if (k === 45 || k === 48) [name, ic, s.kind] = ['안개', '🌫️', 'fog'];
  else [name, ic] = cl <= 25 ? ['맑음', phase === 'night' ? '🌙' : '☀️'] : cl <= 50 ? ['구름 조금', phase === 'night' ? '🌙' : '🌤️'] : cl <= 85 ? ['구름 많음', '⛅'] : ['흐림', '☁️'];
  if (s.kind === 'rain' || s.kind === 'snow') s.cloud = Math.max(70, cl);
  s.name = name; s.icon = ic; s.when = { day: '낮', night: '밤', dawn: '새벽', dusk: '해질녘' }[phase]; return s;
}

function startSky() {
  const sky = makeSky($('#sky')), chip = $('#wx'), calm = matchMedia('(prefers-reduced-motion: reduce)'); let at = null, busy = false, lastAt = 0, retry = 0;
  const guess = () => { const d = new Date().toLocaleDateString('sv', { timeZone: 'Asia/Seoul' }); return skyState({ weather_code: 0, cloud_cover: 15 }, +new Date(d + 'T06:30:00+09:00'), +new Date(d + 'T18:30:00+09:00'), Date.now()); };
  sky.set(guess());
  async function update() {
    // 지도 중심을 약 10km 단위로 뭉뚱그려 묻는다. 내 위치나 키는 보내지 않는다
    let p = [37.6, 127]; try { const b = M.bounds(); p = [(b.s + b.n) / 2, (b.w + b.e) / 2]; } catch (e) {}
    p = p.map(v => +v.toFixed(1)); const key = p.join(); if (busy || key === at && Date.now() - lastAt < 15 * 6e4 || Date.now() < retry) return;
    busy = true;
    try {
      const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${p[0]}&longitude=${p[1]}&current=temperature_2m,weather_code,cloud_cover,wind_speed_10m&daily=sunrise,sunset&timezone=Asia%2FSeoul&forecast_days=1`); if (!r.ok) throw 0;
      const j = await r.json(), T = s => +new Date(s + ':00+09:00'), s = skyState(j.current, T(j.daily.sunrise[0]), T(j.daily.sunset[0]), Date.now());
      sky.set(s); chip.textContent = `${s.icon} ${s.name} ${Math.round(j.current.temperature_2m)}° · ${s.when}`; chip.title = `지도에서 보는 지역의 현재 날씨 · 바람 ${Math.round(s.wind)}km/h · 구름 ${j.current.cloud_cover}% · 자료 Open-Meteo`; at = key; lastAt = Date.now();
    } catch (e) { retry = Date.now() + 6e4; if (!at) { chip.textContent = '날씨 확인 안 됨'; sky.set(guess()); } }
    busy = false;
  }
  let prev = 0; const loop = t => { requestAnimationFrame(loop); if (calm.matches || t - prev < 32 || document.body.classList.contains('full')) return; prev = t; sky.tick(t); };
  requestAnimationFrame(loop); addEventListener('resize', () => sky.resize());
  let mT; M.onIdle(() => { clearTimeout(mT); mT = setTimeout(update, 1500); }); setInterval(() => { if (!document.hidden) update(); }, 6e4); document.addEventListener('visibilitychange', () => { if (!document.hidden) update(); }); update();
}
