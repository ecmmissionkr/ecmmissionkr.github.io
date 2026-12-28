// 임원 로그인: 5분 동안 조작이 없으면 로그아웃한다. 임원 페이지와 소식·기도 페이지가 함께 쓴다.
// 마지막 조작 시각을 저장해 두므로, 창을 닫았다가 5분 뒤에 다시 열어도 로그아웃된다.
const IDLE = 5 * 60 * 1000, WARN = 30 * 1000, SEEN = "ecm-officer-seen";
const idleFor = () => Date.now() - (Number(localStorage.getItem(SEEN)) || 0);
export const expired = () => idleFor() >= IDLE;
export const touch = () => localStorage.setItem(SEEN, Date.now());

// signedIn: 지금 로그인되어 있는지 알려 주는 함수
export function watchIdle(signedIn, logout) {
  const toast = document.getElementById("toast");
  let warned = false, leaving = false;
  const check = () => {
    if (!signedIn()) {
      if (warned) toast.classList.toggle("show", warned = false);
      leaving = false;
      return false;
    }
    const idle = idleFor();
    if (idle >= IDLE) {
      if (!leaving) { leaving = true; logout(); }
      return true;
    }
    const near = idle >= IDLE - WARN;
    if (near) toast.textContent = "곧 자동으로 로그아웃됩니다. 계속 보시려면 화면을 눌러 주세요.";
    if (near !== warned) toast.classList.toggle("show", warned = near);
    return false;
  };
  // 이미 5분이 지났으면 조작으로 되살리지 않는다. (휴대폰이 잠들었다 깨어난 경우)
  const active = () => { if (signedIn() && !check()) { touch(); check(); } };
  for (const type of ["pointerdown", "pointermove", "keydown", "input", "wheel", "touchmove", "scroll"])
    addEventListener(type, active, { passive: true, capture: true });
  for (const type of ["visibilitychange", "pageshow", "focus"]) addEventListener(type, check, true);
  setInterval(check, 1000);
}
