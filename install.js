// 바탕화면 설치와 휴대폰 보조
const isPhone = () => Math.min(screen.width, innerWidth) <= 700;
let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; });
if ('serviceWorker' in navigator && isSecureContext) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
async function installApp() {
  if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) return toast('이미 앱으로 실행 중입니다');
  if (installEvt) { const e = installEvt; installEvt = null; e.prompt(); return; }
  const ios = /iPhone|iPad/.test(navigator.userAgent);
  modal(`<h2>바탕화면에 설치</h2>${ios ? '<ol><li>사파리에서 이 주소를 엽니다.</li><li>[공유] 버튼을 누릅니다.</li><li>[홈 화면에 추가]를 누릅니다.</li></ol><p>아이폰은 설치한 앱과 사파리의 저장공간이 따로입니다. <b>키 입력과 기록 복원은 설치한 앱 안에서</b> 하세요.</p>' : '<ol><li>크롬 오른쪽 위 [⋮] 메뉴를 누릅니다.</li><li>[홈 화면에 추가] 또는 [앱 설치]를 누릅니다.</li></ol><p class="mute">카카오톡 안에서 연 화면에서는 설치되지 않습니다. 크롬으로 여세요.</p>'}<button data-close>닫기</button>`);
}
