import { SELF } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { sha256 } from "../src/lib/auth";
import { must } from "../src/lib/must";

export const ORIGIN = "https://sealmap.test";

export async function seed() {
  const db = env.DB;
  const exists = await db.prepare(`SELECT id FROM facilities WHERE slug = 'kita-misaki'`).first("id");
  if (exists) return;
  await db.batch([
    db.prepare(
      `INSERT INTO facilities (id, slug, name, name_kana, kind, prefecture_code, lat, lng, sources, last_verified_on)
       VALUES (1, 'kita-misaki', '北のみさき海洋館', 'きたのみさきかいようかん', 'aquarium', 1, 43.2, 141.0, '公式サイト https://example.com', '2026-10-28'),
              (2, 'ryuhyo', '流氷の丘水族館', 'りゅうひょうのおかすいぞくかん', 'aquarium', 1, 43.9, 144.2, '', NULL),
              (3, 'minato', 'みなとシーパーク', 'みなとしーぱーく', 'aquarium', 14, 35.4, 139.6, '', NULL),
              (4, 'kamome', 'かもめ浜水族館', 'かもめはますいぞくかん', 'aquarium', 12, 35.0, 140.1, '', NULL)`,
    ),
    // 施設が飼育している種。かもめ浜は個体が未登録
    db.prepare(`INSERT INTO facility_species (facility_id, species_id) VALUES (1, 1), (2, 1), (3, 2), (4, 2)`),
    db.prepare(
      `INSERT INTO seals (id, name, name_kana, species_id, sex, birth_date, father_id, mother_id)
       VALUES (1, 'ゴマ吉', 'ごまきち', 1, 'male', '2014-11-29', NULL, NULL),
              (2, 'ふぶき', 'ふぶき', 1, 'female', '2012', NULL, NULL),
              (3, 'みぞれ', 'みぞれ', 1, 'female', '2019-04-12', 1, 2),
              (4, 'つらら', 'つらら', 1, 'female', '2021-05-01', 1, 2),
              (5, 'なぎさ', 'なぎさ', 2, 'female', '2017-03', NULL, NULL)`,
    ),
    db.prepare(
      `INSERT INTO residences (seal_id, facility_id, start_date, end_date, start_reason, end_reason)
       VALUES (1, 2, NULL, NULL, 'other', NULL),
              (2, 2, NULL, NULL, 'other', NULL),
              (3, 2, '2019-04-12', '2022-10-05', 'birth', 'transfer'),
              (3, 1, '2022-10-05', NULL, 'breeding_loan', NULL),
              (4, 2, '2021-05-01', NULL, 'birth', NULL),
              (5, 3, NULL, NULL, 'other', NULL)`,
    ),
    db.prepare(
      `UPDATE residences SET is_latest = 1
        WHERE id IN (
          SELECT (SELECT r2.id FROM residences r2 WHERE r2.seal_id = s.id
                   ORDER BY r2.end_date IS NULL DESC, r2.end_date DESC, r2.start_date DESC, r2.id DESC LIMIT 1)
            FROM seals s);`,
    ),
  ]);
}

let userSeq = 0;

/** ユーザーを作り、そのセッションの Cookie を返す */
export async function login(
  opts: { admin?: boolean; displayName?: string | null } = {},
): Promise<{ id: number; publicId: string; cookie: string }> {
  userSeq += 1;
  const sub = `sub-${crypto.randomUUID()}`;
  const id = must(
    await env.DB.prepare("INSERT INTO users (google_sub, display_name, role) VALUES (?, ?, ?) RETURNING id")
      .bind(
        sub,
        opts.displayName === undefined ? `ユーザー${userSeq}` : opts.displayName,
        opts.admin ? "admin" : "user",
      )
      .first<number>("id"),
    "id",
  );
  // 公開用の ID はデータベースのトリガーが発行する
  const publicId = must(
    await env.DB.prepare("SELECT public_id FROM users WHERE id = ?").bind(id).first<string>("public_id"),
    "public_id",
  );
  const token = `token-${crypto.randomUUID()}`;
  await env.DB.prepare(
    `INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, datetime('now', '+1 day'))`,
  )
    .bind(await sha256(token), id)
    .run();
  return { id, publicId, cookie: `sid=${token}` };
}

export function get(path: string, cookie?: string) {
  return SELF.fetch(ORIGIN + path, { headers: cookie ? { cookie } : {}, redirect: "manual" });
}

export function post(
  path: string,
  body: Record<string, string> | URLSearchParams | FormData,
  cookie?: string,
  origin = ORIGIN,
) {
  const isForm = body instanceof FormData;
  return SELF.fetch(ORIGIN + path, {
    method: "POST",
    redirect: "manual",
    headers: {
      origin,
      ...(cookie ? { cookie } : {}),
      ...(isForm ? {} : { "content-type": "application/x-www-form-urlencoded" }),
    },
    body: isForm || body instanceof URLSearchParams ? body : new URLSearchParams(body),
  });
}
