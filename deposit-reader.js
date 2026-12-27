// 은행 문자, 사진에서 읽은 글, 엑셀 표에서 입금 건을 찾아낸다.
// 결과는 초안이며, 화면에서 사람이 확인하고 고친 뒤에만 저장된다.

const pad = n => String(n).padStart(2, "0");

function makeDate(y, m, d, today) {
  y = Number(y); m = Number(m); d = Number(d);
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return "";
  if (!y) {   // 연도가 없으면 올해, 아직 오지 않은 날짜면 지난해
    y = Number(today.slice(0, 4));
    if (`${y}-${pad(m)}-${pad(d)}` > today) y--;
  } else if (y < 100) y += 2000;
  return `${y}-${pad(m)}-${pad(d)}`;
}

const DATE = /(?<!\d)(?:(20\d{2}|\d{2})\s?[.\-/년]\s?)?(\d{1,2})\s?[.\-/월]\s?(\d{1,2})(?:\s?일|\.)?(?![\d,*])/;

export function findDate(text, today) {
  const packed = /(?<!\d)(20\d{2})(\d{2})(\d{2})(?!\d)/.exec(text);
  const m = packed || DATE.exec(text);
  return m ? makeDate(m[1], m[2], m[3], today) : "";
}

const MONEY = /(?<![\d*\-.:/])(\d{1,3}(?:,\d{3})+|\d+)\s*(만\s*원|만|원)?(?![\d*\-:/,])/g;
// 낱말 전체가 은행 용어일 때만 지운다. (‘김하나’의 ‘하나’는 남긴다)
const NOISE = /(?<!\p{L})(?:web발신|국제발신|거래내역|거래일시|거래후|기재내용|입출금|알림|전자금융|인터넷|스마트폰?|모바일|타행건별|타행이체|타행|당행|건별|폰뱅킹|오픈뱅킹|자동이체|계좌이체|이체|입금액|입금자명|입금자|입금|출금|지급|잔액|보낸\s?분|받는\s?분|적요|메모|취급점|계좌번호|계좌|통장|우리은행|국민은행|신한은행|하나은행|농협은행|기업은행|카카오뱅크|토스뱅크|케이뱅크|새마을금고|우체국|수협|신협|농협|기업|우리|국민|신한|하나|카카오|토스|은행|오전|오후|합계|총\s?\d+건|KRW|KB|NH|IBK)+(?!\p{L})/giu;

// 잔액, 날짜, 시각, 계좌번호를 지워 이름과 금액만 남긴다.
function strip(text) {
  return text
    .replace(/(거래\s?후\s?)?잔액\s*[:：]?\s*-?[\d,]+\s*원?/g, " ")
    .replace(/(?<!\d)20\d{6}(?!\d)/g, " ")
    .replace(/\d{1,2}:\d{2}(:\d{2})?/g, " ")
    .replace(/[\d*]*\*[\d*\-]*/g, " ")
    .replace(/\d{2,6}-\d{2,6}-\d{2,8}(-\d+)?/g, " ")
    .replace(new RegExp(DATE.source, "g"), " ");
}

function amounts(text) {
  return [...text.matchAll(MONEY)].map(m => {
    const n = Number(m[1].replace(/,/g, ""));
    const man = /만/.test(m[2] || "");
    return { value: man ? n * 10000 : n, sure: !!m[2] || m[1].includes(",") };
  }).filter(a => a.sure || a.value === 0);
}

function findName(text, keys) {
  // 회원 이름이 낱말로 정확히 있을 때만 쓴다. (김훈민을 김훈으로 읽지 않도록)
  const tokens = text.split(/[^\p{L}\d()]+/u);
  const known = keys.filter(k => k.length > 1 && tokens.includes(k)).sort((a, b) => b.length - a.length)[0];
  if (known) return known;
  const words = text.replace(/\[[^\]]*\]/g, " ").replace(MONEY, " ").replace(NOISE, " ")
    .replace(/[^\p{L}\d()]+/gu, " ").split(" ")
    .map(w => w.replace(/(?<=.{3})님$/, "")).filter(w => /^[\p{L}()]{2,20}[\p{L}\d()]*$/u.test(w));
  return words.find(w => /^[가-힣]{2,4}$/.test(w)) || words[0] || "";
}

// 입금 문자 여러 개나 표를 읽은 글을, 한 건씩의 덩어리로 나눈다.
function chunks(text) {
  const all = text.replace(/\r/g, "").replace(/[\uFEFF\u200B]/g, "").replace(/\u00A0/g, " ");
  if (/\[(web|국제)발신\]/i.test(all)) return all.split(/\[(?:web|국제)발신\]/i);
  const byBlank = all.split(/\n\s*\n/).filter(s => s.trim());
  if (byBlank.length > 1 && byBlank.every(b => DATE.test(b) && amounts(strip(b)).length)) return byBlank;
  const lines = all.split("\n").filter(l => l.trim());
  const whole = l => amounts(strip(l)).some(a => a.value > 0);
  if (lines.length > 1 && lines.every(whole)) return lines;
  // 날짜가 나올 때마다 새 건으로 본다.
  const out = [];
  for (const line of lines) {
    const starts = DATE.test(line) || /(?<!\d)20\d{6}(?!\d)/.test(line);
    if (starts && out.length && (DATE.test(out.at(-1)) || !whole(out.at(-1)))) out.push(line);
    else if (out.length) out[out.length - 1] += "\n" + line;
    else out.push(line);
  }
  return out;
}

export function readText(text, today, keys) {
  const found = [];
  let lastDate = "";
  for (const chunk of chunks(text)) {
    if (/조회\s?기간|조회\s?일시/.test(chunk) && !/입금\s*[:：]?\s*[\d,]{4,}/.test(chunk)) continue;
    const date = findDate(chunk, today) || lastDate;
    const clean = strip(chunk);
    const list = amounts(clean);
    let amount = 0;
    const labeled = /입금(?:액)?\s*[:：]?\s*([\d,]+)\s*(만)?/.exec(clean);
    if (labeled) amount = Number(labeled[1].replace(/,/g, "")) * (labeled[2] ? 10000 : 1);
    else if (/출금|지급/.test(clean) && !/입금/.test(clean)) { lastDate = date; continue; }
    else if (list.length >= 3 && list[0].value === 0) amount = list[1].value;   // 표: 지급, 입금, 잔액
    else if (list.length >= 3 && list[1].value === 0) amount = 0;               // 표: 출금 건
    else amount = (list.find(a => a.value > 0) || { value: 0 }).value;
    lastDate = date;
    if (amount > 0) found.push({ date: date || today, payer: findName(clean, keys), amount });
  }
  return found;
}

const HEAD = {
  date: [/^(거래|입금)(일시|일자|일)$/, /^(일시|일자|날짜)$/, /일시|일자|날짜/],
  amount: [/^입금(액|금액)?$/, /맡기신|입금(액|금액)/, /^(거래)?금액$/],
  payer: [/기재내용|입금자|보낸분|의뢰인|예금주|성명|이름/, /^(거래)?내용$/, /적요|메모/],
};
const label = v => String(v ?? "").replace(/\(원\)|\s|[·:]/g, "");

export function readSheet(rows, today, serialToDate) {
  for (let top = 0; top < Math.min(rows.length, 40); top++) {
    const heads = rows[top].map(label);
    const at = {};
    for (const [key, tests] of Object.entries(HEAD))
      for (const t of tests) { const i = heads.findIndex((h, n) => t.test(h) && !Object.values(at).includes(n)); if (i >= 0) { at[key] = i; break; } }
    if (at.date === undefined || at.amount === undefined) continue;
    return rows.slice(top + 1).map(r => {
      const d = r[at.date];
      return {
        date: typeof d === "number" && d < 100000 ? serialToDate(d) : findDate(String(d ?? ""), today),
        payer: String(r[at.payer] ?? "").replace(/\s+/g, " ").trim(),
        amount: Number(String(r[at.amount] ?? "").replace(/[^\d.-]/g, "")) || 0
      };
    }).filter(r => r.date && r.amount > 0);
  }
  return null;   // 날짜와 입금 제목이 있는 표를 찾지 못함
}
