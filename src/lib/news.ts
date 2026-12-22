// ニュースのファイル（news/<年>.jsonl）の検査と、D1 へ反映する SQL の生成。
// scripts/news.ts から Node で直接読み込むため、ほかのモジュールに依存しない

export type NewsItem = {
  published_on: string;
  title: string;
  source: string;
  url: string;
  facilities: string[];
  seals: number[];
  species: string[];
};

export type NewsFile = { year: number; text: string };

/** 1 行の項目と、その並び。差分を読みやすくするため、並びも決めておく */
export const NEWS_KEYS = ["published_on", "title", "source", "url", "facilities", "seals", "species"] as const;

/** 見出し（元の記事のタイトル）の長さの上限。放送局の記事には 100 字を超えるタイトルもあるので、本文などを誤って入れていないかを見る程度にする */
export const TITLE_MAX = 150;

/** 転載先のポータルサイト。転載のリンクはすぐ切れるため、元の記事にする */
const PORTAL_HOSTS = [
  "news.yahoo.co.jp",
  "news.goo.ne.jp",
  "news.livedoor.com",
  "www.msn.com",
  "news.line.me",
  "www.smartnews.com",
];

/** 追跡用のパラメータ。記事の識別には要らない */
const TRACKING_PARAM = /^(utm_.*|fbclid|gclid|yclid|ref)$/;

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** 重複を見つけるための URL の比較用の形。ホストの大文字小文字と末尾の / の違いを無視する */
export function urlKey(url: string): string {
  const u = new URL(url);
  return `${u.host.toLowerCase()}${u.pathname.replace(/\/+$/, "")}${u.search}`;
}

function isValidDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function checkUrl(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return "URL の形が正しくない";
  }
  if (u.protocol !== "https:") return "URL は https にする";
  if (u.hash) return "URL から # 以下を除く";
  const tracking = [...u.searchParams.keys()].find((k) => TRACKING_PARAM.test(k));
  if (tracking) return `URL から追跡用のパラメータ（${tracking}）を除く`;
  if (PORTAL_HOSTS.includes(u.host.toLowerCase())) return "転載先ではなく、元の記事の URL にする";
  return null;
}

function checkItem(o: unknown, year: number): string[] {
  if (typeof o !== "object" || o === null || Array.isArray(o)) return ["JSON のオブジェクトでない"];
  const errors: string[] = [];
  const keys = Object.keys(o);
  if (keys.join() !== NEWS_KEYS.join()) errors.push(`項目は ${NEWS_KEYS.join(", ")} の順にそろえる`);
  const item = o as Record<string, unknown>;
  const date = item.published_on;
  if (typeof date !== "string" || !isValidDate(date)) errors.push("published_on は YYYY-MM-DD の日付にする");
  else if (Number(date.slice(0, 4)) !== year) errors.push(`掲載日が ${year} 年でない（掲載日の年のファイルに書く）`);
  const title = item.title;
  if (typeof title !== "string" || title.trim() === "") errors.push("title が空");
  else if ([...title].length > TITLE_MAX) errors.push(`title が長すぎる（${TITLE_MAX} 字まで）`);
  if (typeof item.source !== "string" || item.source.trim() === "") errors.push("source が空");
  // biome-ignore lint/suspicious/noControlCharactersInRegex: 制御文字を検出するための正規表現
  if ([title, item.source].some((v) => typeof v === "string" && /[\u0000-\u001f]/.test(v)))
    errors.push("title・source に改行などの制御文字を入れない");
  if (typeof item.url !== "string") errors.push("url がない");
  else {
    const e = checkUrl(item.url);
    if (e) errors.push(e);
  }
  const list = (name: string, ok: (v: unknown) => boolean, what: string) => {
    const v = item[name];
    if (!Array.isArray(v)) errors.push(`${name} は配列にする`);
    else if (!v.every(ok)) errors.push(`${name} は${what}の配列にする`);
    else if (new Set(v).size !== v.length) errors.push(`${name} に同じ値が重なっている`);
  };
  list("facilities", (v) => typeof v === "string" && SLUG.test(v), "施設の slug");
  list("seals", (v) => Number.isSafeInteger(v) && (v as number) > 0, "個体の ID");
  list("species", (v) => typeof v === "string" && SLUG.test(v), "種の slug");
  return errors;
}

/** ファイルを読んで検査する。エラーは「ファイル名:行番号 内容」の形で返す */
export function parseNewsFiles(files: NewsFile[]): { items: Map<number, NewsItem[]>; errors: string[] } {
  const items = new Map<number, NewsItem[]>();
  const errors: string[] = [];
  const seen = new Map<string, string>();
  for (const { year, text } of files) {
    const list: NewsItem[] = [];
    items.set(year, list);
    let prev = "";
    text.split("\n").forEach((line, i) => {
      const at = `news/${year}.jsonl:${i + 1}`;
      if (line.trim() === "") return;
      let o: unknown;
      try {
        o = JSON.parse(line);
      } catch {
        errors.push(`${at} JSON として読めない`);
        return;
      }
      const es = checkItem(o, year);
      if (es.length > 0) {
        errors.push(...es.map((e) => `${at} ${e}`));
        return;
      }
      const item = o as NewsItem;
      if (item.published_on < prev) errors.push(`${at} 掲載日の古い順に並べる`);
      prev = item.published_on;
      const key = urlKey(item.url);
      const dup = seen.get(key);
      if (dup) errors.push(`${at} URL が ${dup} と重なっている`);
      else seen.set(key, at);
      list.push(item);
    });
  }
  return { items, errors };
}

function sqlString(s: string): string {
  return `'${s.replace(/'/g, "''")}'`;
}

/**
 * 入れ直す年。ファイルのハッシュが反映済みのものと違う年と、ファイルがなくなった年
 */
export function yearsToSync(fileHashes: Map<number, string>, synced: Map<number, string>): number[] {
  const years = new Set<number>();
  for (const [year, hash] of fileHashes) if (synced.get(year) !== hash) years.add(year);
  for (const year of synced.keys()) if (!fileHashes.has(year)) years.add(year);
  return [...years].sort((a, b) => a - b);
}

/**
 * 指定した年のニュースを消して入れ直し、反映したファイルのハッシュを記録する SQL。1 文 1 行にする。
 * 年をまたいで記事を移したときに URL の一意の制約に当たらないよう、先にすべての年を消してから入れる。
 * 施設・個体・種は、データベースにあるものとだけ結びつける。
 * hashes にない年（ファイルがなくなった年）は、ハッシュの記録も消す
 */
export function newsSyncSql(years: number[], items: Map<number, NewsItem[]>, hashes: Map<number, string>): string {
  const lines: string[] = [];
  for (const year of years) {
    const range = `published_on >= '${year}-01-01' AND published_on < '${year + 1}-01-01'`;
    for (const table of ["news_facilities", "news_seals", "news_species"]) {
      lines.push(`DELETE FROM ${table} WHERE news_id IN (SELECT id FROM news WHERE ${range});`);
    }
    lines.push(`DELETE FROM news WHERE ${range};`);
    const hash = hashes.get(year);
    lines.push(
      hash === undefined
        ? `DELETE FROM news_sync WHERE year = ${year};`
        : `INSERT INTO news_sync (year, hash) VALUES (${year}, ${sqlString(hash)}) ON CONFLICT (year) DO UPDATE SET hash = excluded.hash;`,
    );
  }
  for (const year of years) {
    for (const n of items.get(year) ?? []) {
      const url = sqlString(n.url);
      lines.push(
        `INSERT INTO news (url, published_on, title, source) VALUES (${url}, ${sqlString(n.published_on)}, ${sqlString(n.title)}, ${sqlString(n.source)});`,
      );
      for (const slug of n.facilities) {
        lines.push(
          `INSERT INTO news_facilities (news_id, facility_id) SELECT n.id, f.id FROM news n, facilities f WHERE n.url = ${url} AND f.slug = ${sqlString(slug)};`,
        );
      }
      for (const id of n.seals) {
        lines.push(
          `INSERT INTO news_seals (news_id, seal_id) SELECT n.id, s.id FROM news n, seals s WHERE n.url = ${url} AND s.id = ${id};`,
        );
      }
      for (const slug of n.species) {
        lines.push(
          `INSERT INTO news_species (news_id, species_id) SELECT n.id, sp.id FROM news n, species sp WHERE n.url = ${url} AND sp.slug = ${sqlString(slug)};`,
        );
      }
    }
  }
  return lines.join("\n") + "\n";
}
