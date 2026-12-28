import { firebaseConfig } from "./firebase-config.js?v=19";
import { postSection } from "./post-editor.js?v=1";
import { readText, readSheet } from "./deposit-reader.js?v=1";

// 회원 자료는 이 파일이나 저장소에 두지 않는다. 서버가 로그인 계정을 확인한 뒤에만 보내 준다.
const SERVER = "https://script.google.com/macros/s/AKfycbyMBEVbmSOKhhyS8kUtkrFKmsXOWyYJGCoDruYitQIq1OlklT0ULJNH984fnS5UYOKF/exec";
const SDK = "https://www.gstatic.com/firebasejs/13.5.1/";
const $ = id => document.getElementById(id);
const say = text => { $("status").textContent = text; };
const won = n => n.toLocaleString("ko-KR");
const sum = list => list.reduce((a, b) => a + b, 0);

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;   // 자료를 HTML로 해석하지 않음
  return node;
}

// 줄은 [값, ...] 배열. 숫자는 오른쪽 정렬, 요소는 그대로 넣는다.
function table(headers, rows, { wide = false, totalAt = -1 } = {}) {
  const box = el("div", "officer-scroll"), t = el("table", "officer-table" + (wide ? " officer-wide" : ""));
  const isNum = c => typeof c === "number" || /^\d+%$/.test(c);
  const line = (cells, head, total) => {
    const tr = el("tr", total ? "total" : "");
    cells.forEach((c, i) => {
      const numeric = head ? rows.length > 0 && isNum(rows[0][i]) : isNum(c);
      const cell = el(head || i === 0 ? "th" : "td", numeric ? "num" : "");
      if (head || i === 0) cell.scope = head ? "col" : "row";
      cell.append(c instanceof Node ? c : typeof c === "number" ? won(c) : c);
      tr.append(cell);
    });
    return tr;
  };
  const thead = el("thead"), tbody = el("tbody");
  thead.append(line(headers, true));
  tbody.append(...rows.map((r, i) => line(r, false, i === totalAt)));
  t.append(thead, tbody);
  box.append(t);
  if (wide) { box.tabIndex = 0; box.setAttribute("role", "region"); box.setAttribute("aria-label", "좌우로 밀어서 보는 표"); }
  return box;
}

function phone(text) {
  const digits = text.replace(/\D/g, "");
  if (!digits) return "-";
  const a = el("a", "", digits.length === 11 ? digits.replace(/(\d{3})(\d{4})(\d{4})/, "$1-$2-$3") : text);
  a.href = "tel:" + digits;
  return a;
}

function givingTables(data, y) {
  const nodes = [];
  const total = y.months.map(m => m.regular + m.other);
  const rate = n => data.pledge ? Math.round(n / data.pledge * 100) + "%" : "-";
  const rows = y.months.map((m, i) => [i + 1 + "월", m.regular, m.other, total[i], rate(total[i])])
    .filter((r, i) => total[i] || y.year === data.today.slice(0, 4) && i < Number(data.today.slice(5, 7)));
  rows.push(["합계", sum(y.months.map(m => m.regular)), sum(y.months.map(m => m.other)), sum(total), ""]);
  nodes.push(table(["월", "정기후원", "일시·기타", "합계", "약정 대비"], rows, { totalAt: rows.length - 1 }));
  nodes.push(el("p", "officer-note", "단위는 원입니다. 활동 회원의 월 약정 합계는 " + won(data.pledge) + "원입니다."));
  if (y.people) {
    nodes.push(el("h3", "officer-sub", "회원별 납부액"));
    const paid = y.months.map((_, i) => i).filter(i => y.people.some(p => p.months[i]));   // 납부가 있는 달만
    const people = y.people.map(p => [p.name, p.pledge, sum(p.months), ...paid.map(i => p.months[i])]);
    nodes.push(table(["이름", "월 약정", "연 합계", ...paid.map(i => i + 1 + "월")], people, { wide: true }));
    if (y.guests.length) {
      nodes.push(el("h3", "officer-sub", "활동 회원이 아닌 분의 입금"));
      nodes.push(table(["입금일", "실제 입금자", "구분", "금액"], y.guests.map(g => [g.date, g.name, g.type, g.amount])));
    }
  }
  return nodes;
}

// ── 자료 올리기 (권한이 있는 계정에만 서버가 data.edit를 보낸다) ──

function field(text, node) {
  const l = el("label", "", text);
  l.append(node);
  return l;
}
function input(type, value, max) {
  const n = el("input");
  n.type = type; n.value = value;
  if (max) n.maxLength = max;
  return n;
}
function button(text, cls, work) {
  const b = el("button", "btn " + cls, text);
  b.type = "button";
  b.onclick = work;
  return b;
}
function typeSelect(types, value) {
  const s = el("select");
  types.forEach(t => s.append(el("option", "", t)));
  s.value = value;
  return s;
}
const memberOf = (edit, name) => {
  const n = name.trim();
  return n && (edit.members.find(m => m.key === n) || edit.members.find(m => m.name === n));
};
const digits = text => Number(text.replace(/[^\d]/g, "")) || 0;

const toBase64 = blob => new Promise((ok, no) => {
  const r = new FileReader();
  r.onload = () => ok(r.result.slice(r.result.indexOf(",") + 1));
  r.onerror = () => no(r.error);
  r.readAsDataURL(blob);
});

// 글자 인식에는 2MB 이하가 좋아 사진을 줄인다. 촬영 위치 정보도 함께 없어진다.
async function photoFile(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, 2600 / Math.max(bmp.width, bmp.height));
  const canvas = el("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  const g = canvas.getContext("2d");
  g.fillStyle = "#fff";
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise(ok => canvas.toBlob(ok, "image/jpeg", .85));
  return { name: file.name.replace(/\.\w+$/, "") + ".jpg", mime: "image/jpeg", data: await toBase64(blob) };
}

let excel;   // 엑셀을 고를 때만 불러옴
const loadExcel = () => excel ||= new Promise((ok, no) => {
  const s = el("script");
  s.src = "xlsx-0.20.3.full.min.js";
  s.onload = () => ok(window.XLSX);
  s.onerror = () => { excel = null; no(new Error("엑셀 읽기 도구를 불러오지 못했습니다")); };
  document.head.append(s);
});
async function readExcel(file, today) {
  const X = await loadExcel();
  const book = X.read(await file.arrayBuffer());
  const serial = n => { const d = X.SSF.parse_date_code(n); return [d.y, String(d.m).padStart(2, "0"), String(d.d).padStart(2, "0")].join("-"); };
  for (const name of book.SheetNames) {
    const rows = readSheet(X.utils.sheet_to_json(book.Sheets[name], { header: 1, defval: "" }), today, serial);
    if (rows) return rows;
  }
  throw new Error("거래일과 입금 금액이 있는 표를 찾지 못했습니다");
}

function uploadSection(data) {
  const { edit, today } = data;
  const box = el("section"), info = el("p", "officer-note"), cards = el("div", "officer-cards"), foot = el("div", "officer-actions");
  info.setAttribute("role", "status");
  const drafts = [];
  let original = null, busy = false;   // original: 함께 보관할 파일
  const same = (d, l) => l.date === d.date.value && l.payer === d.payer.value.trim() && l.amount === digits(d.amount.value);

  const save = button("저장", "btn-amber", async () => {
    const chosen = drafts.filter(d => d.use.checked);
    const bad = chosen.find(d => !d.date.value || !d.payer.value.trim() || !digits(d.amount.value));
    if (bad) { info.textContent = "입금일, 통장 입금자명, 금액을 모두 채워 주세요."; bad.card.scrollIntoView({ block: "center" }); return; }
    if (busy) return;
    busy = save.disabled = true;
    info.textContent = "저장하는 중입니다.";
    const result = await ask({ action: "save", file: original, rows: chosen.map(d => ({
      date: d.date.value, payer: d.payer.value, actual: d.actual.value, amount: digits(d.amount.value),
      type: d.type.value, memo: d.memo.value, again: edit.ledger.some(l => same(d, l))
    })) });
    busy = save.disabled = false;
    if (result.error) { info.textContent = ERRORS[result.error] || ERRORS.unsure; return; }
    show(result);
    say(result.saved + "건을 원장에 저장했습니다." + (result.kept === false ? " 다만 원본 파일은 보관하지 못했습니다." : result.kept ? " 원본 파일도 드라이브에 보관했습니다." : ""));
    $("status").scrollIntoView({ block: "center" });
  });

  const refresh = () => {
    for (const d of drafts) {
      const m = memberOf(edit, d.actual.value || d.payer.value);
      const again = edit.ledger.some(l => same(d, l));
      d.state.textContent = (m ? "회원 " + m.name + "님으로 연결됩니다."
        : d.actual.value.trim() ? "비회원 " + d.actual.value.trim() + "님의 입금으로 저장됩니다."
        : "회원명부에 없는 이름입니다. 실제 입금자를 적어 주세요. 비워 두면 '미매칭'으로 남습니다.")
        + (again ? " 같은 날짜, 이름, 금액이 이미 원장에 있습니다." : "");
      d.state.classList.toggle("warn", !m || again);
      d.card.classList.toggle("off", !d.use.checked);
    }
    const n = drafts.filter(d => d.use.checked).length;
    foot.hidden = !drafts.length;
    save.textContent = n + "건 원장에 저장";
    save.disabled = busy || !n;
  };

  const add = (r = {}) => {
    const m = memberOf(edit, r.payer || "");
    const d = {
      card: el("div", "officer-card"), state: el("p", "officer-state"), use: input("checkbox", ""),
      date: input("date", r.date || today), payer: input("text", r.payer || "", 50), actual: input("text", "", 50),
      amount: input("text", r.amount ? won(r.amount) : ""), memo: input("text", "", 200),
      type: typeSelect(edit.types, m && r.amount === m.pledge ? "정기후원" : "미확인")
    };
    d.amount.inputMode = "numeric";
    d.actual.placeholder = "통장 이름과 다르거나 비회원일 때";
    drafts.push(d);
    // 이미 원장에 있는 건은 기본으로 빼 둔다.
    d.use.checked = !edit.ledger.some(l => same(d, l));
    const use = el("label", "officer-use");
    use.append(d.use, " 원장에 넣기");
    const grid = el("div", "officer-grid");
    grid.append(field("입금일", d.date), field("금액(원)", d.amount), field("통장 입금자명", d.payer),
      field("실제 입금자", d.actual), field("수입구분", d.type), field("메모", d.memo));
    d.card.append(use, grid, d.state);
    d.card.oninput = refresh;
    cards.append(d.card);
    return d;
  };
  const fill = (rows, file) => {
    drafts.length = 0;
    cards.replaceChildren();
    original = file;
    rows.slice(0, 200).forEach(add);
    refresh();
    info.textContent = !rows.length ? "입금 건을 찾지 못했습니다. ‘직접 한 건 적기’로 넣어 주세요."
      : "입금 " + rows.length + "건을 읽었습니다. 아직 저장되지 않았습니다. 내용을 확인하고 고친 뒤 저장해 주세요." + (rows.length > 200 ? " 한 번에 200건까지만 보여 드립니다." : "");
  };
  const keys = edit.members.flatMap(m => [m.key, m.name]).filter(Boolean);

  const picker = input("file", "");
  picker.accept = "image/*,.xlsx,.xls,.csv";
  picker.onchange = async () => {
    const file = picker.files[0];
    if (!file || busy) return;
    busy = picker.disabled = true;
    try {
      if (file.size > 10e6 && !file.type.startsWith("image/")) throw new Error("10MB보다 큰 파일입니다");
      if (file.type.startsWith("image/")) {
        info.textContent = "사진의 글자를 읽는 중입니다. 10초쯤 걸릴 수 있습니다.";
        const photo = await photoFile(file);
        const result = await ask({ action: "scan", file: photo });
        if (result.error) throw new Error(ERRORS[result.error] || ERRORS.server);
        fill(readText(result.text, today, keys), photo);
      } else {
        info.textContent = "파일을 읽는 중입니다.";
        fill(await readExcel(file, today), { name: file.name, mime: file.type, data: await toBase64(file) });
      }
    } catch (e) { info.textContent = "파일을 읽지 못했습니다. " + e.message; }
    busy = picker.disabled = false;
    picker.value = "";
    refresh();
  };

  const sms = el("textarea");
  sms.rows = 4;
  sms.placeholder = "은행 입금 문자를 붙여 넣거나 직접 적어 주세요.\n예) 12/24 홍길동 10,000원";
  const read = button("문자 읽기", "btn-outline", () => {
    if (busy) return;
    if (!sms.value.trim()) { info.textContent = "문자 내용을 먼저 넣어 주세요."; return; }
    fill(readText(sms.value, today, keys), null);
  });
  const manual = button("직접 한 건 적기", "btn-outline", () => { if (busy) return; const d = add(); refresh(); d.payer.focus(); });
  const cancel = button("취소", "btn-outline", () => { if (!busy) { fill([], null); info.textContent = ""; } });

  const head = el("div", "officer-head");
  head.append(el("h2", "", "입금 자료 넣기"));
  const ways = el("div", "officer-ways"), row = el("div", "officer-actions");
  row.append(read, manual);
  ways.append(field("사진 또는 엑셀 파일", picker), field("문자", sms), row);
  foot.append(save, cancel);
  box.append(head, ways, info, cards, foot);
  refresh();
  return box;
}

function payerSection(data) {
  const { edit } = data;
  const box = el("section"), head = el("div", "officer-head");
  const rows = edit.ledger.filter(l => l.id === "미매칭" || l.id === "비회원").sort((a, b) => (a.id === "비회원") - (b.id === "비회원") || b.row - a.row);
  const open = rows.filter(l => l.id === "미매칭").length;
  head.append(el("h2", "", "비회원 입금의 실제 입금자"), el("span", "officer-note", open ? "확인할 입금 " + open + "건" : "모두 확인했습니다"));
  box.append(head);
  if (!rows.length) { box.append(el("p", "officer-note", "회원과 연결되지 않은 입금이 없습니다.")); return box; }
  const cards = el("div", "officer-cards");
  for (const l of rows) {
    const card = el("div", "officer-card"), state = el("p", "officer-state"), grid = el("div", "officer-grid");
    const actual = input("text", l.id === "비회원" ? l.actual : "", 50), type = typeSelect(edit.types, l.type), memo = input("text", l.memo, 200);
    actual.placeholder = "예) " + l.payer;
    state.setAttribute("role", "status");
    if (l.id === "미매칭") { state.textContent = "아직 실제 입금자를 적지 않았습니다."; state.classList.add("warn"); }
    const save = button(l.id === "비회원" ? "고쳐서 저장" : "저장", "btn-outline", async () => {
      if (!actual.value.trim()) { state.textContent = "실제 입금자를 적어 주세요."; actual.focus(); return; }
      save.disabled = true;
      state.textContent = "저장하는 중입니다.";
      const result = await ask({ action: "fix", row: l.row, item: { date: l.date, payer: l.payer, amount: l.amount, actual: actual.value, type: type.value, memo: memo.value } });
      save.disabled = false;
      if (result.error) { state.textContent = ERRORS[result.error] || ERRORS.unsure; return; }
      show(result);
      say(l.payer + " " + won(l.amount) + "원의 실제 입금자를 저장했습니다.");
      $("status").scrollIntoView({ block: "center" });
    });
    grid.append(field("실제 입금자", actual), field("수입구분", type), field("메모", memo));
    card.append(el("b", "", l.date + " · " + l.payer + " · " + won(l.amount) + "원"), grid, state, save);
    cards.append(card);
  }
  box.append(cards);
  return box;
}

function show(data) {
  const memberHead = el("div", "officer-head");
  memberHead.append(el("h2", "", "회원현황"), el("span", "officer-note", "활동 회원 " + data.members.length + "명"));
  const members = table(["이름", "연락처", "구분"],
    data.members.map(m => [m.name, phone(m.phone), m.role || m.type]));

  // 회원현황만 볼 수 있는 계정에는 서버가 후원 자료를 보내지 않는다.
  if (!data.years) return $("report").replaceChildren(memberHead, members);

  const givingHead = el("div", "officer-head"), pick = el("select"), giving = el("div");
  pick.setAttribute("aria-label", "연도 선택");
  data.years.forEach((y, i) => { const o = el("option", "", y.year + "년"); o.value = i; pick.append(o); });
  const draw = () => giving.replaceChildren(...givingTables(data, data.years[pick.value]));
  pick.onchange = draw;
  givingHead.append(el("h2", "", "후원현황"), pick);
  draw();
  $("report").replaceChildren(memberHead, members, givingHead, giving,
    ...(data.edit ? [payerSection(data), uploadSection(data)] : []));
}

const ERRORS = {
  login: "로그인을 확인하지 못했습니다. 로그아웃한 뒤 구글로 다시 로그인해 주세요.",
  denied: "이 계정은 볼 수 있는 명단에 없습니다. 다른 구글 계정으로 로그인하거나 서기에게 알려 주세요.",
  server: "처리하지 못했습니다. 잠시 뒤 다시 해 주세요.",
  unsure: "저장되었는지 확인하지 못했습니다. 새로고침해서 원장을 확인한 뒤 다시 해 주세요.",
  input: "입력한 내용을 확인해 주세요. 날짜, 이름, 금액이 모두 있어야 합니다.",
  duplicate: "그 사이 같은 입금이 원장에 들어갔습니다. 새로고침한 뒤 다시 확인해 주세요.",
  changed: "그 사이 시트가 바뀌었습니다. 새로고침한 뒤 다시 해 주세요.",
  full: "원장에 빈 줄이 모자랍니다. 시트의 줄을 늘려야 합니다."
};

let current = null;   // 로그인한 사용자
async function ask(body) {
  const who = current;
  const result = await send(body);
  return who === current ? result : { error: "login" };   // 기다리는 사이 로그아웃됐으면 자료를 버린다
}
async function send(body) {
  try {
    const token = await current.getIdToken();
    // text/plain으로 보내야 브라우저가 사전 요청(OPTIONS)을 하지 않는다. Apps Script는 OPTIONS를 받지 못한다.
    const res = await fetch(SERVER, { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify({ ...body, token }) });
    return await res.json();
  } catch { return { error: body.action === "save" || body.action === "fix" ? "unsure" : "server" }; }
}

let openPosts;      // 로그인한 계정의 글쓰기 화면을 만드는 함수
async function loadPosts(user, mine) {
  try {
    const box = await openPosts(user);
    if (mine === turn) $("posts").replaceChildren(...(box ? [box] : []));
  } catch (e) { if (mine === turn) $("posts").replaceChildren(el("p", "officer-note", "소식·기도제목 쓰기를 불러오지 못했습니다. 새로고침해 주세요. (" + (e.code || e.message) + ")")); }
}

let turn = 0;   // 늦게 도착한 이전 계정의 응답을 버리기 위해
async function load(user) {
  const mine = ++turn;
  current = user;
  $("report").replaceChildren();
  $("posts").replaceChildren();
  $("retry").hidden = true;
  $("login").hidden = !!user;
  $("logout").hidden = !user;
  if (!user) return say("이사와 감사만 볼 수 있습니다. 등록된 구글 계정으로 로그인해 주세요.");
  say("자료를 불러오는 중입니다. 몇 초 걸릴 수 있습니다.");
  loadPosts(user, mine);
  const data = await ask({});
  if (mine !== turn) return;
  if (data.error) { say(user.email + ": " + (ERRORS[data.error] || ERRORS.server)); $("retry").hidden = data.error !== "server"; return; }
  say(user.email + " 계정으로 보고 있습니다. " + data.today + " 기준입니다. 회원 개인정보이니 화면을 다른 곳에 옮기지 말아 주세요.");
  show(data);
}

// ── 5분 동안 조작이 없으면 로그아웃 ──
// 마지막 조작 시각을 저장해 두므로, 창을 닫았다가 5분 뒤에 다시 열어도 로그아웃된다.
const IDLE = 5 * 60 * 1000, WARN = 30 * 1000, SEEN = "ecm-officer-seen";
const idleFor = () => Date.now() - (Number(localStorage.getItem(SEEN)) || 0);
const touch = () => localStorage.setItem(SEEN, Date.now());
function watchIdle(logout) {
  const toast = $("toast");
  let warned = false, leaving = false;
  const check = () => {
    if (!current) {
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
  const active = () => { if (current && !check()) { touch(); check(); } };
  for (const type of ["pointerdown", "pointermove", "keydown", "input", "wheel", "touchmove", "scroll"])
    addEventListener(type, active, { passive: true, capture: true });
  for (const type of ["visibilitychange", "pageshow", "focus"]) addEventListener(type, check, true);
  setInterval(check, 1000);
}

(async () => {
  if (/KAKAOTALK/i.test(navigator.userAgent)) $("kakao").hidden = false;
  try {
    const [{ initializeApp }, A] = await Promise.all(["firebase-app.js", "firebase-auth.js"].map(f => import(SDK + f)));
    const app = initializeApp(firebaseConfig), auth = A.getAuth(app);
    openPosts = async user => {
      const F = await import(SDK + "firebase-firestore.js");   // 로그인한 뒤에만 불러옴
      return postSection(F, F.getFirestore(app), user);
    };
    auth.languageCode = "ko";
    const provider = new A.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    let fresh = false, timedOut = false;   // fresh: 방금 로그인 버튼을 눌렀는지
    $("login").onclick = () => { fresh = true; A.signInWithPopup(auth, provider).catch(e => {
      fresh = false;
      if (!/popup-closed|cancelled-popup/.test(e.code)) say("로그인하지 못했습니다. (" + e.code + ")");
    }); };
    $("logout").onclick = () => A.signOut(auth);
    $("retry").onclick = () => load(auth.currentUser);
    const expire = () => {
      timedOut = true;
      load(null);   // 서버 응답을 기다리지 않고 화면의 자료부터 지운다
      return A.signOut(auth);
    };
    A.onAuthStateChanged(auth, user => {
      if (user && !fresh && idleFor() >= IDLE) return expire();
      if (user) { touch(); fresh = timedOut = false; }
      load(user);
      if (!user && timedOut) say("5분 동안 사용하지 않아 자동으로 로그아웃했습니다. 다시 보시려면 로그인해 주세요.");
    });
    watchIdle(expire);
  } catch (e) { say("로그인 화면을 시작하지 못했습니다. (" + e.message + ")"); }
})();
