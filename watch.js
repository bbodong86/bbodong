// 관심단지: 단지 창의 [☆ 관심]이나 임장노트로 등록한 단지의 시세 변화를 지역별로 보여 주고, 1주일마다 정리해 알린다
const WEEK = 7 * DAY;
const favs = () => { const f = LSJ('favs', {}); return f && typeof f === 'object' && !Array.isArray(f) ? f : {}; };
// 따로 켜고 끈 적이 없으면 임장노트를 쓴 단지("제외" 빼고)는 관심단지로 본다
const isWatch = (id, f = favs()) => f[id] ? !!f[id].on : S.notes.has(id) && S.notes.get(id).stage !== '제외';
function watchList() {
  const f = favs(), out = new Map();
  S.notes.forEach((n, id) => { if (n.sgg !== 'demo' && isWatch(id, f)) out.set(id, { id, name: n.name, sgg: n.sgg, umd: n.umd }); });
  Object.entries(f).forEach(([id, v]) => { if (v.on) out.set(id, { id, name: v.name, sgg: v.sgg, umd: v.umd }); });
  return [...out.values()];
}
function toggleFav(c) {
  if (S.demo || c.sgg === 'demo') return toast('예시 단지는 관심단지로 넣을 수 없습니다');
  const f = favs(), on = !isWatch(c.id, f);
  f[c.id] = { name: c.name, sgg: c.sgg, umd: c.umd, on: on ? 1 : 0, at: Date.now() }; setJ('favs', f);
  toast(on ? `${c.name}을(를) 관심단지에 넣었습니다` : `${c.name}을(를) 관심단지에서 뺐습니다`);
  if (S.sel?.id === c.id) { const b = $('#detail [data-fav]'); if (b) favFace(b, on); }
  render(); if (S.side === 'news') renderSide(); if (on) checkNews();
}
const favFace = (b, on) => { b.textContent = on ? '★ 관심' : '☆ 관심'; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); };

const Watch = { data: {}, tried: 0, again: false };
const wkKey = r => [r.t, r.a, r.f, r.p].join('|');
const dayOnly = t => String(t ?? '').replace(/[^\d-]/g, '');
const cleanRow = x => ({ id: String(x.id), name: String(x.name ?? ''), sgg: String(x.sgg ?? ''), umd: String(x.umd ?? ''), a: +x.a || 0, p: +x.p || 0, t: dayOnly(x.t), f: String(x.f ?? ''), g: String(x.g ?? ''), nw: x.nw ? 1 : 0, n: +x.n || 0, from: +x.from || 0, ft: dayOnly(x.ft), ff: String(x.ff ?? ''), tr: Number.isFinite(x.tr) ? x.tr : null });
const okWeek = w => w && typeof w === 'object' && +w.at > 0 && typeof w.from === 'string' && w.keys && typeof w.keys === 'object' ? { at: +w.at, from: w.from, keys: w.keys, reports: Array.isArray(w.reports) ? w.reports.filter(r => r && +r.at > 0 && Array.isArray(r.rows)).map(r => ({ at: +r.at, since: +r.since || 0, quiet: +r.quiet || 0, rows: r.rows.map(cleanRow) })) : [] } : null;
const week = () => okWeek(LSJ('wk', null));
const firstDay = n => { const m = months(n).at(-1); return `${m.slice(0, 4)}-${m.slice(4)}-01`; };

// 한 단지의 평형별(59·84㎡대, 없으면 거래 많은 평형) 가격 변화. w는 이번 주가 시작될 때 알던 거래
function watchRows(id, w) {
  const all = (Watch.data[id] || []).filter(okSale), had = w?.keys[id] && new Set(w.keys[id]), fresh = r => !!had && r.t >= w.from && !had.has(wkKey(r));
  let areas = BANDS.map(([, a, b]) => all.find(r => r.a >= a && r.a < b)).filter(Boolean).map(r => Math.floor(r.a));
  if (!areas.length && all.length) areas = [mainType({ sales: all, rents: [] })];
  const c3 = firstDay(3), c6 = firstDay(6);
  return areas.map(a => {
    const L = all.filter(r => Math.floor(r.a) === a), last = L[0], nw = fresh(last), ref = nw ? L.find(r => !fresh(r)) : L[1];
    const now = L.filter(r => r.t >= c3).map(r => r.p), old = L.filter(r => r.t < c3 && r.t >= c6).map(r => r.p);
    return { id, a, p: last.p, t: last.t, f: last.f, g: last.g, nw: nw ? 1 : 0, n: L.filter(fresh).length, from: ref?.p || 0, ft: ref?.t || '', ff: ref?.f || '', tr: now.length >= 2 && old.length >= 2 ? median(now) / median(old) - 1 : null };
  });
}
function diffTxt(r) {
  if (!r.from) return '<small class="mute">비교할 이전 거래 없음</small>';
  const d = r.p - r.from; if (!d) return '<b>변동 없음</b>';
  return `<b class="${d > 0 ? 'up' : 'dn'}">${d > 0 ? '▲' : '▼'} ${won(Math.abs(d))} (${d > 0 ? '+' : '−'}${Math.abs(d / r.from * 100).toFixed(1)}%)</b>`;
}
const md = t => t.slice(2).replace(/-/g, '.');
const rowHtml = r => `<div class="wr"><span class="wa">${r.a}㎡</span><div>${r.from ? `<span class="mute">${exact(r.from)} →</span> ` : ''}<b>${exact(r.p)}</b> ${diffTxt(r)}${r.nw ? ' <span class="badge">새</span>' : ''}<br><small class="mute">${md(r.t)} ${esc(r.f)}층${r.g === '직거래' ? ' · <b>직거래</b>' : ''}${r.ft ? ` · 이전 ${md(r.ft)} ${esc(r.ff)}층` : ''}${r.tr != null ? ` · 3개월 흐름 ${upTxt(r.tr)}` : ''}</small></div></div>`;
// 시군구별로 묶는다
function byRegion(list) { const g = {}; list.forEach(x => (g[x.sgg] ||= []).push(x)); return Object.entries(g).map(([s, l]) => [regionName(s).filter(Boolean).join(' ') || '기타', l]).sort((a, b) => a[0].localeCompare(b[0], 'ko')); }

/* 관심단지의 1년 매매를 확인한다. 새 소식은 지난 확인 때와, 주간 변화는 한 주가 시작될 때와 비교한다 */
let newsBusy = false;
async function checkNews(force) {
  if (!API.key) return; if (newsBusy) { Watch.again = true; return; }
  const watch = watchList();
  if (!watch.length) { if (force) toast('관심단지가 없습니다. 단지 창에서 [☆ 관심]을 눌러 넣어 주세요', 5000); return; }
  newsBusy = true; Watch.tried = Date.now(); if (S.side === 'news') renderSide();
  const seen = LSJ('seen', {}), news = LSJ('news', []), cut = firstDay(4); let add = 0, bad = 0;
  try {
    for (const sgg of new Set(watch.map(n => n.sgg))) {
      const mine = watch.filter(x => x.sgg === sgg), got = []; let miss = false;
      await pool(months(12).map((m, i) => [m, i]), 4, async ([m, i]) => { try { got.push(await API.month('sale', sgg, m, i, force || HOUR)); } catch (e) { miss = true; } });
      if (miss) { bad++; mine.forEach(n => Watch.data[n.id] ||= null); continue; }
      // 서버가 쉬면 저장해 둔 옛 거래가 나오므로, 정말 새로 받은 것인지 확인한다
      const ats = await Promise.all(months(3).map(m => DB.get('cache', `sale:${sgg}:${m}`).then(c => c?.at || 0, () => 0))); if (Date.now() - Math.min(...ats) > 2 * HOUR) bad++;
      const by = new Map(group(sgg, got.flat(), []).map(c => [c.id, c]));
      for (const n of mine) {
        const sales = Watch.data[n.id] = by.get(n.id)?.sales || [], near = sales.filter(r => r.t >= cut), key = r => [r.t, r.a, r.f, r.p, r.c].join('|'), old = seen[n.id];
        if (old) near.filter(r => !old.includes(key(r))).forEach(r => { news.push({ id: n.id, sgg, name: n.name, umd: n.umd, t: r.t, a: r.a, f: r.f, p: r.p, c: r.c, at: Date.now(), nw: 1 }); add++; });
        seen[n.id] = near.map(key);
      }
    }
    setJ('seen', seen); setJ('news', news.slice(-200)); if (!bad) LS.set('newsAt', Date.now());
    rollWeek(watchList(), !bad);
  } finally { newsBusy = false; }
  newsBadge(); if (S.side === 'news') renderSide();
  if (!showWeek() && add) toast(`관심단지에 새 거래 소식이 ${add}건 있습니다`, 5000);
  else if (force && !add) toast(bad ? '일부 지역의 거래를 받지 못했습니다. 잠시 뒤 다시 시도하세요' : '새로 올라온 거래가 없습니다');
  if (Watch.again) { Watch.again = false; checkNews(); }
}
// 한 주가 지났으면 그동안의 변화를 정리해 남기고 새 주를 시작한다
function rollWeek(list, full) {
  const was = week(), now = Date.now(), ready = list.filter(n => Watch.data[n.id]), near = n => Watch.data[n.id].filter(r => r.t >= firstDay(4)).map(wkKey);
  let w = was ? { ...was, keys: {} } : { at: now, from: firstDay(4), keys: {}, reports: [] };
  if (was && full && now - was.at >= WEEK) {
    const rows = [], quiet = [];
    ready.forEach(n => { if (!was.keys[n.id]) return; const r = watchRows(n.id, was).filter(x => x.n); if (r.length) r.forEach(x => rows.push({ ...x, name: n.name, sgg: n.sgg, umd: n.umd })); else quiet.push(n.name); });
    w = { at: now, from: firstDay(4), keys: {}, reports: [...was.reports, { at: now, since: was.at, rows, quiet: quiet.length }].slice(-12) };
    ready.forEach(n => w.keys[n.id] = near(n));
  } else list.forEach(n => { const k = was?.keys[n.id] || Watch.data[n.id] && near(n); if (k) w.keys[n.id] = k; });
  if (JSON.stringify(w) !== JSON.stringify(was)) setJ('wk', w);
}
const dayTxt = t => { const d = new Date(t); return `${d.getMonth() + 1}월 ${d.getDate()}일`; };
function weekHtml(r) {
  const up = r.rows.filter(x => x.nw && x.from && x.p > x.from).length, dn = r.rows.filter(x => x.nw && x.from && x.p < x.from).length;
  return `<p class="mute">${dayTxt(r.since)} ~ ${dayTxt(r.at)} 사이에 새로 신고된 매매 기준입니다.</p><p><b class="up">▲ 오름 ${up}</b> · <b class="dn">▼ 내림 ${dn}</b>${r.quiet ? ` · 새 거래 없음 ${+r.quiet}곳` : ''}</p>`
    + (byRegion(r.rows).map(([g, l]) => `<h3>${esc(g)}</h3>` + l.map(x => `<div class="wc"><b>${esc(x.name)}</b> <small class="mute">${esc(x.umd)}</small>${rowHtml({ ...x, nw: 0 })}</div>`).join('')).join('') || '<p>이번에는 새로 신고된 거래가 없습니다.</p>');
}
// 아직 안 본 주간 변화를 띄운다 (기기마다 한 번). 다른 창을 쓰는 중이면 다음에
function showWeek() {
  const r = week()?.reports.at(-1); if (!r || Date.now() - r.at > WEEK || r.at < +LS.get('wkShown', '0') + 3 * DAY) return false;
  if (!$('#modal').hidden || draw || $('#cam') || document.hidden) return false;
  LS.set('wkShown', r.at);
  if (!r.rows.length) { toast('지난 1주일 동안 관심단지에 새로 신고된 거래가 없습니다', 5000); return true; }
  openWeek(r); return true;
}
function openWeek(r) {
  const b = modal(`<h2>🔔 관심단지 주간 변화</h2>${weekHtml(r)}<br><div class="row"><button class="pri" data-see>관심단지 보기</button><button data-close>닫기</button></div>`);
  $('[data-see]', b).onclick = () => { closeModal(); if (innerWidth <= 700) closeDetail(); S.side = 'news'; renderSide(); };
}
// 앱을 켜 둔 채로 지내도 6시간마다 확인한다
function watchTick() {
  if (document.hidden || !API.key) return; showWeek();
  if (Date.now() - +LS.get('newsAt', '0') > 6 * HOUR && Date.now() - Watch.tried > HOUR / 2) checkNews();
}

function newsBadge() { const n = LSJ('news', []).filter(x => x.nw).length, b = $('#rail [data-side=news]'); if (!b) return; $('i', b)?.remove(); if (n) b.insertAdjacentHTML('beforeend', `<i>${n}</i>`); }
const sidoS = n => n.replace(/^(충청|전라|경상)(.)도$/, (_, a, b) => a[0] + b).replace(/^(..).*$/, '$1');
let newsGu = null; // 관심단지 창에서 고른 지역 (빈 값 = 전체)
function sideNews(el, head) {
  const whole = watchList(), gus = byRegion(whole).map(([, l]) => l[0].sgg); newsGu ??= LS.get('newsGu'); if (!gus.includes(newsGu)) newsGu = '';
  const list = whole.filter(n => !newsGu || n.sgg === newsGu), w = week(), all = LSJ('news', []), rows = [...all].reverse().filter(r => !newsGu || r.sgg === newsGu), at = +LS.get('newsAt'), reps = w ? [...w.reports].reverse() : [];
  const one = n => {
    const d = Watch.data[n.id], R = d ? watchRows(n.id, w) : [];
    return `<div class="wc go" data-w="${esc(n.id)}"><b>${esc(n.name)}</b> <small class="mute">${esc(n.umd)}</small><button class="wx" data-un="${esc(n.id)}" aria-label="관심단지에서 빼기" title="관심단지에서 빼기">★</button>${d === undefined ? `<p class="mute">${API.key ? '거래를 확인하는 중…' : '공공데이터 키가 필요합니다'}</p>` : d === null ? '<p class="mute">거래를 받지 못했습니다. 잠시 뒤 [지금 확인]을 눌러 주세요</p>' : R.map(rowHtml).join('') || '<p class="mute">최근 1년 매매가 없습니다</p>'}</div>`;
  };
  el.innerHTML = head('관심단지') + (list.length ? `<p class="mute">같은 평형의 <b>이전 거래와 비교</b>한 값입니다. <span class="badge">새</span>는 이번 주${w ? `(${dayTxt(w.at)}부터)` : ''} 새로 신고된 거래입니다. 층이나 직거래 때문에 크게 달라질 수 있습니다.${w ? `<br>다음 주간 알림: ${dayTxt(w.at + WEEK)} 이후 앱을 열 때` : ''}${at ? '<br>마지막 확인 ' + new Date(at).toLocaleString('ko') : ''}</p>` : '<p>아직 관심단지가 없습니다.</p><p class="mute">지도에서 단지를 누르고 이름 옆 <b>[☆ 관심]</b>을 누르면 여기에 모입니다. 임장노트를 쓴 단지는 저절로 들어옵니다.</p>')
    + `<div class="row"><button class="pri" data-go ${newsBusy ? 'disabled' : ''}>${newsBusy ? '확인 중…' : '지금 확인'}</button>${reps.length ? `<select data-rep aria-label="지난 주간 변화"><option value="">지난 주간 변화 보기</option>${reps.map((r, i) => `<option value="${i}">${dayTxt(r.since)} ~ ${dayTxt(r.at)}</option>`).join('')}</select>` : ''}</div>`
    + (gus.length > 1 ? `<div class="gus" role="group" aria-label="지역 고르기">${['', ...gus].map(g => { const l = whole.filter(n => !g || n.sgg === g), [a, b] = g ? regionName(g) : []; return `<button type="button" data-gu="${g}" class="${g === newsGu ? 'on' : ''}">${!g ? '전체' : a ? esc((sidoS(a) + ' ' + b).trim()) : '기타'} ${l.length}${l.some(n => Watch.data[n.id] && watchRows(n.id, w).some(r => r.n)) ? '<i></i>' : ''}</button>`; }).join('')}</div>` : '')
    + byRegion(list).map(([g, l]) => { const R = l.flatMap(n => Watch.data[n.id] ? watchRows(n.id, w) : []), nw = R.reduce((a, r) => a + r.n, 0); return `<h3 class="wg">${esc(g)} <small class="mute">${l.length}곳${nw ? ` · 이번 주 새 거래 ${nw}건` : ''}</small></h3>` + l.map(one).join(''); }).join('')
    + (rows.length ? `<h3>새로 신고되거나 해제된 거래</h3><table><tbody>${rows.map((r, i) => `<tr class="go" data-i="${i}"><td class="l"><b>${esc(r.name)}</b>${r.nw ? ' <span class="badge">새</span>' : ''}<br><small class="mute">${esc(r.umd)} ${Math.floor(r.a)}㎡ ${esc(r.f)}층 · 계약 ${esc(r.t)}</small></td><td class="${r.c ? 'can' : ''}">${won(r.p)}${r.c ? '<br>해제' : ''}</td></tr>`).join('')}</tbody></table><p><button data-clr>${newsGu ? '모든 지역 ' : '이 '}목록 비우기</button></p>` : '');
  $$('[data-gu]', el).forEach(b => b.onclick = () => { newsGu = b.dataset.gu; LS.set('newsGu', newsGu); renderSide(); $('#side').scrollTop = Math.max(0, $('#side .gus').offsetTop - 60); });
  $('[data-go]', el).onclick = () => API.key ? checkNews(true) : toast('공공데이터 키가 필요합니다');
  $('[data-rep]', el)?.addEventListener('change', e => { const r = reps[e.target.value]; e.target.value = ''; if (r) openWeek(r); });
  $('[data-clr]', el)?.addEventListener('click', () => { setJ('news', []); newsBadge(); renderSide(); });
  $$('[data-i]', el).forEach(t => t.onclick = () => { const r = rows[t.dataset.i]; jump(r.id, r.sgg, 'deal'); });
  $$('[data-w]', el).forEach(t => t.onclick = e => { const n = list.find(x => x.id === t.dataset.w); if (e.target.closest('[data-un]')) toggleFav(n); else jump(n.id, n.sgg, 'sise'); });
  if (all.some(x => x.nw)) { setJ('news', all.map(x => ({ ...x, nw: 0 }))); newsBadge(); }
  if (API.key && !newsBusy && whole.some(n => Watch.data[n.id] === undefined)) setTimeout(() => checkNews());
}
