/**
 * 日付は分かっている精度まで 'YYYY' / 'YYYY-MM' / 'YYYY-MM-DD' の文字列で持つ。
 */
export type Precision = "year" | "month" | "day";

const PARTIAL_RE = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/;

export function parsePartialDate(s: string): { y: number; m?: number; d?: number } | null {
  const m = PARTIAL_RE.exec(s);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = m[2] ? Number(m[2]) : undefined;
  const d = m[3] ? Number(m[3]) : undefined;
  if (mo !== undefined && (mo < 1 || mo > 12)) return null;
  if (mo !== undefined && d !== undefined) {
    const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
    if (d < 1 || d > last) return null;
  }
  return { y, m: mo, d };
}

export function isPartialDate(s: string): boolean {
  return parsePartialDate(s) !== null;
}

export function isFullDate(s: string): boolean {
  const p = parsePartialDate(s);
  return p !== null && p.d !== undefined;
}

export function precisionOf(s: string): Precision {
  return s.length === 10 ? "day" : s.length === 7 ? "month" : "year";
}

/** 日本時間の今日（YYYY-MM-DD） */
export function todayJst(now: Date = new Date()): string {
  return new Date(now.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

/**
 * 精度の違う日付どうしを、共通の精度で比べる。共通の精度で同じなら 0（前後不明）。
 */
export function comparePartial(a: string, b: string): number {
  const n = Math.min(a.length, b.length);
  const x = a.slice(0, n);
  const y = b.slice(0, n);
  return x < y ? -1 : x > y ? 1 : 0;
}

/** 在籍期間 [start, end) の重なり。null の開始は無限の過去、null の終了は現在まで続く */
export function periodsOverlap(
  a: { start: string | null; end: string | null },
  b: { start: string | null; end: string | null },
): boolean {
  const before = (x: string | null, y: string | null) => x === null || y === null || comparePartial(x, y) < 0;
  return before(a.start, b.end) && before(b.start, a.end);
}

/** 満年齢。年までしか分からない場合は approx */
export function ageOf(birth: string, on: string): { years: number; approx: boolean } | null {
  const b = parsePartialDate(birth);
  const t = parsePartialDate(on);
  if (!b || !t || t.m === undefined || t.d === undefined) return null;
  if (b.m === undefined) return { years: t.y - b.y, approx: true };
  let years = t.y - b.y;
  if (t.m < b.m || (t.m === b.m && b.d !== undefined && t.d < b.d)) years -= 1;
  return { years: Math.max(0, years), approx: b.d === undefined && t.m === b.m };
}

/** 生後の月数。月まで分からない場合は null */
export function monthsOld(birth: string, on: string): number | null {
  const b = parsePartialDate(birth);
  const t = parsePartialDate(on);
  if (!b || !t || b.m === undefined || t.m === undefined || t.d === undefined) return null;
  let months = (t.y - b.y) * 12 + (t.m - b.m);
  if (b.d !== undefined && t.d < b.d) months -= 1;
  return months;
}

/** 赤ちゃん＝生後1年未満の存命の個体 */
export function isBaby(birth: string | null, death: string | null, today: string): boolean {
  if (!birth || death) return false;
  const m = monthsOld(birth, today);
  return m !== null && m >= 0 && m < 12;
}

export function formatPartialDate(s: string | null, estimated = false): string {
  if (!s) return "不明";
  const p = parsePartialDate(s);
  if (!p) return s;
  let out = `${p.y}年`;
  if (p.m !== undefined) out += `${p.m}月`;
  if (p.d !== undefined) out += `${p.d}日`;
  return estimated ? `${out}頃` : out;
}

export function yearMonthLabel(s: string): string {
  const p = parsePartialDate(s);
  if (!p) return s;
  return p.m === undefined ? `${p.y}年` : `${p.y}年${p.m}月`;
}

export function ageLabel(birth: string | null, estimated: boolean, death: string | null, today: string): string {
  if (!birth) return "年齢不明";
  const age = ageOf(birth, death && isFullDate(death) ? death : today);
  if (!age) return "年齢不明";
  const prefix = death ? "享年" : estimated ? "推定" : age.approx ? "約" : "";
  return `${prefix}${age.years}歳`;
}
