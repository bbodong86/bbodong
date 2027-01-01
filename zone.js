// 초등학교 통학구역. 자료: 한국교육시설안전원 학구도안내서비스 공공데이터 (zone/ 폴더, 시군구별)
const Zone = {
  on: false, sel: null, sels: [], V: '20260920', idx: null, files: new Map(), sc: {}, zs: [], marks: [], areas: [], key: '', memo: new Map(),
  // [연한 바탕, 테두리]
  PAL: [['#ffb3bd', '#e0607a'], ['#8fdcf5', '#2f9cc4'], ['#d3b8fb', '#9266d6'], ['#8fe6c8', '#2fa37c'], ['#fbaee2', '#cf5fb0'], ['#aebfff', '#5f78dc'], ['#ffb79a', '#dc6f42']], // 지도의 도로·녹지색에 묻히는 베이지·노랑·연두는 쓰지 않는다
  async index() { return this.idx ||= fetch('zone/index.json?v=' + this.V).then(r => { if (!r.ok) throw 0; return r.json(); }).catch(e => { this.idx = null; throw new Error('통학구역 자료를 받지 못했습니다'); }); },
  // 범위(위도·경도)에 걸치는 시군구 파일을 받는다
  async need(s, w, n, e, max = 14) {
    const { f } = await this.index(), ks = Object.keys(f).filter(k => f[k][0] <= n * 1e5 && f[k][2] >= s * 1e5 && f[k][1] <= e * 1e5 && f[k][3] >= w * 1e5);
    const late = ks.filter(k => !this.files.has(k)).slice(0, max); if (!late.length) return Promise.all(ks.map(k => this.files.get(k))).then(() => false);
    late.forEach(k => this.files.set(k, fetch(`zone/${k}.json?v=${this.V}`).then(r => { if (!r.ok) throw 0; return r.json(); }).then(j => this.add(j)).catch(() => { this.files.delete(k); throw new Error('통학구역 자료를 받지 못했습니다'); })));
    await Promise.all(ks.map(k => this.files.get(k))); return true;
  },
  add(j) {
    for (const id in j.s) this.sc[id] ||= { id, name: j.s[id][0], lat: j.s[id][1], lng: j.s[id][2] };
    for (const [id, nm, joint, sch, box, rs] of j.z) {
      const rings = rs.map(v => { const o = new Float64Array(v.length); let y = 0, x = 0; for (let i = 0; i < v.length; i += 2) { o[i] = y += v[i]; o[i + 1] = x += v[i + 1]; } return o; });
      const z = { id, nm: nm.replace(/통학구역$/, ''), joint: !!joint, sch, box, rings };
      if (!joint && sch[0] && this.sc[sch[0]] && !this.sc[sch[0]].color) { // 맞닿은 학교와 다른 색을 고른다
        const used = new Set(this.zs.filter(o => !o.joint && o.box[0] <= box[2] + 40 && o.box[2] >= box[0] - 40 && o.box[1] <= box[3] + 40 && o.box[3] >= box[1] - 40).map(o => this.sc[o.sch[0]]?.color)), h = [...id].reduce((a, c) => a * 31 + c.charCodeAt(0) >>> 0, 7);
        const free = this.PAL.filter(c => !used.has(c[0])), pal = free.length ? free : this.PAL; [this.sc[sch[0]].color, this.sc[sch[0]].line] = pal[h % pal.length];
      }
      this.zs.push(z);
    }
  },
  has(z, lat, lng) {
    const la = lat * 1e5, lo = lng * 1e5, b = z.box; if (la < b[0] || la > b[2] || lo < b[1] || lo > b[3]) return false; let c = false;
    for (const r of z.rings) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if ((r[i] > la) !== (r[j] > la) && lo < (r[j + 1] - r[i + 1]) * (la - r[i]) / (r[j] - r[i]) + r[i + 1]) c = !c;
    return c;
  },
  at(lat, lng) { return this.zs.filter(z => this.has(z, lat, lng)).sort((a, b) => a.joint - b.joint); },
  // 이 학교의 구역 안 단지: 기본 배정 / 공동통학구역
  homes(id) {
    const key = id + '|' + S.list.length + '|' + S.list.filter(c => c.lat).length + '|' + this.zs.length, old = this.memo.get(id); if (old?.key === key) return old;
    const Z = this.zs.filter(z => z.sch.includes(id)), own = new Set(), joint = new Set();
    S.list.forEach(c => { if (!c.lat) return; for (const z of Z) if (this.has(z, c.lat, c.lng)) { if (z.joint) { if (!own.has(c)) joint.add(c); } else { own.add(c); joint.delete(c); } } });
    const v = { key, own, joint }; this.memo.set(id, v); return v;
  },
  lamp() { $('#rail [data-zoneb]')?.classList.toggle('on', this.on); const f = $('#fZone'); if (f) f.checked = this.on; },
  async toggle(v = !this.on) {
    this.on = v; this.lamp();
    if (!v) { this.sel = null; this.sels = []; if (S.side === 'zone') { S.side = null; renderSide(); } return render(); }
    if (M.zoom() < 13) M.setZoom(13);
    toast('학교를 누르면 배정되는 지역이 색칠됩니다. 여러 학교를 이어서 눌러 비교할 수 있습니다', 4000);
    render(); await this.refresh();
  },
  async refresh() {
    if (!this.on || M.zoom() < 12) return; const b = M.bounds();
    try { if (await this.need(b.s, b.w, b.n, b.e)) render(); } catch (e) { toast(e.message); }
  },
  // 학교를 누를 때마다 배정 지역을 더해 칠한다. sels = 고른 학교들, sel = 목록에 보이는 학교
  pick(id) { if (!this.sels.includes(id)) { this.tone(id); this.sels.push(id); } this.sel = id; if (isPhone()) closeDetail(); S.side = 'zone'; renderSide(); this.fit(); render(); const b = $('#side'); if (b) b.scrollTop = 0; },
  drop(id) { this.sels = this.sels.filter(x => x !== id); if (!this.sels.length) return this.clear(); if (this.sel === id) this.sel = this.sels.at(-1); if (S.side === 'zone') renderSide(); render(); },
  clear() { this.sel = null; this.sels = []; if (S.side === 'zone') { S.side = null; renderSide(); } render(); },
  // 이미 고른 학교와 색이 비슷하면 가장 다른 색으로 바꾼다
  tone(id) {
    const s = this.sc[id]; if (!s) return;
    const hue = c => { const [r, g, b] = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), m = Math.max(r, g, b), d = m - Math.min(r, g, b) || 1; return (m === r ? (g - b) / d + 6 : m === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 % 360; };
    const used = this.sels.map(i => this.sc[i].color), gap = c => Math.min(360, ...used.map(u => { const d = Math.abs(hue(u) - hue(c)); return Math.min(d, 360 - d); }));
    if (s.color && gap(s.color) >= 50) return;
    [s.color, s.line] = [...this.PAL].sort((a, b) => gap(b[0]) - gap(a[0]))[0];
  },
  fit(ids = this.sels) { // 고른 지역이 모두 보이게. 서로 너무 멀면 방금 누른 학교만 맞춘다
    const all = this.zs.filter(z => ids.some(i => z.sch.includes(i))), own = all.filter(z => !z.joint && ids.includes(z.sch[0])), Z = own.length ? own : all; if (!Z.length) return; M.resize();
    const x = Z.reduce((a, z) => [Math.min(a[0], z.box[0]), Math.min(a[1], z.box[1]), Math.max(a[2], z.box[2]), Math.max(a[3], z.box[3])], [1e9, 1e9, -1e9, -1e9]).map(v => v / 1e5), b = M.bounds(), ph = isPhone();
    if (!ph && x[0] >= b.s && x[1] >= b.w && x[2] <= b.n && x[3] <= b.e) return;
    const need = Math.max((x[2] - x[0]) / (b.n - b.s) / (ph ? .4 : .9), (x[3] - x[1]) / (b.e - b.w) / (ph ? .75 : .85)), z = M.zoom();
    if (ids.length > 1 && need > 1 && z - Math.ceil(Math.log2(need)) < 13) return this.fit([this.sel]);
    M.go((x[0] + x[2]) / 2, (x[1] + x[3]) / 2, need > 1 ? Math.max(13, z - Math.ceil(Math.log2(need))) : z);
    if (ph) M.pan(0, Math.round($('#map').clientHeight * .24)); // 아래 창에 가려지지 않게 위쪽으로
  },
  async show(id) { const s = this.sc[id]; if (!this.on) { this.on = true; this.lamp(); } if (M.zoom() < 14) M.go(s.lat, s.lng, 15); this.pick(id); await this.refresh(); },

  // 바깥선마다 그 안의 구멍을 묶는다
  parts(z) {
    if (z.parts) return z.parts;
    const inside = (r, y, x) => { let c = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if ((r[i] > y) !== (r[j] > y) && x < (r[j + 1] - r[i + 1]) * (y - r[i]) / (r[j] - r[i]) + r[i + 1]) c = !c; return c; };
    const size = r => { let a = 0; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) a += r[j] * r[i + 1] - r[i] * r[j + 1]; return a / 2; };
    const pts = (r, back) => { const o = []; for (let i = 0; i < r.length; i += 2) o.push([r[i] / 1e5, r[i + 1] / 1e5]); return back ? o.reverse() : o; };
    const R = z.rings.map(r => ({ r, a: size(r), up: z.rings.filter(q => q !== r && inside(q, r[0], r[1])) })), out = new Map();
    R.filter(x => x.up.length % 2 === 0).forEach(x => out.set(x.r, [pts(x.r, x.a < 0)]));
    R.filter(x => x.up.length % 2).forEach(x => { const o = x.up.filter(q => out.has(q)).sort((p, q) => Math.abs(size(p)) - Math.abs(size(q)))[0]; if (o) out.get(o).push(pts(x.r, x.a > 0)); });
    return z.parts = [...out.values()];
  },
  // 고른 학교의 배정 지역을 칠한다. 바뀐 것이 없으면 그대로 둔다
  paint() {
    const Z = this.on && this.sels.length ? this.zs.filter(z => z.sch.some(i => this.sels.includes(i))) : [], key = Z.length ? this.sels.map(i => i + this.sc[i]?.color).join() + '|' + Z.length : ''; if (key === this.key) return;
    this.key = key; this.areas.forEach(a => a.remove()); this.areas = [];
    // 고른 두 학교가 함께 쓰는 구역은 한 학교 색으로 채우고 다른 학교 색으로 테두리를 두른다
    Z.sort((a, b) => b.joint - a.joint).forEach(z => { const own = this.sels.filter(i => z.sch.includes(i)), s = this.sc[own[0]], t = this.sc[own.at(-1)]; this.parts(z).forEach(p => this.areas.push(M.zone(p, s?.color || '#aebfff', t?.line || '#5f78dc', z.joint ? .35 : .65, z.joint))); });
  },

  draw() {
    this.marks.forEach(m => m.remove()); this.marks = []; this.paint(); if (!this.on) return;
    const z = M.zoom(); if (z < 12) { if (!this.far) toast('지도를 더 확대하면 초등학교가 보입니다'); this.far = true; return; } this.far = false;
    const b = M.bounds(), seen = this.zs.filter(q => q.box[0] < b.n * 1e5 && q.box[2] > b.s * 1e5 && q.box[1] < b.e * 1e5 && q.box[3] > b.w * 1e5);
    const ids = new Set(seen.flatMap(q => q.sch)); let put = [];
    if (z >= 13) [...ids].map(i => this.sc[i]).filter(s => s && s.lat > b.s && s.lat < b.n && s.lng > b.w && s.lng < b.e).sort((a, c) => this.sels.includes(c.id) - this.sels.includes(a.id)).forEach(s => {
      const [x, y] = M.px(s.lat, s.lng); if (put.some(p => Math.abs(p[0] - x) < 56 && Math.abs(p[1] - y) < 38)) return; put.push([x, y]);
      const e = document.createElement('button'); e.type = 'button'; e.className = 'sch' + (this.sels.includes(s.id) ? ' sel' : ''); e.style.setProperty('--c', s.color || '#e5e5e5'); e.style.setProperty('--l', s.line || '#888'); e.innerHTML = this.icon(this.short(s.name)); e.setAttribute('aria-label', s.name + ' 배정 구역 보기'); e.onclick = ev => { ev.stopPropagation(); if (!draw) this.sels.includes(s.id) ? this.drop(s.id) : this.pick(s.id); }; this.marks.push(M.overlay(s.lat, s.lng, e, 1)); // 아파트 이름표보다 아래
    });
  },
  // 학교 건물 모양 이름표: 깃발·시계 지붕 아래 건물 안에 이름
  icon: n => `<svg class="roof" viewBox="0 0 64 30" aria-hidden="true"><path d="M32 1v13" stroke="#333" stroke-width="2"/><path d="M33 2l13 4-13 4z" fill="#ffd43b" stroke="#333" stroke-width="1"/><path class="rf" d="M32 11 62 30H2z"/><circle cx="32" cy="22.5" r="4.6" fill="#fff"/><path d="M32 20v2.7l2 1.2" stroke="#333" stroke-width="1.2" fill="none"/></svg><b>${esc(n)}</b><span class="win"><i></i><i></i><i class="door"></i><i></i><i></i></span>`,
  short: n => n.replace(/등학교$/, '').replace(/^서울(?=.{2,}초$)/, ''),

  side(el, head) {
    const note = '<p class="mute">자료: 한국교육시설안전원 학구도안내서비스 (2026.9.20. 기준). 단지는 주소의 대표 위치 한 점으로 판단하므로, 경계에 걸친 단지나 동별로 학교가 다른 단지는 다를 수 있습니다. <b>최종 배정은 교육지원청에 확인하세요.</b><br><a href="https://schoolzone.emac.kr/gis/gis.do" target="_blank" rel="noopener">학구도안내서비스에서 확인</a></p>';
    const s = this.sc[this.sel];
    if (!s) { el.innerHTML = head('초등학교') + '<p>지도에서 학교 모양을 누르면 배정되는 지역과 아파트가 나옵니다.</p>' + note; return; }
    const { own, joint } = this.homes(s.id), jz = this.zs.filter(z => z.joint && z.sch.includes(s.id)), d = c => dist(c.lat, c.lng, s.lat, s.lng);
    const tb = set => `<table><thead><tr><th>단지</th><th>매매</th><th>학교까지</th></tr></thead><tbody>${[...set].sort((a, b) => d(a) - d(b)).slice(0, 150).map(c => `<tr data-id="${esc(c.id)}"><td class="l"><b>${esc(c.name)}</b><br><small class="mute">${esc(c.umd)} · ${c.year || '—'}년${c.units ? ' · ' + c.units.toLocaleString() + '세대' : ''}</small></td><td>${tagPrices(c).map(([n, p]) => (n ? `<small class="mute">${n}</small> ` : '') + `<b>${p}</b>`).join('<br>')}</td><td>${kmt(d(c))}</td></tr>`).join('')}</tbody></table>`;
    el.innerHTML = head(`<i class="dotc" style="background:${s.color || '#ddd'};border:1px solid ${s.line || '#888'}"></i>${esc(s.name)}`) + (this.sels.length > 1 ? `<div class="zsel">${this.sels.map(i => this.sc[i]).map(x => `<span class="${x.id === s.id ? 'on' : ''}" style="--c:${x.color};--l:${x.line}"><button data-see="${esc(x.id)}">${esc(this.short(x.name))}</button><button data-drop="${esc(x.id)}" aria-label="${esc(x.name)} 색칠 지우기">✕</button></span>`).join('')}</div>` : '') + `<div class="row"><button data-all>색칠 모두 지우기</button><button data-go>학교로 이동</button></div>
    ${jz.length ? '<p class="mute">연하게 칠한 점선 구역은 다른 학교와 함께 쓰는 공동통학구역입니다.</p>' : ''}<h3>배정 아파트 ${own.size}곳</h3>${own.size ? tb(own) : '<p class="mute">불러온 단지 중 이 구역에 있는 아파트가 없습니다. 이 지역 시세를 아직 받지 않았다면 시군구를 먼저 골라 주세요.</p>'}
    ${jz.length ? `<h3>공동통학구역 아파트 ${joint.size}곳</h3><p class="mute">${jz.slice(0, 6).map(z => `${esc(z.nm)}: ${z.sch.slice(0, 8).map(i => esc(this.short(this.sc[i]?.name || ''))).filter(Boolean).join(', ')}`).join('<br>')}<br>함께 적힌 학교 중에서 배정되거나 고를 수 있는 구역입니다. "일방"은 한쪽 학교로만 옮겨 갈 수 있습니다.</p>${joint.size ? tb(joint) : ''}` : ''}<p class="mute">거리는 직선거리입니다.</p>` + note;
    $('[data-all]', el).onclick = () => this.clear(); $$('[data-see]', el).forEach(t => t.onclick = () => { this.sel = t.dataset.see; renderSide(); render(); }); $$('[data-drop]', el).forEach(t => t.onclick = () => this.drop(t.dataset.drop)); $('[data-go]', el).onclick = () => M.go(s.lat, s.lng, 15);
  },
  // 단지정보 탭에 배정 학교를 적는다
  async info(c, el) {
    if (!c.lat || S.demo) return;
    try {
      await this.need(c.lat - .0005, c.lng - .0005, c.lat + .0005, c.lng + .0005); if (!el.isConnected) return; const Z = this.at(c.lat, c.lng);
      el.innerHTML = '<h3>배정 초등학교</h3>' + (Z.length ? `<table><tbody>${Z.map(z => `<tr><th>${z.joint ? '공동통학구역' : '통학구역'}</th><td class="l">${z.sch.map(i => this.sc[i]).filter(Boolean).map(s => `<button data-zs="${esc(s.id)}">🏫 ${esc(s.name)} · ${kmt(dist(c.lat, c.lng, s.lat, s.lng))}</button>`).join(' ')}</td></tr>`).join('')}</tbody></table><p class="mute">2026.9.20. 기준 · 직선거리 · 최종 배정은 교육지원청에 확인하세요.</p>` : '<p class="mute">이 위치의 통학구역 자료가 없습니다.</p>');
      $$('[data-zs]', el).forEach(b => b.onclick = () => this.show(b.dataset.zs));
    } catch (e) { el.innerHTML = `<p class="mute">${esc(e.message)}</p>`; }
  }
};
PLUS.zone = (el, head) => Zone.side(el, head);
