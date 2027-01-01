// 지도 어댑터: 카카오맵(키 있음) / OpenStreetMap(키 없음)을 같은 함수로 다룬다.
const M = {
  kind: null, map: null, _idle: [], _click: [], _ov: {}, _poly: null,

  loadScript(src, attrs = {}) {
    return new Promise((ok, no) => {
      const s = document.createElement('script');
      Object.assign(s, attrs); s.src = src; s.onload = ok; s.onerror = () => no(new Error('스크립트를 불러오지 못했습니다'));
      document.head.append(s);
    });
  },

  async init(el, lat, lng, zoom, kakaoKey) {
    if (kakaoKey) {
      try {
        if (!window.kakao?.maps) await this.loadScript('https://dapi.kakao.com/v2/maps/sdk.js?autoload=false&libraries=services&appkey=' + encodeURIComponent(kakaoKey));
        await new Promise(r => kakao.maps.load(r));
        this.kind = 'kakao';
      } catch (e) { this.error = '카카오맵을 불러오지 못했습니다. JavaScript 키, 카카오맵 사용 설정(ON), 도메인 등록(' + location.origin + ')을 확인하세요.'; }
    }
    if (this.kind === 'kakao') {
      const map = this.map = new kakao.maps.Map(el, { center: new kakao.maps.LatLng(lat, lng), level: this._lv(zoom) });
      kakao.maps.event.addListener(map, 'idle', () => this._idle.forEach(f => f()));
      kakao.maps.event.addListener(map, 'click', e => this._click.forEach(f => f(e.latLng.getLat(), e.latLng.getLng())));
      this.geo = new kakao.maps.services.Geocoder();
      this.ps = new kakao.maps.services.Places();
    } else {
      const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
      css.integrity = 'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY='; css.crossOrigin = '';
      document.head.append(css);
      await this.loadScript('https://unpkg.com/leaflet@1.9.4/dist/leaflet.js', { integrity: 'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=', crossOrigin: '' });
      this.kind = 'osm';
      const map = this.map = L.map(el, { zoomControl: false }).setView([lat, lng], zoom);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap contributors' }).addTo(map);
      L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(map);
      map.on('moveend', () => this._idle.forEach(f => f()));
      map.on('click', e => this._click.forEach(f => f(e.latlng.lat, e.latlng.lng)));
    }
  },

  _lv: z => Math.min(14, Math.max(1, 19 - z)),
  onIdle(f) { this._idle.push(f); },
  onClick(f) { this._click.push(f); },
  zoom() { return this.kind === 'kakao' ? 19 - this.map.getLevel() : this.map.getZoom(); },
  setZoom(z) { this.kind === 'kakao' ? this.map.setLevel(this._lv(z)) : this.map.setZoom(z); },
  go(lat, lng, z) {
    if (this.kind === 'kakao') { if (z) this.map.setLevel(this._lv(z)); this.map.setCenter(new kakao.maps.LatLng(lat, lng)); }
    else this.map.setView([lat, lng], z || this.map.getZoom(), { animate: false });
  },
  pan(dx, dy) { this.map.panBy(this.kind === 'kakao' ? dx : [dx, dy], dy); },
  resize() { this.kind === 'kakao' ? this.map.relayout() : this.map.invalidateSize(); },
  bounds() {
    const b = this.map.getBounds(), s = b.getSouthWest(), n = b.getNorthEast();
    return this.kind === 'kakao' ? { s: s.getLat(), w: s.getLng(), n: n.getLat(), e: n.getLng() } : { s: s.lat, w: s.lng, n: n.lat, e: n.lng };
  },

  px(lat, lng) {
    const p = this.kind === 'kakao' ? this.map.getProjection().containerPointFromCoords(new kakao.maps.LatLng(lat, lng)) : this.map.latLngToContainerPoint([lat, lng]);
    return [p.x, p.y];
  },
  // 지금 화면을 꼭 맞게 덮는 그림을 지도에 붙인다 (마우스는 통과)
  cover(el, W, H) {
    let o;
    if (this.kind === 'kakao') { const p = this.map.getProjection().coordsFromContainerPoint(new kakao.maps.Point(W / 2, H)); o = this.overlay(p.getLat(), p.getLng(), el, 0, false); }
    else { const p = this.map.containerPointToLatLng([W / 2, H]); o = this.overlay(p.lat, p.lng, el, 0); }
    // 그림을 감싼 칸만 통과시킨다. 그 위 칸은 이름표도 함께 담고 있어 건드리면 이름표 클릭이 막힌다
    const pass = () => { const p = el.parentElement; if (p && p.childElementCount === 1) p.style.pointerEvents = 'none'; };
    pass(); setTimeout(pass, 0); return o;
  },

  // DOM 요소를 좌표 위(아래쪽 가운데 기준)에 올린다
  overlay(lat, lng, el, z = 1, clickable = true) {
    if (this.kind === 'kakao') {
      const o = new kakao.maps.CustomOverlay({ position: new kakao.maps.LatLng(lat, lng), content: el, yAnchor: 1, xAnchor: .5, zIndex: z, clickable });
      o.setMap(this.map);
      return { remove: () => o.setMap(null) };
    }
    const wrap = document.createElement('div');
    wrap.style.cssText = 'position:absolute;transform:translate(-50%,-100%);width:max-content';
    wrap.append(el);
    const m = L.marker([lat, lng], { icon: L.divIcon({ html: wrap, className: '', iconSize: [0, 0] }), zIndexOffset: z * 1000, keyboard: false }).addTo(this.map);
    return { remove: () => m.remove() };
  },
  shape(type, pts, color) {
    if (this.kind === 'kakao') {
      const path = pts.map(p => new kakao.maps.LatLng(p[0], p[1]));
      const base = { path, strokeColor: color, strokeWeight: 4, strokeOpacity: .9, fillColor: color, fillOpacity: .18 };
      const o = type === 'area' ? new kakao.maps.Polygon(base) : new kakao.maps.Polyline(base);
      o.setMap(this.map); return { remove: () => o.setMap(null) };
    }
    const o = (type === 'area' ? L.polygon : L.polyline)(pts, { color, weight: 4, fillOpacity: .18, interactive: false }).addTo(this.map);
    return { remove: () => o.remove() };
  },
  // 색칠한 구역. rings = [바깥선, 구멍, 구멍…], 각 선은 [[위도, 경도], …]
  zone(rings, fill, line, alpha, dash) {
    if (this.kind === 'kakao') {
      const ps = rings.map(r => r.map(p => new kakao.maps.LatLng(p[0], p[1])));
      const o = new kakao.maps.Polygon({ path: ps.length > 1 ? ps : ps[0], strokeColor: line, strokeWeight: 3, strokeOpacity: 1, strokeStyle: dash ? 'shortdash' : 'solid', fillColor: fill, fillOpacity: alpha, zIndex: 1 });
      o.setMap(this.map); return { remove: () => o.setMap(null) };
    }
    const o = L.polygon(rings, { color: line, weight: 3, fillColor: fill, fillOpacity: alpha, dashArray: dash ? '7 5' : null, interactive: false }).addTo(this.map);
    return { remove: () => o.remove() };
  },
  circle(lat, lng, r, color) {
    if (this.kind === 'kakao') {
      const o = new kakao.maps.Circle({ center: new kakao.maps.LatLng(lat, lng), radius: r, strokeColor: color, strokeWeight: 2, strokeOpacity: .9, fillColor: color, fillOpacity: .06 });
      o.setMap(this.map); return { remove: () => o.setMap(null) };
    }
    const o = L.circle([lat, lng], { radius: r, color, weight: 2, fillOpacity: .06, interactive: false }).addTo(this.map);
    return { remove: () => o.remove() };
  },

  // 아래는 카카오 키가 있을 때만 동작
  base(b) { this.map.setMapTypeId(kakao.maps.MapTypeId[b === 'sat' ? 'HYBRID' : 'ROADMAP']); },
  layer(name, on) {
    const id = kakao.maps.MapTypeId[{ district: 'USE_DISTRICT', terrain: 'TERRAIN', traffic: 'TRAFFIC', roadview: 'ROADVIEW' }[name]];
    on ? this.map.addOverlayMapTypeId(id) : this.map.removeOverlayMapTypeId(id);
  },
  // 결과 없음은 null, 일시 오류는 예외(좌표 없음으로 캐시되지 않게 구분)
  geocode(addr) {
    return new Promise((ok, no) => this.geo.addressSearch(addr, (r, st) => {
      const S = kakao.maps.services.Status;
      if (st === S.OK) ok({ lat: +r[0].y, lng: +r[0].x });
      else if (st === S.ZERO_RESULT) ok(null);
      else no(new Error('카카오 주소 검색 오류'));
    }));
  },
  places(q, inView = true, pages = 3) {
    return new Promise(ok => {
      const out = [], opt = inView ? { bounds: this.map.getBounds() } : {};
      const cb = (r, st, pg) => {
        if (st !== kakao.maps.services.Status.OK) return ok(out);
        out.push(...r);
        if (pg && pg.hasNextPage && --pages > 0) pg.nextPage(); else ok(out);
      };
      q.cat ? this.ps.categorySearch(q.cat, cb, opt) : this.ps.keywordSearch(q.kw, cb, opt);
    });
  },
  roadview(el, lat, lng) {
    return new Promise(ok => {
      const pos = new kakao.maps.LatLng(lat, lng);
      new kakao.maps.RoadviewClient().getNearestPanoId(pos, 150, id => {
        if (id) new kakao.maps.Roadview(el).setPanoId(id, pos);
        ok(!!id);
      });
    });
  }
};
