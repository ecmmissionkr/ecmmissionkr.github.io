// 소식·기도 페이지의 쓰기 버튼. 글을 쓸 수 있는 계정으로 로그인했을 때만 보인다.
// 로그인은 임원 페이지(officers.html)에서 하고, 로그인 도구는 최근에 로그인한 적이 있을 때만 불러온다.
import { firebaseConfig } from "./firebase-config.js?v=19";
import { postSection } from "./post-editor.js?v=3";
import { expired, touch, watchIdle } from "./idle.js?v=1";

const SDK = "https://www.gstatic.com/firebasejs/13.5.1/";
const $ = id => document.getElementById(id);
const say = text => { $("status").textContent = text; };
const setManage = manage => dispatchEvent(new CustomEvent("board-manage", { detail: manage }));
const changed = () => dispatchEvent(new Event("posts-changed"));

let current = null;   // 로그인한 사용자
let turn = 0;         // 늦게 도착한 이전 계정의 화면을 버리기 위해

async function start() {
  const [{ initializeApp }, A, F] = await Promise.all(
    ["firebase-app.js", "firebase-auth.js", "firebase-firestore.js"].map(f => import(SDK + f)));
  const app = initializeApp(firebaseConfig), auth = A.getAuth(app), db = F.getFirestore(app);
  auth.languageCode = "ko";
  const provider = new A.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });

  const show = async user => {
    const mine = ++turn;
    current = user;
    $("editor").replaceChildren();
    setManage(null);
    $("openWrite").hidden = true;
    $("login").hidden = !!user;
    $("logout").hidden = !user;
    if (!user) return say("글쓰기는 이사와 감사만 할 수 있습니다. 등록된 구글 계정으로 로그인해 주세요.");
    say("글쓰기를 준비하는 중입니다.");
    try {
      const made = await postSection(F, db, user, changed);
      if (mine !== turn) return;
      if (made) $("editor").append(made.box);
      $("openWrite").hidden = !made;
      if (made?.manage) setManage(made.manage);
      say(made ? user.email + " 계정으로 로그인했습니다." + (made.manage ? " 아래 글 목록에서 글을 고르거나 고칠 수 있습니다." : "") : user.email + " 계정은 글을 쓸 수 있는 명단에 없습니다. 다른 구글 계정으로 로그인하거나 서기에게 알려 주세요.");
    } catch (e) { if (mine === turn) say("글쓰기를 불러오지 못했습니다. 새로고침한 뒤 다시 해 주세요. (" + (e.code || e.message) + ")"); }
  };

  let fresh = false, timedOut = false;   // fresh: 방금 로그인 버튼을 눌렀는지
  $("login").onclick = () => { fresh = true; A.signInWithPopup(auth, provider).catch(e => {
    fresh = false;
    if (!/popup-closed|cancelled-popup/.test(e.code)) say("로그인하지 못했습니다. (" + e.code + ")");
  }); };
  $("logout").onclick = () => { openPanel(false); return A.signOut(auth); };
  const expire = () => { timedOut = true; show(null); return A.signOut(auth); };
  A.onAuthStateChanged(auth, user => {
    if (user && !fresh && expired()) return expire();
    if (user) { touch(); fresh = timedOut = false; }
    show(user);
    if (!user && timedOut) say("5분 동안 사용하지 않아 자동으로 로그아웃했습니다. 쓰던 글은 다시 로그인하면 이어서 쓸 수 있습니다.");
  });
  watchIdle(() => !!current, expire);
}

function openPanel(open) {
  $("writePanel").hidden = !open;
  $("openWrite").textContent = open ? "닫기" : "쓰기";
  $("openWrite").setAttribute("aria-expanded", open);
}
$("openWrite").onclick = () => openPanel($("writePanel").hidden);
function begin() {
  $("kakao").hidden = !/KAKAOTALK/i.test(navigator.userAgent);
  say("불러오는 중입니다.");
  start().catch(e => say("로그인 화면을 시작하지 못했습니다. (" + e.message + ")"));
}
if (!expired()) begin();   // 로그인한 채로 페이지를 옮기거나 새로고침해도 관리 화면이 이어지게
