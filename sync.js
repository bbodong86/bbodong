// 구글 드라이브 동기화. 내 드라이브의 '앱 전용 숨김 공간'(appDataFolder)만 쓰고 다른 파일은 볼 수 없다.
// 기기마다 자기 파일(state-기기.json)만 쓰고 나머지는 읽기만 하므로 두 기기가 동시에 저장해도 서로 덮어쓰지 않는다.
const Sync = {
  root: 'https://www.googleapis.com', scope: 'https://www.googleapis.com/auth/drive.appdata', busy: false, again: false, dirty: false, msg: '', put0: DB.put, del0: DB.del,
  get id() { return GOOGLE_CLIENT_ID || LS.get('gcid'); },
  get on() { return LS.get('syncOn') === '1'; },
  get dev() { let d = LS.get('dev'); if (!/^[\w-]{8,40}$/.test(d)) LS.set('dev', d = crypto.randomUUID()); return d; },
  get token() { try { const t = JSON.parse(sessionStorage.getItem('imjang.gt')); return t && t.exp > Date.now() + 6e4 ? t.v : ''; } catch (e) { return ''; } },
  set token(v) { v ? sessionStorage.setItem('imjang.gt', JSON.stringify(v)) : sessionStorage.removeItem('imjang.gt'); },

  async api(path, opt = {}) {
    let r; try { r = await fetch(this.root + path, { ...opt, headers: { ...opt.headers, Authorization: 'Bearer ' + this.token } }); } catch (e) { throw new Error('인터넷 연결을 확인하세요'); }
    if (r.ok) return r;
    const t = await r.text();
    if (r.status === 401) { this.token = null; throw Object.assign(new Error('구글 연결 시간이 지났습니다. [동기화]를 다시 눌러 주세요'), { auth: 1 }); }
    if (/accessNotConfigured|SERVICE_DISABLED/.test(t)) throw new Error('구글 클라우드에서 Google Drive API를 [사용]으로 켜야 합니다');
    if (/storageQuota/.test(t)) throw new Error('구글 드라이브 저장공간이 가득 찼습니다');
    throw new Error(`구글 드라이브 오류(${r.status})`);
  },
  async list() {
    const out = []; let p = '';
    do { const j = await (await this.api('/drive/v3/files?' + new URLSearchParams({ spaces: 'appDataFolder', pageSize: 1000, fields: 'nextPageToken,files(id,name,createdTime)', ...(p && { pageToken: p }) }))).json(); out.push(...j.files); p = j.nextPageToken; } while (p);
    return out;
  },
  read(id) { return this.api(`/drive/v3/files/${id}?alt=media`); },
  async write(name, text, id) {
    if (id) return this.api(`/upload/drive/v3/files/${id}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': 'text/plain; charset=utf-8' }, body: text });
    const b = 'imjang' + crypto.randomUUID();
    return this.api('/upload/drive/v3/files?uploadType=multipart&fields=id', { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + b }, body: `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: ['appDataFolder'] })}\r\n--${b}\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${text}\r\n--${b}--` });
  },

  // 내 것과 다른 기기 것 중 무엇을 쓸지 정한다. seen에는 그 기록이 거쳐 온 저장 시각이 들어 있다
  pick(a, b) {
    if (!a) return b; if (!b || a.at === b.at) return a;
    if (a.seen?.includes(b.at)) return a; if (b.seen?.includes(a.at)) return b;
    const body = x => JSON.stringify({ ...x, at: 0, seen: 0, lat: 0, lng: 0 }), [w, l] = a.at > b.at ? [a, b] : [b, a];
    const m = structuredClone(w), seen = [...new Set([...(a.seen || []), ...(b.seen || []), a.at, b.at])].filter(Boolean).slice(-200);
    if (body(a) === body(b)) return { ...m, seen };
    // 두 기기에서 따로 고친 경우: 나중 것을 기준으로 하고 먼저 것의 글·방문·매물·사진을 더한다
    ['memo', 'pros', 'cons', 'text'].forEach(k => { const x = l[k] || '', y = m[k] || ''; if (x && !y.includes(x)) m[k] = x.includes(y) ? x : y + '\n[다른 기기에서 쓴 내용] ' + x; });
    ['visits', 'items', 'photos'].forEach(k => { if (!l[k]) return; const have = new Set((m[k] || []).map(x => JSON.stringify(x))); m[k] = [...(m[k] || []), ...l[k].filter(x => !have.has(JSON.stringify(x)))]; });
    if (l.score) m.score = { ...l.score, ...m.score }; if (l.caps) m.caps = { ...l.caps, ...m.caps }; m.star ||= l.star;
    m.at = Math.max(Date.now(), w.at + 1); m.seen = seen; return m;
  },

  async run(quiet) {
    if (this.busy) { this.again = true; return; } if (!this.token) return;
    this.busy = true; this.dirty = false; this.label('동기화 중'); let err = null, late = false;
    try {
      await noteQ;
      const files = await this.list(), mine = files.find(f => f.name === `state-${this.dev}.json`), remote = [];
      for (const f of files) if (/^state-.+\.json$/.test(f.name)) try { const j = JSON.parse(await (await this.read(f.id)).text()); if (j.app === 'imjang') remote.push({ ...j, own: f === mine }); } catch (e) { if (e instanceof SyntaxError) continue; throw e; }

      // 여기부터 로컬 반영까지는 쉬지 않고 한 번에 처리해 그 사이 입력이 끼어들지 못하게 한다
      const dead = LSJ('dead', {}), edit = S.tab === 'note' && S.sel && $('#tab')?.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) ? S.sel.id : null, jobs = [], gone = [];
      remote.forEach(r => Object.entries(r.dead || {}).forEach(([k, t]) => { if (+t > (dead[k] || 0)) dead[k] = +t; }));
      for (const [store, map, clean] of [['notes', S.notes, cleanNote], ['pins', S.pins, cleanPin]]) {
        const tag = store[0] + ':', ids = new Set([...map.keys(), ...remote.flatMap(r => Object.keys(r[store] || {}))]);
        for (const id of ids) {
          const cur = map.get(id); if (cur?.sgg === 'demo') continue;
          let v = cur; remote.forEach(r => { const x = r[store]?.[id] && clean(id, r[store][id]); if (x) v = this.pick(v, x); });
          if (!v) continue;
          if (id === edit && v !== cur) { late = true; continue; } // 지금 입력 중인 노트는 다음 차례에 합친다
          if ((dead[tag + id] || 0) >= (v.at || 0)) { if (cur) { map.delete(id); gone.push(...(cur.photos || [])); jobs.push(this.del0.call(DB, store, id)); } continue; }
          if (v === cur) continue;
          if (cur) { Object.keys(cur).forEach(k => delete cur[k]); Object.assign(cur, v); v = cur; } else map.set(id, v); // 열려 있는 화면이 같은 객체를 보므로 바꿔 끼우지 않는다
          jobs.push(this.put0.call(DB, store, id, structuredClone(v)));
        }
      }
      setJ('dead', dead);
      for (const k of ['checks', 'course']) { const best = remote.filter(r => Array.isArray(r[k]?.v) && r[k].at > +LS.get(k + 'At')).sort((a, b) => b[k].at - a[k].at)[0]; if (best) { LS.set(k, JSON.stringify(best[k].v.map(String))); LS.set(k + 'At', best[k].at); jobs.push(0); } }
      // 관심단지는 단지마다 나중에 누른 쪽을, 주간 비교 기준은 더 새로 시작한 주를 쓴다
      const fv = favs(), f0 = JSON.stringify(fv); remote.forEach(r => Object.entries(cleanFavs(r.favs)).forEach(([id, v]) => { if (v.at > (fv[id]?.at || 0)) fv[id] = v; })); if (JSON.stringify(fv) !== f0) { LS.set('favs', JSON.stringify(fv)); jobs.push(0); }
      const mv = Mid.notes(), m0 = JSON.stringify(mv); remote.forEach(r => Object.entries(cleanMids(r.mids)).forEach(([id, v]) => { const a0 = mv[id]?.at || 0; if (v.at > a0 || (v.at === a0 && v.t && !mv[id]?.t)) mv[id] = v; })); if (JSON.stringify(mv) !== m0) { LS.set('mids', JSON.stringify(mv)); jobs.push(0); }
      let wk = week(); const w0 = JSON.stringify(wk); remote.forEach(r => { const w = okWeek(r.wk); if (!w) return; if (!wk || w.at > wk.at) wk = w; else if (w.at === wk.at) wk = { ...wk, keys: { ...w.keys, ...wk.keys } }; }); if (wk && JSON.stringify(wk) !== w0) { LS.set('wk', JSON.stringify(wk)); jobs.push(0); }
      let gotKey = false; remote.forEach(r => { if (r.own || LS.get('shareKeys') !== '1') return; ['data', 'kakao'].forEach(k => { if (r.keys?.[k] && typeof r.keys[k] === 'string' && !LS.get(k)) { LS.set(k, r.keys[k]); gotKey = true; } }); });
      const live = new Set([...S.notes.values(), ...S.pins.values()].flatMap(x => x.photos || []));
      gone.filter(i => !live.has(i)).forEach(i => jobs.push(this.del0.call(DB, 'photos', i)));
      const snap = { app: 'imjang', v: 1, notes: {}, pins: {}, dead, checks: { at: +LS.get('checksAt') || 0, v: LSJ('checks', null) }, course: { at: +LS.get('courseAt') || 0, v: LSJ('course', []) }, favs: fv, mids: mv, ...(wk && { wk }), ...(LS.get('shareKeys') === '1' && { keys: { data: LS.get('data'), kakao: LS.get('kakao') } }) };
      for (const [store, map] of [['notes', S.notes], ['pins', S.pins]]) map.forEach((v, id) => { if (v.sgg === 'demo') return; v.at ||= 1; if (!v.seen?.includes(v.at)) { v.seen = [...(v.seen || []), v.at].slice(-200); jobs.push(this.put0.call(DB, store, id, structuredClone(v))); } snap[store][id] = structuredClone(v); });
      await Promise.all(jobs);

      // 사진은 한 장에 파일 하나. 기록보다 먼저 올려 다른 기기가 빈 사진을 보지 않게 한다
      const cloud = new Map(files.filter(f => f.name.startsWith('photo-')).map(f => [f.name.slice(6), f])), need = [...new Set([...Object.values(snap.notes), ...Object.values(snap.pins)].flatMap(x => x.photos || []))], have = new Set(await DB._run('photos', 'readonly', o => o.getAllKeys())); let got = 0, n = 0;
      await pool(need, 3, async i => {
        if (!have.has(i) && cloud.has(i)) { const d = await (await this.read(cloud.get(i).id)).text(); if (/^data:image\/[\w+.-]+;base64,[A-Za-z0-9+/=]+$/.test(d)) { await this.put0.call(DB, 'photos', i, d); got++; } }
        else if (have.has(i) && !cloud.has(i)) { const d = await DB.get('photos', i); if (d) await this.write('photo-' + i, d); }
        if (need.length > 5 && ++n % 5 === 0) this.label(`사진 ${n}/${need.length}`);
      });
      const text = JSON.stringify(snap), old = remote.find(r => r.own); if (old) delete old.own;
      if (!old || JSON.stringify(old) !== text) await this.write(`state-${this.dev}.json`, text, mine?.id);
      // 어느 기기의 기록에도 없고 한 달 넘은 사진만 정리한다
      const used = new Set([...need, ...remote.flatMap(r => [...Object.values(r.notes || {}), ...Object.values(r.pins || {})].flatMap(x => x.photos || []))]);
      for (const [i, f] of cloud) if (!used.has(i) && Date.now() - Date.parse(f.createdTime) > 30 * DAY) await this.api('/drive/v3/files/' + f.id, { method: 'DELETE' });

      LS.set('syncAt', Date.now());
      if (jobs.length || got) { render(); renderPins(); Mid.draw(); if (S.side && !$('#side').contains(document.activeElement)) renderSide(); if (S.sel && S.tab === 'note' && !$('#tab').contains(document.activeElement)) renderDetail(); }
      showWeek();
      if (gotKey) { toast('API 키를 받아왔습니다. 다시 엽니다'); setTimeout(() => location.reload(), 1200); } else if (!quiet) toast('컴퓨터와 휴대폰 기록을 맞췄습니다');
    } catch (e) { err = e; this.dirty = true; if (!quiet || e.auth) toast(e.message, 6000); console.warn('sync', e); }
    this.busy = false; this.msg = err ? err.message : ''; this.label();
    if (!err && (this.again || late)) { this.again = false; this.later(late ? 15e3 : 2e3); }
  },
  later(ms = 8e3) { if (!this.on) return; clearTimeout(this.t); this.t = setTimeout(() => this.run(true), ms); },
  touch() { this.dirty = true; this.label(); this.later(); },
  label(t) { const b = $('#syncBtn'); if (!b) return; b.textContent = t || (!this.on ? '☁ 동기화' : !this.token ? '☁ 다시 연결' : this.msg ? '☁ 오류' : this.dirty ? '☁ 저장 대기' : '☁ 맞춤 ✓'); const at = +LS.get('syncAt'); b.title = this.msg || (at ? '마지막 동기화 ' + new Date(at).toLocaleString('ko') : '구글 드라이브로 기기 간 기록 맞추기'); },

  ready() { return this._g ||= M.loadScript('https://accounts.google.com/gsi/client').catch(e => { this._g = null; throw e; }); },
  connect() { // 누른 순간 바로 구글 창을 열어야 브라우저가 막지 않는다
    if (!window.google?.accounts?.oauth2) { this.ready().then(() => toast('준비됐습니다. 한 번 더 눌러 주세요'), () => toast('구글 로그인 기능을 불러오지 못했습니다')); return; }
    google.accounts.oauth2.initTokenClient({ client_id: this.id, scope: this.scope,
      callback: r => { if (r.error || !google.accounts.oauth2.hasGrantedAllScopes(r, this.scope)) return toast('드라이브 권한을 허용해야 동기화할 수 있습니다', 6000); this.token = { v: r.access_token, exp: Date.now() + r.expires_in * 1000 }; LS.set('syncOn', '1'); closeModal(); this.run(); },
      error_callback: e => toast(e.type === 'popup_failed_to_open' ? '팝업이 막혔습니다. 이 사이트의 팝업을 허용해 주세요' : '구글 연결을 취소했습니다', 6000) }).requestAccessToken({ prompt: '' });
  },
  open() {
    const L = (u, t) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`, at = +LS.get('syncAt'); if (this.id) this.ready().catch(() => {});
    const b = modal(`<h2>컴퓨터·휴대폰 기록 맞추기</h2><p>임장노트, 사진, 지도 핀, 관심단지, 중학교 성취 평균, 코스, 체크리스트 항목을 <b>내 구글 드라이브</b>의 숨김 공간에 저장해 두 기기에서 같이 봅니다. 두 기기에서 <b>같은 구글 계정</b>으로 연결하세요. 이 앱은 드라이브의 다른 파일을 볼 수 없습니다.</p>
    ${GOOGLE_CLIENT_ID ? '' : `<div class="note"><label for="gcid">구글 클라이언트 ID</label><input id="gcid" class="wide" autocomplete="off" spellcheck="false" placeholder="숫자-영문.apps.googleusercontent.com" value="${esc(LS.get('gcid'))}"><p class="mute">${L('https://console.cloud.google.com/auth/clients', '구글 클라우드')}에서 [웹 애플리케이션] 클라이언트를 만들고, 승인된 자바스크립트 원본에 <b>${esc(location.origin)}</b> 을 넣으세요.</p></div>`}
    <p><label><input type="checkbox" id="shareKeys" ${LS.get('shareKeys') === '1' ? 'checked' : ''}> API 키도 내 드라이브로 함께 맞추기 <span class="mute">(휴대폰에 키를 다시 넣지 않아도 됩니다. 두 기기 모두 켜세요)</span></label></p>
    ${at ? `<p class="mute">마지막 동기화 ${new Date(at).toLocaleString('ko')}${this.msg ? '<br>' + esc(this.msg) : ''}</p>` : ''}
    <div class="row"><button class="pri" data-ok>${this.token ? '지금 맞추기' : '구글 계정 연결'}</button>${this.on ? '<button data-off>이 기기 연결 끊기</button>' : ''}<button data-close>닫기</button></div>`);
    $('#gcid')?.addEventListener('input', e => { LS.set('gcid', e.target.value.trim()); if (/\.apps\.googleusercontent\.com$/.test(this.id)) this.ready().catch(() => {}); });
    $('#shareKeys').onchange = e => { LS.set('shareKeys', e.target.checked ? '1' : ''); if (this.token) this.touch(); };
    $('[data-ok]', b).onclick = () => { if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(this.id)) return toast('클라이언트 ID를 확인하세요. .apps.googleusercontent.com 으로 끝나야 합니다', 6000); if (this.token) { closeModal(); this.run(); } else this.connect(); };
    $('[data-off]', b)?.addEventListener('click', () => { LS.set('syncOn', ''); this.token = null; clearTimeout(this.t); closeModal(); this.label(); toast('이 기기의 연결을 끊었습니다. 기록은 기기와 드라이브에 그대로 있습니다', 5000); });
  },
  start() {
    const b = $('#syncBtn'); this.label(); if (this.on && this.id) this.ready().catch(() => {});
    b.onclick = () => this.on && !this.token && this.id ? this.connect() : this.open();
    if (this.on && this.token) this.run(true);
    setInterval(() => { this.label(this.busy ? b.textContent : ''); if (this.on && !document.hidden) this.run(true); }, 12e4);
    document.addEventListener('visibilitychange', () => { if (!this.on) return; if (!document.hidden) this.run(true); else if (this.dirty) this.run(true); });
  }
};
const okIds = a => Array.isArray(a) ? a.filter(x => /^[\w-]{8,64}$/.test(x)) : [];
const nums = a => Array.isArray(a) ? a.filter(Number.isFinite) : [];
const textMap = o => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).map(([k, v]) => [k, String(v)]));
// 파일에서 들어온 노트·핀은 형식을 맞춰 받는다
function cleanNote(id, v) {
  if (!v || typeof v !== 'object') return null;
  const n = { ...blank({ id }), ...v, id, star: Math.min(5, Math.max(0, Math.round(+v.star) || 0)), at: +v.at || 0, seen: nums(v.seen), photos: okIds(v.photos), caps: textMap(v.caps) };
  ['visits', 'items'].forEach(f => { n[f] = (Array.isArray(n[f]) ? n[f] : []).filter(x => x && typeof x === 'object').map(textMap); });
  ['name', 'sgg', 'umd', 'stage', 'date', 'memo', 'pros', 'cons'].forEach(f => { n[f] = String(n[f] ?? ''); });
  n.score = Object.fromEntries(Object.entries(n.score || {}).map(([a, b]) => [a, Math.min(5, Math.max(0, Math.round(+b) || 0))])); return n;
}
const cleanPin = (id, v) => v && Number.isFinite(v.lat) && Number.isFinite(v.lng) ? { ...v, text: String(v.text ?? ''), date: String(v.date ?? ''), photos: okIds(v.photos), at: +v.at || 0, seen: nums(v.seen) } : null;

const cleanFavs = o => Object.fromEntries(Object.entries(o && typeof o === 'object' && !Array.isArray(o) ? o : {}).filter(([, v]) => v && typeof v === 'object').map(([id, v]) => [id, { name: String(v.name ?? ''), sgg: String(v.sgg ?? ''), umd: String(v.umd ?? ''), on: v.on ? 1 : 0, at: +v.at || 0 }]));

// 기록을 저장하거나 지울 때마다 동기화에 알린다
DB.put = function (s, k, v) { if (s === 'pins') v.at = Date.now(); if (s === 'notes' || s === 'pins') Sync.touch(); return Sync.put0.call(this, s, k, v); };
DB.del = function (s, k) { if (s === 'notes' || s === 'pins') { const d = LSJ('dead', {}); d[s[0] + ':' + k] = Date.now(); setJ('dead', d); Sync.touch(); } return Sync.del0.call(this, s, k); };
