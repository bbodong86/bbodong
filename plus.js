// 추가 기능: 임장 기록 목록·코스·보고서, 새 거래 알림, 동네 시세, 분양·입주
const LSJ = (k, d) => { try { return JSON.parse(LS.get(k)) ?? d; } catch (e) { return d; } };
const setJ = (k, v) => { try { LS.set(k, JSON.stringify(v)); if (k === 'checks' || k === 'course') { LS.set(k + 'At', Date.now()); Sync.touch(); } } catch (e) { toast('브라우저 저장공간이 부족합니다', 6000); } };
const STAGES = ['관심', '임장 예정', '임장 완료', '매수 검토', '제외'];
const checks = () => { const a = LSJ('checks', null); return Array.isArray(a) && a.length ? a.map(String) : CHECK; };
const okUrl = u => /^https?:\/\//.test(u || '') ? u : '';
let sideMarks = [];
const clearSide = () => { sideMarks.forEach(m => m.remove()); sideMarks = []; };

/* ---------- 노트 보조 ---------- */
// '12.5억', '12억 5,000', '125000'(만원) 을 만원 단위 숫자로 읽는다
function parsePrice(s) {
  s = String(s || '').replace(/[,\s]/g, '');
  const m = s.match(/(\d+(?:\.\d+)?)억(?:(\d+(?:\.\d+)?)(천)?)?/);
  if (m) return Math.round(m[1] * 1e4 + (m[2] ? m[2] * (m[3] ? 1000 : 1) : 0));
  const n = s.match(/^(\d+(?:\.\d+)?)만?원?$/); if (!n) return null;
  return +n[1] < 1000 ? Math.round(n[1] * 1e4) : +n[1] < 1e7 ? Math.round(+n[1]) : Math.round(n[1] / 1e4);
}
function itemCmp(c, x) {
  const p = parsePrice(x.price); if (!p) return x.price ? '호가를 "12.5억"처럼 쓰면 실거래와 비교합니다' : '';
  const a = parseFloat(x.area), ts = types(c);
  const t = a ? ts.filter(v => Math.abs(v - a) < 3).sort((q, w) => Math.abs(q - a) - Math.abs(w - a))[0] : mainType(c);
  const last = t == null ? null : calc(c, t).last; if (!last) return won(p) + ' · 비교할 실거래 없음';
  const d = p / last.p - 1;
  return `${won(p)} · ${t}㎡ 최근 실거래 ${won(last.p)}(${last.t}) 대비 ${d >= 0 ? '+' : ''}${(d * 100).toFixed(1)}%`;
}
const avgScore = n => { const v = checks().map(k => +n?.score?.[k] || 0).filter(Boolean); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
function editChecks(done) {
  const b = modal(`<h2>체크리스트 항목</h2><p class="mute">한 줄에 하나씩 적으세요. 모든 단지에 똑같이 적용됩니다. 항목을 빼도 이미 준 점수는 지워지지 않습니다.</p><textarea id="ckText" class="wide" rows="14">${esc(checks().join('\n'))}</textarea><br><br><div class="row"><button class="pri" data-ok>저장</button><button data-def>기본 항목으로</button><button data-close>취소</button></div>`);
  $('[data-def]', b).onclick = () => { $('#ckText').value = CHECK.join('\n'); };
  $('[data-ok]', b).onclick = () => { const a = [...new Set($('#ckText').value.split('\n').map(s => s.trim().slice(0, 40)).filter(Boolean))].slice(0, 40); setJ('checks', a); closeModal(); done(); };
}
async function notePos(n) {
  const c = S.list.find(x => x.id === n.id);
  if (c?.lat) { n.lat = c.lat; n.lng = c.lng; }
  if (!n.lat && M.kind === 'kakao' && n.sgg !== 'demo') {
    const p = await API.geo([...regionName(n.sgg), n.umd, n.id.split('|')[2]].filter(Boolean).join(' ')).catch(() => null);
    if (p) { n.lat = p.lat; n.lng = p.lng; }
  }
  return n.lat ? [n.lat, n.lng] : null;
}
async function jump(id, sgg, tab) {
  let c = S.list.find(x => x.id === id);
  if (!c && sgg !== 'demo' && API.key) { await goRegion(sgg, false); c = S.list.find(x => x.id === id); }
  if (c) { S.tab = tab; openApt(c, true); } else toast('불러온 기간에 이 단지의 거래가 없습니다. 기간을 늘려 보세요');
}

/* ---------- 임장 보고서 ---------- */
async function report(list) {
  if (!list.length) return toast('보고서로 만들 기록이 없습니다');
  const w = window.open('', '_blank'); await noteQ;
  const sec = [];
  for (const n of list) {
    const c = S.list.find(x => x.id === n.id) || S.cmp.find(x => x.id === n.id), s = c && calc(c, mainType(c)), pics = [];
    for (const id of n.photos || []) { const d = await DB.get('photos', id); if (/^data:image\/[\w+.-]+;base64,[A-Za-z0-9+/=]+$/.test(d || '')) pics.push(`<figure><img src="${d}" alt=""><figcaption>${esc(n.caps?.[id])}</figcaption></figure>`); }
    const P = (t, v) => v ? `<h3>${t}</h3><p class="t">${esc(v)}</p>` : '';
    const ck = checks().filter(k => n.score?.[k]), av = avgScore(n);
    sec.push(`<section><h2>${esc(n.name)} <small>${'★'.repeat(n.star || 0)}</small></h2><p class="m">${esc([...regionName(n.sgg), n.umd].filter(Boolean).join(' '))} · ${esc(n.stage)}${n.date ? ' · 방문 ' + esc(n.date) : ''}${c ? `<br>${c.year || '—'}년 준공${c.units ? ' · ' + c.units.toLocaleString() + '세대' : ''} · ${mainType(c)}㎡ 최근 매매 ${s.last ? won(s.last.p) + ' (' + s.last.t + ')' : '없음'} · 전세 ${s.jl ? won(s.jl.p) : '없음'}` : ''}</p>
    ${P('장점', n.pros)}${P('단점', n.cons)}${P('메모', n.memo)}
    ${n.visits?.length ? '<h3>방문 기록</h3><table>' + n.visits.map(v => `<tr><th>${esc(v.date)}</th><td class="t">${esc(v.text)}</td></tr>`).join('') + '</table>' : ''}
    ${ck.length ? `<h3>체크리스트 (평균 ${av.toFixed(1)}점)</h3><table>${ck.map(k => `<tr><th>${esc(k)}</th><td>${'★'.repeat(n.score[k])}${'☆'.repeat(Math.max(0, 5 - n.score[k]))}</td></tr>`).join('')}</table>` : ''}
    ${n.items?.length ? '<h3>본 매물</h3><table><tr><th>동·층</th><th>전용㎡</th><th>호가</th><th>특징</th></tr>' + n.items.map(x => `<tr><td>${esc(x.where)}</td><td>${esc(x.area)}</td><td>${esc(x.price)}</td><td>${esc(x.memo)}</td></tr>`).join('') + '</table>' : ''}
    ${pics.length ? '<h3>사진</h3><div class="p">' + pics.join('') + '</div>' : ''}</section>`);
  }
  const html = `<!doctype html><html lang="ko"><meta charset="utf-8"><title>임장보고서 ${ymd()}</title><style>body{font:14px/1.6 "Malgun Gothic",sans-serif;max-width:800px;margin:24px auto;padding:0 16px;color:#1a2421}h1{font-size:22px}h2{font-size:19px;border-bottom:2px solid #1c5a47;margin:0}h2 small{color:#d68a00}h3{font-size:14px;margin:14px 0 4px;color:#1c5a47}section{margin:28px 0}section+section{break-before:page}.m{color:#5d6b66}.t{white-space:pre-wrap;margin:0}table{border-collapse:collapse;width:100%}td,th{border:1px solid #d6dedb;padding:4px 8px;text-align:left}th{background:#e7f1ed}.p{display:grid;grid-template-columns:1fr 1fr;gap:10px}figure{margin:0;break-inside:avoid}img{width:100%;border-radius:6px}button{padding:8px 14px}@media print{button{display:none}}</style><h1>임장보고서</h1><p class="m">${ymd()} · ${list.length}개 단지</p><button onclick="print()">인쇄 · PDF로 저장</button>${sec.join('')}</html>`;
  if (!w) return save(`임장보고서_${ymd()}.html`, html, 'text/html');
  w.opener = null; w.document.write(html); w.document.close();
}

/* ---------- 내 임장: 기록 목록과 코스 ---------- */
let mineTab = 'list', mineStage = '', mineSort = 'at', courseRun = 0;
const course = () => LSJ('course', []).filter(id => S.notes.has(id));
function sideMine(el, head) {
  const ids = course(), all = [...S.notes.values()];
  el.innerHTML = head('내 임장') + `<div class="tabs">${[['list', `기록 ${all.length}`], ['course', `임장 코스 ${ids.length}`]].map(([k, n]) => `<button data-m="${k}" class="${mineTab === k ? 'on' : ''}">${n}</button>`).join('')}</div><div id="mineBody"></div>`;
  $$('[data-m]', el).forEach(b => b.onclick = () => { mineTab = b.dataset.m; renderSide(); });
  const box = $('#mineBody'); if (mineTab === 'course') return sideCourse(box, ids);
  const SORT = { at: ['최근 수정', (a, b) => (b.at || 0) - (a.at || 0)], star: ['내 평점', (a, b) => (b.star || 0) - (a.star || 0)], ck: ['체크 평균', (a, b) => (avgScore(b) || 0) - (avgScore(a) || 0)], date: ['방문일', (a, b) => String(b.date || '').localeCompare(a.date || '')] };
  const N = all.filter(n => !mineStage || n.stage === mineStage).sort(SORT[mineSort][1]);
  box.innerHTML = all.length ? `<div class="row"><select id="mStage" aria-label="단계">${['', ...STAGES].map(s => `<option value="${s}" ${s === mineStage ? 'selected' : ''}>${s || '모든 단계'} (${s ? all.filter(n => n.stage === s).length : all.length})</option>`).join('')}</select><select id="mSort" aria-label="정렬">${Object.entries(SORT).map(([k, v]) => `<option value="${k}" ${k === mineSort ? 'selected' : ''}>${v[0]}순</option>`).join('')}</select><button data-rep>보고서</button></div><br>
  <table><tbody>${N.map(n => `<tr><td class="l go" data-note="${esc(n.id)}"><b>${esc(n.name)}</b> <small class="gold">${'★'.repeat(n.star || 0)}</small>${avgScore(n) ? ` <small class="mute">체크 ${avgScore(n).toFixed(1)}</small>` : ''}<br><small class="mute">${esc(n.umd)} · ${esc(n.stage)}${n.date ? ' · ' + esc(n.date) : ''}${n.photos?.length ? ' · 사진 ' + n.photos.length : ''}</small><br>${esc((n.memo || n.pros || '').slice(0, 70))}</td><td><button data-c="${esc(n.id)}">${ids.includes(n.id) ? '코스 −' : '코스 +'}</button></td></tr>`).join('') || '<tr><td>이 단계의 기록이 없습니다</td></tr>'}</tbody></table>` : '<p class="mute">아직 기록이 없습니다. 단지를 누르고 임장노트 탭에서 작성하세요.</p>';
  if (!all.length) return;
  $('#mStage').onchange = e => { mineStage = e.target.value; renderSide(); }; $('#mSort').onchange = e => { mineSort = e.target.value; renderSide(); };
  $('[data-rep]', box).onclick = () => report(N);
  $$('[data-note]', box).forEach(r => r.onclick = () => jump(r.dataset.note, S.notes.get(r.dataset.note).sgg, 'note'));
  $$('[data-c]', box).forEach(b => b.onclick = () => toggleCourse(b.dataset.c));
}
function toggleCourse(id) { const a = course(), i = a.indexOf(id); if (i >= 0) a.splice(i, 1); else a.push(id); setJ('course', a); renderSide(); }
async function sideCourse(box, ids) {
  const run = ++courseRun;
  if (!ids.length) { box.innerHTML = '<p class="mute">기록 목록에서 [코스 +]를 누르면 하루에 돌 단지를 모을 수 있습니다.</p><button data-plan>"임장 예정" 단지 모두 담기</button>'; $('[data-plan]', box).onclick = () => { const a = [...S.notes.values()].filter(n => n.stage === '임장 예정').map(n => n.id); if (!a.length) return toast('"임장 예정" 단계인 단지가 없습니다'); setJ('course', a); renderSide(); }; return; }
  box.innerHTML = '<p class="mute">위치를 확인하는 중…</p>';
  const P = []; for (const id of ids) { const n = S.notes.get(id); P.push([n, await notePos(n)]); }
  if (run !== courseRun || S.side !== 'mine' || mineTab !== 'course') return;
  const ok = P.filter(p => p[1]), path = ok.map(p => p[1]), total = len(path), k = (n, p) => encodeURIComponent(n.name.replace(/[,/]/g, ' ')) + ',' + p.join();
  box.innerHTML = `<p><b>${ids.length}곳 · 직선 ${kmt(total)}</b> <span class="mute">걸어서 최소 ${Math.round(total / 67)}분. 실제 길은 더 깁니다.</span></p>
  <div class="row"><button class="pri" data-near>가까운 순으로 정렬</button><button data-fit>지도에서 보기</button><button data-gpx>GPX 저장</button><button data-clr>비우기</button></div><br>
  <table><tbody>${P.map(([n, p], i) => { const q = i && P[i - 1][1]; return `<tr><td><b>${i + 1}</b></td><td class="l go" data-note="${esc(n.id)}"><b>${esc(n.name)}</b><br><small class="mute">${esc(n.umd)} · ${esc(n.stage)}${!p ? ' · 위치 없음' : q ? ' · 앞 단지에서 ' + kmt(dist(...q, ...p)) : ''}</small></td><td>${p && q ? `<a class="btn" target="_blank" rel="noopener" href="https://map.kakao.com/link/from/${k(P[i - 1][0], q)}/to/${k(n, p)}">길찾기</a>` : ''}</td><td class="nw"><button data-up="${i}" aria-label="위로" ${i ? '' : 'disabled'}>↑</button><button data-dn="${i}" aria-label="아래로" ${i < P.length - 1 ? '' : 'disabled'}>↓</button><button data-c="${esc(n.id)}" aria-label="빼기">✕</button></td></tr>`; }).join('')}</tbody></table><p class="mute">첫 단지를 출발점으로 두고 정렬합니다. 출발할 단지를 맨 위로 올려 두세요.</p>`;
  clearSide();
  if (path.length > 1) sideMarks.push(M.shape('line', path, '#1c5a47'));
  ok.forEach(([n, p]) => { const e = document.createElement('div'); e.className = 'num'; e.textContent = P.findIndex(x => x[0] === n) + 1; sideMarks.push(M.overlay(...p, e, 30)); });
  const set = a => { setJ('course', a); renderSide(); }, swap = (i, j) => { const a = [...ids]; [a[i], a[j]] = [a[j], a[i]]; set(a); };
  $('[data-near]', box).onclick = () => { const left = [...ok], out = left.splice(0, 1); while (left.length) { const c = out.at(-1)[1]; let b = 0; left.forEach((x, i) => { if (dist(...c, ...x[1]) < dist(...c, ...left[b][1])) b = i; }); out.push(...left.splice(b, 1)); } set([...out, ...P.filter(p => !p[1])].map(p => p[0].id)); };
  $('[data-fit]', box).onclick = () => { if (!path.length) return toast('위치를 아는 단지가 없습니다'); const a = path.map(p => p[0]), b = path.map(p => p[1]), d = dist(Math.min(...a), Math.min(...b), Math.max(...a), Math.max(...b)); M.go((Math.min(...a) + Math.max(...a)) / 2, (Math.min(...b) + Math.max(...b)) / 2, Math.max(8, Math.min(16, Math.floor(16 - Math.log2(Math.max(1, d / 1200)))))); };
  $('[data-gpx]', box).onclick = () => { if (path.length < 2) return toast('위치를 아는 단지가 두 곳 이상 필요합니다'); saveGpx(path, ok.map(p => p[0].name)); };
  $('[data-clr]', box).onclick = () => set([]);
  $$('[data-up]', box).forEach(b => b.onclick = () => swap(+b.dataset.up, +b.dataset.up - 1)); $$('[data-dn]', box).forEach(b => b.onclick = () => swap(+b.dataset.dn, +b.dataset.dn + 1));
  $$('[data-c]', box).forEach(b => b.onclick = () => toggleCourse(b.dataset.c));
  $$('[data-note]', box).forEach(r => r.onclick = () => jump(r.dataset.note, S.notes.get(r.dataset.note).sgg, 'note'));
}
function saveGpx(path, names = []) {
  save(`임장경로_${ymd()}.gpx`, `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="imjang" xmlns="http://www.topografix.com/GPX/1/1">${names.map((n, i) => `<wpt lat="${path[i][0]}" lon="${path[i][1]}"><name>${esc(n)}</name></wpt>`).join('')}<trk><name>임장 경로</name><trkseg>${path.map(p => `<trkpt lat="${p[0]}" lon="${p[1]}"/>`).join('')}</trkseg></trk></gpx>`, 'application/gpx+xml');
}
async function loadGpx(f) {
  const x = new DOMParser().parseFromString(await f.text(), 'text/xml');
  const get = t => [...x.getElementsByTagName(t)].map(p => [parseFloat(p.getAttribute('lat')), parseFloat(p.getAttribute('lon'))]).filter(p => isFinite(p[0]) && isFinite(p[1]));
  let p = get('trkpt'); if (p.length < 2) p = get('rtept'); if (p.length < 2) return toast('경로가 들어 있는 GPX 파일이 아닙니다');
  lastPath = p; shapes.push(M.shape('line', p, '#e0202b'), M.overlay(...p.at(-1), tipEl(`${f.name} · ${kmt(len(p))}`), 20)); M.go(...p[p.length >> 1], 14);
}

/* ---------- 새 거래 알림 ---------- */
// 노트를 쓴 단지의 최근 4개월 매매를 지난번 확인 때와 비교한다
let newsBusy = false;
async function checkNews(force) {
  if (!API.key || newsBusy) return;
  const watch = [...S.notes.values()].filter(n => n.sgg !== 'demo' && n.stage !== '제외');
  if (!watch.length) { if (force) toast('임장노트를 쓴 단지가 없습니다'); return; }
  newsBusy = true;
  const seen = LSJ('seen', {}), news = LSJ('news', []); let add = 0, bad = 0;
  try {
    for (const sgg of new Set(watch.map(n => n.sgg))) {
      let rows; try { rows = (await Promise.all(months(4).map((m, i) => API.month('sale', sgg, m, i, force)))).flat(); } catch (e) { bad++; continue; }
      const by = new Map(group(sgg, rows, []).map(c => [c.id, c]));
      for (const n of watch.filter(x => x.sgg === sgg)) {
        const sales = by.get(n.id)?.sales || [], key = r => [r.t, r.a, r.f, r.p, r.c].join('|'), old = seen[n.id];
        if (old) sales.filter(r => !old.includes(key(r))).forEach(r => { news.push({ id: n.id, sgg, name: n.name, umd: n.umd, t: r.t, a: r.a, f: r.f, p: r.p, c: r.c, at: Date.now(), nw: 1 }); add++; });
        seen[n.id] = sales.map(key);
      }
    }
    setJ('seen', seen); setJ('news', news.slice(-200)); LS.set('newsAt', Date.now());
  } finally { newsBusy = false; }
  newsBadge(); if (S.side === 'news') renderSide();
  if (add) toast(`관심 단지에 새 거래 소식이 ${add}건 있습니다`, 5000);
  else if (force) toast(bad ? '일부 지역의 거래를 받지 못했습니다. 잠시 뒤 다시 시도하세요' : '새로 올라온 거래가 없습니다');
}
function newsBadge() { const n = LSJ('news', []).filter(x => x.nw).length, b = $('#rail [data-side=news]'); if (!b) return; $('i', b)?.remove(); if (n) b.insertAdjacentHTML('beforeend', `<i>${n}</i>`); }
function sideNews(el, head) {
  const all = LSJ('news', []), rows = [...all].reverse(), at = +LS.get('newsAt');
  el.innerHTML = head('관심 단지 새 거래') + `<p class="mute">임장노트를 쓴 단지("제외" 빼고)에 새로 신고되거나 해제된 매매입니다. 앱에서 지역 시세를 불러올 때 확인하며, 처음 확인한 뒤 올라온 것부터 쌓입니다.${at ? '<br>마지막 확인 ' + new Date(at).toLocaleString('ko') : ''}</p><div class="row"><button class="pri" data-go>지금 확인</button>${rows.length ? '<button data-clr>목록 비우기</button>' : ''}</div><br>` + (rows.length ? `<table><tbody>${rows.map((r, i) => `<tr class="go" data-i="${i}"><td class="l"><b>${esc(r.name)}</b>${r.nw ? ' <span class="badge">새</span>' : ''}<br><small class="mute">${esc(r.umd)} · ${esc(r.t)} · ${Math.floor(r.a)}㎡ · ${esc(r.f)}층</small></td><td>${r.c ? '<s>' + won(+r.p) + '</s><br>계약 해제' : '<b>' + won(+r.p) + '</b>'}</td></tr>`).join('')}</tbody></table>` : '<p class="mute">아직 새 소식이 없습니다.</p>');
  $('[data-go]', el).onclick = () => API.key ? checkNews(true) : toast('공공데이터 키가 필요합니다');
  $('[data-clr]', el)?.addEventListener('click', () => { setJ('news', []); newsBadge(); renderSide(); });
  $$('[data-i]', el).forEach(t => t.onclick = () => { const r = rows[t.dataset.i]; jump(r.id, r.sgg, 'deal'); });
  if (all.some(x => x.nw)) { setJ('news', all.map(x => ({ ...x, nw: 0 }))); newsBadge(); }
}

/* ---------- 동네 시세 ---------- */
function dongs() {
  const ago = m => { const d = new Date(); d.setMonth(d.getMonth() - m); return d.toLocaleDateString('sv'); }, a = ago(6), b = ago(12), D = {};
  const gu = S.codes && M.zoom() < 13;
  S.list.forEach(c => { const d = D[gu ? c.sgg : c.sgg + c.umd] ||= { n: gu ? regionName(c.sgg)[1] || regionName(c.sgg)[0] : c.umd, s: S.codes && !gu ? regionName(c.sgg)[1] : '', gu, now: [], old: [], la: [], ln: [] }; if (c.lat) { d.la.push(c.lat); d.ln.push(c.lng); } c.sales.forEach(r => { if (r.c || !r.a || r.t < b) return; (r.t >= a ? d.now : d.old).push(r.p / r.a * 3.3058); }); });
  return Object.values(D).filter(d => d.now.length >= 3).map(d => ({ n: d.n, s: d.s, gu: d.gu, v: median(d.now), cnt: d.now.length, up: d.now.length >= 5 && d.old.length >= 5 ? median(d.now) / median(d.old) - 1 : null, lat: median(d.la), lng: median(d.ln) })).sort((x, y) => y.v - x.v);
}
const upTxt = u => u == null ? '—' : (u >= 0 ? '+' : '') + (u * 100).toFixed(1) + '%', upCls = u => u == null ? '' : u >= 0 ? 'up' : 'dn';
const goDong = d => { if (!d.lat) return toast('아직 위치를 찾는 중입니다'); if (d.gu) return M.go(d.lat, d.lng, 13); S.side = null; renderSide(); M.go(d.lat, d.lng, 16); };
function drawDongs() { const b = M.bounds(); return dongs().filter(d => d.lat > b.s && d.lat < b.n && d.lng > b.w && d.lng < b.e).slice(0, 250).map(d => { const e = document.createElement('button'); e.type = 'button'; e.className = 'dong'; e.innerHTML = `<b>${esc(d.n)}</b>${eok(d.v)}<small class="${upCls(d.up)}">${d.up == null ? '' : upTxt(d.up)}</small>`; e.onclick = ev => { ev.stopPropagation(); goDong(d); }; return M.overlay(d.lat, d.lng, e, 3); }); }
function sideDong(el, head) {
  const D = dongs().slice(0, 300);
  el.innerHTML = head('동네 시세') + '<p class="mute">최근 6개월 매매의 전용 3.3㎡당 중위값과, 그 전 6개월 대비 변화입니다. 이 창이 열려 있는 동안 지도에 값이 보입니다.' + (S.codes ? ' 멀리서는 시군구별, 확대하고 이 창을 다시 열면 동별로 나옵니다.' : '') + '</p>' + (D.length ? `<table><thead><tr><th></th><th>동</th><th>3.3㎡당</th><th>변화</th><th>거래</th></tr></thead><tbody>${D.map((d, i) => `<tr class="go" data-i="${i}"><td>${i + 1}</td><td class="l"><b>${esc(d.n)}</b>${d.s ? `<br><small class="mute">${esc(d.s)}</small>` : ''}</td><td>${eok(d.v)}</td><td class="${upCls(d.up)}">${upTxt(d.up)}</td><td>${d.cnt}</td></tr>`).join('')}</tbody></table><p class="mute">거래된 단지가 달라져도 값이 움직입니다. 3건 미만인 동은 뺐고, 변화는 앞뒤 기간 모두 5건 이상일 때만 냅니다.</p>` : '<p class="mute">최근 6개월 거래가 3건 이상인 동이 없습니다.</p>');
  $$('[data-i]', el).forEach(t => t.onclick = () => goDong(D[t.dataset.i]));
}

/* ---------- 분양·입주 (청약홈) ---------- */
const AREA = { 11: ['서울'], 26: ['부산'], 27: ['대구'], 28: ['인천'], 30: ['대전'], 31: ['울산'], 36: ['세종'], 41: ['경기'], 12: ['광주', '전남'], 43: ['충북'], 44: ['충남'], 47: ['경북'], 48: ['경남'], 50: ['제주'], 51: ['강원'], 52: ['전북'] };
API.supply = function (area) {
  return this.cached('supply:' + area, DAY, async () => {
    const key = /%[0-9a-f]{2}/i.test(this.key) ? this.key : encodeURIComponent(this.key), out = []; let got = 0;
    for (let page = 1; page < 20; page++) {
      let r, j;
      try { r = await fetch('https://api.odcloud.kr/api/ApplyhomeInfoDetailSvc/v1/getAPTLttotPblancDetail?serviceKey=' + key + '&' + new URLSearchParams({ page, perPage: 500, 'cond[SUBSCRPT_AREA_CODE_NM::EQ]': area, 'cond[RCRIT_PBLANC_DE::GTE]': new Date().getFullYear() - 5 + '-01-01' })); j = await r.json(); }
      catch (e) { throw new Error('청약홈 서버에 연결하지 못했습니다. 잠시 뒤 다시 시도하세요'); }
      if (!Array.isArray(j.data)) throw Object.assign(new Error('청약홈 자료를 받지 못했습니다' + (j.msg ? ` (${j.msg})` : '')), { auth: r.status === 401 || r.status === 403 });
      got += j.data.length;
      out.push(...j.data.map(x => ({ k: x.HOUSE_MANAGE_NO, n: x.HOUSE_NM, a: x.HSSPLY_ADRES || '', u: +x.TOT_SUPLY_HSHLDCO || 0, m: String(x.MVN_PREARNGE_YM || ''), d: x.RCRIT_PBLANC_DE, b: x.CNSTRCT_ENTRPS_NM, h: x.PBLANC_URL })));
      if (!j.data.length || got >= (j.matchCount ?? j.totalCount ?? 0)) break;
    }
    return [...new Map(out.map(x => [x.k, x])).values()];
  });
};
let supWide = false, supRun = 0;
async function sideSupply(el, head) {
  const run = ++supRun, sidos = S.sgg === 'cap' ? CAP : [S.sgg.slice(0, 2)], [sn, gn] = regionName(S.sgg);
  el.innerHTML = head('분양·입주 예정') + '<div id="supBody"></div>'; const box = $('#supBody');
  if (!API.key || !AREA[sidos[0]]) { box.innerHTML = '<p class="mute">공공데이터 키를 넣고 시군구를 고르면 청약홈 분양 단지의 입주 예정 물량을 보여줍니다.</p>'; return; }
  box.innerHTML = '<p class="mute">청약홈 자료를 받는 중…</p>';
  let all; try { all = (await Promise.all(sidos.flatMap(s => AREA[s]).map(a => API.supply(a)))).flat(); }
  catch (e) { if (run === supRun && box.isConnected) box.innerHTML = `<p>${esc(e.message)}</p>` + (e.auth ? '<p>지금 쓰는 인증키 그대로, 아래 자료만 한 번 더 활용신청하면 됩니다.</p><ol><li>아래 버튼을 누르고 로그인합니다.</li><li>[활용신청]을 누르고 활용목적을 적은 뒤 신청합니다.</li><li>잠시 뒤 이 창을 닫았다가 다시 엽니다.</li></ol><a class="btn" target="_blank" rel="noopener" href="https://www.data.go.kr/data/15098547/openapi.do">청약홈 분양정보 활용신청 열기</a>' : ''); return; }
  if (run !== supRun || !box.isConnected) return;
  const now = months(1)[0], R = all.filter(x => /^\d{6}$/.test(x.m) && x.m >= now && (supWide || !gn || gn.split(' ').every(w => x.a.includes(w)))).sort((a, b) => a.m.localeCompare(b.m)), Y = {};
  R.forEach(x => Y[x.m.slice(0, 4)] = (Y[x.m.slice(0, 4)] || 0) + x.u); const top = Math.max(1, ...Object.values(Y));
  box.innerHTML = `<div class="seg"><button data-w="" class="${supWide ? '' : 'on'}">${esc(gn || sn)}</button>${gn ? `<button data-w="1" class="${supWide ? 'on' : ''}">${esc(sn)} 전체</button>` : ''}</div>` + (R.length ? `<h3>연도별 입주 예정 분양 세대</h3>${Object.entries(Y).map(([y, u]) => `<div class="bar"><span>${y}</span><div><i style="width:${u / top * 100}%"></i></div><b>${u.toLocaleString()}</b></div>`).join('')}<br><table><thead><tr><th>입주</th><th>단지</th><th>세대</th></tr></thead><tbody>${R.slice(0, 200).map((x, i) => `<tr><td>${x.m.slice(2, 4)}.${x.m.slice(4)}</td><td class="l go" data-i="${i}"><b>${esc(x.n)}</b><br><small class="mute">${esc(x.a)}<br>공고 ${esc(x.d)}${x.b ? ' · ' + esc(x.b) : ''}</small></td><td>${x.u.toLocaleString()}${okUrl(x.h) ? `<br><a target="_blank" rel="noopener" href="${esc(x.h)}">공고</a>` : ''}</td></tr>`).join('')}</tbody></table>` : '<p class="mute">이 지역에 입주 예정인 청약홈 분양 단지가 없습니다.</p>') + '<p class="mute">출처: 한국부동산원 청약홈. 청약으로 공급한 세대만 세므로 조합원 물량과 일부 임대는 빠집니다. 실제 입주 물량은 더 많을 수 있습니다.</p>';
  $$('[data-w]', box).forEach(b => b.onclick = () => { supWide = !!b.dataset.w; renderSide(); });
  const addr = x => x.a.replace(/\(.*?\)/g, ' ').replace(/(일원|일대|번지|외\s*\d*\s*필지).*$/, '').trim(), pos = x => M.kind === 'kakao' ? API.geo(addr(x)).catch(() => null) : Promise.resolve(null);
  $$('[data-i]', box).forEach(t => t.onclick = async () => { const p = await pos(R[t.dataset.i]); p ? M.go(p.lat, p.lng, 15) : toast('이 주소의 위치를 찾지 못했습니다'); });
  clearSide();
  await pool(R.slice(0, 60), 4, async x => { if (run !== supRun || S.side !== 'supply') return; const p = await pos(x); if (!p || run !== supRun || S.side !== 'supply') return; const e = document.createElement('div'); e.className = 'sup'; e.innerHTML = `<b>${esc(x.n)}</b>${x.m.slice(2, 4)}.${x.m.slice(4)} 입주 · ${x.u.toLocaleString()}세대`; sideMarks.push(M.overlay(p.lat, p.lng, e, 4)); });
}
const PLUS = { mine: sideMine, news: sideNews, dong: sideDong, supply: sideSupply };
