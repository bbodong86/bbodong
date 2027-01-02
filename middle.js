// 중학교: 이름과 특목고 진학(학교알리미 공시)을 지도에 보여 준다. 위치는 학구도안내서비스 자료 (mid.json)
// v = [졸업자, 일반고, 특성화고, 과학고, 외고·국제고, 예고·체고, 마이스터고, 자사고, 자공고, 기타, 진학자]
const Mid = {
  V: '202611', list: null, sel: null, marks: [], run: 0,
  async load() {
    return this.list ||= fetch('mid.json?v=' + this.V).then(r => { if (!r.ok) throw 0; return r.json(); }).then(j => { this.by = new Map(); return j.s.map(([id, n, lat, lng, g, v, no]) => { const s = { id, n, lat, lng, g, v, no }; this.by.set(id, s); return s; }); })
      .catch(() => { this.list = null; throw new Error('중학교 자료를 받지 못했습니다'); });
  },
  get on() { return poiOn.has('mid'); },
  sp: v => v[3] + v[4] + v[5] + v[6], // 공시 기준 특목고 = 과학고 + 외고·국제고 + 예고·체고 + 마이스터고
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
      e.innerHTML = `<b>${esc(this.short(s.n))}</b>${s.v?.[0] ? `<span>특목고 <strong>${this.sp(s.v)}명</strong> ${this.pct(this.sp(s.v), s.v[0])}</span>` : ''}${a ? `<span class="av">성취 평균 <strong>${a.toFixed(1)}</strong></span>` : ''}`;
      e.setAttribute('aria-label', s.n + ' 자세히 보기'); e.onclick = ev => { ev.stopPropagation(); if (!draw) this.open(s.id); }; this.marks.push(M.overlay(s.lat, s.lng, e, 1));
    });
  },
  open(id) { this.sel = id; if (isPhone()) closeDetail(); S.side = 'mid'; renderSide(); $('#side').scrollTop = 0; const s = this.by?.get(id); if (isPhone() && s) { M.resize(); M.go(s.lat, s.lng, M.zoom()); M.pan(0, Math.round($('#map').clientHeight * .24)); } this.draw(); },
  side(el, head) {
    const s = this.by?.get(this.sel); if (!s) { el.innerHTML = head('중학교') + '<p>지도에서 중학교 이름을 누르면 진학 현황이 나옵니다.</p>'; return; }
    const v = s.v, T = v?.[0] || 0, sp = T ? this.sp(v) : 0, me = this.notes()[s.id] || {}, row = (n, x, b) => `<tr${b ? ' class="cur"' : ''}><th>${n}</th><td><b>${x}명</b></td><td>${this.pct(x, T)}</td></tr>`;
    const near = [...this.by.values()].filter(x => x.g === s.g && x.v?.[0]), G = near.reduce((a, x) => [a[0] + this.sp(x.v), a[1] + x.v[0]], [0, 0]), rk = near.map(x => this.sp(x.v) / x.v[0]).filter(p => p > sp / T).length + 1;
    el.innerHTML = head(esc(s.n)) + `<div class="mute">${esc(regionName(s.g).filter(Boolean).join(' '))}</div>`
      + (T ? `<div class="stats"><div><small>특목고 진학</small><b>${sp}명</b><small>졸업 ${T}명 중</small></div><div><small>특목고 진학률</small><b>${this.pct(sp, T)}</b><small>${esc(regionName(s.g)[1] || '지역')} 평균 ${this.pct(...G)} · ${near.length}곳 중 ${rk}위</small></div></div>
      <h3>어디로 진학했나</h3><table><tbody>${row('특목고 합계', sp, 1)}${row('과학고', v[3])}${row('외고·국제고', v[4])}${row('예고·체고', v[5])}${row('마이스터고', v[6])}${row('자율형사립고', v[7], 1)}${row('자율형공립고', v[8])}${row('일반고', v[1])}${row('특성화고', v[2])}${row('기타(영재학교·외국학교 등)', v[9])}</tbody></table>
      <p class="mute">과학고·외고·국제고·자사고만 더하면 <b>${v[3] + v[4] + v[7]}명 (${this.pct(v[3] + v[4] + v[7], T)})</b>입니다. 자사고는 공시 분류상 특목고가 아니라 따로 적었습니다.</p>`
        : `<p class="mute">${s.no ? '2026년에 공시된 졸업생 자료가 없습니다. 새로 생긴 학교일 수 있습니다.' : '진학 자료는 지금 서울·경기·인천 중학교만 있습니다.'}</p>`)
      + `<h3>교과 학업성취 평균 (직접 적는 칸)</h3><div class="mids">${SUBJ.map(k => `<label>${k}<input data-mk="${k}" inputmode="decimal" placeholder="—" value="${me[k] || ''}"></label>`).join('')}</div><p id="midAv">${this.avgTxt(s.id)}</p>
      <p class="mute">학교알리미가 이 항목을 보안문자로 막아 두어 앱이 저절로 가져올 수 없습니다. 한 번 보고 적어 두면 지도에도 나옵니다.</p>
      <ol class="mute"><li>${s.no ? `<a class="btn" target="_blank" rel="noopener" href="https://www.schoolinfo.go.kr/ei/ss/Pneiss_b01_s0.do?SHL_IDF_CD=${encodeURIComponent(s.no)}">학교알리미에서 이 학교 열기</a>` : '<a class="btn" target="_blank" rel="noopener" href="https://www.schoolinfo.go.kr/ei/ss/pneiss_a03_s0.do">학교알리미 열기</a> 에서 학교 이름을 검색'}</li><li>공시년도 선택 → <b>학업성취사항</b> → <b>교과별 학업성취 사항</b></li><li>보안문자를 넣으면 과목별 <b>평균</b>이 나옵니다</li></ol>
      <p class="mute">교내 시험(지필+수행) 평균이라 학교마다 난이도가 달라 그대로 비교하기는 어렵습니다. 전국이 같은 시험을 보는 학업성취도평가의 학교별 결과는 2017년 평가부터 공개되지 않습니다.</p>
      <p class="mute">자료: 학교알리미 졸업생의 진로 현황(2026년 11월 공시), 위치는 학구도안내서비스.</p>`;
    $$('[data-mk]', el).forEach(i => i.oninput = () => {
      const N = this.notes(), o = { ...N[s.id] }, x = parseFloat(i.value.replace(',', '.')); if (x > 0 && x <= 100) o[i.dataset.mk] = x; else delete o[i.dataset.mk];
      o.at = Date.now(); N[s.id] = o; setJ('mids', N); $('#midAv').innerHTML = this.avgTxt(s.id); clearTimeout(this.t); this.t = setTimeout(() => this.draw(), 500);
    });
  },
  avgTxt(id) { const a = this.avg(id); return a ? `적은 과목 평균 <b>${a.toFixed(1)}점</b>` : ''; }
};
const SUBJ = ['국어', '영어', '수학', '사회', '과학'];
const cleanMids = o => Object.fromEntries(Object.entries(o && typeof o === 'object' && !Array.isArray(o) ? o : {}).filter(([, v]) => v && typeof v === 'object').map(([id, v]) => [id, { ...Object.fromEntries(SUBJ.filter(k => +v[k] > 0 && +v[k] <= 100).map(k => [k, +v[k]])), at: +v.at || 0 }]));
PLUS.mid = (el, head) => Mid.side(el, head);
