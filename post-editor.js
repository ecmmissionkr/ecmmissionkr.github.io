// 소식·기도 페이지의 소식·기도제목 쓰기. 누가 쓸 수 있는지는 Firestore 규칙(firestore.rules)이 승인 명단으로 확인한다.
const MAX_PHOTO = 600000;

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;   // 글 내용은 HTML로 해석하지 않음
  return node;
}
function button(text, cls, type = "button") {
  const b = el("button", "btn " + cls, text);
  b.type = type;
  return b;
}
function field(text, node) {
  const l = el("label", "", text);
  l.append(node);
  return l;
}

// 사진은 줄여서 JPEG로 저장한다. 촬영 위치 정보도 함께 없어진다.
async function shrink(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  for (const [side, quality] of [[1280, .82], [1280, .65], [960, .65], [640, .6]]) {
    const scale = Math.min(1, side / Math.max(bmp.width, bmp.height));
    const canvas = el("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    const g = canvas.getContext("2d");
    g.fillStyle = "#fff";
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL("image/jpeg", quality);
    if (data.length <= MAX_PHOTO) return data;
  }
  throw new Error("사진이 너무 큽니다");
}

// 달린 댓글, 좋아요, 사진, 조회수까지 함께 삭제
async function removePost(F, db, id, hasImage) {
  const batch = F.writeBatch(db);
  for (const sub of ["comments", "likes"])
    (await F.getDocs(F.collection(db, "posts", id, sub))).forEach(d => batch.delete(d.ref));
  batch.delete(F.doc(db, "posts", id));
  batch.delete(F.doc(db, "views", id));
  if (hasImage) batch.delete(F.doc(db, "images", id));
  return batch.commit();
}

// 관리자가 글 목록(board.js)에서 쓰는 기능. 홈페이지에 처음부터 있던 글은 basePosts에 고친 내용이나 삭제 표시를 남긴다.
const manager = (F, db) => ({
  edit: ({ id }, data) => id.startsWith("posts/") ? F.updateDoc(F.doc(db, ...id.split("/")), data) : F.setDoc(F.doc(db, ...id.split("/")), data),
  remove: ({ id, photoId }) => id.startsWith("posts/") ? removePost(F, db, id.split("/")[1], !!photoId) : F.setDoc(F.doc(db, ...id.split("/")), { deleted: true })
});

const drafts = new Map();   // 자동 로그아웃된 뒤 같은 사람이 다시 로그인하면 쓰던 글을 되살린다

// 글을 쓸 수 있는 계정이면 { box, manage }를, 아니면 null을 돌려준다. changed: 글이 올라가거나 지워진 뒤 부르는 함수
export async function postSection(F, db, user, changed) {
  const approved = await F.getDoc(F.doc(db, "approved", user.email.toLowerCase()));
  if (!approved.exists()) return null;
  const { name, admin = false, write = true } = approved.data();
  if (!admin && !write) return null;

  const box = el("section"), head = el("div", "officer-head"), form = el("form", "officer-ways");
  const info = el("p", "officer-note"), list = el("div", "officer-cards");
  info.setAttribute("role", "status");
  head.append(el("h2", "", "글쓰기"));

  const category = el("select"), title = el("input"), body = el("textarea"), photo = el("input");
  category.append(el("option", "", "소식"), el("option", "", "기도제목"));
  title.maxLength = 100; title.required = true;
  body.maxLength = 5000; body.rows = 6; body.required = true;
  photo.type = "file"; photo.accept = "image/*";
  const draft = drafts.get(user.uid);
  if (draft) [category.value, title.value, body.value] = draft;
  form.oninput = () => drafts.set(user.uid, [category.value, title.value, body.value]);

  const send = button("홈페이지에 올리기", "btn-amber", "submit"), row = el("div", "officer-actions");
  row.append(send);
  form.append(field("구분", category), field("제목", title), field("내용", body), field("사진 (선택, 1장)", photo), row);

  const refresh = async () => {   // 관리자는 아래 글 목록에서 관리한다
    if (admin) return;
    const snap = await F.getDocs(F.query(F.collection(db, "posts"), F.orderBy("createdAt", "desc"), F.limit(50)));
    const mine = snap.docs.filter(d => d.data().authorUid === user.uid);
    list.replaceChildren(...mine.map(d => {
      const p = d.data(), card = el("div", "officer-card"), del = button("삭제", "btn-outline");
      del.onclick = async () => {
        if (!confirm("‘" + p.title + "’ 글을 삭제할까요? 되돌릴 수 없습니다.")) return;
        del.disabled = true;
        try { await removePost(F, db, d.id, p.hasImage); }
        catch (e) { info.textContent = "삭제하지 못했습니다. (" + (e.code || e.message) + ")"; del.disabled = false; return; }
        info.textContent = "글을 삭제했습니다.";
        card.remove();
        changed();
      };
      card.append(el("b", "", p.category + " · " + p.title),
        el("p", "officer-state", p.createdAt.toDate().toLocaleDateString("ko-KR") + " · " + p.authorName + (p.title.startsWith("[시험]") ? " · 방문자에게는 안 보임" : "")), del);
      return card;
    }));
    if (mine.length) list.prepend(el("h3", "officer-sub", "내가 올린 글"));
  };
  form.onsubmit = async e => {
    e.preventDefault();
    const data = { category: category.value, title: title.value.trim(), body: body.value.trim() };
    if (!data.title || !data.body) { info.textContent = "제목과 내용을 적어 주세요."; return; }
    send.disabled = true;
    info.textContent = "올리는 중입니다.";
    try {
      let picture = null;
      if (photo.files[0]) {
        try { picture = await shrink(photo.files[0]); }
        catch { info.textContent = "이 사진은 사용할 수 없습니다. JPG나 PNG 사진을 골라 주세요."; return; }
      }
      const batch = F.writeBatch(db), ref = F.doc(F.collection(db, "posts"));
      batch.set(ref, { ...data, hasImage: !!picture, authorName: name, authorUid: user.uid, createdAt: F.serverTimestamp() });
      if (picture) batch.set(F.doc(db, "images", ref.id), { data: picture, authorUid: user.uid });
      await batch.commit();
      form.reset();
      drafts.delete(user.uid);
      info.textContent = "글을 올렸습니다. 아래 목록에서 바로 볼 수 있습니다.";
      changed();
      refresh().catch(() => {});
    } catch (err) { info.textContent = "글을 올리지 못했습니다. (" + (err.code || err.message) + ")"; }
    finally { send.disabled = false; }
  };

  box.append(head, el("p", "officer-note", "올린 글은 " + name + " 이름으로 홈페이지에 바로 나오고 누구나 볼 수 있습니다. 연락처 같은 개인정보는 적지 말아 주세요."),
    form, info, list);
  refresh().catch(e => { info.textContent = "올린 글을 불러오지 못했습니다. (" + (e.code || e.message) + ")"; });
  return { box, manage: admin ? manager(F, db) : null };
}
