// ニュースのファイル（news/<年>.jsonl）を扱うコマンド。Node で直接実行する（node scripts/news.ts ...）
//
//   check [--offline]              ファイルを検査する。--offline を付けなければ、施設・個体・種が本番のサイトにあるかも確かめる
//   sync --local|--remote [年...]  ファイルが反映済みのものと違う年のニュースを D1 に入れ直す。年を指定すると、その年を必ず入れ直す
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type NewsItem, newsSyncSql, parseNewsFiles, yearsToSync } from "../src/lib/news.ts";

const NEWS_DIR = "news";
const SITE = "https://sealmap.monochrome.jp";

function readFiles() {
  return readdirSync(NEWS_DIR)
    .filter((name) => /^\d{4}\.jsonl$/.test(name))
    .sort()
    .map((name) => ({ year: Number(name.slice(0, 4)), text: readFileSync(join(NEWS_DIR, name), "utf8") }));
}

function load(): { items: Map<number, NewsItem[]>; hashes: Map<number, string> } {
  const files = readFiles();
  const { items, errors } = parseNewsFiles(files);
  if (errors.length > 0) {
    for (const e of errors) console.error(e);
    process.exit(1);
  }
  const hashes = new Map(files.map((f) => [f.year, createHash("sha256").update(f.text).digest("hex")]));
  return { items, hashes };
}

function wrangler(target: "--local" | "--remote", args: string[], capture = false): string {
  return (
    execFileSync("npx", ["wrangler", "d1", "execute", "sealmap", target, ...args], {
      stdio: capture ? ["ignore", "pipe", "inherit"] : "inherit",
      encoding: "utf8",
    }) ?? ""
  );
}

/** データベースに記録された、年ごとの反映済みのハッシュ */
function syncedHashes(target: "--local" | "--remote"): Map<number, string> {
  const out = wrangler(target, ["--json", "--command", "SELECT year, hash FROM news_sync"], true);
  const [{ results }] = JSON.parse(out) as { results: { year: number; hash: string }[] }[];
  return new Map(results.map((r) => [r.year, r.hash]));
}

/** 結びつけた施設・個体・種のページが本番のサイトにあるかを確かめる */
async function checkLinks(items: Map<number, NewsItem[]>): Promise<string[]> {
  const paths = new Set<string>();
  for (const n of [...items.values()].flat()) {
    for (const slug of n.facilities) paths.add(`/facilities/${slug}`);
    for (const id of n.seals) paths.add(`/seals/${id}`);
    for (const slug of n.species) paths.add(`/species/${slug}`);
  }
  const errors: string[] = [];
  for (const path of paths) {
    const res = await fetch(SITE + path, { method: "HEAD", redirect: "manual" });
    if (res.status === 404) errors.push(`${path} が本番のサイトにない`);
    else if (!res.ok) throw new Error(`${path} を確かめられなかった（HTTP ${res.status}）`);
  }
  return errors;
}

async function check(offline: boolean) {
  const { items } = load();
  const count = [...items.values()].reduce((sum, list) => sum + list.length, 0);
  if (!offline) {
    const errors = await checkLinks(items);
    if (errors.length > 0) {
      for (const e of errors) console.error(e);
      process.exit(1);
    }
  }
  console.log(`ニュース ${count} 件に問題はありません${offline ? "（施設・個体・種の存在は確かめていません）" : ""}`);
}

function sync(target: "--local" | "--remote", yearArgs: string[]) {
  const { items, hashes } = load();
  const years = yearArgs.length > 0 ? yearArgs.map(Number) : yearsToSync(hashes, syncedHashes(target));
  if (years.some((y) => !Number.isInteger(y) || y < 1900 || y > 9999)) {
    console.error(`年の指定が正しくない：${yearArgs.join(" ")}`);
    process.exit(1);
  }
  if (years.length === 0) {
    console.log("入れ直す年はありません");
    return;
  }
  // ファイルがない年は、その年のニュースを消すだけになる
  mkdirSync(".wrangler", { recursive: true });
  const file = join(".wrangler", "news-sync.sql");
  writeFileSync(file, newsSyncSql(years, items, hashes));
  console.log(`${years.join(", ")} 年のニュースを入れ直します`);
  wrangler(target, ["--yes", `--file=${file}`]);
}

const [command, ...args] = process.argv.slice(2);
if (command === "check") {
  await check(args.includes("--offline"));
} else if (command === "sync" && (args[0] === "--local" || args[0] === "--remote")) {
  sync(args[0], args.slice(1));
} else {
  console.error("使い方: node scripts/news.ts check [--offline] | sync --local|--remote [年...]");
  process.exit(1);
}
