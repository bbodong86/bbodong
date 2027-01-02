// 중학교: 이름과 특목고 진학(학교알리미 공시)을 지도에 보여 준다. 위치는 학구도안내서비스 자료 (mid.json)
// v = [졸업자, 일반고, 특성화고, 과학고, 외고·국제고, 예고·체고, 마이스터고, 자사고, 자공고, 기타, 진학자]
const Mid = {
  V: '202611', list: null, sel: null, marks: [], run: 0,
  async load() {
    return this.list ||= fetch('mid.json?v=' + this.V).then(r => { if (!r.ok) throw 0; return r.json(); }).then(j => { this.by = new Map(); return j.s.map(([id, n, lat, lng, g, v, no]) => { const s = { id, n, lat, lng, g, v, no }; this.by.set(id, s); return s; }); })
      .catch(() => { this.list = null; throw new Error('중학교 자료를 받지 못했습니다'); });
  },
  get on() { return poiOn.has('mid'); },
  sp: v => v[3] + v[4], // 이름표의 특목고 = 과학고 + 외고·국제고 (공시 분류는 예고·체고, 마이스터고도 포함)
  pct: (a, b) => b ? (a / b * 100).toFixed(1) + '%' : '—',
  short: n => n.replace(/대학교사범대학(부설|부속)/, '사대부').replace(/중학교$/, '중'),
  // 직접 적어 둔 교과 평균
  notes: () => { const o = LSJ('mids', {}); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; },
  avg(id, N = this.notes()) { const v = SUBJ.map(k => N[id]?.[k]).filter(x => x > 0); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; },
  clear() { this.marks.forEach(m => m.remove()); this.marks = []; },
  async draw() {
    const run = ++this.run; if (!this.on || M.zoom() < 13) return this.clear();
    let L; try { L = await this.load(); } catch (e) { return toast(e.message); }
    if (run !== this.run || !this.on) return; this.clear();
    const b = M.bounds(), N = this.notes(), put = [];
    L.filter(s => s.lat > b.s && s.lat < b.n && s.lng > b.w && s.lng < b.e).sort((x, y) => (y.id === this.sel) - (x.id === this.sel) || (y.v?.[0] || 0) - (x.v?.[0] || 0)).forEach(s => {
      const [x, y] = M.px(s.lat, s.lng); if (put.some(p => Math.abs(p[0] - x) < 104 && Math.abs(p[1] - y) < 50)) return; put.push([x, y]);
      const e = document.createElement('button'), a = this.avg(s.id, N); e.type = 'button'; e.className = 'mid' + (s.id === this.sel ? ' sel' : '');
      e.innerHTML = `<b>${esc(this.short(s.n))}</b>${s.v?.[0] ? `<span>특목고 <strong>${this.sp(s.v)}명</strong> ${this.pct(this.sp(s.v), s.v[0])}</span>` : ''}${N[s.id]?.t ? `<span class="av">성취도 <strong>${N[s.id].t[0].toFixed(1)}%</strong></span>` : a ? `<span class="av">성취 평균 <strong>${a.toFixed(1)}</strong></span>` : ''}`;
      e.setAttribute('aria-label', s.n + ' 자세히 보기'); e.onclick = ev => { ev.stopPropagation(); if (!draw) this.open(s.id); }; this.marks.push(M.overlay(s.lat, s.lng, e, 1));
    });
  },
  open(id) { this.sel = id; if (isPhone()) closeDetail(); S.side = 'mid'; renderSide(); $('#side').scrollTop = 0; const s = this.by?.get(id); if (isPhone() && s) { M.resize(); M.go(s.lat, s.lng, M.zoom()); M.pan(0, Math.round($('#map').clientHeight * .24)); } this.draw(); },
  side(el, head) {
    const s = this.by?.get(this.sel); if (!s) { el.innerHTML = head('중학교') + '<p>지도에서 중학교 이름을 누르면 진학 현황이 나옵니다.</p>' + this.testBox({}); this.bindTest(el); return; }
    const v = s.v, T = v?.[0] || 0, sp = T ? this.sp(v) : 0, me = this.notes()[s.id] || {}, row = (n, x, b) => `<tr${b ? ' class="cur"' : ''}><th>${n}</th><td><b>${x}명</b></td><td>${this.pct(x, T)}</td></tr>`;
    const near = [...this.by.values()].filter(x => x.g === s.g && x.v?.[0]), G = near.reduce((a, x) => [a[0] + this.sp(x.v), a[1] + x.v[0]], [0, 0]), rk = near.map(x => this.sp(x.v) / x.v[0]).filter(p => p > sp / T).length + 1;
    el.innerHTML = head(esc(s.n)) + `<div class="mute">${esc(regionName(s.g).filter(Boolean).join(' '))}</div>`
      + (T ? `<div class="stats"><div><small>특목고 진학</small><b>${sp}명</b><small>졸업 ${T}명 중</small></div><div><small>특목고 진학률</small><b>${this.pct(sp, T)}</b><small>${esc(regionName(s.g)[1] || '지역')} 평균 ${this.pct(...G)} · ${near.length}곳 중 ${rk}위</small></div></div>
      <h3>어디로 진학했나</h3><table><tbody>${row('특목고 (과학고+외고·국제고)', sp, 1)}${row('과학고', v[3])}${row('외고·국제고', v[4])}${row('예고·체고', v[5])}${row('마이스터고', v[6])}${row('자율형사립고', v[7], 1)}${row('자율형공립고', v[8])}${row('일반고', v[1])}${row('특성화고', v[2])}${row('기타(영재학교·외국학교 등)', v[9])}</tbody></table>
      <p class="mute">자사고까지 더하면 <b>${v[3] + v[4] + v[7]}명 (${this.pct(v[3] + v[4] + v[7], T)})</b>입니다. 학교알리미 공시 분류의 특목고는 예고·체고와 마이스터고도 넣어 ${sp + v[5] + v[6]}명입니다.</p>`
        : `<p class="mute">${s.no ? '2026년에 공시된 졸업생 자료가 없습니다. 새로 생긴 학교일 수 있습니다.' : '진학 자료는 지금 서울·경기·인천 중학교만 있습니다.'}</p>`)
      + this.testBox(me) + `<h3>교내 시험 평균 (직접 적는 칸)</h3><div class="mids">${SUBJ.map(k => `<label>${k}<input data-mk="${k}" inputmode="decimal" placeholder="—" value="${me[k] || ''}"></label>`).join('')}</div><p id="midAv">${this.avgTxt(s.id)}</p>
      <p class="mute">학교알리미가 이 항목을 보안문자로 막아 두어 앱이 저절로 가져올 수 없습니다. 한 번 보고 적어 두면 지도에도 나옵니다.</p>
      <ol class="mute"><li>${s.no ? `<a class="btn" target="_blank" rel="noopener" href="https://www.schoolinfo.go.kr/ei/ss/Pneiss_b01_s0.do?SHL_IDF_CD=${encodeURIComponent(s.no)}">학교알리미에서 이 학교 열기</a>` : '<a class="btn" target="_blank" rel="noopener" href="https://www.schoolinfo.go.kr/ei/ss/pneiss_a03_s0.do">학교알리미 열기</a> 에서 학교 이름을 검색'}</li><li>공시년도 선택 → <b>학업성취사항</b> → <b>교과별 학업성취 사항</b></li><li>보안문자를 넣으면 과목별 <b>평균</b>이 나옵니다</li></ol>
      <p class="mute">교내 시험(지필+수행) 평균이라 학교마다 난이도가 달라 그대로 비교하기는 어렵습니다. 전국이 같은 시험을 보는 학업성취도평가의 학교별 결과는 2017년 평가부터 공개되지 않습니다.</p>
      <p class="mute">자료: 학교알리미 졸업생의 진로 현황(2026년 11월 공시), 위치는 학구도안내서비스.</p>`;
    this.bindTest(el);
    $$('[data-mk]', el).forEach(i => i.oninput = () => {
      const N = this.notes(), o = { ...N[s.id] }, x = parseFloat(i.value.replace(',', '.')); if (x > 0 && x <= 100) o[i.dataset.mk] = x; else delete o[i.dataset.mk];
      o.at = Date.now(); N[s.id] = o; setJ('mids', N); $('#midAv').innerHTML = this.avgTxt(s.id); clearTimeout(this.t); this.t = setTimeout(() => this.draw(), 500);
    });
  },
  // 국가수준 학업성취도 평가(보통학력 이상 비율): 사용자가 직접 복사해 온 표를 붙여넣는다. 이 기기와 본인 드라이브에만 저장된다
  testBox(me) {
    const t = me.t; return `<h3>학업성취도 평가 (보통학력 이상)</h3>` + (t ? `<div class="mids t4">${['평균', '국어', '영어', '수학'].map((k, i) => `<div><small>${k}</small><b>${t[i] == null ? '—' : t[i].toFixed(1) + '%'}</b></div>`).join('')}</div><p class="mute">전국 공통 시험에서 보통학력 이상을 받은 학생 비율입니다. 학교별 공시가 2017년에 끊겨 그 이전의 옛 자료입니다. <button type="button" data-tdel>이 학교 값 지우기</button></p>` : '<p class="mute">아직 넣은 값이 없습니다.</p>')
      + `<details class="tp"><summary class="btn">학업성취도 표 붙여넣기</summary><p class="mute">아실 학군에서 지역의 중학교 표를 마우스로 긁어 복사한 뒤 아래에 붙여넣으세요. 여러 지역을 한꺼번에 넣어도 됩니다.</p><textarea data-tin rows="4" aria-label="복사한 표 붙여넣기"></textarea><div data-tout></div></details>`;
  },
  parse(text) {
    const key = n => n.replace(/[^가-힣0-9A-Za-z]/g, ''), M1 = new Map(), P = '\\s*([\\d.]+\\s*%|-)', out = new Map(), miss = [];
    this.by.forEach(s => { const k = key(s.n); M1.has(k) ? M1.get(k).push(s) : M1.set(k, [s]); });
    for (const m of text.replace(/\s+/g, ' ').matchAll(new RegExp('([가-힣A-Za-z0-9·. ]*중학교)\\s*[\\d,]+\\s*명' + P + P + P + P, 'g'))) {
      let w = m[1].trim().split(' '); const cut = w.findLastIndex(x => /^\d+$/.test(x)); w = w.slice(cut + 1);
      const t = m.slice(2, 6).map(x => x === '-' ? null : parseFloat(x)); let c = null, n = 1; for (let k = 1; k <= Math.min(5, w.length); k++) { const f = M1.get(key(w.slice(-k).join(''))); if (f) { c = f; n = k; } }
      if (!c || !(t[0] >= 0) || t.some(x => x > 100)) { miss.push(w.slice(-2).join(' ')); continue; }
      const loc = w.slice(0, -n).filter(x => /[가-힣](구|시|군)$/.test(x)), hit = s => s.g && loc.some(x => regionName(s.g).join(' ').split(' ').includes(x)), h = loc.length ? c.filter(hit) : c;
      const s = h.length === 1 ? h[0] : c.length === 1 ? c[0] : null; if (!s) { miss.push(w.join(' ')); continue; }
      out.set(s.id, { s, t, sure: h.length === 1, loc: loc.join(' ') });
    }
    return { rows: [...out.values()], miss };
  },
  bindTest(el) {
    const del = $('[data-tdel]', el), box = $('[data-tout]', el);
    if (del) del.onclick = () => { const N = this.notes(), o = { ...N[this.sel], at: Date.now() }; delete o.t; N[this.sel] = o; setJ('mids', N); renderSide(); this.draw(); };
    $('[data-tin]', el).oninput = async e => {
      const v = e.target.value; if (!v.trim()) { box.innerHTML = ''; return; } try { await this.load(); } catch (x) { return toast(x.message); }
      const { rows, miss } = this.parse(v);
      box.innerHTML = (rows.length ? `<p><b>${rows.length}곳</b>을 찾았습니다. 맞는지 보고 저장하세요.</p><table><thead><tr><th></th><th>학교</th><th>평균</th><th>국</th><th>영</th><th>수</th></tr></thead><tbody>${rows.map((r, i) => `<tr><td><input type="checkbox" data-ti="${i}" aria-label="${esc(r.s.n)}" ${r.sure ? 'checked' : ''}></td><td>${esc(this.short(r.s.n))}<br><small>${esc(regionName(r.s.g)[1] || '')}${r.sure ? '' : ' · 표에는 ' + esc(r.loc) + ', 확인 필요'}</small></td>${r.t.map(x => `<td>${x == null ? '—' : x.toFixed(1)}</td>`).join('')}</tr>`).join('')}</tbody></table><button type="button" class="pri" data-tsave>저장</button>` : '<p>중학교 점수를 찾지 못했습니다. 학교명부터 수학 칸까지 포함해서 복사해 주세요.</p>')
        + (miss.length ? `<p class="mute">지도에서 찾지 못한 학교(이름이 바뀌었거나 없어진 곳): ${esc(miss.join(', '))}</p>` : '');
      const b = $('[data-tsave]', box); if (b) b.onclick = () => {
        const N = this.notes(), at = Date.now(), pick = rows.filter((r, i) => $(`[data-ti="${i}"]`, box).checked); pick.forEach(r => { N[r.s.id] = { ...N[r.s.id], t: r.t, at }; });
        setJ('mids', N); renderSide(); this.draw(); toast(`중학교 ${pick.length}곳의 학업성취도를 저장했습니다`);
      };
    };
  },
  avgTxt(id) { const a = this.avg(id); return a ? `적은 과목 평균 <b>${a.toFixed(1)}점</b>` : ''; }
};
const SUBJ = ['국어', '영어', '수학', '사회', '과학'];
const cleanMids = o => Object.fromEntries(Object.entries(o && typeof o === 'object' && !Array.isArray(o) ? o : {}).filter(([, v]) => v && typeof v === 'object').map(([id, v]) => [id, { ...Object.fromEntries(SUBJ.filter(k => +v[k] > 0 && +v[k] <= 100).map(k => [k, +v[k]])), ...(Array.isArray(v.t) && v.t.length === 4 && v.t[0] != null && v.t.every(x => x === null || typeof x === 'number' && x >= 0 && x <= 100) ? { t: v.t } : {}), at: +v.at || 0 }]));
PLUS.mid = (el, head) => Mid.side(el, head);
