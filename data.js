// 저장소(IndexedDB)와 공공데이터포털 API
const DB = {
  open() {
    return this._p ||= new Promise((ok, no) => {
      const r = indexedDB.open('imjang', 1);
      r.onupgradeneeded = () => ['cache', 'notes', 'pins', 'photos'].forEach(s => r.result.createObjectStore(s));
      r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
    });
  },
  async _run(store, mode, fn) {
    const db = await this.open();
    return new Promise((ok, no) => {
      const t = db.transaction(store, mode), q = fn(t.objectStore(store));
      t.oncomplete = () => ok(q && q.result); t.onerror = t.onabort = () => no(t.error);
    });
  },
  get(s, k) { return this._run(s, 'readonly', o => o.get(k)); },
  put(s, k, v) { return this._run(s, 'readwrite', o => o.put(v, k)); },
  del(s, k) { return this._run(s, 'readwrite', o => o.delete(k)); },
  clear(s) { return this._run(s, 'readwrite', o => o.clear()); },
  async all(s) {
    const [k, v] = await Promise.all([this._run(s, 'readonly', o => o.getAllKeys()), this._run(s, 'readonly', o => o.getAll())]);
    return k.map((x, i) => [x, v[i]]);
  }
};

const HOUR = 36e5, DAY = 24 * HOUR;

async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const x = items[i++]; await fn(x); } }));
}

const norm = s => String(s || '').toLowerCase().replace(/\(.*?\)|\[.*?\]/g, '').replace(/아파트|[\s·,.\-_]/g, '');

const API = {
  root: 'https://apis.data.go.kr/1613000/',
  key: '',

  // 유효기간이 지난 캐시는 새로 받고, 받기에 실패하면 지난 캐시라도 쓴다
  async cached(k, ttl, fn) {
    const c = await DB.get('cache', k);
    if (c && Date.now() - c.at < (c.v === null ? Math.min(ttl, 7 * DAY) : ttl)) return c.v;
    try { const v = await fn(); await DB.put('cache', k, { at: Date.now(), v }); return v; }
    catch (e) { if (c) return c.v; throw e; }
  },

  // API별로 요청 간격을 둔다 (K-apt 기본정보는 몰아서 요청하면 거절하므로 더 천천히)
  next: {},
  async gate(svc) {
    const at = Math.max(Date.now(), this.next[svc] || 0); this.next[svc] = at + (svc.startsWith('AptBasis') ? 300 : 100);
    if (at > Date.now()) await new Promise(z => setTimeout(z, at - Date.now()));
  },

  async call(path, params) {
    const key = /%[0-9a-f]{2}/i.test(this.key) ? this.key : encodeURIComponent(this.key);
    let r, text; const svc = path.split('/')[0];
    for (let n = 0; ; n++) {
      await this.gate(svc);
      try { r = await fetch(this.root + path + '?serviceKey=' + key + '&' + new URLSearchParams(params)); text = await r.text(); }
      catch (e) { if (n >= 2) throw new Error('공공데이터 서버에 연결하지 못했습니다'); r = null; }
      // 초당 요청 제한은 쉬었다가 다시 시도하면 풀린다 (하루 한도와 다름)
      const busy = r && /PER_SECOND|초당/.test(text);
      if (r && !(busy && n < 7) && !(r.status >= 500 && n < 2)) break;
      const wait = busy ? 500 * (n + 1) : 700 * (n + 1);
      if (busy) this.next[svc] = Math.max(this.next[svc], Date.now() + wait); // 다른 요청도 함께 쉰다
      await new Promise(z => setTimeout(z, wait + Math.random() * 300));
    }
    const bad = m => { throw new Error(this.explain(m, r.status)); };
    if (text.trim().startsWith('{')) {
      const j = JSON.parse(text), res = j.response;
      if (!r.ok || !res) bad(text);
      if (!/^0+$/.test(res.header?.resultCode ?? '')) bad(res.header?.resultMsg || text);
      const b = res.body || {};
      const it = b.items?.item ?? b.items ?? b.item ?? [];
      return { items: Array.isArray(it) ? it : [it], total: +b.totalCount || 0 };
    }
    const x = new DOMParser().parseFromString(text, 'text/xml');
    const code = x.querySelector('resultCode')?.textContent.trim();
    if (!r.ok || !code || !/^0+$/.test(code)) bad(x.querySelector('returnAuthMsg,errMsg,resultMsg')?.textContent || text);
    return {
      total: +(x.querySelector('totalCount')?.textContent || 0),
      items: [...x.querySelectorAll('item')].map(i => Object.fromEntries([...i.children].map(c => [c.tagName, c.textContent.trim()])))
    };
  },
  explain(m, status) {
    if (/NOT_REGISTERED|등록되지/.test(m)) return '공공데이터 인증키가 등록되지 않았습니다. 키를 확인하거나, 발급 직후라면 잠시 뒤 다시 시도하세요';
    if (/ACCESS.?DENIED|접근|활용/i.test(m)) return '이 API의 활용신청이 되어 있지 않습니다';
    if (/HTTP_ERROR|HTTP 에러/.test(m)) return '공공데이터 제공 기관의 서버가 지금 응답하지 않습니다';
    if (/PER_SECOND|초당/.test(m)) return '공공데이터 서버가 붐빕니다. 잠시 뒤 다시 시도하세요';
    if (/LIMITED|초과/.test(m) || status === 429) return '공공데이터 하루 호출 한도를 넘었습니다';
    return '공공데이터 오류(' + status + '): ' + String(m).replace(/<[^>]+>/g, ' ').trim().slice(0, 80);
  },
  async pages(path, params, size = 1000) {
    const a = await this.call(path, { ...params, pageNo: 1, numOfRows: size });
    const items = a.items;
    // 서버가 한 쪽 건수를 줄여 줄 수 있으므로 실제 받은 수로 쪽수를 센다
    const got = items.length;
    if (got && a.total > got) {
      const rest = Array.from({ length: Math.ceil(a.total / got) - 1 }, (_, i) => i + 2), buf = {};
      await pool(rest, 4, async p => { buf[p] = (await this.call(path, { ...params, pageNo: p, numOfRows: size })).items; });
      rest.forEach(p => items.push(...buf[p]));
    }
    return items;
  },

  month(kind, sgg, ym, age, force) {
    // force: true면 무조건 새로, 숫자면 그 시간(ms)이 지났을 때만 새로
    const ttl = age >= 3 ? 30 * DAY : force === true ? 0 : force || 12 * HOUR;
    return this.cached(`${kind}:${sgg}:${ym}`, ttl, async () => {
      const path = kind === 'sale' ? 'RTMSDataSvcAptTradeDev/getRTMSDataSvcAptTradeDev' : 'RTMSDataSvcAptRent/getRTMSDataSvcAptRent';
      const num = s => +String(s || '').replace(/,/g, '') || 0;
      return (await this.pages(path, { LAWD_CD: sgg, DEAL_YMD: ym })).map(i => ({
        n: i.aptNm, d: i.umdNm, j: i.jibun || '', y: +i.buildYear || 0, a: +i.excluUseAr || 0, f: i.floor,
        t: `${i.dealYear}-${String(i.dealMonth).padStart(2, '0')}-${String(i.dealDay).padStart(2, '0')}`,
        p: num(kind === 'sale' ? i.dealAmount : i.deposit),
        ...(kind === 'sale' ? { c: i.cdealType === 'O' ? 1 : 0, g: i.dealingGbn || '' } : { m: num(i.monthlyRent), g: i.contractType || '' })
      }));
    });
  },
  kaptList(sgg) {
    return this.cached('klist:' + sgg, 30 * DAY, async () => (await this.pages('AptListService4/getSigunguAptList4', { sigunguCode: sgg })).map(this.slim));
  },
  kaptAll() {
    return this.cached('kall', 30 * DAY, async () => (await this.pages('AptListService4/getTotalAptList4', {})).map(this.slim));
  },
  slim: i => ({ c: i.kaptCode, n: i.kaptName, s: String(i.bjdCode || '').slice(0, 5), a: [i.as1, i.as2, i.as3, i.as4].filter(Boolean) }),
  basis(code) { return this.cached('kb:' + code, 90 * DAY, async () => (await this.call('AptBasisInfoServiceV6/getAphusBassInfoV6', { kaptCode: code })).items[0] || {}); },
  detail(code) { return this.cached('kd:' + code, 90 * DAY, async () => (await this.call('AptBasisInfoServiceV6/getAphusDtlInfoV6', { kaptCode: code })).items[0] || {}); },
  geo(addr) { return this.cached('geo:' + addr, 365 * DAY, () => M.geocode(addr)); }
};

function months(n) {
  const d = new Date(), out = [];
  for (let i = 0; i < n; i++) { const x = new Date(d.getFullYear(), d.getMonth() - i, 1); out.push(x.getFullYear() + String(x.getMonth() + 1).padStart(2, '0')); }
  return out;
}

// 거래를 단지별로 묶는다
function group(sgg, sales, rents) {
  const map = new Map();
  const add = (r, k) => {
    const id = [sgg, r.d, r.j, norm(r.n)].join('|');
    let c = map.get(id);
    if (!c) map.set(id, c = { id, sgg, name: r.n, umd: r.d, jibun: r.j, year: r.y, sales: [], rents: [] });
    c[k].push(r);
  };
  sales.forEach(r => add(r, 'sales')); rents.forEach(r => add(r, 'rents'));
  const late = (a, b) => b.t.localeCompare(a.t);
  const list = [...map.values()];
  list.forEach(c => { c.sales.sort(late); c.rents.sort(late); });
  return list;
}

// 키가 없을 때 화면을 둘러보는 가상 데이터 (실제 단지 아님)
function demo(n) {
  let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647;
  const sales = [], rents = [], pos = {}, ms = months(n).reverse();
  for (let i = 1; i <= 26; i++) {
    const nm = `예시마을${i}단지`, y = [2024, 2019, 2014, 2005, 1998, 1988][i % 6] + (i % 3), base = 60000 + rnd() * 120000;
    const r0 = { n: nm, d: '예시동', j: String(100 + i), y };
    pos[nm] = { lat: 37.5535 + (rnd() - .5) * .035, lng: 126.955 + (rnd() - .5) * .055, units: 150 + Math.floor(rnd() * 2400) };
    ms.forEach((ym, k) => [59.9, 84.9, 114.7].forEach((a, ai) => {
      const v = base * (a / 84.9) ** .85 * (1 + .12 * k / ms.length + .04 * Math.sin(k / 3 + i));
      const row = p => ({ ...r0, a, f: String(1 + Math.floor(rnd() * 24)), t: `${ym.slice(0, 4)}-${ym.slice(4)}-${String(1 + Math.floor(rnd() * 27)).padStart(2, '0')}`, p: Math.round(p / 500) * 500 });
      if (rnd() < [.5, .65, .2][ai]) sales.push({ ...row(v * (.96 + rnd() * .08)), c: rnd() < .03 ? 1 : 0, g: '중개거래' });
      if (rnd() < .6) rents.push({ ...row(v * (.5 + (i % 5) * .05)), m: 0, g: '신규' });
      if (rnd() < .3) rents.push({ ...row(v * .2), m: 60 + Math.floor(rnd() * 12) * 10, g: '갱신' });
    }));
  }
  const today = new Date().toLocaleDateString('sv');
  const past = r => r.t <= today;
  const list = group('demo', sales.filter(past), rents.filter(past));
  list.forEach(c => Object.assign(c, pos[c.name]));
  return list;
}
