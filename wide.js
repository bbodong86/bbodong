// 넓은 범위(수도권 전체, 시도 전체) 불러오기와 단지 점 표시
const CAP = ['11', '28', '41'];
const sidoOf = code => code === 'cap' ? 'cap' : String(code).slice(0, 2);
// 넓은 범위면 시군구 코드 목록, 시군구 하나면 null
const codesOf = code => { const s = code === 'cap' ? CAP : /^\d\d$/.test(code) ? [code] : null; return s && REGIONS.filter(r => s.includes(r[0])).flatMap(r => r[2].map(x => x[0])); };
const canGeo = () => M.kind === 'kakao';

// 지도에는 매매 전부와 평형별 최근 전월세만 들고 있는다 (전월세까지 모두 두면 메모리가 너무 커진다)
function slimRegion(list) {
  const row = r => ({ t: r.t, a: r.a, f: r.f, p: r.p, g: r.g, ...(r.c ? { c: 1 } : {}), ...(r.m ? { m: r.m } : {}) });
  return list.map(c => {
    const n = {}, rents = c.rents.filter(r => { const k = (r.m ? 'w' : 'j') + Math.floor(r.a); n[k] = (n[k] || 0) + 1; return n[k] <= (r.m ? 1 : 3); });
    return { id: c.id, sgg: c.sgg, name: c.name, umd: c.umd, jibun: c.jibun, year: c.year, sales: c.sales.map(row), rents: rents.map(row) };
  });
}
async function regionData(code, force, stale) {
  const ms = months(12), k = 'w:' + code, old = force ? null : await DB.get('cache', k).catch(() => null);
  if (old && old.ym === ms[0] && Date.now() - old.at < 12 * HOUR) return { list: old.v };
  const sales = [], rents = []; let fail = 0, why = '';
  await pool(ms.flatMap((m, i) => [['sale', m, i], ['rent', m, i]]), 5, async ([kind, m, i]) => {
    if (stale()) return;
    try { (kind === 'sale' ? sales : rents).push(await API.month(kind, code, m, i, force)); } catch (e) { fail++; why = e.message; }
  });
  const list = slimRegion(group(code, sales.flat(), rents.flat()));
  if (!fail && !stale()) await DB.put('cache', k, { at: Date.now(), ym: ms[0], v: list }).catch(() => {});
  return { list, fail, why };
}

// 찾은 좌표·세대수는 시군구별로 묶어 저장해 다음에 바로 쓴다
const infoT = {};
function saveInfo(code) {
  clearTimeout(infoT[code]);
  infoT[code] = setTimeout(async () => {
    const v = (await DB.get('cache', 'pos:' + code).catch(() => null))?.v || {};
    S.list.forEach(c => { if (c.sgg === code && c.lat) v[c.id] = [c.lat, c.lng, c.units || 0, c.kapt || '']; });
    DB.put('cache', 'pos:' + code, { at: Date.now(), v }).catch(() => {});
  }, 1500);
}

async function loadWide(code, { move = true, force = false } = {}) {
  if (isPhone() && !LS.get('wideOk')) return ask('넓은 범위는 처음에 거래를 수천 번 나눠 받아 데이터를 많이 쓰고 오래 걸립니다. 와이파이에서 하는 것이 좋습니다. 불러올까요?', '불러오기', () => { LS.set('wideOk', 1); loadWide(code, { move, force }); });
  const run = ++S.run, stale = () => run !== S.run, codes = codesOf(code), name = regionName(code)[0];
  closeDetail(); S.demo = false; S.sgg = code; S.list = []; S.codes = new Set(codes); S.loaded = new Set(); S.want = []; S.wait = {}; S.ready = Promise.resolve(); kaptQ = []; kaptBad = 0;
  codes.forEach(c => { let ok; const p = new Promise(r => ok = r); S.wait[c] = { p, ok }; });
  LS.set('sgg', code); $('#demoBar').hidden = true; crumb(); render(); renderSide(); status(`${name} 불러오는 중`);
  if (!canGeo()) toast(M.error || '카카오 키가 없어 지도에 단지 위치를 찍을 수 없습니다. 목록과 검색은 됩니다', 5000);
  if (move) { if (code === 'cap') M.go(37.53, 126.99, 10); else if (code === '11') M.go(37.5535, 126.99, 11); else if (canGeo()) { const p = await API.geo(name).catch(() => null); if (p && !stale()) M.go(p.lat, p.lng, 10); } }

  const mid = {}; // 지금 보는 곳에서 가까운 시군구부터 받는다
  if (canGeo()) await pool(codes, 6, async c => { mid[c] = await API.geo(regionName(c).join(' ').trim()).catch(() => null); });
  if (stale()) return;
  const left = new Set(codes), next = () => {
    const w = S.want.find(c => left.has(c)); if (w) { left.delete(w); return w; }
    const b = M.bounds(), y = (b.s + b.n) / 2, x = (b.w + b.e) / 2; let best, bd = Infinity;
    left.forEach(c => { const d = mid[c] ? dist(y, x, mid[c].lat, mid[c].lng) : 1e9; if (d < bd) { bd = d; best = c; } });
    left.delete(best); return best;
  };
  let done = 0, failed = 0, row = 0, why = '', stop = false, feeding = true, geoDone = 0, geoAll = 0, geoBad = 0, t = 0;
  const geoQ = [];
  const show = last => {
    if (stale()) return;
    status(`${name} ${done}/${codes.length} 지역 · ${S.list.length.toLocaleString()}개 단지` + (geoDone < geoAll && geoBad < 30 && canGeo() ? ` · 위치 찾는 중 ${Math.floor(geoDone / geoAll * 100)}%` : '') + (failed ? ` · 일부 누락 ${failed}곳` : ''));
    if (last || Date.now() - t > 1500) { t = Date.now(); render(); if (last) renderSide(); }
  };
  const feed = async () => {
    while (left.size && !stop && !stale()) {
      const c = next(), r = await regionData(c, force, stale); if (stale()) return;
      const pos = (await DB.get('cache', 'pos:' + c).catch(() => null))?.v || {}; if (stale()) return;
      r.list.forEach(x => { const p = pos[x.id]; if (p) { [x.lat, x.lng] = p; if (p[2]) x.units = p[2]; if (p[3]) x.kapt = p[3]; } });
      S.list = S.list.concat(r.list); S.loaded.add(c); done++; S.wait[c].ok();
      if (r.fail) { failed++; why = r.why; if (++row >= 4) stop = true; } else row = 0;
      const miss = r.list.filter(x => !x.lat); geoAll += miss.length; geoQ.push(...miss); show(); Live.soon();
    }
  };
  const seek = async () => {
    while (!stale() && geoBad < 30) {
      const c = geoQ.shift(); if (!c) { if (!feeding) return; await new Promise(z => setTimeout(z, 200)); continue; }
      try { await locate(c); geoBad = 0; if (c.lat) saveInfo(c.sgg); } catch (e) { c.noPos = 'err'; geoBad++; await new Promise(z => setTimeout(z, 500)); }
      geoDone++; show();
    }
  };
  const seekers = canGeo() ? Array.from({ length: 6 }, seek) : [];
  await Promise.all([feed(), feed()]); feeding = false; if (stale()) return;
  codes.forEach(c => S.wait[c].ok());
  show(true);
  if (failed) toast(`${failed}개 시군구의 거래를 다 받지 못했습니다${stop ? ' (나머지는 중단)' : ''}. ${why}. 받은 것은 저장되어 있으니 나중에 새로고침하면 이어서 받습니다`, 10000);
  checkNews();
  await Promise.all(seekers); if (stale()) return;
  if (geoBad >= 30) toast('카카오 주소 검색이 막혀 위치 찾기를 멈췄습니다. 찾은 위치는 저장되어 있으니 나중에 새로고침하면 이어서 찾습니다', 10000);
  show(true);
}
async function needRegion(code) { if (S.loaded.has(code)) return; S.want.unshift(code); toast(regionName(code).join(' ') + ' 거래를 먼저 받는 중입니다'); await S.wait[code].p; }

// 단지를 열면 그 시군구의 저장된 거래에서 선택한 기간 전체를 채운다
async function hydrate(c) {
  const n = +$('#period').value; if (!S.codes || c.fullN === n) return;
  const sales = [], rents = []; let bad = '';
  c.loading = true; if (S.tab === 'sise') renderDetail();
  await pool(months(n).flatMap((m, i) => [['sale', m, i], ['rent', m, i]]), 6, async ([k, m, i]) => {
    if (S.sel !== c) return;
    try { (k === 'sale' ? sales : rents).push((await API.month(k, c.sgg, m, i)).filter(r => r.d === c.umd && r.j === c.jibun)); } catch (e) { bad = e.message; }
  });
  if (S.sel !== c || n !== +$('#period').value) { if (S.sel !== c) c.loading = false; return; }
  c.loading = false;
  const g = group(c.sgg, sales.flat(), rents.flat()).find(x => x.id === c.id);
  if (bad) toast('이 단지의 일부 거래를 받지 못했습니다. ' + bad, 6000); else c.fullN = n;
  if (g) c.full = Object.assign(Object.create(c), { sales: g.sales, rents: g.rents });
  if (['sise', 'deal'].includes(S.tab)) renderDetail();
}
const fullOf = c => S.codes && c.full || c;

/* 세대수는 확대해서 보고 있는 단지부터 채운다 */
let kaptQ = [], kaptOn = 0, kaptBad = 0;
function wantUnits(view) {
  if (!S.codes || M.zoom() < 14 || kaptBad > 5) return;
  kaptQ = view.filter(c => !c.units && !c.kTried).slice(0, 150);
  while (kaptOn < 3 && kaptQ.length > kaptOn) { kaptOn++; kaptWork().finally(() => kaptOn--); }
}
async function kaptWork() {
  const run = S.run;
  while (kaptQ.length && run === S.run && kaptBad <= 5) {
    const c = kaptQ.shift(); if (c.kTried) continue; c.kTried = 1;
    try { await matchKapt(c, await API.kaptList(c.sgg)); if (c.units) { saveInfo(c.sgg); laterUnits(); } }
    catch (e) { if (++kaptBad > 5) toast('세대수를 다 못 받았습니다. ' + e.message + '. 시세는 정상입니다', 6000); }
  }
}
let unitT; const laterUnits = () => { unitT ||= setTimeout(() => { unitT = 0; render(); }, 1500); };

/* 모든 단지를 점으로 그린다 */
let dotHits = [];
function drawDots(view) {
  const box = $('#map'), W = box.clientWidth, H = box.clientHeight, k = Math.min(2, devicePixelRatio || 1), cv = document.createElement('canvas'), g = cv.getContext('2d');
  cv.width = W * k; cv.height = H * k; cv.style.cssText = `display:block;width:${W}px;height:${H}px;pointer-events:none`; g.scale(k, k);
  const z = M.zoom(), r = z <= 10 ? 1.8 : z <= 12 ? 2.6 : z <= 13 ? 3.5 : 5; g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = z <= 12 ? .5 : 1.2; dotHits = [];
  for (let i = view.length - 1; i >= 0; i--) { const c = view[i], [x, y] = M.px(c.lat, c.lng); dotHits.push([x, y, c]); g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = color(c.year)[0]; g.fill(); g.stroke(); }
  return M.cover(cv, W, H);
}
function dotAt(lat, lng) { const [x, y] = M.px(lat, lng); let best, bd = 100; dotHits.forEach(d => { const q = (d[0] - x) ** 2 + (d[1] - y) ** 2; if (q < bd) { bd = q; best = d[2]; } }); return best; }

/* 보고 있는 지역의 최근 석 달 거래를 수시로 다시 확인해 지도에 바로 반영한다 */
const Live = {
  run: 0, done: {}, busy: false, seen: 0, t: 0,
  when() { const d = new Date(this.seen), h = d.toLocaleTimeString('ko', { hour: '2-digit', minute: '2-digit', hour12: false }); return d.toDateString() === new Date().toDateString() ? h : `${d.getMonth() + 1}/${d.getDate()} ${h}`; },
  soon() { clearTimeout(this.t); this.t = setTimeout(() => this.go(), 1500); },
  // 지금 화면에 단지가 있는 시군구를 단지가 많은 순으로
  view() {
    const b = M.bounds(), n = {};
    S.list.forEach(c => { if (c.lat > b.s && c.lat < b.n && c.lng > b.w && c.lng < b.e) n[c.sgg] = (n[c.sgg] || 0) + 1; });
    return Object.keys(n).filter(c => !S.codes || S.loaded.has(c)).sort((x, y) => n[y] - n[x]);
  },
  async go() {
    if (this.busy || document.hidden || !API.key || S.demo || !M.map || !S.list.length) return;
    if (this.run !== S.run) { this.run = S.run; this.done = {}; this.seen = 0; }
    const run = S.run, stale = () => run !== S.run, ttl = M.zoom() >= 12 ? HOUR : 6 * HOUR, all = this.view();
    // 방금 물어본 곳은 10분 동안 다시 묻지 않는다 (서버가 쉬는 중일 때 되풀이하지 않게)
    const todo = all.filter(c => { const d = this.done[c]; return !d || Date.now() - d.at > ttl && Date.now() - d.ask > 10 * 6e4; });
    this.busy = true; let add = 0, moved = false;
    try {
      for (const code of todo.slice(0, 4)) {
        const r = await this.region(code, ttl, stale); if (stale()) return;
        add += r.add; moved = moved || r.moved;
      }
    } catch (e) { console.warn('실거래 확인 실패', e); } finally { this.busy = false; }
    if (stale()) return this.soon();
    const at = all.map(c => this.done[c]?.at).filter(Boolean); this.seen = at.length ? Math.min(...at) : 0; crumb();
    if (moved) { render(); if (['deals', 'top', 'dong'].includes(S.side)) renderSide(); }
    if (add) toast(`새로 신고된 실거래 ${add.toLocaleString()}건을 지도에 반영했습니다`, 4500);
    if (todo.length > 4) this.soon();
  },
  async region(code, ttl, stale) {
    const ms = months(3), got = { sale: {}, rent: {} }, ask = Date.now();
    await pool(ms.flatMap((m, i) => [['sale', m, i], ['rent', m, i]]), 3, async ([k, m, i]) => {
      if (stale()) return;
      try { got[k][m] = await API.month(k, code, m, i, k === 'sale' ? ttl : 6 * HOUR); } catch (e) { /* 못 받은 달은 지금 값을 둔다 */ }
    });
    if (stale()) return { add: 0, moved: false };
    const ats = await Promise.all(ms.map(m => DB.get('cache', `sale:${code}:${m}`).then(c => c?.at || 0, () => 0)));
    if (stale()) return { add: 0, moved: false };
    this.done[code] = { ask, at: Math.min(...ats) };
    const ymOf = r => r.t.slice(0, 4) + r.t.slice(5, 7), late = (a, b) => b.t.localeCompare(a.t), key = r => [r.t, r.a, r.f, r.p, r.m || 0, r.c || 0].join('|');
    const fresh = new Map(group(code, Object.values(got.sale).flat(), Object.values(got.rent).flat()).map(c => [c.id, c]));
    let add = 0, moved = false; const mine = S.list.filter(c => c.sgg === code), have = new Set(mine.map(c => c.id));
    for (const c of mine) {
      const f = fresh.get(c.id), mix = (old, now, g) => old.filter(r => !g[ymOf(r)]).concat(now || []).sort(late);
      let n = { ...c, sales: mix(c.sales, f?.sales, got.sale), rents: mix(c.rents, f?.rents, got.rent) };
      if (S.codes) n = slimRegion([n])[0];
      const was = c.sales.map(key).sort(), now = n.sales.map(key).sort(), rOld = c.rents.map(key).sort().join(), rNow = n.rents.map(key).sort().join();
      if (was.join() === now.join() && rOld === rNow) continue;
      const left = {}; was.forEach(k => left[k] = (left[k] || 0) + 1);
      n.sales.forEach(r => { const k = key(r); if (left[k]) left[k]--; else if (!r.c) add++; });
      c.sales = n.sales; c.rents = n.rents; c.fullN = 0; cache.delete(c); moved = true;
      if (c === S.sel && ['sise', 'deal'].includes(S.tab)) { if (S.codes) hydrate(c); else renderDetail(); }
    }
    // 처음 거래가 나온 단지
    let born = [...fresh.values()].filter(c => !have.has(c.id)); if (S.codes) born = slimRegion(born);
    if (born.length) {
      const pos = (await DB.get('cache', 'pos:' + code).catch(() => null))?.v || {}; if (stale()) return { add, moved };
      born.forEach(c => { const p = pos[c.id]; if (p) { [c.lat, c.lng] = p; if (p[2]) c.units = p[2]; if (p[3]) c.kapt = p[3]; } add += c.sales.filter(r => !r.c).length; });
      S.list = S.list.concat(born); moved = true;
      if (canGeo()) await pool(born.filter(c => !c.lat), 3, async c => { try { await locate(c); if (c.lat) saveInfo(code); } catch (e) { c.noPos = 'err'; } });
      if (stale()) return { add, moved };
    }
    // 다시 열 때도 새 값으로 보이게 묶음 저장본을 고친다 (받은 시각은 그대로 두어 전체 갱신 주기를 지킨다)
    if (moved && S.codes) {
      const w = await DB.get('cache', 'w:' + code).catch(() => null);
      if (w && !stale()) await DB.put('cache', 'w:' + code, { ...w, v: slimRegion(S.list.filter(c => c.sgg === code)) }).catch(() => {});
    }
    return { add, moved };
  }
};
