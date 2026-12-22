import { describe, expect, it } from "vitest";
import {
  ageLabel,
  comparePartial,
  formatPartialDate,
  isBaby,
  isPartialDate,
  periodsOverlap,
  todayJst,
} from "../src/lib/dates";
import { stripJpegMetadata } from "../src/lib/exif";
import { normalizeForSearch } from "../src/lib/kana";
import { jpegWithExif } from "./jpeg";

describe("部分的な日付", () => {
  it("年・年月・年月日を受け付け、存在しない日付は拒否する", () => {
    expect(isPartialDate("2019")).toBe(true);
    expect(isPartialDate("2019-04")).toBe(true);
    expect(isPartialDate("2019-04-12")).toBe(true);
    expect(isPartialDate("2019-02-30")).toBe(false);
    expect(isPartialDate("2019-13")).toBe(false);
    expect(isPartialDate("19-04")).toBe(false);
  });

  it("精度の違う日付は共通の精度で比べる", () => {
    expect(comparePartial("2022-10", "2022-10-05")).toBe(0);
    expect(comparePartial("2022-09", "2022-10-05")).toBe(-1);
  });

  it("表示用の文字列にする", () => {
    expect(formatPartialDate("2019-04-12")).toBe("2019年4月12日");
    expect(formatPartialDate("2019", true)).toBe("2019年頃");
    expect(formatPartialDate(null)).toBe("不明");
  });

  it("日本時間の今日を返す", () => {
    expect(todayJst(new Date("2026-11-28T15:30:00Z"))).toBe("2026-11-29");
  });
});

describe("在籍期間の重なり", () => {
  it("同じ日に移動した前後の在籍は重ならない", () => {
    expect(periodsOverlap({ start: "2019-04-12", end: "2022-10-05" }, { start: "2022-10-05", end: null })).toBe(false);
  });
  it("月までしか分からない移動も重ならない", () => {
    expect(periodsOverlap({ start: "2019", end: "2022-10" }, { start: "2022-10", end: null })).toBe(false);
  });
  it("期間が食い込むと重なる", () => {
    expect(periodsOverlap({ start: "2019-04-12", end: "2022-10-05" }, { start: "2022-01-01", end: null })).toBe(true);
  });
  it("在籍中（終了日なし）の在籍が2つあると重なる", () => {
    expect(periodsOverlap({ start: "2019", end: null }, { start: "2023", end: null })).toBe(true);
  });
  it("開始日不明の在籍は、それより前の期間すべてと重なりうる", () => {
    expect(periodsOverlap({ start: null, end: "2020" }, { start: "2015", end: "2016" })).toBe(true);
  });
});

describe("年齢と赤ちゃん", () => {
  const today = "2026-11-29";
  it("満年齢を出す", () => {
    expect(ageLabel("2019-04-12", false, null, today)).toBe("7歳");
    expect(ageLabel("2019-12-01", false, null, today)).toBe("6歳");
  });
  it("推定・年のみ・死亡を区別する", () => {
    expect(ageLabel("2019-04-12", true, null, today)).toBe("推定7歳");
    expect(ageLabel("2019", false, null, today)).toBe("約7歳");
    expect(ageLabel("1994", true, "2026-10-28", today)).toBe("享年32歳");
    expect(ageLabel(null, false, null, today)).toBe("年齢不明");
  });
  it("赤ちゃんは生後1年未満の存命の個体", () => {
    expect(isBaby("2026-03-14", null, today)).toBe(true);
    expect(isBaby("2025-11-30", null, today)).toBe(true);
    expect(isBaby("2025-11-29", null, today)).toBe(false);
    expect(isBaby("2026-03-14", "2026-06-01", today)).toBe(false);
    expect(isBaby("2026", null, today)).toBe(false);
  });
});

describe("検索の表記ゆれ", () => {
  it("カタカナ・ひらがな、全角・半角、大文字・小文字をそろえる", () => {
    expect(normalizeForSearch("ゴマフ")).toBe(normalizeForSearch("ごまふ"));
    expect(normalizeForSearch("ｺﾞﾏﾌ")).toBe("ごまふ");
    expect(normalizeForSearch("Sea Park")).toBe("seapark");
  });
});

describe("撮影データの削除", () => {
  it("APP1（EXIF）を取り除き、画像データは残す", () => {
    const input = jpegWithExif();
    const out = stripJpegMetadata(input);
    const hasApp1 = (b: Uint8Array) => b.some((v, i) => v === 0xff && b[i + 1] === 0xe1);
    expect(hasApp1(input)).toBe(true);
    expect(hasApp1(out)).toBe(false);
    expect(out.length).toBeLessThan(input.length);
    expect([...out.slice(-2)]).toEqual([0xff, 0xd9]);
  });
  it("JPEG でなければエラー", () => {
    expect(() => stripJpegMetadata(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toThrow();
  });
});
