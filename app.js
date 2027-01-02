const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LS = { get: (k, d = '') => localStorage.getItem('imjang.' + k) ?? d, set: (k, v) => localStorage.setItem('imjang.' + k, v) };
const won = v => { const e = Math.floor(v / 1e4), r = Math.round(v % 1e4); return e ? e + '억' + (r ? ' ' + r.toLocaleString() : '') : r.toLocaleString() + '만'; };
const eok = v => v >= 1e4 ? +(v / 1e4).toFixed(v >= 1e5 ? 1 : 2) + '억' : Math.round(v).toLocaleString() + '만';
// 거래 한 건의 금액은 반올림하지 않는다 (12억 3,500 → 12.35억)
const exact = v => v >= 1e4 ? +(v / 1e4).toFixed(4) + '억' : Math.round(v).toLocaleString() + '만';
const median = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const dist = (a, b, c, d) => { const R = Math.PI / 180, h = Math.sin((c - a) * R / 2) ** 2 + Math.cos(a * R) * Math.cos(c * R) * Math.sin((d - b) * R / 2) ** 2; return 12742e3 * Math.asin(Math.sqrt(h)); };
const kmt = m => m < 1000 ? Math.round(m) + 'm' : (m / 1000).toFixed(m < 1e4 ? 2 : 1) + 'km';
const py = a => (a / 3.3058).toFixed(1) + '평';
const HUBS = [['강남역', 37.4979, 127.0276], ['여의도역', 37.5216, 126.9243], ['시청역', 37.5657, 126.9769], ['판교역', 37.3948, 127.1112], ['마곡나루역', 37.5670, 126.8294], ['성수역', 37.5446, 127.0559], ['가산디지털단지역', 37.4816, 126.8827]];

const S = { list: [], sel: null, tab: 'sise', area: null, sgg: '', demo: true, notes: new Map(), pins: new Map(), cmp: [], side: null, km: false, run: 0, hist: 24 };
let marks = [], pinMarks = [];

let toastT; function toast(m, ms = 3200) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms); }
const status = m => $('#status').textContent = m;
const needKakao = () => { if (M.kind === 'kakao') return false; toast('카카오 JavaScript 키를 넣으면 쓸 수 있습니다'); return true; };
function modal(html, big) { const b = $('#modalBox'); b.className = big ? 'big' : ''; b.innerHTML = html; $('#modal').hidden = false; $('[data-close]', b)?.addEventListener('click', closeModal); return b; }
function closeModal() { $('#modal').hidden = true; $('#modalBox').innerHTML = ''; }
function save(name, text, type = 'text/plain') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
// 단지 창의 그래프·최고가·실거래 목록에 쓰는 기간(개월)
const YEARS = [12, 36, 60, 120], period = () => { const n = +LS.get('period', '12'); return YEARS.includes(n) ? n : 12; };
const periodSeg = () => S.demo ? '' : `<div class="seg per" role="group" aria-label="보는 기간">${YEARS.map(n => `<button type="button" data-per="${n}" class="${n === period() ? 'on' : ''}">${n / 12}년</button>`).join('')}</div>`;
const bindPeriod = el => $$('[data-per]', el).forEach(b => b.onclick = () => { LS.set('period', b.dataset.per); S.hist = 24; if (S.sel) { renderDetail(); hydrate(S.sel); } });
const ymd = () => new Date().toLocaleDateString('sv');

/* ---------- 계산 ---------- */
const types = c => { const m = {}; [...c.sales, ...c.rents].forEach(r => { const a = Math.floor(r.a); m[a] = (m[a] || 0) + 1; }); return Object.keys(m).map(Number).sort((a, b) => a - b); };
const mainType = c => { const src = c.sales.length ? c.sales : c.rents, m = {}; src.forEach(r => { const a = Math.floor(r.a); m[a] = (m[a] || 0) + 1; }); return +Object.entries(m).sort((a, b) => b[1] - a[1])[0]?.[0]; };
const band = () => { const v = $('#fArea').value; return v ? v.split('-').map(Number) : null; };
const inType = (r, t) => Array.isArray(t) ? r.a >= t[0] && r.a < t[1] : t == null || Math.floor(r.a) === t;
const okSale = r => !r.c, jeonse = r => !r.m;
function calc(c, t) {
  const s = c.sales.filter(r => okSale(r) && inType(r, t)), j = c.rents.filter(r => jeonse(r) && inType(r, t));
  const last = s[0], jl = j[0];
  // 전세가율은 각각 최근 3건의 중위값으로 비교한다
  const sp = median(s.slice(0, 3).map(r => r.p)), jp = median(j.slice(0, 3).map(r => r.p));
  return { s, j, last, jl, max: s.length ? s.reduce((a, b) => b.p > a.p ? b : a) : null, ratio: sp && jp ? jp / sp : null, gap: sp && jp ? sp - jp : null };
}
const cache = new WeakMap();
function sum(c) { // 지도·순위용 대표 평형 요약
  const k = $('#fArea').value; let v = cache.get(c);
  if (!v || v.k !== k) { const t = band() || mainType(c); v = { k, t, ...calc(c, t) }; cache.set(c, v); }
  return v;
}
const isTop = (c, r) => { const s = c.sales.filter(x => okSale(x) && Math.floor(x.a) === Math.floor(r.a) && x.t < r.t); return okSale(r) && s.length > 1 && s.every(x => x.p < r.p); };
const color = y => { const a = new Date().getFullYear() - y; return !y ? ['#555b66'] : a <= 8 ? ['#3a22c9'] : a <= 16 ? ['#e0202b'] : a <= 30 ? ['#ffee00', 'y'] : ['#555b66']; };

/* ---------- 불러오기 ---------- */
const regionName = code => { if (code === 'cap') return ['수도권 전체', '']; const w = REGIONS.find(r => r[0] === code); if (w) return [w[1], '']; for (const [c, n, l] of REGIONS) for (const [k, s] of l) if (k === code) return [n, s]; return ['', '']; };
function fillSgg(sel) {
  if ($('#sido').value === 'cap') { $('#sgg').innerHTML = '<option value="cap">서울·경기·인천</option>'; return; }
  const r = REGIONS.find(x => x[0] === $('#sido').value);
  $('#sgg').innerHTML = '<option value="">선택</option>' + (r && r[2].length > 1 ? `<option value="${r[0]}">${esc(r[1])} 전체</option>` : '') + (r ? r[2].map(([c, n]) => `<option value="${c}">${esc(n || r[1])}</option>`).join('') : '');
  if (sel) $('#sgg').value = sel;
}
function crumb() { const [a, b] = regionName(S.sgg); $('#crumb').textContent = S.demo ? '예시 지역' : a + (b ? ' › ' + b : '') + (Live.seen && Live.run === S.run ? ' · 실거래 확인 ' + Live.when() : ''); }

async function load(code, { move = true, force = false } = {}) {
  if (API.key && codesOf(code)) return loadWide(code, { move, force });
  S.codes = null;
  const run = ++S.run, stale = () => run !== S.run;
  let ready; S.ready = new Promise(r => ready = r);
  const n = 12;
  closeDetail();
  if (!API.key || !code) {
    S.demo = true; S.sgg = ''; S.list = demo(n);
    if (code) toast('실제 시세를 보려면 공공데이터 키가 필요합니다');
    $('#demoBar').hidden = false; crumb(); status('예시 데이터'); render(); renderSide(); return ready();
  }
  S.demo = false; S.sgg = code; S.list = []; $('#demoBar').hidden = true; crumb(); render(); renderSide();
  LS.set('sgg', code);
  const [sido, sgg] = regionName(code), full = (sido + ' ' + sgg).trim();
  if (move && M.kind === 'kakao') API.geo(full).then(p => { if (p && !stale() && !S.sel) M.go(p.lat, p.lng, 14); }).catch(() => {});
  if (M.kind !== 'kakao') toast(M.error || '카카오 키가 없어 지도에 단지 위치를 찍을 수 없습니다. 목록과 검색은 됩니다', 5000);

  const ms = months(n), sales = {}, rents = {}, fails = []; let done = 0;
  const regroup = () => {
    const old = new Map(S.list.map(c => [c.id, c]));
    S.list = group(code, Object.values(sales).flat(), Object.values(rents).flat());
    S.list.forEach(c => { const o = old.get(c.id); if (o) ['lat', 'lng', 'units', 'kapt', 'noPos'].forEach(k => c[k] = o[k]); });
  };
  await pool(ms.flatMap((m, i) => [['sale', m, i], ['rent', m, i]]), 5, async ([k, m, i]) => {
    if (stale()) return;
    try { (k === 'sale' ? sales : rents)[m] = await API.month(k, code, m, i, force); }
    catch (e) { fails.push([k, e.message]); }
    if (!stale()) status(`${full} 실거래 받는 중 ${++done}/${ms.length * 2}`);
  });
  if (stale()) return ready();
  regroup();
  if (fails.length) toast(`${['sale', 'rent'].map(k => [k === 'sale' ? '매매' : '전월세', fails.filter(f => f[0] === k).length]).filter(x => x[1]).map(x => x.join(' ') + '개월분').join(', ')}을 못 받았습니다. ${fails[0][1]}`, 8000);
  const cnt = S.list.reduce((a, c) => a + c.sales.length, 0);
  const base = `${full} · ${S.list.length.toLocaleString()}개 단지 · 매매 ${cnt.toLocaleString()}건` + (fails.length ? ' · 일부 누락' : '');
  status(base); render(); renderSide(); ready(); checkNews(); Live.soon();

  // 거래 많은 단지부터 좌표와 세대수를 채운다
  const order = [...S.list].sort((a, b) => b.sales.length - a.sales.length);
  let t = 0; const later = () => { if (Date.now() - t > 900) { t = Date.now(); render(); } };
  const geo = M.kind === 'kakao' ? pool(order, 5, async c => {
    if (stale()) return;
    try { await locate(c); later(); } catch (e) { c.noPos = 'err'; }
  }) : Promise.resolve();
  const kapt = (async () => {
    let list; try { list = await API.kaptList(code); } catch (e) { if (!stale()) toast('단지 정보(K-apt)를 못 받았습니다. ' + e.message, 6000); return; }
    let bad = 0, k = 0, why = '';
    await pool(order, 4, async c => {
      if (stale() || bad > 5) return;
      try { await matchKapt(c, list); later(); } catch (e) { bad++; why = e.message; }
      if (!stale() && ++k % 5 === 0) status(`${base} · 세대수 채우는 중 ${Math.round(k / order.length * 100)}%`);
    });
    if (bad > 5 && !stale()) toast(`세대수를 다 못 받았습니다. ${why}. 시세는 정상이며, 나중에 새로고침하면 이어서 받습니다`, 8000);
  })();
  await Promise.all([geo, kapt]);
  if (stale()) return;
  const miss = S.list.filter(c => c.noPos).length;
  status(base + (miss ? ` · 위치 못 찾음 ${miss}` : '')); render(); renderSide();
}

async function locate(c) {
  if (c.lat) return;
  const full = regionName(c.sgg).filter(Boolean).join(' ');
  const p = await API.geo(`${full} ${c.umd} ${c.jibun}`);
  if (p) { c.lat = p.lat; c.lng = p.lng; } else c.noPos = 'none';
}

// K-apt의 세대수(kaptdaCnt)는 부풀려진 단지가 많아 호수(hoCnt)와 비교해 0이 아닌 작은 값을 쓴다
const unitsOf = b => { const v = [b.hoCnt, b.kaptdaCnt].map(x => Math.round(+x) || 0).filter(x => x > 0); return v.length ? Math.min(...v) : 0; };
const basisMemo = new Map();
const basisOnce = code => { if (!basisMemo.has(code)) basisMemo.set(code, API.basis(code).catch(e => { basisMemo.delete(code); throw e; })); return basisMemo.get(code); };
async function matchKapt(c, list) {
  if (c.units) return;
  const dong = c.umd.split(' ').pop(), nm = norm(c.name);
  const near = list.filter(k => k.a.some(x => x.split(' ').includes(dong)));
  const take = (k, b) => { c.kapt = k.c; c.units = unitsOf(b); };
  // 이름이 똑같은 단지가 동에 하나뿐이면 채택
  const exact = near.filter(k => norm(k.n) === nm);
  if (exact.length === 1) return take(exact[0], await basisOnce(exact[0].c));
  // 아니면 같은 동에서 지번이 같은 단지를 찾는다 (임대·제2 관리단지는 다른 후보가 있으면 제외)
  if (!c.jibun) return;
  let hit = [], err;
  for (const k of near) {
    try { const b = await basisOnce(k.c); if (String(b.kaptAddr || '').split(/\s+/).includes(c.jibun)) hit.push([k, b]); }
    catch (e) { err = e; }
  }
  const own = hit.filter(([k]) => !/임대|행복주택|제\s*2$/.test(k.n)); if (own.length) hit = own;
  if (hit.length > 1) { const same = hit.filter(([k]) => { const x = norm(k.n); return x === nm || x.includes(nm) || nm.includes(x); }); if (same.length) hit = same; }
  if (hit.length === 1) take(...hit[0]); else if (!hit.length && err) throw err;
}

/* ---------- 지도 표시 ---------- */
function filtered() {
  const n = id => { const v = $(id).value; return v === '' ? null : +v; };
  const y1 = n('#fY1'), y2 = n('#fY2'), u = n('#fUnits'), p1 = n('#fP1'), p2 = n('#fP2'), mine = $('#fMine').checked, b = band();
  return S.list.filter(c => {
    if (y1 && c.year < y1 || y2 && c.year > y2 || u && !(c.units >= u) || mine && !S.notes.has(c.id)) return false;
    const s = sum(c);
    if (b && !s.s.length && !s.j.length) return false;
    if (p1 != null && !(s.last?.p >= p1 * 1e4) || p2 != null && !(s.last?.p <= p2 * 1e4)) return false;
    return true;
  });
}
// 누르고 있는 동안 이름표를 새로 그리면 클릭이 사라지므로 손을 뗀 뒤에 그린다
let held = false, heldT; addEventListener('pointerdown', () => held = true, true); ['pointerup', 'pointercancel', 'blur'].forEach(e => addEventListener(e, () => held = false, true)); addEventListener('pointermove', e => { if (!e.buttons) held = false; }, true);
const BANDS = [['59', 50, 62], ['84', 80, 86]];
// 이름표 가격: 전용 59㎡대와 84㎡대의 최근 매매. 둘 다 없으면 대표 평형
function tagPrices(c) {
  const s = sum(c); if (s.tag) return s.tag;
  const one = (n, x) => x.last && [n, exact(x.last.p), x.last];
  let r = band() ? [one('', s)] : BANDS.map(([n, a, b]) => one(n, calc(c, [a, b])));
  r = r.filter(Boolean); if (!r.length && s.last) r = [[String(s.t), exact(s.last.p), s.last]];
  return s.tag = r.length ? r : [['', s.jl ? '전세 ' + exact(s.jl.p) : '매매 없음', s.jl]];
}
function render() {
  if (!M.map) return;
  if (held) { clearTimeout(heldT); heldT = setTimeout(render, 150); return; }
  marks.forEach(m => m.remove()); marks = [];
  const badge = ['#fArea', '#fY1', '#fY2', '#fUnits', '#fP1', '#fP2'].filter(s => $(s).value).length + $$('#layersPanel [data-ov]:checked,#poiSet :checked,#fMine:checked').length;
  $('#layerCnt').hidden = !badge; $('#layerCnt').textContent = badge;
  Zone.draw();
  if (S.side === 'dong') { marks = drawDongs(); return; }
  if (!$('#fShow').checked) return;
  const b = M.bounds(), box = $('#map'), W = box.clientWidth, H = box.clientHeight, all = $('#fAll').checked, put = [];
  dotHits = [];
  const zh = Zone.on ? Zone.sels.map(i => Zone.homes(i)) : [], inZ = c => zh.some(h => h.own.has(c) || h.joint.has(c));
  const fv = favs(), rank = c => (inZ(c) ? 1e8 : 0) + (c === S.sel ? 1e9 : 0) + (S.notes.has(c.id) || fv[c.id]?.on ? 1e6 : 0) + c.sales.length * 10 + (c.units || 0) / 100;
  const view = filtered().filter(c => c.lat > b.s && c.lat < b.n && c.lng > b.w && c.lng < b.e).sort((x, y) => rank(y) - rank(x));
  let cnt = 0;
  marks.push(drawDots(view)); wantUnits($('#fUnits').value ? S.list.filter(c => c.lat > b.s && c.lat < b.n && c.lng > b.w && c.lng < b.e) : view);
  for (const c of view) {
    if (cnt >= (all ? 600 : 220)) break;
    if (!all) { // 겹치는 이름표는 거래 많은 단지만 남긴다
      const x = (c.lng - b.w) / (b.e - b.w) * W, y = (b.n - c.lat) / (b.n - b.s) * H;
      if (put.some(p => Math.abs(p[0] - x) < 112 && Math.abs(p[1] - y) < 74)) continue;
      put.push([x, y]);
    }
    cnt++;
    const [bg, cls] = color(c.year), el = document.createElement('button');
    el.className = 'mk' + (c === S.sel ? ' sel' : ''); el.type = 'button'; el.style.setProperty('--c', bg);
    el.innerHTML = `<b>${fv[c.id]?.on ? '★ ' : ''}${S.notes.has(c.id) ? '📝 ' : ''}${esc(c.name)}</b>${tagPrices(c).map(([n, p, r]) => `<span class="${cls || ''}">${n ? `<i>${n}</i>` : ''}${p}${r ? `<u>${r.g === '직거래' ? '직 ' : ''}${r.t.slice(2, 7).replace('-', '.')}</u>` : ''}</span>`).join('')}<em>${c.year ? String(c.year).slice(2) + '년' : ''} ${c.units ? c.units.toLocaleString() + '세대' : ''}${S.km ? '<br>강남 ' + kmt(dist(c.lat, c.lng, HUBS[0][1], HUBS[0][2])) : ''}</em>`;
    el.onclick = e => { e.stopPropagation(); if (!draw) openApt(c); else if (draw.t === 'photo' || draw.t === 'pin') mapClick(c.lat, c.lng); };
    marks.push(M.overlay(c.lat, c.lng, el, c === S.sel ? 9 : 2));
  }
}
function renderPins() {
  pinMarks.forEach(m => m.remove()); pinMarks = [];
  if (!$('#fPins').checked) return;
  S.pins.forEach((p, id) => { const el = document.createElement('button'); el.className = 'pin'; el.type = 'button'; el.title = p.text; if (p.photos?.length) { el.classList.add('pic'); el.innerHTML = `<i>📷</i>${p.photos.length > 1 ? `<b>${p.photos.length}</b>` : ''}`; el.setAttribute('aria-label', '사진 메모 보기'); Shot.face(el, p); } else el.textContent = '📍'; el.onclick = e => { e.stopPropagation(); if (draw?.t === 'photo') { stopDraw(); Shot.menu(p.lat, p.lng, id); } else if (!draw) editPin(id); }; pinMarks.push(M.overlay(p.lat, p.lng, el, 5)); });
}

/* ---------- 주변 시설 (카카오 장소) ---------- */
const POI = [
  ['subway', '지하철역', { cat: 'SW8' }, '#2563a8'], ['mid', '중학교', { cat: 'SC4', f: /중학교/ }, '#7c3aed'],
  ['high', '고등학교', { cat: 'SC4', f: /고등학교/ }, '#be123c'], ['academy', '학원', { cat: 'AC5' }, '#0e7490'], ['mart', '대형마트', { cat: 'MT1' }, '#15803d'],
  ['dept', '백화점', { kw: '백화점', f: /백화점/ }, '#a21caf'], ['hos', '종합병원', { kw: '종합병원', f: /종합병원|대학병원/ }, '#dc2626'], ['sbux', '스타벅스', { kw: '스타벅스', f: /스타벅스/ }, '#00704a'], ['food', '음식점', { cat: 'FD6' }, '#b45309'], ['cafe', '카페', { cat: 'CE7' }, '#78350f']];
const poiOn = new Set(), poiMarks = {}; let poiRun = 0;
async function renderPoi() {
  Mid.draw();
  const run = ++poiRun;
  const clear = id => { (poiMarks[id] || []).forEach(m => m.remove()); poiMarks[id] = []; };
  POI.forEach(p => { if (!poiOn.has(p[0])) clear(p[0]); });
  if (M.kind !== 'kakao' || !poiOn.size) return;
  if (M.zoom() < 13) return toast('지도를 더 확대하면 주변 시설이 보입니다');
  for (const [id, , q, col] of POI) {
    if (!poiOn.has(id) || id === 'mid') continue;
    const r = await M.places(q); if (run !== poiRun) return;
    clear(id);
    r.filter(p => !q.f || q.f.test(p.category_name)).forEach(p => {
      const el = document.createElement('a'); el.className = 'poi'; el.style.setProperty('--c', col); el.textContent = p.place_name;
      if (/^https?:/.test(p.place_url)) { el.href = p.place_url; el.target = '_blank'; el.rel = 'noopener'; }
      poiMarks[id].push(M.overlay(+p.y, +p.x, el, 1));
    });
  }
}
function setPoi(ids, on) { if (on && !(ids.length === 1 && ids[0] === 'mid') && needKakao()) { syncPoi(); return; } ids.forEach(i => on ? poiOn.add(i) : poiOn.delete(i)); syncPoi(); if (on && ids.includes('mid')) { if (M.zoom() < 13) M.setZoom(13); toast('중학교 이름을 누르면 진학 현황이 나옵니다', 3500); } if (!poiOn.has('mid') && S.side === 'mid') { S.side = null; renderSide(); } renderPoi(); render(); }
function syncPoi() { $$('#poiSet input[value]').forEach(i => i.checked = poiOn.has(i.value)); $$('#rail [data-poi]').forEach(b => b.classList.toggle('on', b.dataset.poi.split(',').every(x => poiOn.has(x)))); }

/* ---------- 차트 ---------- */
// series: [{name,color,pts:[[ym,값,건수]]}], dots: [[날짜,값]]
function chart(el, series, dots, fmt, cnt = period()) {
  const ms = months(cnt).reverse(), W = 372, H = 210, L = 44, R = 10, T = 12, B = 24;
  const vals = [...series.flatMap(s => s.pts.map(p => p[1])), ...dots.map(d => d[1])];
  if (!vals.length) { el.innerHTML = '<p class="mute">이 기간에 거래가 없습니다.</p>'; return; }
  let lo = Math.min(...vals), hi = Math.max(...vals); const span = (hi - lo) || hi * .1 || 1;
  const step = [1, 2, 2.5, 5, 10].map(k => k * 10 ** Math.floor(Math.log10(span / 3))).find(k => span / k <= 4.2) || span / 4;
  lo = Math.max(0, Math.floor(lo / step) * step); hi = Math.ceil(hi / step) * step; if (hi === lo) hi = lo + step;
  const cw = (W - L - R) / ms.length, X = i => L + (i + .5) * cw, Y = v => T + (H - T - B) * (1 - (v - lo) / (hi - lo)), ix = Object.fromEntries(ms.map((m, i) => [m, i]));
  let g = ''; for (let v = lo; v <= hi + step / 9; v += step) g += `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="#e3e9e6"/><text x="${L - 5}" y="${Y(v) + 4}" text-anchor="end">${fmt(v)}</text>`;
  const k = Math.max(1, Math.ceil(ms.length / 5)); ms.forEach((m, i) => { if (i % k === 0) g += `<text x="${X(i)}" y="${H - 6}" text-anchor="middle">${m.slice(2, 4)}.${m.slice(4)}</text>`; });
  dots.forEach(([d, v]) => { const i = ix[d.slice(0, 4) + d.slice(5, 7)]; if (i != null) g += `<circle cx="${L + (i + (+d.slice(8) - 1) / 31) * cw}" cy="${Y(v)}" r="2.5" fill="${series[0].color}" opacity=".3"/>`; });
  series.forEach(s => { const p = s.pts.filter(q => ix[q[0]] != null).map(q => [X(ix[q[0]]), Y(q[1])]); g += `<polyline points="${p.map(q => q.join()).join(' ')}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round"/>`; if (p.length < 25) p.forEach(q => g += `<circle cx="${q[0]}" cy="${q[1]}" r="3.5" fill="${s.color}" stroke="#fff" stroke-width="1.5"/>`); });
  el.innerHTML = `<div class="lg">${series.map(s => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div><div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="월별 시세 추이">${g}<line class="cr" y1="${T}" y2="${H - B}" stroke="#5d6b66" stroke-dasharray="3 3" visibility="hidden"/></svg><div class="ct" hidden></div></div>`;
  const svg = $('svg', el), tip = $('.ct', el), cr = $('.cr', el);
  svg.onpointermove = e => {
    const r = svg.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * W, i = Math.min(ms.length - 1, Math.max(0, Math.floor((x - L) / cw))), m = ms[i];
    const rows = series.map(s => { const p = s.pts.find(q => q[0] === m); return p && `${esc(s.name)} <b>${fmt(p[1])}</b> (${p[2]}건)`; }).filter(Boolean);
    cr.setAttribute('x1', X(i)); cr.setAttribute('x2', X(i)); cr.setAttribute('visibility', 'visible');
    tip.hidden = false; tip.innerHTML = `${m.slice(0, 4)}년 ${+m.slice(4)}월<br>` + (rows.join('<br>') || '거래 없음');
    if (i > ms.length / 2) { tip.style.left = 'auto'; tip.style.right = (1 - X(i) / W) * 100 + 3 + '%'; } else { tip.style.right = 'auto'; tip.style.left = X(i) / W * 100 + 3 + '%'; }
  };
  svg.onpointerleave = () => { tip.hidden = true; cr.setAttribute('visibility', 'hidden'); };
}
function monthly(rows, f = r => r.p) { const m = {}; rows.forEach(r => (m[r.t.slice(0, 4) + r.t.slice(5, 7)] ||= []).push(f(r))); return Object.keys(m).sort().map(k => [k, median(m[k]), m[k].length]); }

/* ---------- 단지 상세 ---------- */
function openApt(c, go) {
  S.sel = c; S.hist = 24; const b = band(), ts = types(c), mt = mainType(c);
  S.area = b ? ts.find(t => t >= Math.floor(b[0]) && t < b[1]) ?? mt : mt;
  if (innerWidth <= 700) { S.side = null; renderSide(); }
  $('#detail').hidden = false; $('#rail').style.left = innerWidth > 700 ? '408px' : '';
  if (go && c.lat) M.go(c.lat, c.lng, Math.max(16, M.zoom()));
  renderDetail(); render(); hydrate(c);
  if (go && !c.lat && M.kind === 'kakao') locate(c).then(() => { if (S.sel === c && c.lat) M.go(c.lat, c.lng, 16); }).catch(() => {});
}
function closeDetail() { S.sel = null; $('#detail').hidden = true; $('#rail').style.left = ''; }

function renderDetail() {
  const c = S.sel, el = $('#detail'); if (!c) return;
  const q = encodeURIComponent(c.name), pos = c.lat && !S.demo;
  const L = (h, t, copy) => `<a class="btn" target="_blank" rel="noopener" href="${esc(h)}"${copy ? ' data-copy' : ''}>${t}</a>`;
  el.innerHTML = `<div class="hd"><h2>${esc(c.name)}</h2><button class="fav" type="button" data-fav></button><button class="x" data-x aria-label="닫기">✕</button></div>
  <div class="mute">${esc([...(S.demo ? ['예시 지역'] : regionName(c.sgg)), c.umd, c.jibun].filter(Boolean).join(' '))}<br>${c.year ? c.year + '년 준공' : ''}${c.units ? ' · ' + c.units.toLocaleString() + '세대' : ''}</div>
  ${S.demo ? '<p class="mute">예시 단지라 외부 바로가기는 없습니다.</p>' : `<div class="links">
  ${L('https://hogangnono.com/search?q=' + q, '호갱노노')}${L('https://m.land.naver.com/search/result/' + encodeURIComponent(c.umd + ' ' + c.name), '네이버 매물')}${L('https://asil.kr/asil/index.jsp', '아실', 1)}${L('https://m.richgo.ai/pc', '리치고', 1)}${L('https://search.naver.com/search.naver?ssc=tab.cafe.all&query=' + encodeURIComponent(c.umd + ' ' + c.name + ' 임장'), '카페글')}
  ${L(pos ? `https://map.kakao.com/link/map/${encodeURIComponent(c.name.replace(/,/g, ' '))},${c.lat},${c.lng}` : 'https://map.kakao.com/link/search/' + encodeURIComponent(c.umd + ' ' + c.name), '카카오맵')}
  ${pos ? L(`https://map.kakao.com/link/to/${encodeURIComponent(c.name.replace(/,/g, ' '))},${c.lat},${c.lng}`, '길찾기') + '<button class="btn" data-rv>거리뷰</button>' : ''}</div>`}
  <div class="row"><button data-cmp>${S.cmp.some(x => x.id === c.id) ? '비교에서 빼기' : '비교에 담기'}</button></div>
  <div class="tabs">${[['sise', '시세'], ['deal', '실거래'], ['info', '단지정보'], ['note', '임장노트']].map(([k, n]) => `<button data-tab="${k}" class="${S.tab === k ? 'on' : ''}">${n}</button>`).join('')}</div><div id="tab"></div>`;
  $('[data-x]', el).onclick = () => { closeDetail(); render(); };
  favFace($('[data-fav]', el), isWatch(c.id)); $('[data-fav]', el).onclick = () => toggleFav(c);
  $$('[data-tab]', el).forEach(b => b.onclick = () => { S.tab = b.dataset.tab; renderDetail(); });
  $$('[data-copy]', el).forEach(b => b.onclick = () => { navigator.clipboard?.writeText(c.name).then(() => toast('단지명을 복사했습니다. 검색창에 붙여넣으세요'), () => {}); });
  $('[data-cmp]', el).onclick = () => { const i = S.cmp.findIndex(x => x.id === c.id); if (i >= 0) S.cmp.splice(i, 1); else if (S.cmp.length >= 4) return toast('비교는 4개 단지까지입니다'); else S.cmp.push(c); renderDetail(); S.side = 'cmp'; renderSide(); };
  $('[data-rv]', el)?.addEventListener('click', () => roadview(c.lat, c.lng));
  ({ sise: tabSise, deal: tabDeal, info: tabInfo, note: tabNote })[S.tab](['sise', 'deal'].includes(S.tab) ? fullOf(c) : c, $('#tab'));
}
const typeSel = c => `<label>전용면적 <select id="tArea">${types(c).map(t => `<option value="${t}" ${t === S.area ? 'selected' : ''}>${t}㎡ (${py(t)})</option>`).join('')}</select></label>`;
const bindType = () => $('#tArea').onchange = e => { S.area = +e.target.value; S.hist = 24; renderDetail(); };

const rentTxt = r => won(r.p) + (r.m ? ' / ' + r.m.toLocaleString() + '만' : '');
// 평형별 최근 매매·전세·월세. 전용 59㎡대와 84㎡대를 맨 위에 둔다
function typeTable(c) {
  const top = t => BANDS.some(b => t >= b[1] && t < b[2]) ? 0 : 1, ts = types(c).sort((a, b) => top(a) - top(b) || a - b);
  const cell = (r, f) => r ? `<b>${f(r)}</b><br><small class="mute">${r.t.slice(2).replace(/-/g, '.')}</small>` : '—';
  return `<h3>평형별 최근 거래</h3><table><thead><tr><th>전용</th><th>매매</th><th>전세</th><th>월세</th></tr></thead><tbody>${ts.map(t => { const s = calc(c, t); return `<tr class="go${t === S.area ? ' cur' : ''}" data-ty="${t}"><td><b>${t}㎡</b><br><small class="mute">${py(t)}</small></td><td>${cell(s.last, r => exact(r.p))}</td><td>${cell(s.jl, r => exact(r.p))}</td><td>${cell(c.rents.find(r => r.m && inType(r, t)), r => exact(r.p) + ' / ' + r.m)}</td></tr>`; }).join('')}</tbody></table><p class="mute">평형을 누르면 아래 내용이 그 평형으로 바뀝니다. 월세는 보증금 / 월세(만원)입니다.${S.sel?.loading ? '<br><b>선택한 기간의 거래를 불러오는 중…</b>' : ''}</p>`;
}
const rentList = (title, rows, k) => `<h3>${title}</h3>` + (rows.length ? `<table><tbody>${rows.slice(0, 5).map(r => `<tr><td>${r.t}</td><td><b>${rentTxt(r)}</b></td><td>${esc(r.f)}층</td><td>${esc(r.g)}</td></tr>`).join('')}</tbody></table>${rows.length > 5 ? `<p><button class="wide" data-dk="${k}">전체 ${rows.length}건 보기</button></p>` : ''}` : '<p class="mute">이 평형은 기간 내 거래가 없습니다.</p>');
function tabSise(c, el) {
  const s = calc(c, S.area), w = c.rents.filter(r => r.m && inType(r, S.area)), diff = s.last && s.max ? s.last.p / s.max.p - 1 : null;
  const card = (t, v, sub) => `<div><small>${t}</small><b>${v}</b><small>${sub}</small></div>`;
  el.innerHTML = typeTable(c) + typeSel(c) + `<div class="stats">
  ${card('최근 매매', s.last ? won(s.last.p) : '—', s.last ? `${s.last.t} · ${esc(s.last.f)}층` : '기간 내 거래 없음')}
  ${card('최근 전세', s.jl ? won(s.jl.p) : '—', s.jl ? `${s.jl.t} · ${esc(s.jl.f)}층` : '기간 내 거래 없음')}
  ${card('최근 월세', w[0] ? rentTxt(w[0]) : '—', w[0] ? `${w[0].t} · ${esc(w[0].f)}층` : '기간 내 거래 없음')}
  ${card(`최근 ${period() / 12}년 최고가`, s.max ? won(s.max.p) : '—', s.max ? `${s.max.t} · 최근가 ${diff ? (diff * 100).toFixed(1) + '%' : '동일'}` : '')}
  ${card('전세가율 · 갭', s.ratio ? Math.round(s.ratio * 100) + '%' : '—', s.gap != null ? '갭 ' + won(s.gap) + ' (최근 3건 중위)' : '')}</div>${rentList('최근 전세', s.j, 'jeonse')}${rentList('최근 월세', w, 'wolse')}<div class="row"><h3>가격 추이</h3>${periodSeg()}</div><div id="ch"></div><p class="mute">선은 월별 중위값, 옅은 점은 매매 개별 거래입니다. 기간을 바꾸면 최고가와 실거래 목록도 그 기간으로 바뀝니다. 해제된 거래는 뺐습니다.</p>`;
  bindType(); bindPeriod(el);
  $$('[data-ty]', el).forEach(b => b.onclick = () => { S.area = +b.dataset.ty; S.hist = 24; renderDetail(); });
  $$('[data-dk]', el).forEach(b => b.onclick = () => { dealKind = b.dataset.dk; S.tab = 'deal'; S.hist = 24; renderDetail(); });
  chart($('#ch'), [{ name: '매매', color: 'var(--sale)', pts: monthly(s.s) }, { name: '전세', color: 'var(--rent)', pts: monthly(s.j) }].filter(x => x.pts.length), s.s.length ? s.s.map(r => [r.t, r.p]) : [], eok);
}
let dealKind = 'sale';
function tabDeal(c, el) {
  const rows = (dealKind === 'sale' ? c.sales : c.rents.filter(r => dealKind === 'jeonse' ? !r.m : r.m)).filter(r => inType(r, S.area));
  el.innerHTML = `<div class="row">${typeSel(c)}<div class="seg">${[['sale', '매매'], ['jeonse', '전세'], ['wolse', '월세']].map(([k, n]) => `<button data-k="${k}" class="${dealKind === k ? 'on' : ''}">${n}</button>`).join('')}</div>${periodSeg()}</div><br>
  <table><thead><tr><th>계약일</th><th>${dealKind === 'sale' ? '금액' : '보증금' + (dealKind === 'wolse' ? '/월세' : '')}</th><th>층</th><th>구분</th></tr></thead><tbody>${rows.slice(0, S.hist).map(r => `<tr class="${r.c ? 'can' : ''}"><td>${r.t}</td><td>${won(r.p)}${r.m ? ' / ' + r.m : ''}${dealKind === 'sale' && isTop(c, r) ? '<span class="badge">기간 신고가</span>' : ''}</td><td>${esc(r.f)}</td><td>${r.c ? '해제' : esc(r.g)}</td></tr>`).join('') || '<tr><td colspan="4">기간 내 거래가 없습니다</td></tr>'}</tbody></table>${rows.length > S.hist ? `<p><button data-more class="wide">더 보기 (전체 ${rows.length}건)</button></p>` : ''}`;
  bindType(); bindPeriod(el);
  $$('[data-k]', el).forEach(b => b.onclick = () => { dealKind = b.dataset.k; S.hist = 24; renderDetail(); });
  $('[data-more]', el)?.addEventListener('click', () => { S.hist += 100; tabDeal(c, el); });
}
async function tabInfo(c, box) {
  box.innerHTML = '<div></div><div></div>'; const el = box.lastChild; Zone.info(c, box.firstChild);
  const tb = rows => '<table><tbody>' + rows.filter(r => r[1]).map(r => `<tr><th>${r[0]}</th><td class="l">${esc(r[1])}</td></tr>`).join('') + '</tbody></table>';
  const far = c.lat ? '<h3>7대 업무지구 직선거리</h3><table><tbody>' + HUBS.map(h => [h, dist(c.lat, c.lng, h[1], h[2])]).sort((a, b) => a[1] - b[1]).map(([h, d]) => `<tr><th>${h[0]}</th><td>${kmt(d)}</td><td><a target="_blank" rel="noopener" href="https://map.kakao.com/link/from/${encodeURIComponent(c.name.replace(/[,/]/g, ' '))},${c.lat},${c.lng}/to/${encodeURIComponent(h[0])},${h[1]},${h[2]}">길찾기</a></td></tr>`).join('') + '</tbody></table>' : '';
  if (S.demo) { el.innerHTML = tb([['세대수', c.units], ['준공', c.year]]) + far; return; }
  el.innerHTML = '<p class="mute">단지 정보를 불러오는 중…</p>' + far;
  try {
    if (!c.kapt) await matchKapt(c, await API.kaptList(c.sgg));
    if (!c.kapt) { el.innerHTML = '<p class="mute">K-apt에 등록된 단지와 확실히 일치하는 것을 찾지 못했습니다. 소규모 단지는 등록되지 않은 경우가 많습니다.</p>' + far; return; }
    const b = await API.basis(c.kapt), d = await API.detail(c.kapt).catch(() => ({}));
    if (S.sel !== c || S.tab !== 'info') return;
    const cars = (+d.kaptdPcnt || 0) + (+d.kaptdPcntu || 0), u = unitsOf(b), sumA = ['60', '85', '135', '136'].reduce((a, k) => a + (+b['kaptMparea' + k] || 0), 0), n = v => +v ? Math.round(+v).toLocaleString() + '세대' : '';
    el.innerHTML = tb([['도로명주소', b.doroJuso], ['세대수', n(u)], ['동수', b.kaptDongCnt && b.kaptDongCnt + '개동'], ['사용승인', String(b.kaptUsedate || '').replace(/^(\d{4})(\d\d)(\d\d)$/, '$1.$2.$3')], ['최고층', b.kaptTopFloor && b.kaptTopFloor + '층'], ['시공사', b.kaptBcompany], ['분양형태', b.codeSaleNm], ['복도유형', b.codeHallNm], ['난방', b.codeHeatNm], ['주차', cars ? cars.toLocaleString() + '대' + (u ? ` (세대당 ${(cars / u).toFixed(2)}대)` : '') : ''], ['지하철', [d.subwayLine, d.subwayStation, d.kaptdWtimesub].filter(Boolean).join(' · ')], ['버스', d.kaptdWtimebus], ['교육시설', d.educationFacility], ['편의시설', d.convenientFacility], ['관리사무소', b.kaptTel]])
      + (sumA !== u ? '' : '<h3>전용면적별 세대</h3>' + tb([['60㎡ 이하', n(b.kaptMparea60)], ['60~85㎡', n(b.kaptMparea85)], ['85~135㎡', n(b.kaptMparea135)], ['135㎡ 초과', n(b.kaptMparea136)]])) + far + '<p class="mute">출처: 공동주택관리정보시스템(K-apt)</p>';
  } catch (e) { if (S.sel === c && S.tab === 'info') el.innerHTML = `<p class="mute">${esc(e.message)}</p>` + far; }
}

/* ---------- 임장노트 ---------- */
const CHECK = ['단지 관리·외관', '동간거리·채광', '주차 여유', '소음·냄새', '경사·보행길', '역까지 체감거리', '초등학교 통학길', '상가·편의시설', '내부 상태·수리'];
const blank = c => ({ id: c.id, name: c.name, sgg: c.sgg, umd: c.umd, stage: '관심', date: '', star: 0, score: {}, memo: '', pros: '', cons: '', visits: [], items: [], photos: [], caps: {} });
let noteQ = Promise.resolve();
const putNote = n => { n.at = Date.now(); S.notes.set(n.id, n); return noteQ = noteQ.then(() => DB.put('notes', n.id, n)).catch(() => toast('저장하지 못했습니다. 브라우저 저장공간을 확인하세요', 6000)); };
const stars = (v, k) => `<span class="st" data-s="${k}">${[1, 2, 3, 4, 5].map(i => `<button type="button" data-v="${i}" class="${i <= v ? 'on' : ''}" aria-label="${i}점">★</button>`).join('')}</span>`;
function tabNote(c, el) {
  const had = S.notes.has(c.id), n = S.notes.get(c.id) || blank(c), K = checks();
  Object.entries(blank(c)).forEach(([k, v]) => { if (n[k] == null) n[k] = v; }); // 예전 노트에 없던 칸 채우기
  const redo = () => { const t = $('#detail').scrollTop; tabNote(c, el); $('#detail').scrollTop = t; };
  const upd = redraw => { const first = !S.notes.has(c.id); if (c.lat) { n.lat = c.lat; n.lng = c.lng; } putNote(n).then(() => { const o = $('#nSaved'); if (o) o.textContent = '저장됨 ' + new Date().toLocaleTimeString('ko'); }); if (redraw) redo(); if (first) render(); if (S.side === 'mine') renderSide(); };
  const av = avgScore(n);
  el.innerHTML = `<div class="note"><div class="row"><select id="nStage" aria-label="진행 상태">${STAGES.map(s => `<option ${s === n.stage ? 'selected' : ''}>${s}</option>`).join('')}</select><input id="nDate" type="date" aria-label="방문일" value="${esc(n.date)}">${stars(n.star, 'star')}</div>
  <div class="two"><div><label for="nPros">장점</label><textarea id="nPros">${esc(n.pros)}</textarea></div><div><label for="nCons">단점</label><textarea id="nCons">${esc(n.cons)}</textarea></div></div>
  <label for="nMemo">메모</label><textarea id="nMemo" placeholder="현장에서 느낀 점, 중개사 이야기">${esc(n.memo)}</textarea>
  <label>방문 기록</label>${n.visits.map((v, i) => `<div class="visit" data-i="${i}"><input type="date" aria-label="방문 날짜" value="${esc(v.date)}"><textarea aria-label="방문 내용" placeholder="시간대, 본 것, 들은 이야기">${esc(v.text)}</textarea><button data-rm aria-label="방문 기록 삭제">✕</button></div>`).join('')}<button data-visit>+ 오늘 방문 추가</button>
  <label>체크리스트${av ? ` · 평균 ${av.toFixed(1)}점` : ''}</label>${K.map((k, i) => `<div class="ck"><span>${esc(k)}</span>${stars(+n.score[k] || 0, i)}</div>`).join('')}<p><button data-ck>항목 바꾸기</button></p>
  <label>본 매물</label><div id="nItems">${n.items.map((x, i) => `<div class="item" data-i="${i}"><input data-f="where" placeholder="동·층" value="${esc(x.where)}"><input data-f="area" inputmode="decimal" placeholder="전용㎡" value="${esc(x.area)}"><input data-f="price" placeholder="호가 (12.5억)" value="${esc(x.price)}"><input data-f="memo" placeholder="특징·중개소" value="${esc(x.memo)}"><button data-rm aria-label="매물 삭제">✕</button><small>${esc(itemCmp(c, x))}</small></div>`).join('')}</div><button data-add>+ 매물 추가</button>
  <label>사진</label><input type="file" id="nPhoto" accept="image/*" multiple><div class="photos"></div>
  <p class="row"><span class="mute" id="nSaved">${had ? '이 브라우저에 저장된 노트' : '입력하면 자동 저장됩니다'}</span>${had ? '<button data-rep>보고서</button><button data-del>노트 삭제</button>' : ''}</p></div>`;
  $('#nStage').onchange = e => { n.stage = e.target.value; upd(); };
  $('#nDate').onchange = e => { n.date = e.target.value; upd(); };
  [['#nMemo', 'memo'], ['#nPros', 'pros'], ['#nCons', 'cons']].forEach(([q, k]) => $(q).oninput = e => { n[k] = e.target.value; upd(); });
  $$('.st button', el).forEach(b => b.onclick = () => { const k = b.parentNode.dataset.s, v = +b.dataset.v; if (k === 'star') n.star = n.star === v ? 0 : v; else n.score[K[k]] = n.score[K[k]] === v ? 0 : v; upd(true); });
  $('[data-ck]', el).onclick = () => editChecks(() => { if (S.sel === c && S.tab === 'note') redo(); });
  $('[data-visit]', el).onclick = () => { n.visits.unshift({ date: ymd(), text: '' }); n.date = ymd(); if (['관심', '임장 예정'].includes(n.stage)) n.stage = '임장 완료'; upd(true); };
  $$('.visit', el).forEach(d => { const i = +d.dataset.i; $('input', d).onchange = e => { n.visits[i].date = e.target.value; upd(); }; $('textarea', d).oninput = e => { n.visits[i].text = e.target.value; upd(); }; $('[data-rm]', d).onclick = () => { const rm = () => { n.visits.splice(i, 1); upd(true); }; n.visits[i].text ? ask('이 방문 기록을 삭제할까요?', '삭제', rm) : rm(); }; });
  $('[data-add]', el).onclick = () => { n.items.push({ where: '', area: S.area || '', price: '', memo: '' }); upd(true); };
  $$('.item', el).forEach(d => { const i = +d.dataset.i; $$('input', d).forEach(f => f.oninput = () => { n.items[i][f.dataset.f] = f.value; $('small', d).textContent = itemCmp(c, n.items[i]); upd(); }); $('[data-rm]', d).onclick = () => { n.items.splice(i, 1); upd(true); }; });
  $('#nPhoto').onchange = async e => {
    for (const f of [...e.target.files]) try { const id = crypto.randomUUID(); await DB.put('photos', id, await shrink(f)); n.photos.push(id); } catch (x) { toast('사진을 저장하지 못했습니다: ' + f.name); }
    putNote(n); render(); if (S.sel === c && S.tab === 'note') redo();
  };
  showPhotos($('.photos', el), n.photos, id => ask('이 사진을 삭제할까요? 되돌릴 수 없습니다.', '삭제', () => { n.photos = n.photos.filter(x => x !== id); delete n.caps[id]; DB.del('photos', id); upd(true); }), n.caps, () => upd());
  $('[data-rep]', el)?.addEventListener('click', () => report([n]));
  $('[data-del]', el)?.addEventListener('click', () => ask('이 단지의 임장노트와 사진을 삭제할까요? 되돌릴 수 없습니다.', '삭제', async () => { await noteQ; S.notes.delete(c.id); await DB.del('notes', c.id); await Promise.all(n.photos.map(p => DB.del('photos', p))); if (S.sel === c) renderDetail(); render(); renderSide(); }));
}
function ask(msg, yes, fn) { const b = modal(`<p>${esc(msg)}</p><div class="row"><button class="pri" data-yes>${yes}</button><button data-close>취소</button></div>`); $('[data-yes]', b).onclick = () => { closeModal(); fn(); }; }
async function shrink(f) {
  const im = await createImageBitmap(f, { imageOrientation: 'from-image' }), k = Math.min(1, 1400 / Math.max(im.width, im.height)), cv = document.createElement('canvas');
  cv.width = im.width * k; cv.height = im.height * k; cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height); return cv.toDataURL('image/jpeg', .82);
}
async function showPhotos(el, ids, rm, caps, onCap) {
  for (const id of ids) {
    const src = await DB.get('photos', id); if (!/^data:image\//.test(src || '')) continue;
    const f = document.createElement('figure'), im = new Image(), b = document.createElement('button'); im.src = src; im.alt = '임장 사진'; b.textContent = '✕'; b.setAttribute('aria-label', '사진 삭제');
    im.onclick = () => { const m = modal('<button data-close>닫기</button><br><br>', true), g = new Image(); g.src = src; g.alt = '임장 사진'; m.append(g); };
    b.onclick = () => rm(id); f.append(im, b); if (caps) { const t = document.createElement('input'); t.placeholder = '사진 설명'; t.value = caps[id] || ''; t.oninput = () => { caps[id] = t.value; onCap(); }; f.append(t); } el.append(f);
  }
}
function editPin(id, lat, lng) {
  const p = S.pins.get(id) || { lat, lng, text: '', photos: [], date: ymd() }, isNew = !S.pins.has(id), start = [...p.photos]; let photos = [...p.photos];
  const b = modal(`<h2>지도 메모</h2><div class="note"><span class="mute">${esc(p.date)}</span><textarea id="pText" placeholder="이 위치에 남길 메모">${esc(p.text)}</textarea><label>사진</label><input type="file" id="pPhoto" accept="image/*" multiple><div class="photos"></div></div><br><div class="row"><button class="pri" data-ok>저장</button><button data-cancel>취소</button>${isNew ? '' : '<button data-rm>핀 삭제</button>'}</div>`);
  const draw = () => { const e = $('.photos', b); e.innerHTML = ''; showPhotos(e, photos, x => { photos = photos.filter(i => i !== x); draw(); }); }; draw();
  $('#pPhoto').onchange = async e => { for (const f of [...e.target.files]) try { const i = crypto.randomUUID(); await DB.put('photos', i, await shrink(f)); photos.push(i); } catch (x) { toast('사진을 저장하지 못했습니다'); } draw(); };
  $('[data-ok]', b).onclick = async () => { p.text = $('#pText').value; p.photos = photos; S.pins.set(id, p); await DB.put('pins', id, p); start.filter(i => !photos.includes(i)).forEach(i => DB.del('photos', i)); closeModal(); renderPins(); };
  $('[data-cancel]', b).onclick = () => { photos.filter(i => !start.includes(i)).forEach(i => DB.del('photos', i)); closeModal(); };
  $('[data-rm]', b)?.addEventListener('click', () => ask('이 핀과 사진을 삭제할까요? 되돌릴 수 없습니다.', '삭제', async () => { S.pins.delete(id); await DB.del('pins', id); [...new Set([...start, ...photos])].forEach(i => DB.del('photos', i)); renderPins(); }));
}
async function roadview(lat, lng) {
  if (M.kind !== 'kakao') return window.open(`https://map.kakao.com/link/roadview/${lat},${lng}`, '_blank', 'noopener');
  modal('<div class="hd"><h2>거리뷰</h2><button data-close>닫기</button></div><div id="rv"></div>', true);
  if (!await M.roadview($('#rv'), lat, lng) && $('#rv')) $('#rv').textContent = '150m 안에 거리뷰가 없습니다.';
}

/* ---------- 오른쪽 목록 ---------- */
let rankBy = 'high';
const RANKS = {
  high: ['최고가', c => sum(c).last?.p, exact], vol: ['거래량', c => c.sales.filter(okSale).length || null, v => v + '건'],
  up: ['상승률', c => { const p = monthly(sum(c).s); return p.length >= 4 ? median(p.slice(-2).map(x => x[1])) / median(p.slice(0, 2).map(x => x[1])) - 1 : null; }, v => (v * 100).toFixed(1) + '%'],
  ratio: ['전세가율', c => sum(c).ratio, v => Math.round(v * 100) + '%'], gap: ['갭 작은 순', c => { const g = sum(c).gap; return g == null ? null : -g; }, v => v > 0 ? '−' + eok(v) : eok(-v)]
};
let sideWas = null;
function renderSide() {
  if (sideWas !== S.side) { const was = sideWas; sideWas = S.side; clearSide(); if (was === 'dong' || S.side === 'dong') render(); }
  if (S.side === 'mine' && mineTab !== 'course') clearSide();
  const el = $('#side'); el.hidden = !S.side; el.classList.toggle('zone', S.side === 'zone'); $('#floats').style.right = S.side && innerWidth > 700 ? '410px' : '';
  $$('#rail [data-side]').forEach(b => b.classList.toggle('on', b.dataset.side === S.side));
  if (!S.side) return;
  const head = t => `<div class="hd"><h2>${t}</h2><button class="x" data-x aria-label="닫기">✕</button></div>`;
  const none = '<p class="mute">표시할 단지가 없습니다.</p>';
  if (S.side === 'deals') {
    const rows = filtered().flatMap(c => c.sales.filter(r => !band() || inType(r, band())).map(r => [c, r])).sort((a, b) => a[1].t < b[1].t ? 1 : a[1].t > b[1].t ? -1 : 0).slice(0, 200);
    el.innerHTML = head('최근 매매 실거래') + (rows.length ? `<table><thead><tr><th>계약일</th><th>단지</th><th>전용</th><th>금액</th></tr></thead><tbody>${rows.map(([c, r]) => `<tr data-id="${esc(c.id)}" class="${r.c ? 'can' : ''}"><td>${r.t.slice(5)}</td><td class="l">${esc(c.name)}<br><small class="mute">${esc(c.umd)} ${esc(r.f)}층</small></td><td>${Math.floor(r.a)}㎡</td><td>${won(r.p)}${isTop(c, r) ? '<span class="badge">신고가</span>' : ''}</td></tr>`).join('')}</tbody></table><p class="mute">신고가는 불러온 기간 안에서의 최고가입니다.</p>` : none);
  } else if (S.side === 'top') {
    const [, f, fmt] = RANKS[rankBy], rows = filtered().map(c => [c, f(c)]).filter(r => r[1] != null && isFinite(r[1])).sort((a, b) => b[1] - a[1]).slice(0, 10);
    el.innerHTML = head('TOP 10') + `<div class="tabs">${Object.entries(RANKS).map(([k, v]) => `<button data-r="${k}" class="${k === rankBy ? 'on' : ''}">${v[0]}</button>`).join('')}</div>` + (rows.length ? `<table><tbody>${rows.map(([c, v], i) => `<tr data-id="${esc(c.id)}"><td>${i + 1}</td><td class="l"><b>${esc(c.name)}</b><br><small class="mute">${esc(c.umd)} · ${c.year || ''} · ${typeof sum(c).t === 'number' ? sum(c).t + '㎡' : '선택 면적'}</small></td><td><b>${fmt(v)}</b></td></tr>`).join('')}</tbody></table>` : none) + '<p class="mute">레이어 필터를 통과한 단지의 대표 평형 기준입니다. 상승률은 기간 첫 두 거래월과 마지막 두 거래월을 비교하며, 거래가 적으면 크게 흔들립니다.</p>';
    $$('[data-r]', el).forEach(b => b.onclick = () => { rankBy = b.dataset.r; renderSide(); });
  } else if (S.side === 'cmp') {
    const C = S.cmp.map(fullOf), col = ['#257de0', '#f47230', '#00b894', '#f2a600'];
    const line = (t, f) => `<tr><th>${t}</th>${C.map(c => `<td>${f(c)}</td>`).join('')}</tr>`, t = c => calc(c, mainType(c));
    el.innerHTML = head('단지 비교') + (C.length ? `<div id="cmpCh"></div><p class="mute">전용 3.3㎡당 월 중위 매매가</p><table><tbody>${line('단지', c => `<b>${esc(c.name)}</b>`)}${line('준공', c => c.year || '—')}${line('세대', c => c.units ? c.units.toLocaleString() : '—')}${line('대표 평형', c => mainType(c) + '㎡')}${line('최근 매매', c => t(c).last ? exact(t(c).last.p) : '—')}${line('최근 전세', c => t(c).jl ? eok(t(c).jl.p) : '—')}${line('전세가율', c => t(c).ratio ? Math.round(t(c).ratio * 100) + '%' : '—')}${line('매매 건수', c => c.sales.filter(okSale).length)}${line('강남역', c => c.lat ? kmt(dist(c.lat, c.lng, HUBS[0][1], HUBS[0][2])) : '—')}${line('내 평점', c => S.notes.get(c.id)?.star ? S.notes.get(c.id).star + '점' : '—')}${C.some(c => S.notes.has(c.id)) ? line('장점', c => esc(S.notes.get(c.id)?.pros || '—')) + line('단점', c => esc(S.notes.get(c.id)?.cons || '—')) + line('체크 평균', c => avgScore(S.notes.get(c.id))?.toFixed(1) ?? '—') + checks().filter(k => C.some(c => S.notes.get(c.id)?.score?.[k])).map(k => line(esc(k), c => +S.notes.get(c.id)?.score?.[k] || '—')).join('') : ''}${line('', c => `<button data-un="${esc(c.id)}">빼기</button>`)}</tbody></table>` : '<p class="mute">단지를 누르고 "비교에 담기"를 선택하세요. 4개까지 담을 수 있고, 지역을 바꿔도 유지됩니다.</p>');
    if (C.length) chart($('#cmpCh'), C.map((c, i) => ({ name: c.name, color: col[i], pts: monthly(c.sales.filter(r => okSale(r) && r.a), r => r.p / r.a * 3.3058) })), [], eok, 12);
    $$('[data-un]', el).forEach(b => b.onclick = () => { S.cmp = S.cmp.filter(c => c.id !== b.dataset.un); renderSide(); if (S.sel) renderDetail(); });
  } else PLUS[S.side]?.(el, head);
  $('[data-x]', el).onclick = () => { S.side = null; renderSide(); };
  $$('tr[data-id]', el).forEach(r => r.onclick = () => { const c = S.list.find(x => x.id === r.dataset.id); if (c) openApt(c, true); });
}

/* ---------- 검색 ---------- */
// 실거래를 다 받은 시점까지만 기다린다 (좌표·세대수는 뒤에서 계속 채워짐)
async function goRegion(code, move = true) {
  if (S.codes?.has(code)) return needRegion(code);
  $('#sido').value = code.slice(0, 2); fillSgg(code); load(code, { move }); await S.ready;
}
let sT, sRun = 0;
async function search(q) {
  const run = ++sRun, box = $('#results'), k = norm(q); if (!k) { box.hidden = true; return; }
  const hits = S.list.filter(c => norm(c.name).includes(k) || norm(c.umd + c.name).includes(k)).slice(0, 12), acts = [];
  const row = (a, b, fn) => { acts.push(fn); return `<button type="button" data-n="${acts.length - 1}"><b>${esc(a)}</b><br><small>${esc(b)}</small></button>`; };
  const local = hits.map(c => row(c.name, `${c.umd} · ${c.year}년 · ${sum(c).last ? exact(sum(c).last.p) : '매매 없음'}`, () => openApt(c, true))).join('');
  const show = h => { box.hidden = false; box.innerHTML = h; $$('button', box).forEach(b => b.onclick = () => { box.hidden = true; acts[b.dataset.n](); }); };
  show(local || '<p>찾는 중…</p>');
  if (!API.key) return show(local || '<p>공공데이터 키를 넣으면 전국 아파트를 검색할 수 있습니다.</p>');
  let extra = '', err = '';
  try {
    const all = await API.kaptAll(); if (run !== sRun) return;
    extra = all.filter(x => (S.codes ? !S.loaded.has(x.s) : x.s !== S.sgg) && (norm(x.n).includes(k) || norm(x.a.slice(1).join('') + x.n).includes(k))).slice(0, 25).map(x => row(x.n, x.a.join(' '), () => pickKapt(x))).join('');
  } catch (e) { err = e.message; }
  if (!local && !extra && M.kind === 'kakao') {
    const ps = await M.places({ kw: q + ' 아파트' }, false, 1); if (run !== sRun) return;
    extra = ps.slice(0, 10).map(p => row(p.place_name, p.address_name, () => M.go(+p.y, +p.x, 16))).join('');
  }
  if (run === sRun) show(local + extra || `<p>${esc(err || '검색 결과가 없습니다')}</p>`);
}
async function pickKapt(x) {
  if (!regionName(x.s)[0]) return toast('이 지역 코드를 찾지 못했습니다. 시군구를 직접 골라 주세요');
  await goRegion(x.s, false);
  const dong = x.a.slice(2), nm = norm(x.n), inD = S.list.filter(c => c.sgg === x.s && dong.includes(c.umd.split(' ').pop()));
  const c = inD.find(c => norm(c.name) === nm) || inD.find(c => norm(c.name).includes(nm) || nm.includes(norm(c.name)));
  if (c) return openApt(c, true);
  toast(`${x.n}: 최근 1년 안에 거래가 없습니다`, 5000);
  if (M.kind === 'kakao') { const p = await M.places({ kw: x.a.slice(1).join(' ') + ' ' + x.n }, false, 1); if (p[0]) M.go(+p[0].y, +p[0].x, 16); }
}

/* ---------- 그리기 ---------- */
let draw = null, shapes = [], lastPath = null;
const HELP = { line: '지도를 눌러 거리를 재세요', area: '지도를 눌러 면적을 그리세요', radius: '반경의 중심을 누르세요', pin: '메모를 남길 위치를 누르세요', photo: '사진을 남길 위치를 누르세요', rv: '거리뷰를 볼 위치를 누르세요' };
function startDraw(t) { stopDraw(); draw = { t, pts: [], tmp: [] }; $('#drawBar').hidden = false; $('#drawBar span').textContent = HELP[t]; $$('[data-d=undo],[data-d=done]').forEach(b => b.hidden = !['line', 'area'].includes(t)); $('#map').style.cursor = 'crosshair'; $$('.drop').forEach(d => d.hidden = true); }
function stopDraw() { draw?.tmp.forEach(x => x.remove()); draw = null; $('#drawBar').hidden = true; $('#map').style.cursor = ''; }
const len = p => p.slice(1).reduce((a, x, i) => a + dist(p[i][0], p[i][1], x[0], x[1]), 0);
const areaOf = p => { const k = Math.cos(p[0][0] * Math.PI / 180) * 111320; let a = 0; p.forEach((x, i) => { const y = p[(i + 1) % p.length]; a += (x[1] - p[0][1]) * k * (y[0] - p[0][0]) * 110574 - (y[1] - p[0][1]) * k * (x[0] - p[0][0]) * 110574; }); return Math.abs(a / 2); };
const measure = d => d.t === 'line' ? `${kmt(len(d.pts))} · 도보 약 ${Math.max(1, Math.round(len(d.pts) / 67))}분` : d.pts.length > 2 ? `${Math.round(areaOf(d.pts)).toLocaleString()}㎡ (${Math.round(areaOf(d.pts) / 3.3058).toLocaleString()}평)` : '';
const tipEl = t => { const e = document.createElement('div'); e.className = 'tip'; e.textContent = t; return e; };
function redraw() { draw.tmp.forEach(x => x.remove()); draw.tmp = draw.pts.length ? [M.shape(draw.t, draw.pts, '#e0202b'), M.overlay(...draw.pts.at(-1), tipEl(measure(draw) || '시작'), 20)] : []; $('#drawBar span').textContent = measure(draw) || HELP[draw.t]; }
function mapClick(lat, lng) {
  if (!draw) { const c = dotAt(lat, lng); if (c) openApt(c); return; }
  if (draw.t === 'photo') { stopDraw(); return Shot.menu(lat, lng); }
  if (draw.t === 'pin') { stopDraw(); return editPin(crypto.randomUUID(), lat, lng); }
  if (draw.t === 'rv') { stopDraw(); return roadview(lat, lng); }
  if (draw.t === 'radius') { stopDraw(); [500, 1000, 2000].forEach((r, i) => { shapes.push(M.circle(lat, lng, r, ['#e0202b', '#d97706', '#2563a8'][i]), M.overlay(lat + r / 111000, lng, tipEl(`${kmt(r)} · 도보 ${Math.round(r / 67)}분`), 20)); }); return; }
  draw.pts.push([lat, lng]); redraw();
}
function finish() { if (!draw || draw.pts.length < (draw.t === 'area' ? 3 : 2)) return toast('점을 더 찍어 주세요'); if (draw.t === 'line') lastPath = draw.pts; shapes.push(...draw.tmp); draw.tmp = []; stopDraw(); }

/* ---------- 도구 ---------- */
const TOOLS = {
  line: () => startDraw('line'), area: () => startDraw('area'), clear: () => { shapes.forEach(x => x.remove()); shapes = []; lastPath = null; },
  gpx() { if (!lastPath) return toast('먼저 경로를 그리고 완료를 누르세요'); saveGpx(lastPath); },
  gpxin: () => $('#gpxFile').click(),
  async backup() { await noteQ; save(`임장기록_${ymd()}.json`, JSON.stringify({ app: 'imjang', v: 1, checks: LSJ('checks', null), course: course(), favs: favs(), mids: Mid.notes(), notes: await DB.all('notes'), pins: await DB.all('pins'), photos: await DB.all('photos') }), 'application/json'); toast('임장 기록을 파일로 저장했습니다'); },
  restore: () => $('#restoreFile').click(),
  csv() {
    if (!S.list.length) return toast('저장할 실거래가 없습니다');
    const q = v => { v = String(v ?? ''); if (/^[=+\-@]/.test(v)) v = "'" + v; return `"${v.replace(/"/g, '""')}"`; };
    const rows = S.list.flatMap(c => [...c.sales.map(r => ['매매', r]), ...(S.codes ? [] : c.rents).map(r => [r.m ? '월세' : '전세', r])].map(([k, r]) => [k, r.t, c.umd, c.jibun, c.name, c.year, r.a, r.f, r.p, r.m || '', r.c ? '해제' : '', r.g].map(q).join()));
    if (S.codes) toast('넓은 범위에서는 최근 1년 매매만 저장합니다. 전월세는 시군구를 하나 골라 저장하세요', 6000);
    save(`실거래_${S.demo ? '예시데이터' : regionName(S.sgg).join('_')}_${ymd()}.csv`, '\ufeff유형,계약일,법정동,지번,단지,준공,전용㎡,층,금액(만원),월세(만원),해제,구분\n' + rows.join('\n'), 'text/csv');
  },
  refresh: () => S.demo ? toast('예시 데이터입니다. API 키를 먼저 넣으세요') : load(S.sgg, { move: false, force: true }),
  keys: keyModal, install: () => installApp()
};
async function restore(f) {
  try {
    const d = JSON.parse(await f.text()); if (d.app !== 'imjang' || !Array.isArray(d.notes) || !Array.isArray(d.pins) || !Array.isArray(d.photos)) throw 0;
    ask(`노트 ${d.notes.length}개, 핀 ${d.pins.length}개를 불러옵니다. 같은 단지의 노트는 백업 내용으로 바뀝니다.`, '불러오기', async () => {
      try {
        for (const [k, v] of d.photos) if (/^data:image\//.test(v)) await DB.put('photos', k, v);
        for (const [k, v] of d.notes) { const n = cleanNote(k, v); if (!n) continue; n.at = Date.now(); await DB.put('notes', k, n); S.notes.set(k, n); }
        for (const [k, v] of d.pins) { const p = cleanPin(k, v); if (!p) continue; await DB.put('pins', k, p); S.pins.set(k, p); }
        if (Array.isArray(d.checks)) setJ('checks', d.checks.map(String)); if (Array.isArray(d.course)) setJ('course', d.course.map(String)); if (d.favs) setJ('favs', { ...favs(), ...cleanFavs(d.favs) }); if (d.mids) setJ('mids', { ...Mid.notes(), ...cleanMids(d.mids) });
        render(); renderPins(); renderSide(); if (S.sel) renderDetail(); toast('복원했습니다');
      } catch (e) { toast('복원 중 오류가 났습니다. 일부만 들어왔을 수 있습니다', 6000); }
    });
  } catch (e) { toast('임장 기록 백업 파일이 아닙니다'); }
}
function kakaoBad(k) {
  if (!k) return '';
  if (/^https?:|localhost/i.test(k)) return '주소가 들어가 있습니다. 주소는 카카오 사이트에 등록하고, 여기에는 JavaScript 키를 넣으세요.';
  if (k === LS.get('data')) return '공공데이터 키와 같은 값입니다. 카카오 JavaScript 키를 넣으세요.';
  return /^[\w-]{20,}$/.test(k) ? '' : '키 형식이 아닙니다. 앞뒤가 잘리지 않았는지 확인하세요.';
}
function keyModal() {
  const L = (u, t) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`;
  const b = modal(`<h2>API 키 설정</h2><p>키는 이 브라우저에만 저장됩니다. 둘 다 무료로 발급받을 수 있습니다.</p>
  <div class="note"><label for="kData">1. 공공데이터포털 인증키 (시세·단지정보)</label><input class="wide" id="kData" type="password" autocomplete="new-password" value="${esc(API.key)}">
  <p class="mute">로그인 후 아래 네 가지를 각각 활용신청하세요. 인증키는 하나로 모두 씁니다.<br>${L('https://www.data.go.kr/data/15126468/openapi.do', '아파트 매매 실거래가 상세')} · ${L('https://www.data.go.kr/data/15126474/openapi.do', '아파트 전월세')} · ${L('https://www.data.go.kr/data/15057332/openapi.do', '공동주택 단지 목록')} · ${L('https://www.data.go.kr/data/15058453/openapi.do', '공동주택 기본 정보')}</p>
  <label for="kKakao">2. 카카오 JavaScript 키 (지도·위치)</label><input class="wide" id="kKakao" type="text" autocomplete="off" spellcheck="false" placeholder="영문+숫자 32자리 JavaScript 키 (주소 아님)" value="${esc(kakaoBad(LS.get('kakao')) ? '' : LS.get('kakao'))}"><p id="kErr" role="alert" style="color:#c0262d;font-weight:700;margin:4px 0">${esc(kakaoBad(LS.get('kakao')))}</p>
  <p class="mute">${L('https://developers.kakao.com/console/app', '카카오디벨로퍼스')}에서 앱을 만들고 [카카오맵] 사용 설정을 ON으로 바꾼 뒤, [플랫폼 키]의 JavaScript 키에 SDK 도메인 <b>${esc(location.origin)}</b> 을 등록하세요.</p></div>
  <div class="row"><button class="pri" data-ok>저장하고 다시 열기</button><button data-close>닫기</button></div>`);
  $('[data-ok]', b).onclick = () => { const kk = $('#kKakao').value.trim(); LS.set('data', $('#kData').value.trim()); const bad = kakaoBad(kk); if (bad) { $('#kErr').textContent = bad; return; } LS.set('kakao', kk); if (!LS.get('sgg')) LS.set('sgg', $('#sgg').value || (isPhone() ? '11440' : 'cap')); location.reload(); };
}

/* ---------- 시작 ---------- */
const I = { high: 'M4 21V8l8-5 8 5v13M4 21h16M10 21v-5h4v5M8 11h2M14 11h2', star: 'M12 3l2.7 5.8 6.3.7-4.7 4.3 1.3 6.2-5.6-3.2-5.6 3.2 1.3-6.2L3 9.5l6.3-.7z', abc: 'M12 3 3 8l9 5 9-5zM3 8v8l9 5 9-5V8M12 13v8', ruler: 'M3 8h18v8H3zM7 8v3M11 8v4M15 8v3M19 8v4', radius: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 12l6-4', km: 'M4 20 10 4M20 20 14 4M12 5v3M12 11v3M12 17v3', zone: 'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14', eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6', list: 'M5 3h14v18l-3-2-4 2-4-2-3 2zM8 8h8M8 12h8', top: 'M4 20V11h4v9M10 20V4h4v16M16 20v-6h4v6', cmp: 'M3 17l5-6 4 3 8-9M3 21h18', train: 'M6 3h12v13H6zM6 10h12M8 21l2-5M16 21l-2-5', school: 'M2 9l10-5 10 5-10 5zM6 11v5c3 3 9 3 12 0v-5', book: 'M4 4h7v16H4zM13 4h7v16h-7z', shop: 'M4 10v10h16V10M3 10l2-6h14l2 6zM10 20v-6h4v6', bell: 'M6 17V10a6 6 0 0 1 12 0v7l2 2H4zM10 21h4', dong: 'M3 21V9l6-4 6 4v12M15 12h6v9H3M8 12h2M8 16h2', crane: 'M6 21V4h14M6 8l5-4M17 4v6M15 10h4v4h-4zM3 21h8', note: 'M5 3h14v18H5zM8 8h8M8 12h8M8 16h5' };
const RAIL = [['ruler', '거리', () => startDraw('line')], ['radius', '반경', () => startDraw('radius')], ['km', '강남거리', b => { S.km = !S.km; b.classList.toggle('on', S.km); render(); }], ['zone', '용도지역', () => { const c = $('[data-ov=district]'); c.checked = !c.checked; c.onchange(); }, 'data-zone'], ['eye', '거리뷰', () => startDraw('rv')],
  ['note', '내 임장', 0, 'data-side="mine"'], ['star', '관심단지', 0, 'data-side="news"'], ['dong', '동네시세', 0, 'data-side="dong"'], ['crane', '분양입주', 0, 'data-side="supply"'], ['list', '실거래', 0, 'data-side="deals"'], ['top', 'TOP10', 0, 'data-side="top"'], ['cmp', '단지비교', 0, 'data-side="cmp"'], ['train', '지하철', 0, 'data-poi="subway"'], ['abc', '초등학교', () => Zone.toggle(), 'data-zoneb'], ['school', '중학교', 0, 'data-poi="mid"'], ['high', '고등학교', 0, 'data-poi="high"'], ['book', '학원가', 0, 'data-poi="academy"'], ['shop', '상권', 0, 'data-poi="mart,dept,food,cafe"']];

async function boot() {
  API.key = LS.get('data');
  if (!LS.get('wide')) { LS.set('wide', 1); LS.set('sgg', isPhone() ? '11440' : 'cap'); } // 기본 화면을 수도권 전체로 한 번 바꾼다
  $('#sido').innerHTML = '<option value="cap">수도권 전체</option>' + REGIONS.map(r => `<option value="${r[0]}">${esc(r[1])}</option>`).join('');
  const code = LS.get('sgg'), ok = regionName(code)[0]; $('#sido').value = ok ? sidoOf(code) : '11'; fillSgg(ok && API.key ? code : '');
  $('#poiSet').insertAdjacentHTML('beforeend', '<label><input type="checkbox" id="fZone">초등학교</label>' + POI.map(p => `<label><input type="checkbox" value="${p[0]}">${p[1]}</label>`).join(''));
  $('#fZone').onchange = e => Zone.toggle(e.target.checked);
  $('#rail').innerHTML = RAIL.map((r, i) => `<button type="button" data-i="${i}" ${r[3] || ''}><svg viewBox="0 0 24 24"><path d="${I[r[0]]}"/></svg><span>${r[1]}</span></button>`).join('');
  $$('#rail button').forEach(b => b.onclick = () => { const r = RAIL[b.dataset.i]; if (b.dataset.side) { S.side = S.side === b.dataset.side ? null : b.dataset.side; if (innerWidth <= 700 && S.side) closeDetail(); renderSide(); } else if (b.dataset.poi) setPoi(b.dataset.poi.split(','), !b.classList.contains('on')); else r[2](b); });

  $('#sido').onchange = e => { fillSgg(); if (e.target.value === 'cap') load('cap'); };
  $('#sgg').onchange = e => e.target.value && load(e.target.value);
  $('#search').oninput = e => { clearTimeout(sT); sT = setTimeout(() => search(e.target.value), 250); };
  $('#search').onkeydown = e => { if (e.key === 'Enter') $('#results button')?.click(); if (e.key === 'Escape') $('#results').hidden = true; };
  $('#search').onfocus = e => e.target.value && search(e.target.value);
  [['#layersBtn', '#layersPanel'], ['#toolsBtn', '#toolsPanel']].forEach(([b, p]) => $(b).onclick = () => { const was = $(p).hidden; $$('.drop').forEach(d => d.hidden = true); $(p).hidden = !was; $(b).setAttribute('aria-expanded', was); });
  document.addEventListener('pointerdown', e => { if (!e.target.closest('#controls')) { $$('.drop').forEach(d => d.hidden = true); $('#results').hidden = true; } else if (!e.target.closest('#searchWrap')) $('#results').hidden = true; });
  $$('#layersPanel fieldset:first-child input,#layersPanel fieldset:first-child select,#fMine').forEach(i => i.oninput = () => { render(); renderSide(); });
  $('#fPins').onchange = renderPins;
  $$('#poiSet input[value]').forEach(i => i.onchange = () => setPoi([i.value], i.checked));
  $$('[data-ov]').forEach(c => c.onchange = () => { if (needKakao()) { c.checked = false; return; } M.layer(c.dataset.ov, c.checked); if (c.dataset.ov === 'district') $('[data-zone]').classList.toggle('on', c.checked); render(); });
  $$('#baseSeg button').forEach(b => b.onclick = () => { if (needKakao()) return; M.base(b.dataset.b); $$('#baseSeg button').forEach(x => x.classList.toggle('on', x === b)); });
  $$('[data-t]').forEach(b => b.onclick = () => { $$('.drop').forEach(d => d.hidden = true); TOOLS[b.dataset.t](); });
  $('#restoreFile').onchange = e => { if (e.target.files[0]) restore(e.target.files[0]); e.target.value = ''; };
  $('#gpxFile').onchange = e => { if (e.target.files[0]) loadGpx(e.target.files[0]).catch(() => toast('GPX 파일을 읽지 못했습니다')); e.target.value = ''; };
  newsBadge();
  $('#keyBtn').onclick = $('#demoBar button').onclick = keyModal;
  $$('[data-d]').forEach(b => b.onclick = () => ({ undo: () => { draw.pts.pop(); redraw(); }, done: finish, cancel: stopDraw })[b.dataset.d]());
  $$('[data-f]').forEach(b => b.onclick = () => ({
    full: () => { document.body.classList.toggle('full'); setTimeout(() => M.resize(), 50); }, in: () => M.setZoom(M.zoom() + 1), out: () => M.setZoom(M.zoom() - 1), pin: () => startDraw('pin'), photo: () => startDraw('photo'),
    loc: () => { if (!navigator.geolocation) return toast('위치 기능을 쓸 수 없습니다'); toast('현재 위치를 찾는 중'); navigator.geolocation.getCurrentPosition(p => { const { latitude: a, longitude: o } = p.coords; M.go(a, o, 16); S.me?.remove(); S.me = M.overlay(a, o, tipEl('현재 위치'), 15); }, () => toast('위치 권한을 허용해 주세요'), { enableHighAccuracy: true, timeout: 15000 }); }
  })[b.dataset.f]());

  try {
    (await DB.all('notes')).forEach(([k, v]) => S.notes.set(k, v)); (await DB.all('pins')).forEach(([k, v]) => S.pins.set(k, v));
    navigator.storage?.persist?.();
  } catch (e) { toast('이 브라우저에서는 기록을 저장할 수 없습니다', 6000); }
  await M.init($('#map'), 37.5535, 126.955, 14, kakaoBad(LS.get('kakao')) ? '' : LS.get('kakao'));
  if (kakaoBad(LS.get('kakao'))) { M.error = '카카오 키 칸에 잘못된 값이 있습니다. API 키 설정을 확인하세요'; keyModal(); }
  let iT; M.onIdle(() => { clearTimeout(iT); iT = setTimeout(() => { render(); if (poiOn.size) renderPoi(); Zone.refresh(); }, 120); Live.soon(); });
  setInterval(() => { Live.go(); watchTick(); }, 5 * 6e4); document.addEventListener('visibilitychange', () => { if (!document.hidden) { Live.soon(); watchTick(); } });
  let rT; new ResizeObserver(() => { clearTimeout(rT); rT = setTimeout(() => { M.resize(); render(); }, 120); }).observe($('#map')); // 화면 크기가 바뀌면 지도도 다시 맞춘다
  M.onClick(mapClick); renderPins(); startSky(); Sync.start();
  if (M.error) toast(M.error, 9000);
  load(ok && API.key ? code : '');
}
boot().catch(e => { console.error(e); toast('시작하지 못했습니다: ' + e.message, 10000); });
