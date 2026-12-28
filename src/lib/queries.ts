import { isBaby, todayJst } from "./dates";
import { normalizeForSearch } from "./kana";
import { prefectureName, regionOf } from "./prefectures";
import { speciesIconUrl } from "./species-icons";

export type Species = {
  id: number;
  slug: string;
  name_ja: string;
  name_latin: string;
  description: string;
  sort_order: number;
};

export type Facility = {
  id: number;
  slug: string;
  name: string;
  name_kana: string;
  kind: string;
  prefecture_code: number;
  address: string;
  lat: number | null;
  lng: number | null;
  official_url: string;
  status: string;
  description: string;
  features: string;
  sources: string;
  last_verified_on: string | null;
  updated_at: string;
};

export type Seal = {
  id: number;
  name: string;
  name_kana: string;
  species_id: number;
  sex: string;
  birth_date: string | null;
  birth_date_estimated: number;
  birth_origin: string;
  death_date: string | null;
  father_id: number | null;
  mother_id: number | null;
  description: string;
  sources: string;
  last_verified_on: string | null;
  updated_at: string;
};

export type Residence = {
  id: number;
  seal_id: number;
  facility_id: number;
  start_date: string | null;
  end_date: string | null;
  start_reason: string;
  end_reason: string | null;
  /** 個体ごとの最新の在籍履歴なら 1（refreshLatestResidence で付け直す） */
  is_latest: number;
};

/** 一覧表示用：個体＋種名＋所属施設（存命ならいまいる施設、永眠なら最後にいた施設） */
export type SealSummary = Seal & {
  species_name: string;
  species_slug: string;
  facility_slug: string | null;
  facility_name: string | null;
  /** カードに載せる写真（その個体が写っている、公開中の写真のうち最新のもの）。なければ null */
  photo_id: string | null;
};

const SEAL_SUMMARY_SQL = `
  SELECT s.*, sp.name_ja AS species_name, sp.slug AS species_slug, f.slug AS facility_slug, f.name AS facility_name,
         (SELECT p.id FROM photo_seals ps
            JOIN photos p ON p.id = ps.photo_id
            JOIN users u ON u.id = p.user_id
           WHERE ps.seal_id = s.id AND p.status = 'published' AND u.banned_at IS NULL
           ORDER BY p.created_at DESC, p.id DESC LIMIT 1) AS photo_id
    FROM seals s
    JOIN species sp ON sp.id = s.species_id
    LEFT JOIN residences r ON r.seal_id = s.id AND r.is_latest = 1
    LEFT JOIN facilities f ON f.id = r.facility_id`;

/**
 * 在籍履歴を書き換えたあとに、その個体の最新の在籍履歴の印を付け直す。
 * 印は個体ごとに1件だけ（一意インデックス）なので、先に外してから付ける
 */
export function refreshLatestResidence(db: D1Database, sealId: number): D1PreparedStatement[] {
  return [
    db.prepare("UPDATE residences SET is_latest = 0 WHERE seal_id = ? AND is_latest = 1").bind(sealId),
    db
      .prepare(
        `UPDATE residences SET is_latest = 1
        WHERE id = (SELECT id FROM residences WHERE seal_id = ?
                     ORDER BY end_date IS NULL DESC, end_date DESC, start_date DESC, id DESC LIMIT 1)`,
      )
      .bind(sealId),
  ];
}

export async function listSpecies(db: D1Database): Promise<Species[]> {
  const { results } = await db.prepare("SELECT * FROM species ORDER BY sort_order, id").all<Species>();
  return results;
}

/** 種ごとの、いま会える施設数と飼育中の頭数 */
export async function speciesStats(db: D1Database): Promise<Map<number, { facilities: number; seals: number }>> {
  const { results } = await db
    .prepare(
      `SELECT sp.id AS species_id,
              (SELECT COUNT(*) FROM facility_species fs JOIN facilities f ON f.id = fs.facility_id
                WHERE fs.species_id = sp.id AND f.status != 'closed') AS facilities,
              (SELECT COUNT(*) FROM seals s JOIN residences r ON r.seal_id = s.id AND r.end_date IS NULL
                WHERE s.species_id = sp.id AND s.death_date IS NULL) AS seals
         FROM species sp`,
    )
    .all<{ species_id: number; facilities: number; seals: number }>();
  return new Map(results.map((r) => [r.species_id, { facilities: r.facilities, seals: r.seals }]));
}

export async function getSpeciesBySlug(db: D1Database, slug: string): Promise<Species | null> {
  return db.prepare("SELECT * FROM species WHERE slug = ?").bind(slug).first<Species>();
}

export async function getFacilityBySlug(db: D1Database, slug: string): Promise<Facility | null> {
  return db.prepare("SELECT * FROM facilities WHERE slug = ?").bind(slug).first<Facility>();
}

export async function getSeal(db: D1Database, id: number): Promise<SealSummary | null> {
  return db.prepare(`${SEAL_SUMMARY_SQL} WHERE s.id = ?`).bind(id).first<SealSummary>();
}

export async function listFacilities(db: D1Database): Promise<Facility[]> {
  const { results } = await db
    .prepare("SELECT * FROM facilities ORDER BY prefecture_code, name_kana, id")
    .all<Facility>();
  return results;
}

/** 施設ごとの、いま暮らしている個体の集計（地図・一覧用） */
export type FacilityCard = Facility & {
  prefecture: string;
  region: string;
  count: number;
  species: { slug: string; name: string }[];
  baby: boolean;
};

export async function facilityCards(db: D1Database, today = todayJst()): Promise<FacilityCard[]> {
  const facilities = await listFacilities(db);
  const { results } = await db
    .prepare(
      `SELECT r.facility_id, s.birth_date, s.death_date
         FROM residences r JOIN seals s ON s.id = r.seal_id
        WHERE r.end_date IS NULL AND s.death_date IS NULL`,
    )
    .all<{ facility_id: number; birth_date: string | null; death_date: string | null }>();
  const kept = await facilitySpecies(db);
  return facilities.map((f) => {
    const rows = results.filter((r) => r.facility_id === f.id);
    const species = kept.filter((k) => k.facility_id === f.id).map((k) => ({ slug: k.slug, name: k.name_ja }));
    return {
      ...f,
      prefecture: prefectureName(f.prefecture_code),
      region: regionOf(f.prefecture_code),
      count: rows.length,
      species,
      baby: rows.some((r) => isBaby(r.birth_date, r.death_date, today)),
    };
  });
}

/** その種にいま会える施設（閉館した施設を除き、その種を飼育している施設） */
export function facilitiesOfSpecies(cards: FacilityCard[], speciesSlug: string): FacilityCard[] {
  return cards.filter((f) => f.status !== "closed" && f.species.some((x) => x.slug === speciesSlug));
}

/** 施設が飼育している種（個体の登録とは別に、管理者が登録する） */
export async function facilitySpecies(
  db: D1Database,
  facilityId?: number,
): Promise<{ facility_id: number; species_id: number; slug: string; name_ja: string }[]> {
  const { results } = await db
    .prepare(
      `SELECT fs.facility_id, sp.id AS species_id, sp.slug, sp.name_ja
         FROM facility_species fs JOIN species sp ON sp.id = fs.species_id
        ${facilityId === undefined ? "" : "WHERE fs.facility_id = ?"}
        ORDER BY sp.sort_order, sp.id`,
    )
    .bind(...(facilityId === undefined ? [] : [facilityId]))
    .all<{ facility_id: number; species_id: number; slug: string; name_ja: string }>();
  return results;
}

export type SealFilter = {
  species?: string;
  sex?: string;
  facility?: string;
  includeDead?: boolean;
  sort?: "name" | "young" | "old";
};

export async function listSeals(db: D1Database, filter: SealFilter = {}): Promise<SealSummary[]> {
  const where: string[] = [];
  const binds: unknown[] = [];
  if (filter.species) {
    where.push("sp.slug = ?");
    binds.push(filter.species);
  }
  if (filter.sex) {
    where.push("s.sex = ?");
    binds.push(filter.sex);
  }
  if (filter.facility) {
    where.push("f.slug = ?");
    binds.push(filter.facility);
  }
  if (!filter.includeDead) where.push("s.death_date IS NULL");
  const order =
    filter.sort === "young"
      ? "s.birth_date IS NULL, s.birth_date DESC"
      : filter.sort === "old"
        ? "s.birth_date IS NULL, s.birth_date ASC"
        : "s.name_kana, s.name";
  const sql = `${SEAL_SUMMARY_SQL} ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY ${order}, s.id`;
  const { results } = await db
    .prepare(sql)
    .bind(...binds)
    .all<SealSummary>();
  return results;
}

/** 施設にいまいる個体（存命） */
export async function currentSealsAt(db: D1Database, facilityId: number): Promise<SealSummary[]> {
  const { results } = await db
    .prepare(`${SEAL_SUMMARY_SQL} WHERE r.facility_id = ? AND s.death_date IS NULL ORDER BY sp.sort_order, s.name_kana`)
    .bind(facilityId)
    .all<SealSummary>();
  return results;
}

/** 施設にかつていた個体（転出した、または在籍中に亡くなった） */
export async function pastSealsAt(
  db: D1Database,
  facilityId: number,
): Promise<
  (Seal & { species_name: string; species_slug: string; end_date: string | null; end_reason: string | null })[]
> {
  const { results } = await db
    .prepare(
      `SELECT s.*, sp.name_ja AS species_name, sp.slug AS species_slug, r.end_date, r.end_reason
         FROM residences r JOIN seals s ON s.id = r.seal_id JOIN species sp ON sp.id = s.species_id
        WHERE r.facility_id = ? AND (r.end_date IS NOT NULL OR s.death_date IS NOT NULL)
        ORDER BY COALESCE(r.end_date, s.death_date) DESC`,
    )
    .bind(facilityId)
    .all<Seal & { species_name: string; species_slug: string; end_date: string | null; end_reason: string | null }>();
  return results;
}

export async function residencesOf(
  db: D1Database,
  sealId: number,
): Promise<(Residence & { facility_name: string; facility_slug: string })[]> {
  const { results } = await db
    .prepare(
      `SELECT r.*, f.name AS facility_name, f.slug AS facility_slug
         FROM residences r JOIN facilities f ON f.id = r.facility_id
        WHERE r.seal_id = ?
        ORDER BY r.start_date IS NOT NULL, r.start_date, r.id`,
    )
    .bind(sealId)
    .all<Residence & { facility_name: string; facility_slug: string }>();
  return results;
}

export type Family = {
  father: SealSummary | null;
  mother: SealSummary | null;
  siblings: SealSummary[];
  children: SealSummary[];
  partners: SealSummary[];
};

/** 家族は親子関係から求める。パートナーは「子の、もう一方の親」 */
export async function familyOf(db: D1Database, seal: Seal): Promise<Family> {
  const byId = async (id: number | null) =>
    id ? db.prepare(`${SEAL_SUMMARY_SQL} WHERE s.id = ?`).bind(id).first<SealSummary>() : null;
  const [father, mother] = await Promise.all([byId(seal.father_id), byId(seal.mother_id)]);
  const siblings =
    seal.father_id || seal.mother_id
      ? (
          await db
            .prepare(
              `${SEAL_SUMMARY_SQL}
              WHERE s.id != ? AND ((? IS NOT NULL AND s.father_id = ?) OR (? IS NOT NULL AND s.mother_id = ?))
              ORDER BY s.birth_date`,
            )
            .bind(seal.id, seal.father_id, seal.father_id, seal.mother_id, seal.mother_id)
            .all<SealSummary>()
        ).results
      : [];
  const children = (
    await db
      .prepare(`${SEAL_SUMMARY_SQL} WHERE s.father_id = ? OR s.mother_id = ? ORDER BY s.birth_date`)
      .bind(seal.id, seal.id)
      .all<SealSummary>()
  ).results;
  const partnerIds = [
    ...new Set(
      children
        .map((ch) => (ch.father_id === seal.id ? ch.mother_id : ch.father_id))
        .filter((id): id is number => id !== null),
    ),
  ];
  const partners = (await Promise.all(partnerIds.map(byId))).filter((p): p is SealSummary => p !== null);
  return { father, mother, siblings, children, partners };
}

export type RecentUpdate =
  | { kind: "seal"; updated_at: string; seal: SealSummary }
  | { kind: "facility"; updated_at: string; facility: Facility };

/** 最近更新されたページ（編集履歴は持たないため updated_at の新しい順） */
export async function recentlyUpdated(db: D1Database, limit = 6): Promise<RecentUpdate[]> {
  const [seals, facilities] = await Promise.all([
    db.prepare(`${SEAL_SUMMARY_SQL} ORDER BY s.updated_at DESC, s.id DESC LIMIT ?`).bind(limit).all<SealSummary>(),
    db.prepare("SELECT * FROM facilities ORDER BY updated_at DESC, id DESC LIMIT ?").bind(limit).all<Facility>(),
  ]);
  const items: RecentUpdate[] = [
    ...seals.results.map((seal) => ({ kind: "seal" as const, updated_at: seal.updated_at, seal })),
    ...facilities.results.map((facility) => ({ kind: "facility" as const, updated_at: facility.updated_at, facility })),
  ];
  return items.sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, limit);
}

/** 今日が誕生日の個体（生年月日が日まで分かっている存命の個体） */
export async function birthdaysOn(db: D1Database, today = todayJst()): Promise<SealSummary[]> {
  const { results } = await db
    .prepare(
      `${SEAL_SUMMARY_SQL}
        WHERE s.death_date IS NULL AND length(s.birth_date) = 10 AND substr(s.birth_date, 6, 5) = ?
        ORDER BY s.name_kana`,
    )
    .bind(today.slice(5))
    .all<SealSummary>();
  return results;
}

/** 検索用の索引。施設と個体だけを対象にブラウザで絞り込む */
export async function searchIndex(
  db: D1Database,
): Promise<{ t: "f" | "s"; url: string; name: string; kana: string; sub: string; icon?: string }[]> {
  const facilities = await listFacilities(db);
  const seals = await listSeals(db, { includeDead: true });
  return [
    ...facilities.map((f) => ({
      t: "f" as const,
      url: `/facilities/${f.slug}`,
      name: f.name,
      kana: f.name_kana,
      sub: prefectureName(f.prefecture_code),
    })),
    ...seals.map((s) => ({
      t: "s" as const,
      url: `/seals/${s.id}`,
      name: s.name,
      kana: s.name_kana,
      icon: speciesIconUrl(s.species_slug),
      sub: [s.species_name, s.death_date ? "永眠" : (s.facility_name ?? "")].filter(Boolean).join(" ・ "),
    })),
  ];
}

// ---- ユーザーごとのデータ ----

export type Visit = {
  id: number;
  user_id: number;
  facility_id: number;
  visited_on: string;
  memo: string;
  public_comment: string;
  comment_status: string;
  facility_name: string;
  facility_slug: string;
  nth: number;
};

/** 訪問記録。nth は「その施設への何回目の訪問か」 */
export async function visitsOf(db: D1Database, userId: number, limit?: number): Promise<Visit[]> {
  const { results } = await db
    .prepare(
      `SELECT v.*, f.name AS facility_name, f.slug AS facility_slug,
              ROW_NUMBER() OVER (PARTITION BY v.facility_id ORDER BY v.visited_on, v.id) AS nth
         FROM visits v JOIN facilities f ON f.id = v.facility_id
        WHERE v.user_id = ?
        ORDER BY v.visited_on DESC, v.id DESC
        ${limit ? `LIMIT ${Number(limit)}` : ""}`,
    )
    .bind(userId)
    .all<Visit>();
  return results;
}

export async function getVisit(
  db: D1Database,
  id: number,
): Promise<{ id: number; user_id: number; facility_id: number; visited_on: string } | null> {
  return db.prepare("SELECT id, user_id, facility_id, visited_on FROM visits WHERE id = ?").bind(id).first();
}

/** 施設ごとの訪問回数（全国制覇マップ用） */
export async function visitCountsOf(db: D1Database, userId: number): Promise<Map<number, number>> {
  const { results } = await db
    .prepare("SELECT facility_id, COUNT(*) AS n FROM visits WHERE user_id = ? GROUP BY facility_id")
    .bind(userId)
    .all<{ facility_id: number; n: number }>();
  return new Map(results.map((r) => [r.facility_id, r.n]));
}

/** 公開プロフィールを出せるユーザーを公開用の ID で引く。表示名を決めていない・利用停止中なら null */
export async function publicUser(
  db: D1Database,
  publicId: string,
): Promise<{ id: number; public_id: string; display_name: string } | null> {
  return db
    .prepare(
      "SELECT id, public_id, display_name FROM users WHERE public_id = ? AND display_name IS NOT NULL AND banned_at IS NULL",
    )
    .bind(publicId)
    .first();
}

export type PublicVisit = {
  visited_on: string;
  nth: number;
  facility_slug: string;
  facility_name: string;
  prefecture_code: number;
  address: string;
  official_url: string;
  lat: number | null;
  lng: number | null;
};

/** 公開する訪問履歴。メモと感想は含めない（感想は訪問レポートとして別に公開する） */
export async function publicVisitsOf(db: D1Database, userId: number): Promise<PublicVisit[]> {
  const { results } = await db
    .prepare(
      `SELECT v.visited_on, f.slug AS facility_slug, f.name AS facility_name, f.prefecture_code, f.address, f.official_url,
              f.lat, f.lng,
              ROW_NUMBER() OVER (PARTITION BY v.facility_id ORDER BY v.visited_on, v.id) AS nth
         FROM visits v JOIN facilities f ON f.id = v.facility_id
        WHERE v.user_id = ?
        ORDER BY v.visited_on DESC, v.id DESC`,
    )
    .bind(userId)
    .all<PublicVisit>();
  return results;
}

/** 施設の slug ごとの訪問回数（ブラウザ側の地図に渡す） */
export async function visitCountsBySlugOf(db: D1Database, userId: number): Promise<Record<string, number>> {
  const { results } = await db
    .prepare(
      "SELECT f.slug, COUNT(*) AS n FROM visits v JOIN facilities f ON f.id = v.facility_id WHERE v.user_id = ? GROUP BY f.slug",
    )
    .bind(userId)
    .all<{ slug: string; n: number }>();
  return Object.fromEntries(results.map((r) => [r.slug, r.n]));
}

/**
 * アザラシ図鑑：訪問した日にその施設に在籍していた個体の種と、訪問した施設が飼育している種。
 * 個体の登録がそろっていない施設でも、行けば図鑑が埋まるようにするため、飼育している種も数える。
 */
export async function metSpeciesOf(db: D1Database, userId: number): Promise<Map<number, number>> {
  const { results } = await db
    .prepare(
      `SELECT species_id, COUNT(DISTINCT facility_id) AS facilities
         FROM (
           SELECT s.species_id, v.facility_id
             FROM visits v
             JOIN residences r ON r.facility_id = v.facility_id
               AND (r.start_date IS NULL OR substr(v.visited_on, 1, length(r.start_date)) >= r.start_date)
               AND (r.end_date IS NULL OR substr(v.visited_on, 1, length(r.end_date)) <= r.end_date)
             JOIN seals s ON s.id = r.seal_id
               AND (s.death_date IS NULL OR substr(v.visited_on, 1, length(s.death_date)) <= s.death_date)
            WHERE v.user_id = ?1
           UNION
           SELECT fs.species_id, v.facility_id
             FROM visits v
             JOIN facility_species fs ON fs.facility_id = v.facility_id
            WHERE v.user_id = ?1
         )
        GROUP BY species_id`,
    )
    .bind(userId)
    .all<{ species_id: number; facilities: number }>();
  return new Map(results.map((r) => [r.species_id, r.facilities]));
}

export type VisitReport = {
  id: number;
  public_comment: string;
  visited_on: string;
  user_public_id: string;
  display_name: string;
  nth: number;
};

/** 施設ページの訪問レポート（公開された感想） */
export async function visitReportsAt(db: D1Database, facilityId: number, limit = 20): Promise<VisitReport[]> {
  const { results } = await db
    .prepare(
      `SELECT * FROM (
         SELECT v.id, u.public_id AS user_public_id, v.public_comment, v.comment_status, v.visited_on, u.display_name,
                ROW_NUMBER() OVER (PARTITION BY v.user_id ORDER BY v.visited_on, v.id) AS nth
           FROM visits v JOIN users u ON u.id = v.user_id
          WHERE v.facility_id = ? AND u.banned_at IS NULL
       ) WHERE public_comment != '' AND comment_status = 'published'
       ORDER BY visited_on DESC, id DESC LIMIT ?`,
    )
    .bind(facilityId, limit)
    .all<VisitReport>();
  return results;
}

export type PhotoView = {
  id: string;
  visit_id: number;
  status: string;
  hidden_reason: string;
  created_at: string;
  display_name: string;
  user_id: number;
  user_public_id: string;
  facility_name: string;
  facility_slug: string;
  visited_on: string;
};

const PHOTO_SQL = `
  SELECT p.*, u.public_id AS user_public_id, u.display_name, f.name AS facility_name, f.slug AS facility_slug, v.visited_on
    FROM photos p
    JOIN users u ON u.id = p.user_id
    JOIN visits v ON v.id = p.visit_id
    JOIN facilities f ON f.id = v.facility_id`;

export async function photosAtFacility(db: D1Database, facilityId: number, limit = 24): Promise<PhotoView[]> {
  const { results } = await db
    .prepare(
      `${PHOTO_SQL} WHERE v.facility_id = ? AND p.status = 'published' AND u.banned_at IS NULL ORDER BY p.created_at DESC LIMIT ?`,
    )
    .bind(facilityId, limit)
    .all<PhotoView>();
  return results;
}

export async function photosOfSeal(db: D1Database, sealId: number, limit = 24): Promise<PhotoView[]> {
  const { results } = await db
    .prepare(
      `${PHOTO_SQL} JOIN photo_seals ps ON ps.photo_id = p.id
        WHERE ps.seal_id = ? AND p.status = 'published' AND u.banned_at IS NULL ORDER BY p.created_at DESC LIMIT ?`,
    )
    .bind(sealId, limit)
    .all<PhotoView>();
  return results;
}

/** 新しく投稿された写真。施設や個体を問わない */
export async function recentPhotos(db: D1Database, limit = 12): Promise<PhotoView[]> {
  const { results } = await db
    .prepare(`${PHOTO_SQL} WHERE p.status = 'published' AND u.banned_at IS NULL ORDER BY p.created_at DESC LIMIT ?`)
    .bind(limit)
    .all<PhotoView>();
  return results;
}

/** その種の写真。写っている個体の種か、直接付けた種で決まる。どちらも付いていない写真は、種が分からないので含めない */
export async function photosOfSpecies(db: D1Database, speciesId: number, limit = 24): Promise<PhotoView[]> {
  const { results } = await db
    .prepare(
      `${PHOTO_SQL}
        WHERE p.id IN (SELECT ps.photo_id FROM photo_seals ps JOIN seals s ON s.id = ps.seal_id WHERE s.species_id = ?1
                       UNION SELECT photo_id FROM photo_species WHERE species_id = ?1)
          AND p.status = 'published' AND u.banned_at IS NULL ORDER BY p.created_at DESC LIMIT ?2`,
    )
    .bind(speciesId, limit)
    .all<PhotoView>();
  return results;
}

export async function getPhoto(
  db: D1Database,
  id: string,
): Promise<{ id: string; user_id: number; facility_id: number; facility_name: string; visited_on: string } | null> {
  return db
    .prepare(
      `SELECT p.id, p.user_id, v.facility_id, f.name AS facility_name, v.visited_on
         FROM photos p JOIN visits v ON v.id = p.visit_id JOIN facilities f ON f.id = v.facility_id
        WHERE p.id = ?`,
    )
    .bind(id)
    .first();
}

/** 写真に写っている個体 */
export type TaggableSeal = { id: number; name: string; species_id: number };

export async function sealsInPhoto(db: D1Database, photoId: string): Promise<TaggableSeal[]> {
  const { results } = await db
    .prepare(
      "SELECT s.id, s.name, s.species_id FROM photo_seals ps JOIN seals s ON s.id = ps.seal_id WHERE ps.photo_id = ? ORDER BY s.name_kana",
    )
    .bind(photoId)
    .all<TaggableSeal>();
  return results;
}

/** 写真に直接付けた種（どの子かまでは分からない写真の種） */
export async function speciesIdsInPhoto(db: D1Database, photoId: string): Promise<number[]> {
  const { results } = await db
    .prepare("SELECT species_id FROM photo_species WHERE photo_id = ?")
    .bind(photoId)
    .all<{ species_id: number }>();
  return results.map((r) => r.species_id);
}

/** その日にその施設にいた個体（写真に写っている子の候補） */
export async function sealsAt(db: D1Database, facilityId: number, on: string): Promise<TaggableSeal[]> {
  const { results } = await db
    .prepare(
      `SELECT s.id, s.name, s.species_id FROM residences r JOIN seals s ON s.id = r.seal_id
        WHERE r.facility_id = ?1
          AND (r.start_date IS NULL OR substr(?2, 1, length(r.start_date)) >= r.start_date)
          AND (r.end_date IS NULL OR substr(?2, 1, length(r.end_date)) <= r.end_date)
          AND (s.death_date IS NULL OR substr(?2, 1, length(s.death_date)) <= s.death_date)
        ORDER BY s.name_kana`,
    )
    .bind(facilityId, on)
    .all<TaggableSeal>();
  return results;
}

export type PhotoTagGroup = { id: number; slug: string; name_ja: string; seals: { id: number; name: string }[] };

/**
 * 写真に付けられる種と個体の候補を、種ごとにまとめる。
 * 種は、施設が飼育している種と、その日にその施設にいた個体の種。個体が未登録の施設でも種は選べる
 */
export async function photoTagOptions(db: D1Database, facilityId: number, on: string): Promise<PhotoTagGroup[]> {
  const [species, kept, seals] = await Promise.all([
    listSpecies(db),
    facilitySpecies(db, facilityId),
    sealsAt(db, facilityId, on),
  ]);
  return groupPhotoTags(
    species,
    kept.map((k) => k.species_id),
    seals,
  );
}

/** 種の並び順にそろえて、個体を種ごとに分ける。speciesIds の種は、個体がいなくても入れる */
export function groupPhotoTags(species: Species[], speciesIds: number[], seals: TaggableSeal[]): PhotoTagGroup[] {
  const wanted = new Set([...speciesIds, ...seals.map((s) => s.species_id)]);
  return species
    .filter((sp) => wanted.has(sp.id))
    .map((sp) => ({
      id: sp.id,
      slug: sp.slug,
      name_ja: sp.name_ja,
      seals: seals.filter((s) => s.species_id === sp.id).map((s) => ({ id: s.id, name: s.name })),
    }));
}

/**
 * 写真に写っている子と種を、送られてきたものでまるごと置き換える文。
 * 種は、同じ種の個体が付いていないときだけ持つ（個体から分かるため）
 */
export function replacePhotoTags(
  db: D1Database,
  photoId: string,
  sealIds: number[],
  speciesIds: number[],
): D1PreparedStatement[] {
  return [
    db.prepare("DELETE FROM photo_seals WHERE photo_id = ?").bind(photoId),
    db.prepare("DELETE FROM photo_species WHERE photo_id = ?").bind(photoId),
    ...sealIds.map((sealId) =>
      db
        .prepare("INSERT OR IGNORE INTO photo_seals (photo_id, seal_id) SELECT ?, id FROM seals WHERE id = ?")
        .bind(photoId, sealId),
    ),
    ...speciesIds.map((speciesId) =>
      db
        .prepare(
          `INSERT OR IGNORE INTO photo_species (photo_id, species_id)
           SELECT ?1, sp.id FROM species sp
            WHERE sp.id = ?2
              AND NOT EXISTS (SELECT 1 FROM photo_seals ps JOIN seals s ON s.id = ps.seal_id WHERE ps.photo_id = ?1 AND s.species_id = sp.id)`,
        )
        .bind(photoId, speciesId),
    ),
  ];
}

export async function photosOfUser(db: D1Database, userId: number): Promise<PhotoView[]> {
  const { results } = await db
    .prepare(`${PHOTO_SQL} WHERE p.user_id = ? ORDER BY p.created_at DESC`)
    .bind(userId)
    .all<PhotoView>();
  return results;
}

export type SealCommentView = {
  id: number;
  user_id: number;
  user_public_id: string;
  body: string;
  status: string;
  created_at: string;
  display_name: string;
  visited_on: string | null;
};

export async function sealCommentsOf(db: D1Database, sealId: number): Promise<SealCommentView[]> {
  const { results } = await db
    .prepare(
      `SELECT c.id, c.user_id, u.public_id AS user_public_id, c.body, c.status, c.created_at, u.display_name, v.visited_on
         FROM seal_comments c
         JOIN users u ON u.id = c.user_id
         LEFT JOIN visits v ON v.id = c.visit_id
        WHERE c.seal_id = ? AND c.status = 'published' AND u.banned_at IS NULL
        ORDER BY c.created_at DESC, c.id DESC`,
    )
    .bind(sealId)
    .all<SealCommentView>();
  return results;
}

export async function isFavoriteSeal(db: D1Database, userId: number, sealId: number): Promise<boolean> {
  return !!(await db
    .prepare("SELECT 1 AS x FROM seal_favorites WHERE user_id = ? AND seal_id = ?")
    .bind(userId, sealId)
    .first("x"));
}

export async function isFavoriteFacility(db: D1Database, userId: number, facilityId: number): Promise<boolean> {
  return !!(await db
    .prepare("SELECT 1 AS x FROM facility_favorites WHERE user_id = ? AND facility_id = ?")
    .bind(userId, facilityId)
    .first("x"));
}

export async function favoriteSealsOf(db: D1Database, userId: number): Promise<SealSummary[]> {
  const { results } = await db
    .prepare(
      `${SEAL_SUMMARY_SQL} JOIN seal_favorites fav ON fav.seal_id = s.id WHERE fav.user_id = ? ORDER BY fav.created_at`,
    )
    .bind(userId)
    .all<SealSummary>();
  return results;
}

export async function favoriteFacilitiesOf(db: D1Database, userId: number): Promise<FacilityCard[]> {
  const ids = new Set(
    (
      await db
        .prepare("SELECT facility_id FROM facility_favorites WHERE user_id = ?")
        .bind(userId)
        .all<{ facility_id: number }>()
    ).results.map((r) => r.facility_id),
  );
  return (await facilityCards(db)).filter((f) => ids.has(f.id));
}

export type SealProposal = {
  id: number;
  user_id: number;
  status: "pending" | "approved" | "rejected";
  name: string;
  name_kana: string;
  species_id: number;
  sex: string;
  birth_date: string | null;
  birth_date_estimated: number;
  facility_id: number;
  /** captive_here は提案した施設（いまいる施設）で生まれたこと。captive はほかの施設で生まれたこと */
  birth_origin: "captive_here" | "captive" | "wild" | "unknown";
  father_id: number | null;
  mother_id: number | null;
  description: string;
  sources: string;
  note: string;
  review_note: string;
  seal_id: number | null;
  created_at: string;
  reviewed_at: string | null;
};

export type SealProposalView = SealProposal & {
  species_name: string;
  facility_name: string;
  proposer_name: string | null;
  father_name: string | null;
  mother_name: string | null;
};

const PROPOSAL_VIEW_SQL = `
  SELECT p.*, sp.name_ja AS species_name, f.name AS facility_name, u.display_name AS proposer_name,
         fa.name AS father_name, mo.name AS mother_name
    FROM seal_proposals p
    JOIN species sp ON sp.id = p.species_id
    JOIN facilities f ON f.id = p.facility_id
    JOIN users u ON u.id = p.user_id
    LEFT JOIN seals fa ON fa.id = p.father_id
    LEFT JOIN seals mo ON mo.id = p.mother_id`;

export async function proposalsOf(db: D1Database, userId: number): Promise<SealProposalView[]> {
  const { results } = await db
    .prepare(`${PROPOSAL_VIEW_SQL} WHERE p.user_id = ? ORDER BY p.created_at DESC, p.id DESC`)
    .bind(userId)
    .all<SealProposalView>();
  return results;
}

/** 管理画面の一覧：承認待ちを古い順に、そのあとに処理済みを新しい順に */
export async function listProposals(db: D1Database, limit = 100): Promise<SealProposalView[]> {
  const { results } = await db
    .prepare(
      `${PROPOSAL_VIEW_SQL}
        ORDER BY p.status = 'pending' DESC,
                 CASE WHEN p.status = 'pending' THEN p.created_at END ASC,
                 COALESCE(p.reviewed_at, p.created_at) DESC, p.id DESC
        LIMIT ?`,
    )
    .bind(limit)
    .all<SealProposalView>();
  return results;
}

export async function countPendingProposals(db: D1Database): Promise<number> {
  return (
    (await db.prepare(`SELECT COUNT(*) AS n FROM seal_proposals WHERE status = 'pending'`).first<number>("n")) ?? 0
  );
}

export async function getProposal(db: D1Database, id: number): Promise<SealProposalView | null> {
  return db.prepare(`${PROPOSAL_VIEW_SQL} WHERE p.id = ?`).bind(id).first<SealProposalView>();
}

/** 個体の名前か読みが、与えた名前のどれかと近い（表記ゆれをそろえて、一方が他方を含む） */
export function isNameClose(s: Pick<Seal, "name" | "name_kana">, names: string[]): boolean {
  const keys = names.map(normalizeForSearch).filter(Boolean);
  return [s.name, s.name_kana]
    .map(normalizeForSearch)
    .filter(Boolean)
    .some((x) => keys.some((k) => x.includes(k) || k.includes(x)));
}

/**
 * 登録提案と重なっていそうな個体（管理者の確認用）。同じ種のうち、名前か読みが近い個体と、
 * 同じ施設にいまいる個体を返す（名前が近いものを先に）
 */
export async function similarSeals(
  db: D1Database,
  p: { name: string; name_kana: string; species_id: number; facility_id: number },
): Promise<(Omit<SealSummary, "photo_id"> & { facility_id: number | null; close: boolean })[]> {
  const { results } = await db
    .prepare(
      `SELECT s.*, sp.name_ja AS species_name, sp.slug AS species_slug, f.slug AS facility_slug, f.name AS facility_name, f.id AS facility_id
         FROM seals s
         JOIN species sp ON sp.id = s.species_id
         LEFT JOIN residences r ON r.seal_id = s.id AND r.is_latest = 1
         LEFT JOIN facilities f ON f.id = r.facility_id
        WHERE s.species_id = ?`,
    )
    .bind(p.species_id)
    .all<Omit<SealSummary, "photo_id"> & { facility_id: number | null }>();
  return results
    .map((s) => ({ ...s, close: isNameClose(s, [p.name, p.name_kana]) }))
    .filter((s) => s.close || (s.facility_id === p.facility_id && !s.death_date))
    .sort((a, b) => Number(b.close) - Number(a.close) || a.name_kana.localeCompare(b.name_kana, "ja"));
}

// ---- ニュース ----

export type NewsView = {
  id: number;
  url: string;
  published_on: string;
  title: string;
  source: string;
  facilities: { slug: string; name: string }[];
  seals: { id: number; name: string }[];
  species: { slug: string; name_ja: string }[];
};

type NewsRow = { id: number; url: string; published_on: string; title: string; source: string };

/** ニュースの行に、結びついた施設・個体・種を添える */
async function withNewsLinks(db: D1Database, rows: NewsRow[]): Promise<NewsView[]> {
  if (rows.length === 0) return [];
  // 件数が多くても bind の数の上限に当たらないよう、ID は JSON の配列で渡す
  const ids = JSON.stringify(rows.map((r) => r.id));
  const [facilities, seals, species] = await db.batch([
    db
      .prepare(
        `SELECT nf.news_id, f.slug, f.name FROM news_facilities nf JOIN facilities f ON f.id = nf.facility_id
        WHERE nf.news_id IN (SELECT value FROM json_each(?)) ORDER BY f.name_kana`,
      )
      .bind(ids),
    db
      .prepare(
        `SELECT ns.news_id, s.id, s.name FROM news_seals ns JOIN seals s ON s.id = ns.seal_id
        WHERE ns.news_id IN (SELECT value FROM json_each(?)) ORDER BY s.name_kana`,
      )
      .bind(ids),
    db
      .prepare(
        `SELECT nsp.news_id, sp.slug, sp.name_ja FROM news_species nsp JOIN species sp ON sp.id = nsp.species_id
        WHERE nsp.news_id IN (SELECT value FROM json_each(?)) ORDER BY sp.sort_order`,
      )
      .bind(ids),
  ]);
  const group = <T extends { news_id: number }>(list: T[]) => {
    const m = new Map<number, Omit<T, "news_id">[]>();
    for (const { news_id, ...rest } of list) m.set(news_id, [...(m.get(news_id) ?? []), rest]);
    return m;
  };
  const f = group(facilities.results as { news_id: number; slug: string; name: string }[]);
  const s = group(seals.results as { news_id: number; id: number; name: string }[]);
  const sp = group(species.results as { news_id: number; slug: string; name_ja: string }[]);
  return rows.map((r) => ({
    ...r,
    facilities: f.get(r.id) ?? [],
    seals: s.get(r.id) ?? [],
    species: sp.get(r.id) ?? [],
  }));
}

/** 新しいニュース。同じ日は登録の順（ファイルの行の順）の逆にする */
export async function recentNews(db: D1Database, limit: number): Promise<NewsView[]> {
  const { results } = await db
    .prepare("SELECT id, url, published_on, title, source FROM news ORDER BY published_on DESC, id DESC LIMIT ?")
    .bind(limit)
    .all<NewsRow>();
  return withNewsLinks(db, results);
}

/** ニュースの一覧の 1 ページ分（新しい順）と、全体の件数。year を渡すとその年に絞る */
export async function newsPage(
  db: D1Database,
  { year, offset, limit }: { year?: number; offset: number; limit: number },
): Promise<{ news: NewsView[]; total: number }> {
  // 年で絞らないときは、すべての日付を含む範囲にする
  const range = year === undefined ? ["0000-01-01", "9999-12-31"] : [`${year}-01-01`, `${year + 1}-01-01`];
  const where = "WHERE published_on >= ? AND published_on < ?";
  const [rows, count] = await db.batch([
    db
      .prepare(
        `SELECT id, url, published_on, title, source FROM news ${where} ORDER BY published_on DESC, id DESC LIMIT ? OFFSET ?`,
      )
      .bind(...range, limit, offset),
    db.prepare(`SELECT count(*) AS total FROM news ${where}`).bind(...range),
  ]);
  const total = (count.results[0] as { total: number }).total;
  return { news: await withNewsLinks(db, rows.results as NewsRow[]), total };
}

/** ニュースのある年（新しい順） */
export async function newsYears(db: D1Database): Promise<number[]> {
  const { results } = await db
    .prepare(`SELECT DISTINCT CAST(substr(published_on, 1, 4) AS INTEGER) AS year FROM news ORDER BY year DESC`)
    .all<{ year: number }>();
  return results.map((r) => r.year);
}

/** 施設に結びついたニュース（新しい順） */
export async function newsOfFacility(db: D1Database, facilityId: number, limit = 5): Promise<NewsView[]> {
  const { results } = await db
    .prepare(
      `SELECT n.id, n.url, n.published_on, n.title, n.source FROM news n JOIN news_facilities nf ON nf.news_id = n.id
        WHERE nf.facility_id = ? ORDER BY n.published_on DESC, n.id DESC LIMIT ?`,
    )
    .bind(facilityId, limit)
    .all<NewsRow>();
  return withNewsLinks(db, results);
}

/** 個体に結びついたニュース（新しい順） */
export async function newsOfSeal(db: D1Database, sealId: number, limit = 5): Promise<NewsView[]> {
  const { results } = await db
    .prepare(
      `SELECT n.id, n.url, n.published_on, n.title, n.source FROM news n JOIN news_seals ns ON ns.news_id = n.id
        WHERE ns.seal_id = ? ORDER BY n.published_on DESC, n.id DESC LIMIT ?`,
    )
    .bind(sealId, limit)
    .all<NewsRow>();
  return withNewsLinks(db, results);
}
