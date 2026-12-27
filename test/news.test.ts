import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { must } from "../src/lib/must";
import { type NewsItem, newsSyncSql, parseNewsFiles, yearsToSync } from "../src/lib/news";
import { get, seed } from "./helpers";

beforeEach(seed);

const item = (over: Partial<NewsItem> = {}): NewsItem => ({
  published_on: "2026-11-05",
  title: "北のみさき海洋館でゴマフアザラシの赤ちゃんが誕生",
  source: "北のみさき新聞",
  url: "https://example.com/articles/1",
  facilities: [],
  seals: [],
  species: [],
  ...over,
});

const lines = (...items: unknown[]) => `${items.map((i) => JSON.stringify(i)).join("\n")}\n`;

/** 生成した SQL を 1 行 1 文として、まとめて実行する */
async function sync(years: number[], files: { year: number; items: NewsItem[] }[]) {
  const { items, errors } = parseNewsFiles(files.map((f) => ({ year: f.year, text: lines(...f.items) })));
  expect(errors).toEqual([]);
  const hashes = new Map(files.map((f) => [f.year, `hash-${f.year}-${f.items.length}`]));
  const sql = newsSyncSql(years, items, hashes);
  await env.DB.batch(
    sql
      .trim()
      .split("\n")
      .map((s) => env.DB.prepare(s)),
  );
}

describe("ニュースのファイルの検査", () => {
  it("正しいファイルは通る", () => {
    const { items, errors } = parseNewsFiles([
      {
        year: 2026,
        text: lines(
          item(),
          item({
            published_on: "2026-11-06",
            url: "https://example.com/articles/2",
            facilities: ["kita-misaki"],
            seals: [3],
            species: ["spotted-seal"],
          }),
        ),
      },
    ]);
    expect(errors).toEqual([]);
    expect(items.get(2026)).toHaveLength(2);
  });

  it("形式・並び・URL の誤りを見つける", () => {
    const check = (o: unknown, year = 2026) => parseNewsFiles([{ year, text: lines(o) }]).errors.join("\n");
    const { title, ...noTitle } = item();
    expect(check({ title, ...noTitle })).toContain("順にそろえる");
    expect(check(item(), 2025)).toContain("2025 年でない");
    expect(check(item({ published_on: "2026-02-30" }))).toContain("YYYY-MM-DD");
    expect(check(item({ title: "あ".repeat(151) }))).toContain("長すぎる");
    expect(check(item({ title: "改行\nあり" }))).toContain("制御文字");
    expect(check(item({ url: "http://example.com/a" }))).toContain("https");
    expect(check(item({ url: "https://example.com/a?utm_source=x" }))).toContain("追跡用のパラメータ");
    expect(check(item({ url: "https://example.com/a#top" }))).toContain("#");
    expect(check(item({ url: "https://news.yahoo.co.jp/articles/abc" }))).toContain("元の記事");
    expect(check({ ...item(), seals: ["3"] })).toContain("個体の ID");
    expect(check(item({ facilities: ["Kita Misaki"] }))).toContain("施設の slug");
    expect(check(item({ species: ["spotted-seal", "spotted-seal"] }))).toContain("重なっている");
    expect(parseNewsFiles([{ year: 2026, text: "{oops\n" }]).errors[0]).toContain("news/2026.jsonl:1");
  });

  it("掲載日の古い順でなければ、また URL が重なっていれば（年をまたいでも、表記の違いがあっても）誤りにする", () => {
    const unsorted = parseNewsFiles([
      {
        year: 2026,
        text: lines(item({ published_on: "2026-11-06" }), item({ url: "https://example.com/articles/2" })),
      },
    ]);
    expect(unsorted.errors.join()).toContain("古い順");
    const dup = parseNewsFiles([
      { year: 2025, text: lines(item({ published_on: "2025-12-31", url: "https://EXAMPLE.com/articles/1/" })) },
      { year: 2026, text: lines(item()) },
    ]);
    expect(dup.errors).toEqual(["news/2026.jsonl:1 URL が news/2025.jsonl:1 と重なっている"]);
  });
});

describe("ニュースの D1 への反映", () => {
  it("入れ直すのは、ファイルのハッシュが反映済みのものと違う年と、ファイルがなくなった年", () => {
    const files = new Map([
      [2024, "a"],
      [2025, "b"],
      [2026, "c"],
    ]);
    const synced = new Map([
      [2023, "x"],
      [2024, "a"],
      [2025, "old"],
    ]);
    expect(yearsToSync(files, synced)).toEqual([2023, 2025, 2026]);
    expect(yearsToSync(files, files)).toEqual([]);
  });

  it("反映した年のハッシュを記録し、ファイルがなくなった年の記録は消す", async () => {
    await sync(
      [2025, 2026],
      [
        { year: 2025, items: [item({ published_on: "2025-01-01", url: "https://example.com/old" })] },
        { year: 2026, items: [item()] },
      ],
    );
    expect((await env.DB.prepare("SELECT year, hash FROM news_sync ORDER BY year").all()).results).toEqual([
      { year: 2025, hash: "hash-2025-1" },
      { year: 2026, hash: "hash-2026-1" },
    ]);
    await sync([2025, 2026], [{ year: 2026, items: [item(), item({ url: "https://example.com/articles/2" })] }]);
    expect((await env.DB.prepare("SELECT year, hash FROM news_sync").all()).results).toEqual([
      { year: 2026, hash: "hash-2026-2" },
    ]);
    expect(await env.DB.prepare("SELECT count(*) AS c FROM news").first("c")).toBe(2);
  });

  it("施設・個体・種と結びつける。データベースにない個体は結びつけずに入れる", async () => {
    await sync(
      [2026],
      [{ year: 2026, items: [item({ facilities: ["kita-misaki"], seals: [3, 999], species: ["spotted-seal"] })] }],
    );
    const n = await env.DB.prepare("SELECT id, title FROM news").first<{ id: number; title: string }>();
    expect(n?.title).toBe("北のみさき海洋館でゴマフアザラシの赤ちゃんが誕生");
    expect(
      await env.DB.prepare("SELECT seal_id FROM news_seals WHERE news_id = ?").bind(must(n, "ニュース").id).all(),
    ).toMatchObject({
      results: [{ seal_id: 3 }],
    });
    expect(await env.DB.prepare("SELECT count(*) AS c FROM news_facilities").first("c")).toBe(1);
    expect(await env.DB.prepare("SELECT count(*) AS c FROM news_species").first("c")).toBe(1);
  });

  it("入れ直すと、ファイルから消した行は消え、重複もしない。ほかの年には触れない", async () => {
    const a = item({ facilities: ["kita-misaki"] });
    const b = item({ published_on: "2026-11-06", url: "https://example.com/articles/2", facilities: ["ryuhyo"] });
    const old = item({ published_on: "2025-03-01", url: "https://example.com/articles/old" });
    await sync(
      [2025, 2026],
      [
        { year: 2025, items: [old] },
        { year: 2026, items: [a, b] },
      ],
    );
    await sync([2026], [{ year: 2026, items: [a] }]);
    const urls = (await env.DB.prepare("SELECT url FROM news ORDER BY url").all<{ url: string }>()).results.map(
      (r) => r.url,
    );
    expect(urls).toEqual(["https://example.com/articles/1", "https://example.com/articles/old"]);
    expect(await env.DB.prepare("SELECT count(*) AS c FROM news_facilities").first("c")).toBe(1);
  });

  it("記事を別の年に移しても、両方の年を入れ直せば一意の制約に当たらない", async () => {
    await sync([2026], [{ year: 2026, items: [item({ published_on: "2026-01-01" })] }]);
    await sync(
      [2025, 2026],
      [
        { year: 2025, items: [item({ published_on: "2025-12-31" })] },
        { year: 2026, items: [] },
      ],
    );
    expect(await env.DB.prepare("SELECT published_on FROM news").all()).toMatchObject({
      results: [{ published_on: "2025-12-31" }],
    });
  });
});

describe("ニュースのページ", () => {
  beforeEach(async () => {
    await sync(
      [2025, 2026],
      [
        {
          year: 2025,
          items: [
            item({
              published_on: "2025-06-01",
              url: "https://example.com/articles/old",
              title: "流氷の丘水族館のアザラシが引っ越し",
              facilities: ["ryuhyo"],
            }),
          ],
        },
        {
          year: 2026,
          items: [
            item({ facilities: ["kita-misaki"], seals: [3], species: ["spotted-seal"] }),
            item({ published_on: "2026-12-01", url: "https://example.com/wild", title: "川にアザラシが現れる" }),
          ],
        },
      ],
    );
  });

  it("一覧に新しい順で並び、見出しは元の記事へ、施設・個体・種は sealmap のページへリンクする", async () => {
    const html = await (await get("/news")).text();
    expect(html.indexOf("川にアザラシが現れる")).toBeLessThan(html.indexOf("ゴマフアザラシの赤ちゃんが誕生"));
    expect(html).toContain(
      '<a class="news-title" href="https://example.com/articles/1" target="_blank" rel="noopener">',
    );
    expect(html).toContain('href="/facilities/kita-misaki"');
    expect(html).toContain('href="/seals/3"');
    expect(html).toContain('href="/species/spotted-seal"');
    expect(html).toContain("2026年11月5日");
    expect(html).toContain("北のみさき新聞");
    expect(html).toContain('href="/news/2025"');
  });

  it("年ごとのページはその年のニュースだけを出し、ニュースのない年は 404", async () => {
    const html = await (await get("/news/2025")).text();
    expect(html).toContain("流氷の丘水族館のアザラシが引っ越し");
    expect(html).not.toContain("川にアザラシが現れる");
    expect((await get("/news/1999")).status).toBe(404);
  });

  it("20 件ずつページを分け、範囲外や不正なページは 404 にする", async () => {
    // 2026 年に 25 件（12/25 が最新）、2025 年に 1 件で、全体は 26 件・2 ページ
    const many = Array.from({ length: 25 }, (_, i) =>
      item({
        published_on: `2026-12-${String(i + 1).padStart(2, "0")}`,
        url: `https://example.com/many/${i + 1}`,
        title: `ニュース${i + 1}番`,
      }),
    );
    await sync([2026], [{ year: 2026, items: many }]);
    const first = await (await get("/news")).text();
    expect(first).toContain("ニュース25番");
    expect(first).toContain("ニュース6番");
    expect(first).not.toContain("ニュース5番");
    expect(first).toContain("1 / 2 ページ");
    expect(first).toContain('<a href="/news?page=2" rel="next">');
    expect(first).toContain('<link rel="canonical" href="https://sealmap.test/news"/>');

    const second = await (await get("/news?page=2")).text();
    expect(second).toContain("ニュース5番");
    expect(second).toContain("流氷の丘水族館のアザラシが引っ越し");
    expect(second).not.toContain("ニュース6番");
    expect(second).toContain('<a href="/news" rel="prev">');
    expect(second).not.toContain('rel="next"');
    expect(second).toContain('<link rel="canonical" href="https://sealmap.test/news?page=2"/>');
    expect(second).toContain("<title>アザラシニュース（2ページ目）");

    // 年のページも同じように分け、件数は年全体の数を出す
    const year = await (await get("/news/2026?page=2")).text();
    expect(year).toContain("ニュース5番");
    expect(year).not.toContain("流氷の丘水族館のアザラシが引っ越し");
    expect(year).toContain("25 件");
    expect(await (await get("/news/2025")).text()).not.toContain('class="pager"');

    expect((await get("/news?page=1")).status).toBe(200);
    for (const path of ["/news?page=3", "/news?page=0", "/news?page=abc", "/news/2026?page=3"]) {
      expect((await get(path)).status, path).toBe(404);
    }
  });

  it("トップ・施設・個体のページに、関係するニュースを出す", async () => {
    expect(await (await get("/")).text()).toContain("川にアザラシが現れる");
    const facility = await (await get("/facilities/kita-misaki")).text();
    expect(facility).toContain("ゴマフアザラシの赤ちゃんが誕生");
    expect(facility).not.toContain("川にアザラシが現れる");
    expect(await (await get("/seals/3")).text()).toContain("ゴマフアザラシの赤ちゃんが誕生");
    expect(await (await get("/facilities/minato")).text()).not.toContain('id="news-h"');
  });
});
