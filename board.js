const DEFAULT_POSTS = [
  [
    "소식",
    "루사카 교회, 1헥타르 부지 계약",
    "2026년 11월",
    "잠비아 루사카의 예배 모임이 교회로 등록했고, 루사카 근교에 1헥타르 부지를 계약했습니다."
  ],
  [
    "소식",
    "하만스크랄 교회당 증축 감사예배",
    "2026년 7월",
    "하만스크랄 교회당을 6m 넓히고 7월에 증축 감사예배를 드렸습니다."
  ],
  [
    "소식",
    "하만스크랄 어린이 성경캠프",
    "2026년 7월",
    "200여 명의 어린이와 함께 ‘Jesus, The Living Water’를 주제로 복음을 나누었습니다."
  ],
  [
    "기도제목",
    "타보음베키 빌리지의 예배 처소",
    "2026년 12월",
    "예배 처소와 교회 개척 부지를 주시도록 기도해 주세요."
  ],
  [
    "기도제목",
    "보첼로 클리닉",
    "2026년 12월",
    "보첼로 클리닉의 필요가 채워지도록 기도해 주세요."
  ],
  [
    "기도제목",
    "하만스크랄 유치원",
    "2026년 12월",
    "유치원이 좋은 어린이 선교의 장이 되도록 기도해 주세요."
  ]
];

// 처음부터 있던 글의 번호(basePosts 문서 이름)는 위 순서대로 1부터. 글을 더하거나 순서를 바꾸지 말 것.
const toPost = ([cat, title, date, body], i) => ({ id: "basePosts/" + (i + 1), cat, title, date, body });
const month = p => { const [y, m] = p.date.match(/\d+/g); return y * 12 + +m; };
let base = DEFAULT_POSTS.map(toPost).sort((a, b) => month(b) - month(a)), posts = base;
let tab = "";          // "소식", "기도제목", 또는 빈 값(전체)
let search = "";
let views = new Map(); // 글 id → 조회수

// 관리자가 로그인하면 news-write.js가 넣어 준다. { edit(글, 새 내용), remove(글 목록) }
let manage = null;
const picked = new Set();   // 삭제하려고 체크한 글의 id
let editing = null;         // 고치는 중인 글 { id, form }. 화면을 다시 그려도 쓰던 내용을 지킨다.
const isTest = p => p.title.startsWith("[시험]");   // 시험 글은 관리자에게만 보임

function parseCSV(text) {
  const rows = [];
  let row = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (c !== "\r") cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

function badgeClass(cat) {
  return cat === "기도제목" ? "board-badge prayer" : "board-badge news";
}

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;   // 글 내용은 HTML로 해석하지 않음
  return node;
}
function smallButton(text, work) {
  const b = el("button", "tab-btn", text);
  b.type = "button";
  b.onclick = work;
  return b;
}

function renderRecent(box) {
  box.replaceChildren(...posts.filter(p => !isTest(p)).slice(0, 3).map(p => {
    const a = el("a", "recent-item"), meta = el("div", "recent-meta");
    a.href = "news.html";
    meta.append(el("span", badgeClass(p.cat), p.cat), el("span", "", p.date));
    a.append(meta, el("span", "recent-title", p.title));
    return a;
  }));
}

const shortDate = text => text.replace(/년 |월 /g, ".").replace(/[월일]$/, "");
const viewId = p => p.id.startsWith("basePosts/") ? "base-" + p.id.split("/")[1] : p.id.split("/")[1];

// 한 사람이 같은 글을 여러 번 펼쳐도 브라우저를 닫기 전까지는 한 번만 센다.
async function countView(p, cell) {
  const id = viewId(p), key = "ecm-viewed-" + id;
  if (!db || sessionStorage.getItem(key)) return;
  sessionStorage.setItem(key, 1);
  try {
    const res = await fetch(db.url.slice(0, -1) + ":commit?key=" + db.key, { method: "POST", body: JSON.stringify({ writes: [{ transform: {
      document: db.url.split("/v1/")[1] + "views/" + id, fieldTransforms: [{ fieldPath: "n", increment: { integerValue: "1" } }] } }] }) });
    if (!res.ok) throw new Error(res.status);
    views.set(id, (views.get(id) || 0) + 1);
    cell.textContent = views.get(id);
  } catch (e) { sessionStorage.removeItem(key); console.warn("조회수를 올리지 못했습니다.", e); }
}

function card(p) {
  const item = el("details", "board-item"), head = el("summary", "board-summary");
  const title = el("span", "board-title"), count = el("span", "board-views", views.get(viewId(p)) || 0);
  title.append(el("span", badgeClass(p.cat), p.cat), " " + p.title + (p.photoId ? " 📷" : ""));
  head.append(el("span", "board-no", p.no), title, el("span", "board-author", p.author || "ECM선교회"),
    el("span", "board-date", shortDate(p.date)), count);
  const body = el("p", "board-body", p.body);
  body.style.whiteSpace = "pre-wrap";
  item.append(head, body);
  item.addEventListener("toggle", () => {
    if (p.photoId) showPhoto(head, p.title, p.photoId);
    countView(p, count);
  }, { once: true });
  return item;
}

function headRow() {
  const head = el("div", "board-summary board-head");
  head.append(el("span", "board-no", "번호"), el("span", "board-title", "제목"), el("span", "board-author", "글쓴이"),
    el("span", "board-date", "날짜"), el("span", "board-views", "조회수"));
  if (!manage) return head;
  const row = el("div", "manage-item manage-head");
  row.append(el("i"), head, el("b"));   // 체크와 수정 버튼 자리
  return row;
}

// ── 관리자 화면 ──
const note = text => { document.getElementById("manageNote").textContent = text; };
const reason = e => " (" + (e.code || e.message) + ")";

function editForm(p) {
  const form = el("form", "board-item manage-form");
  const cat = el("select"), title = el("input"), body = el("textarea");
  cat.append(el("option", "", "소식"), el("option", "", "기도제목"));
  cat.value = p.cat;
  title.value = p.title; title.maxLength = 100; title.required = true;
  body.value = p.body; body.maxLength = 5000; body.rows = 6; body.required = true;
  const save = el("button", "tab-btn manage-main", "저장"), row = el("div", "manage-row");
  row.append(save, smallButton("취소", () => { editing = null; note(""); render(); }));
  for (const [text, node] of [["구분", cat], ["제목", title], ["내용", body]]) {
    const l = el("label", "", text);
    l.append(node);
    form.append(l);
  }
  form.append(row);
  form.onsubmit = async e => {
    e.preventDefault();
    const data = { category: cat.value, title: title.value.trim(), body: body.value.trim() };
    if (!manage) return;
    if (!data.title || !data.body) return note("제목과 내용을 적어 주세요.");
    save.disabled = true;
    try { await manage.edit(p, data); }
    catch (err) { save.disabled = false; return note("고치지 못했습니다." + reason(err)); }
    editing = null;
    await loadAdded();
    note("글을 고쳤습니다.");
  };
  return form;
}

function manageRow(p) {
  const row = el("div", "manage-item"), check = el("input");
  if (editing?.id === p.id) { row.append(editing.form); return row; }
  check.type = "checkbox";
  check.checked = picked.has(p.id);
  check.setAttribute("aria-label", "‘" + p.title + "’ 고르기");
  check.onchange = () => { check.checked ? picked.add(p.id) : picked.delete(p.id); renderBar(); };
  const box = card(p);
  if (isTest(p)) box.querySelector(".board-title").append(" (방문자에게는 안 보임)");
  const edit = smallButton("수정", () => {
    if (editing && !confirm("다른 글을 고치는 중입니다. 그 내용을 버릴까요?")) return;
    editing = { id: p.id, form: editForm(p) };
    note("");
    render();
    editing.form.querySelector("input").focus();
  });
  edit.setAttribute("aria-label", "‘" + p.title + "’ 수정");
  row.append(check, box, edit);
  return row;
}

let deleting = false;
function renderBar() {
  const bar = document.getElementById("manageBar"), shown = visible();
  if (!bar) return;
  bar.hidden = !manage;
  const all = document.getElementById("pickAll"), del = document.getElementById("deletePicked");
  all.checked = shown.length > 0 && shown.every(p => picked.has(p.id));
  all.indeterminate = !all.checked && picked.size > 0;
  del.textContent = picked.size ? "선택한 글 " + picked.size + "개 삭제" : "삭제";
  del.disabled = deleting || !picked.size;
  all.onchange = () => { picked.clear(); if (all.checked) shown.forEach(p => picked.add(p.id)); render(); };
  del.onclick = async () => {
    const chosen = shown.filter(p => picked.has(p.id));
    if (!chosen.length || !confirm("아래 글 " + chosen.length + "개를 삭제할까요? 되돌릴 수 없습니다.\n\n" + chosen.map(p => "· " + p.title).join("\n"))) return;
    deleting = true;
    renderBar();
    note("삭제하는 중입니다.");
    let done = 0, failed = "";
    for (const p of chosen) {
      try {
        if (!manage) throw new Error("로그아웃됨");
        await manage.remove(p);
        done++;
        picked.delete(p.id);
        if (editing?.id === p.id) editing = null;
      } catch (e) { failed = reason(e); }
    }
    deleting = false;
    await loadAdded();
    note(failed ? done + "개를 삭제했고 " + (chosen.length - done) + "개는 삭제하지 못했습니다." + failed : "글 " + done + "개를 삭제했습니다.");
  };
}

const found = p => (p.title + "\n" + p.body + "\n" + (p.author || "ECM선교회")).toLowerCase().includes(search.toLowerCase());
const visible = () => posts.filter(p => (!tab || p.cat === tab) && (manage || !isTest(p)) && found(p));

function render() {
  const list = document.getElementById("list");
  if (!list) return;
  let no = posts.filter(p => !isTest(p)).length;   // 새 글일수록 큰 번호. 시험 글은 세지 않음
  posts.forEach(p => { p.no = isTest(p) ? "-" : no--; });
  const shown = visible();
  list.replaceChildren(headRow(), ...shown.map(p => manage ? manageRow(p) : card(p)));

  if (!shown.length) {
    const empty = el("p", "", search ? "‘" + search + "’이(가) 들어간 글이 없습니다." : "아직 등록된 글이 없습니다.");
    empty.style.padding = "20px 4px";
    list.append(empty);
  }

  document.querySelectorAll("[data-tab]").forEach(btn => {
    const on = btn.dataset.tab === tab;
    btn.setAttribute("aria-pressed", on);
    btn.classList.toggle("is-active", on);
  });
  renderBar();
}

document.querySelectorAll("[data-tab]").forEach(btn => {
  btn.addEventListener("click", () => {
    tab = tab === btn.dataset.tab ? "" : btn.dataset.tab;   // 다시 누르면 전체 보기
    picked.clear();   // 안 보이는 글이 함께 지워지지 않게
    render();
  });
});

const searchForm = document.getElementById("searchForm");
if (searchForm) {
  const open = document.getElementById("openSearch"), word = searchForm.elements.word;
  const find = () => { search = word.value.trim(); picked.clear(); render(); };
  open.onclick = () => {
    searchForm.hidden = !searchForm.hidden;
    open.setAttribute("aria-expanded", !searchForm.hidden);
    open.classList.toggle("is-active", !searchForm.hidden);
    if (searchForm.hidden) { word.value = ""; find(); } else word.focus();
  };
  word.oninput = find;
  searchForm.onsubmit = e => { e.preventDefault(); find(); };
}

render();

if (typeof SHEET_CSV_URL !== "undefined" && SHEET_CSV_URL) {
  fetch(SHEET_CSV_URL)
    .then(r => { if (!r.ok) throw new Error(r.status); return r.text(); })
    .then(t => {
      // 첫 줄은 제목 줄. 시트 아래쪽에 추가한 글이 위에 보입니다.
      posts = base = parseCSV(t).slice(1).filter(r => r[1]).reverse().map((r, i) => ({ ...toPost(r, i), id: "sheet/" + i }));
      render();
      const recent = document.getElementById("recent");
      if (recent && posts.length) renderRecent(recent);
    })
    .catch(e => console.warn("게시판 시트를 불러오지 못했습니다.", e));
}

// ── 이사·감사가 올린 글 (Firestore) ──
let db;   // { url, key }
const readDb = path => fetch(db.url + path + (path.includes("?") ? "&" : "?") + "key=" + db.key)
  .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });

async function showPhoto(head, title, id) {
  try {
    const { fields } = await readDb("images/" + id);
    const img = document.createElement("img");
    img.alt = title + " 사진";
    img.style.cssText = "display:block;max-width:100%;height:auto;margin:0 auto 12px;border-radius:var(--radius-sm)";
    img.src = fields.data.stringValue;
    head.after(img);
  } catch (e) { console.warn("사진을 불러오지 못했습니다.", e); }
}

async function loadAdded() {
  try {
    const { firebaseConfig: c } = await import("./firebase-config.js?v=19");
    db = { url: "https://firestore.googleapis.com/v1/projects/" + c.projectId + "/databases/(default)/documents/", key: c.apiKey };
    const [{ documents = [] }, changes, counts] = await Promise.all([
      readDb("posts?pageSize=100&orderBy=createdAt%20desc"),
      readDb("basePosts").then(r => r.documents || []),
      readDb("views?pageSize=300").then(r => r.documents || [])]);
    views = new Map(counts.map(({ name, fields: f }) => [name.split("/").pop(), Number(f.n.integerValue)]));
    const added = documents.map(({ name, fields: f }) => ({
      id: "posts/" + name.split("/").pop(), cat: f.category.stringValue, title: f.title.stringValue,
      date: new Date(f.createdAt.timestampValue).toLocaleDateString("ko-KR", { year: "numeric", month: "long", day: "numeric", timeZone: "Asia/Seoul" }),
      body: f.body.stringValue, author: f.authorName.stringValue, photoId: f.hasImage?.booleanValue && name.split("/").pop()
    }));
    const changed = new Map(changes.map(({ name, fields: f }) => ["basePosts/" + name.split("/").pop(), f]));
    posts = [...added, ...base.filter(p => !changed.get(p.id)?.deleted).map(p => {
      const f = changed.get(p.id);
      return f ? { ...p, cat: f.category.stringValue, title: f.title.stringValue, body: f.body.stringValue } : p;
    })];
    render();
    const recent = document.getElementById("recent");
    if (recent && (changed.size || added.some(p => !isTest(p)))) renderRecent(recent);
  } catch (e) { console.warn("올린 글을 불러오지 못했습니다.", e); }
}
loadAdded();
addEventListener("posts-changed", loadAdded);   // 쓰기 화면에서 글을 올리거나 지웠을 때
addEventListener("board-manage", e => {         // 관리자가 로그인하거나 로그아웃했을 때
  manage = e.detail;
  picked.clear();
  render();
});
