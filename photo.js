// 사진 메모: 📷 → 지도 누르기 → 촬영·무음·파일. 지도 메모 핀(pins)에 사진으로 저장하므로 동기화·백업도 그대로 된다
const Shot = {
  thumbs: new Map(),

  menu(lat, lng, id) {
    const b = modal(`<h2>📷 사진 메모</h2><p class="mute">${id ? '이 핀에 사진을 더합니다.' : '누른 위치에 사진을 남깁니다.'}</p>
      <div class="shot"><button data-s="cam"><i>📷</i>촬영</button><button data-s="mute"><i>🔇</i>무음</button><button data-s="file"><i>🖼️</i>파일</button><button data-close><i>✕</i>취소</button></div>
      <input type="file" id="shotFile" accept="image/*" multiple hidden>`);
    const take = e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) { closeModal(); this.save(f, lat, lng, id); } };
    $('#shotFile').onchange = take;
    // 기본 카메라 앱은 사진첩 저장 여부를 정할 수 없으므로, 촬영과 무음 모두 이 화면의 카메라로 찍어 앱에만 남긴다
    $('[data-s=cam]', b).onclick = () => { closeModal(); this.camera(lat, lng, id, true); };
    $('[data-s=mute]', b).onclick = () => { closeModal(); this.camera(lat, lng, id); };
    $('[data-s=file]', b).onclick = () => $('#shotFile').click();
  },

  // 찰칵 소리: 짧은 잡음 두 번
  click() {
    try {
      const a = this.ac ||= new (window.AudioContext || window.webkitAudioContext)(); a.resume();
      [0, .09].forEach(d => { const n = a.sampleRate * .035, b = a.createBuffer(1, n, a.sampleRate), x = b.getChannelData(0), s = a.createBufferSource(), g = a.createGain(); for (let i = 0; i < n; i++) x[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3; g.gain.value = .6; s.buffer = b; s.connect(g).connect(a.destination); s.start(a.currentTime + d); });
    } catch (e) { /* 소리를 못 내도 촬영은 한다 */ }
  },
  // 영상 화면을 한 장 저장한다. loud일 때만 찰칵 소리를 낸다
  async camera(lat, lng, id, loud) {
    if (!navigator.mediaDevices?.getUserMedia) return toast('이 브라우저에서는 카메라를 쓸 수 없습니다. [파일]을 써 주세요', 6000);
    const box = document.createElement('div'); box.id = 'cam'; let stream = null, shut = false;
    box.innerHTML = '<video playsinline muted autoplay></video><p>카메라를 켜는 중</p><div><button data-x>취소</button><button data-snap disabled aria-label="사진 찍기"></button><span></span></div>'; document.body.append(box);
    const v = $('video', box), hide = () => { if (document.hidden) close(); }, key = e => { if (e.key === 'Escape') close(); };
    const close = () => { if (shut) return; shut = true; stream?.getTracks().forEach(t => t.stop()); v.srcObject = null; box.remove(); document.removeEventListener('visibilitychange', hide); removeEventListener('keydown', key); };
    $('[data-x]', box).onclick = close; addEventListener('keydown', key);
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } } });
      if (shut) return stream.getTracks().forEach(t => t.stop());
      document.addEventListener('visibilitychange', hide); v.srcObject = stream; await v.play();
    } catch (e) {
      if (shut) return; close();
      return toast(e.name === 'NotAllowedError' ? '카메라 권한이 꺼져 있습니다. 권한을 허용한 뒤 다시 눌러 주세요 (아이폰: 설정 → 앱 → Safari → 카메라)' : e.name === 'NotFoundError' ? '이 기기에서 카메라를 찾지 못했습니다. [파일]을 써 주세요' : '카메라를 켜지 못했습니다. 다른 앱이 카메라를 쓰고 있는지 확인해 주세요', 8000);
    }
    $('p', box).textContent = loud ? '가운데 버튼을 누르면 찍힙니다' : '가운데 버튼을 누르면 소리 없이 찍힙니다'; const s = $('[data-snap]', box); s.disabled = false;
    s.onclick = async () => {
      if (!v.videoWidth) return; s.disabled = true; if (loud) this.click(); const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d').drawImage(v, 0, 0);
      const f = await new Promise(r => c.toBlob(r, 'image/jpeg', .92)); close(); if (f) this.save([f], lat, lng, id); else toast('사진을 저장하지 못했습니다');
    };
  },

  // 먼저 저장하고 메모 창을 연다. 창에서 [취소]를 눌러도 사진은 남는다
  async save(files, lat, lng, id) {
    const ids = []; let bad = 0; toast('사진을 저장하는 중');
    for (const f of files) try { const i = crypto.randomUUID(); await DB.put('photos', i, await shrink(f)); ids.push(i); } catch (e) { bad++; }
    if (!ids.length) return toast('사진을 저장하지 못했습니다. 다른 사진으로 해 보세요', 5000);
    const pid = id || crypto.randomUUID(), p = S.pins.get(pid) || { lat, lng, text: '', photos: [], date: ymd() };
    if (!Number.isFinite(p.lat)) return; p.photos = [...p.photos, ...ids];
    try { await DB.put('pins', pid, p); } catch (e) { p.photos = p.photos.filter(i => !ids.includes(i)); return toast('저장공간이 부족해 사진을 남기지 못했습니다', 6000); }
    S.pins.set(pid, p); $('#fPins').checked = true; renderPins();
    toast(bad ? `사진 ${ids.length}장을 저장했고 ${bad}장은 읽지 못했습니다` : `사진 ${ids.length}장을 지도에 남겼습니다`); editPin(pid);
  },

  // 지도 핀에 작은 사진을 보여준다
  async face(el, p) {
    const i = p.photos.at(-1); let t = this.thumbs.get(i);
    if (!t) try {
      const src = await DB.get('photos', i); if (!/^data:image\//.test(src || '')) return; const im = new Image(); im.src = src; await im.decode();
      const c = document.createElement('canvas'), m = Math.min(im.width, im.height); c.width = c.height = 88; c.getContext('2d').drawImage(im, (im.width - m) / 2, (im.height - m) / 2, m, m, 0, 0, 88, 88); this.thumbs.set(i, t = c.toDataURL('image/jpeg', .8));
    } catch (e) { return; }
    const g = new Image(); g.src = t; g.alt = ''; $('i', el).replaceWith(g);
  }
};
