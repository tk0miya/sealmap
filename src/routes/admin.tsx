import { type Context, Hono } from "hono";
import type { Child } from "hono/jsx";
import type { AppEnv } from "../env";
import { currentUser, requireAdmin } from "../lib/auth";
import { formatPartialDate, periodsOverlap, todayJst } from "../lib/dates";
import { FormError, oneOf, optionalInt, optionalNumber, partialDate, slug, text } from "../lib/form";
import {
  BIRTH_ORIGIN,
  END_REASON,
  FACILITY_KIND,
  FACILITY_STATUS,
  PROPOSAL_BIRTH_ORIGIN,
  SEX,
  START_REASON,
} from "../lib/labels";
import { must } from "../lib/must";
import { PREFECTURES } from "../lib/prefectures";
import * as q from "../lib/queries";
import { photoUrl } from "../views/components";
import { Layout } from "../views/layout";

export const adminRoutes = new Hono<AppEnv>();
adminRoutes.use("/admin", requireAdmin);
adminRoutes.use("/admin/*", requireAdmin);

type Section = "facilities" | "seals" | "proposals" | "species" | "posts" | "users";

async function Shell({
  c,
  title,
  section,
  children,
  error,
}: {
  c: Context<AppEnv>;
  title: string;
  section: Section;
  children: Child;
  error?: string;
}) {
  const cur = (s: Section) => (s === section ? "page" : undefined);
  const pending = await q.countPendingProposals(c.env.DB);
  return (
    <Layout title={`${title}（管理）`} user={c.get("user")}>
      <div class="admin-layout">
        <nav class="admin-nav" aria-label="管理メニュー">
          <a href="/admin/facilities" aria-current={cur("facilities")}>
            施設
          </a>
          <a href="/admin/seals" aria-current={cur("seals")}>
            個体
          </a>
          <a href="/admin/proposals" aria-current={cur("proposals")}>
            登録提案
            {pending > 0 && (
              <span class="nav-badge">
                <span class="visually-hidden">承認待ち </span>
                {pending}
                <span class="visually-hidden"> 件</span>
              </span>
            )}
          </a>
          <a href="/admin/species" aria-current={cur("species")}>
            種
          </a>
          <a href="/admin/posts" aria-current={cur("posts")}>
            投稿の管理
          </a>
          <a href="/admin/users" aria-current={cur("users")}>
            ユーザー
          </a>
        </nav>
        <div class="admin-main">
          <h1>{title}</h1>
          {error && (
            <p class="notice error" role="alert">
              {error}
            </p>
          )}
          {children}
        </div>
      </div>
    </Layout>
  );
}

type Form = Record<string, string | File | (string | File)[]>;

/** 入力エラーはフォームを再表示し、それ以外の例外はそのまま投げる */
async function handle(
  c: Context<AppEnv>,
  action: (form: Form) => Promise<Response>,
  rerender: (form: Form, error: string) => Promise<Response>,
) {
  const form = await c.req.parseBody({ all: true });
  try {
    return await action(form);
  } catch (e) {
    if (e instanceof FormError) return rerender(form, e.message);
    if (e instanceof Error && /UNIQUE constraint failed: \w+\.slug/.test(e.message))
      return rerender(form, "このスラッグはすでに使われています");
    throw e;
  }
}

const val = (form: Form | undefined, key: string, fallback: unknown = ""): string => {
  if (form && typeof form[key] === "string") return form[key] as string;
  return fallback === null || fallback === undefined ? "" : String(fallback);
};

adminRoutes.get("/admin", (c) => c.redirect("/admin/facilities"));

// ---- 種 ----

adminRoutes.get("/admin/species", async (c) => {
  const species = await q.listSpecies(c.env.DB);
  return c.html(
    <Shell c={c} title="種" section="species">
      <div>
        <a class="btn" href="/admin/species/new">
          種を追加
        </a>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>表示順</th>
              <th>和名</th>
              <th>学名</th>
              <th>スラッグ</th>
            </tr>
          </thead>
          <tbody>
            {species.map((s) => (
              <tr>
                <td>{s.sort_order}</td>
                <td>
                  <a href={`/admin/species/${s.id}`}>{s.name_ja}</a>
                </td>
                <td>
                  <i>{s.name_latin}</i>
                </td>
                <td>{s.slug}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Shell>,
  );
});

function SpeciesForm({ action, form, s }: { action: string; form?: Form; s?: q.Species }) {
  const v = (k: keyof q.Species) => val(form, k, s?.[k]);
  return (
    <form method="post" action={action} class="card form">
      <div class="form-grid">
        <label class="field">
          和名
          <input type="text" name="name_ja" value={v("name_ja")} required />
        </label>
        <label class="field">
          学名
          <input type="text" name="name_latin" value={v("name_latin")} />
        </label>
        <label class="field">
          スラッグ
          <input type="text" name="slug" value={v("slug")} required />
        </label>
        <label class="field">
          表示順
          <input type="number" name="sort_order" value={v("sort_order") || "0"} />
        </label>
        <label class="field full">
          解説
          <textarea name="description" rows={5}>
            {v("description")}
          </textarea>
          <span class="hint">特徴・分布・見分け方などを自由に</span>
        </label>
      </div>
      <div>
        <button class="btn" type="submit">
          保存
        </button>
      </div>
    </form>
  );
}

function readSpecies(form: Form) {
  return [
    slug(form),
    text(form, "name_ja", { required: true, max: 50, label: "和名" }),
    text(form, "name_latin", { max: 100 }),
    text(form, "description", { max: 2000 }),
    optionalInt(form, "sort_order") ?? 0,
  ];
}

adminRoutes.get("/admin/species/new", (c) =>
  c.html(
    <Shell c={c} title="種を追加" section="species">
      <SpeciesForm action="/admin/species/new" />
    </Shell>,
  ),
);
adminRoutes.post("/admin/species/new", (c) =>
  handle(
    c,
    async (form) => {
      await c.env.DB.prepare(
        "INSERT INTO species (slug, name_ja, name_latin, description, sort_order) VALUES (?, ?, ?, ?, ?)",
      )
        .bind(...readSpecies(form))
        .run();
      return c.redirect("/admin/species");
    },
    async (form, error) =>
      c.html(
        <Shell c={c} title="種を追加" section="species" error={error}>
          <SpeciesForm action="/admin/species/new" form={form} />
        </Shell>,
        400,
      ),
  ),
);
adminRoutes.get("/admin/species/:id{[0-9]+}", async (c) => {
  const s = await c.env.DB.prepare("SELECT * FROM species WHERE id = ?")
    .bind(Number(c.req.param("id")))
    .first<q.Species>();
  if (!s) return c.notFound();
  return c.html(
    <Shell c={c} title={`種を編集：${s.name_ja}`} section="species">
      <SpeciesForm action={`/admin/species/${s.id}`} s={s} />
    </Shell>,
  );
});
adminRoutes.post("/admin/species/:id{[0-9]+}", (c) =>
  handle(
    c,
    async (form) => {
      await c.env.DB.prepare(
        `UPDATE species SET slug = ?, name_ja = ?, name_latin = ?, description = ?, sort_order = ?, updated_at = datetime('now') WHERE id = ?`,
      )
        .bind(...readSpecies(form), Number(c.req.param("id")))
        .run();
      return c.redirect("/admin/species");
    },
    async (form, error) =>
      c.html(
        <Shell c={c} title="種を編集" section="species" error={error}>
          <SpeciesForm action={`/admin/species/${c.req.param("id")}`} form={form} />
        </Shell>,
        400,
      ),
  ),
);

// ---- 施設 ----

adminRoutes.get("/admin/facilities", async (c) => {
  const facilities = await q.listFacilities(c.env.DB);
  return c.html(
    <Shell c={c} title="施設" section="facilities">
      <div>
        <a class="btn" href="/admin/facilities/new">
          施設を追加
        </a>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>施設名</th>
              <th>都道府県</th>
              <th>状況</th>
              <th>最終確認日</th>
              <th>更新</th>
            </tr>
          </thead>
          <tbody>
            {facilities.map((f) => (
              <tr>
                <td>
                  <a href={`/admin/facilities/${f.id}`}>{f.name}</a>
                </td>
                <td>{PREFECTURES[f.prefecture_code - 1]?.name}</td>
                <td>{FACILITY_STATUS[f.status]}</td>
                <td>{f.last_verified_on ?? "—"}</td>
                <td>{f.updated_at.slice(0, 10)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Shell>,
  );
});

function FacilityForm({
  action,
  form,
  f,
  species,
  selected,
}: {
  action: string;
  form?: Form;
  f?: q.Facility;
  species: q.Species[];
  selected: number[];
}) {
  const v = (k: keyof q.Facility) => val(form, k, f?.[k]);
  return (
    <form method="post" action={action} class="card form">
      <div class="form-grid">
        <label class="field">
          施設名
          <input type="text" name="name" value={v("name")} required />
        </label>
        <label class="field">
          読み（ひらがな）
          <input type="text" name="name_kana" value={v("name_kana")} />
        </label>
        <label class="field">
          スラッグ
          <input type="text" name="slug" value={v("slug")} required />
          <span class="hint">URL に使います（例：kita-misaki）</span>
        </label>
        <label class="field">
          種別
          <select name="kind">
            {Object.entries(FACILITY_KIND).map(([k, l]) => (
              <option value={k} selected={v("kind") === k}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label class="field">
          都道府県
          <select name="prefecture_code">
            {PREFECTURES.map((p) => (
              <option value={String(p.code)} selected={v("prefecture_code") === String(p.code)}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label class="field">
          営業状況
          <select name="status">
            {Object.entries(FACILITY_STATUS).map(([k, l]) => (
              <option value={k} selected={v("status") === k}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label class="field full">
          住所
          <input type="text" name="address" value={v("address")} />
        </label>
        <label class="field">
          緯度
          <input type="text" name="lat" value={v("lat")} inputmode="decimal" />
        </label>
        <label class="field">
          経度
          <input type="text" name="lng" value={v("lng")} inputmode="decimal" />
        </label>
        <label class="field full">
          公式サイト
          <input type="url" name="official_url" value={v("official_url")} />
        </label>
        <label class="field full">
          紹介文
          <textarea name="description" rows={3}>
            {v("description")}
          </textarea>
        </label>
        <fieldset class="full" style="border:0;margin:0;padding:0">
          <legend style="font-size:14px;font-weight:700;margin-bottom:6px">飼育している種</legend>
          <div class="chips">
            {species.map((sp) => (
              <label class="check" style="min-height:auto">
                <input type="checkbox" name="species" value={String(sp.id)} checked={selected.includes(sp.id)} />{" "}
                {sp.name_ja}
              </label>
            ))}
          </div>
          <span class="small muted">
            個体の登録とは別に、会える種として表示します。個体を在籍させると自動でチェックが付きます。
          </span>
        </fieldset>
        <label class="field">
          展示の特徴
          <input type="text" name="features" value={v("features")} placeholder="屋外プール、水中窓" />
        </label>
        <label class="field full">
          出典
          <textarea name="sources" rows={3}>
            {v("sources")}
          </textarea>
          <span class="hint">URL とメモを自由に</span>
        </label>
        <label class="field">
          最終確認日
          <input type="text" name="last_verified_on" value={v("last_verified_on")} placeholder="YYYY-MM-DD" />
        </label>
      </div>
      <div>
        <button class="btn" type="submit">
          保存
        </button>
      </div>
    </form>
  );
}

function readFacility(form: Form) {
  const lat = optionalNumber(form, "lat", "緯度");
  const lng = optionalNumber(form, "lng", "経度");
  if ((lat === null) !== (lng === null)) throw new FormError("緯度と経度は両方入力してください");
  if (lat !== null && lng !== null && (lat < 20 || lat > 46 || lng < 122 || lng > 154))
    throw new FormError("緯度経度が日本の範囲外です");
  const url = text(form, "official_url", { max: 500 });
  if (url && !/^https?:\/\//.test(url)) throw new FormError("公式サイトは http(s):// から入力してください");
  const pref = optionalInt(form, "prefecture_code");
  if (!pref || pref < 1 || pref > 47) throw new FormError("都道府県を選んでください");
  return [
    slug(form),
    text(form, "name", { required: true, max: 100, label: "施設名" }),
    text(form, "name_kana", { max: 100 }),
    oneOf(form, "kind", ["aquarium", "zoo", "other"] as const, "種別"),
    pref,
    text(form, "address", { max: 200 }),
    lat,
    lng,
    url,
    oneOf(form, "status", ["open", "suspended", "closed"] as const, "営業状況"),
    text(form, "description", { max: 2000 }),
    text(form, "features", { max: 200 }),
    text(form, "sources", { max: 4000 }),
    partialDate(form, "last_verified_on", "最終確認日"),
  ];
}

const FACILITY_COLS =
  "slug, name, name_kana, kind, prefecture_code, address, lat, lng, official_url, status, description, features, sources, last_verified_on";

/** 施設が飼育している種。チェックボックスの値（種の id）を読む */
function readSpeciesIds(form: Form): number[] {
  const raw = form.species;
  const values = Array.isArray(raw) ? raw : raw === undefined ? [] : [raw];
  return [
    ...new Set(
      values
        .filter((v): v is string => typeof v === "string")
        .map(Number)
        .filter(Number.isInteger),
    ),
  ];
}

async function saveFacilitySpecies(db: D1Database, facilityId: number, speciesIds: number[]) {
  await db.batch([
    db.prepare("DELETE FROM facility_species WHERE facility_id = ?").bind(facilityId),
    ...speciesIds.map((id) =>
      db
        .prepare(
          "INSERT OR IGNORE INTO facility_species (facility_id, species_id) SELECT ?, id FROM species WHERE id = ?",
        )
        .bind(facilityId, id),
    ),
  ]);
}

async function facilityFormPage(
  c: Context<AppEnv>,
  opts: { title: string; action: string; f?: q.Facility; form?: Form; error?: string; status?: 200 | 400 },
) {
  const species = await q.listSpecies(c.env.DB);
  const selected = opts.form
    ? readSpeciesIds(opts.form)
    : opts.f
      ? (await q.facilitySpecies(c.env.DB, opts.f.id)).map((r) => r.species_id)
      : [];
  return c.html(
    <Shell c={c} title={opts.title} section="facilities" error={opts.error}>
      {opts.f && <a href={`/facilities/${opts.f.slug}`}>公開ページ →</a>}
      <FacilityForm action={opts.action} f={opts.f} form={opts.form} species={species} selected={selected} />
    </Shell>,
    opts.status ?? 200,
  );
}

adminRoutes.get("/admin/facilities/new", (c) =>
  facilityFormPage(c, { title: "施設を追加", action: "/admin/facilities/new" }),
);
adminRoutes.post("/admin/facilities/new", (c) =>
  handle(
    c,
    async (form) => {
      const id = await c.env.DB.prepare(
        `INSERT INTO facilities (${FACILITY_COLS}) VALUES (${FACILITY_COLS.split(",")
          .map(() => "?")
          .join(", ")}) RETURNING id`,
      )
        .bind(...readFacility(form))
        .first<number>("id");
      await saveFacilitySpecies(c.env.DB, must(id, "追加した施設の ID"), readSpeciesIds(form));
      return c.redirect("/admin/facilities");
    },
    (form, error) =>
      facilityFormPage(c, { title: "施設を追加", action: "/admin/facilities/new", form, error, status: 400 }),
  ),
);
adminRoutes.get("/admin/facilities/:id{[0-9]+}", async (c) => {
  const f = await c.env.DB.prepare("SELECT * FROM facilities WHERE id = ?")
    .bind(Number(c.req.param("id")))
    .first<q.Facility>();
  if (!f) return c.notFound();
  return facilityFormPage(c, { title: `施設を編集：${f.name}`, action: `/admin/facilities/${f.id}`, f });
});
adminRoutes.post("/admin/facilities/:id{[0-9]+}", (c) => {
  const id = Number(c.req.param("id"));
  return handle(
    c,
    async (form) => {
      const sets = FACILITY_COLS.split(", ")
        .map((col) => `${col} = ?`)
        .join(", ");
      await c.env.DB.prepare(`UPDATE facilities SET ${sets}, updated_at = datetime('now') WHERE id = ?`)
        .bind(...readFacility(form), id)
        .run();
      await saveFacilitySpecies(c.env.DB, id, readSpeciesIds(form));
      return c.redirect("/admin/facilities");
    },
    (form, error) =>
      facilityFormPage(c, { title: "施設を編集", action: `/admin/facilities/${id}`, form, error, status: 400 }),
  );
});

// ---- 個体 ----

adminRoutes.get("/admin/seals", async (c) => {
  const seals = await q.listSeals(c.env.DB, { includeDead: true });
  return c.html(
    <Shell c={c} title="個体" section="seals">
      <div>
        <a class="btn" href="/admin/seals/new">
          個体を追加
        </a>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>名前</th>
              <th>種</th>
              <th>いまいる所</th>
              <th>最終確認日</th>
              <th>更新</th>
            </tr>
          </thead>
          <tbody>
            {seals.map((s) => (
              <tr>
                <td>
                  <a href={`/admin/seals/${s.id}`}>{s.name}</a>
                </td>
                <td>{s.species_name}</td>
                <td>{s.death_date ? `永眠（${s.death_date}）` : (s.facility_name ?? "—")}</td>
                <td>{s.last_verified_on ?? "—"}</td>
                <td>{s.updated_at.slice(0, 10)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Shell>,
  );
});

async function SealFormData(db: D1Database) {
  const [species, seals] = await Promise.all([q.listSpecies(db), q.listSeals(db, { includeDead: true })]);
  return { species, seals };
}

function SealForm({
  action,
  form,
  s,
  species,
  seals,
  children,
  submitLabel = "保存",
}: {
  action: string;
  form?: Form;
  s?: q.Seal;
  species: q.Species[];
  seals: q.SealSummary[];
  /** フォームの末尾に足す項目（登録提案の承認で在籍を入力するため） */
  children?: Child;
  submitLabel?: string;
}) {
  const v = (k: keyof q.Seal) => val(form, k, s?.[k]);
  const others = seals.filter((x) => x.id !== s?.id);
  const parentSelect = (name: "father_id" | "mother_id", sex: string) => (
    <select name={name}>
      <option value="">不明</option>
      {others
        .filter((x) => x.sex === sex || x.sex === "unknown")
        .map((x) => (
          <option value={String(x.id)} selected={v(name) === String(x.id)}>
            {x.name}（{x.species_name}・{x.facility_name ?? "—"}）
          </option>
        ))}
    </select>
  );
  return (
    <form method="post" action={action} class="card form">
      <div class="form-grid">
        <label class="field">
          名前
          <input type="text" name="name" value={v("name")} required />
        </label>
        <label class="field">
          読み（ひらがな）
          <input type="text" name="name_kana" value={v("name_kana")} />
        </label>
        <label class="field">
          種
          <select name="species_id">
            {species.map((sp) => (
              <option value={String(sp.id)} selected={v("species_id") === String(sp.id)}>
                {sp.name_ja}
              </option>
            ))}
          </select>
        </label>
        <label class="field">
          性別
          <select name="sex">
            {Object.entries(SEX).map(([k, l]) => (
              <option value={k} selected={v("sex") === k}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label class="field">
          生まれ
          <select name="birth_origin">
            {Object.entries(BIRTH_ORIGIN).map(([k, l]) => (
              <option value={k} selected={v("birth_origin") === k}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label class="field">
          生年月日
          <input type="text" name="birth_date" value={v("birth_date")} placeholder="YYYY / YYYY-MM / YYYY-MM-DD" />
        </label>
        <label class="check">
          <input type="checkbox" name="birth_date_estimated" value="1" checked={v("birth_date_estimated") === "1"} />{" "}
          生年月日は推定
        </label>
        <label class="field">
          死亡日
          <input type="text" name="death_date" value={v("death_date")} placeholder="存命なら空欄" />
        </label>
        {/* biome-ignore lint/a11y/noLabelWithoutControl: parentSelect() が label の中に select を描く */}
        <label class="field">父{parentSelect("father_id", "male")}</label>
        {/* biome-ignore lint/a11y/noLabelWithoutControl: parentSelect() が label の中に select を描く */}
        <label class="field">母{parentSelect("mother_id", "female")}</label>
        <label class="field full">
          紹介
          <textarea name="description" rows={4}>
            {v("description")}
          </textarea>
          <span class="hint">見分け方、性格、エピソードなどを自由に</span>
        </label>
        <label class="field full">
          出典
          <textarea name="sources" rows={3}>
            {v("sources")}
          </textarea>
          <span class="hint">URL とメモを自由に</span>
        </label>
        <label class="field">
          最終確認日
          <input type="text" name="last_verified_on" value={v("last_verified_on")} placeholder="YYYY-MM-DD" />
        </label>
      </div>
      {children}
      <div>
        <button class="btn" type="submit">
          {submitLabel}
        </button>
      </div>
    </form>
  );
}

function readSeal(form: Form, selfId?: number) {
  const fatherId = optionalInt(form, "father_id");
  const motherId = optionalInt(form, "mother_id");
  if (selfId !== undefined && (fatherId === selfId || motherId === selfId))
    throw new FormError("自分自身を親にはできません");
  if (fatherId !== null && fatherId === motherId) throw new FormError("父と母に同じ個体は選べません");
  const birth = partialDate(form, "birth_date", "生年月日");
  const death = partialDate(form, "death_date", "死亡日");
  if (birth && death && death < birth) throw new FormError("死亡日が生年月日より前になっています");
  return [
    text(form, "name", { required: true, max: 50, label: "名前" }),
    text(form, "name_kana", { max: 50 }),
    optionalInt(form, "species_id"),
    oneOf(form, "sex", ["male", "female", "unknown"] as const, "性別"),
    birth,
    text(form, "birth_date_estimated") === "1" ? 1 : 0,
    oneOf(form, "birth_origin", ["captive", "wild", "unknown"] as const, "生まれ"),
    death,
    fatherId,
    motherId,
    text(form, "description", { max: 2000 }),
    text(form, "sources", { max: 4000 }),
    partialDate(form, "last_verified_on", "最終確認日"),
  ];
}

const SEAL_COLS =
  "name, name_kana, species_id, sex, birth_date, birth_date_estimated, birth_origin, death_date, father_id, mother_id, description, sources, last_verified_on";

function insertSeal(db: D1Database, values: unknown[], where = "", whereValues: unknown[] = []) {
  return db
    .prepare(
      `INSERT INTO seals (${SEAL_COLS}) SELECT ${SEAL_COLS.split(",")
        .map(() => "?")
        .join(", ")} ${where}`,
    )
    .bind(...values, ...whereValues);
}

adminRoutes.get("/admin/seals/new", async (c) => {
  const data = await SealFormData(c.env.DB);
  return c.html(
    <Shell c={c} title="個体を追加" section="seals">
      <SealForm action="/admin/seals/new" {...data} />
    </Shell>,
  );
});
adminRoutes.post("/admin/seals/new", (c) =>
  handle(
    c,
    async (form) => {
      const { meta } = await insertSeal(c.env.DB, readSeal(form)).run();
      const id = meta.last_row_id;
      return c.redirect(`/admin/seals/${id}`);
    },
    async (form, error) => {
      const data = await SealFormData(c.env.DB);
      return c.html(
        <Shell c={c} title="個体を追加" section="seals" error={error}>
          <SealForm action="/admin/seals/new" form={form} {...data} />
        </Shell>,
        400,
      );
    },
  ),
);

async function sealEditPage(c: Context<AppEnv>, id: number, form?: Form, error?: string, status: 200 | 400 = 200) {
  const db = c.env.DB;
  const s = await db.prepare("SELECT * FROM seals WHERE id = ?").bind(id).first<q.Seal>();
  if (!s) return c.notFound();
  const [data, residences, facilities] = await Promise.all([
    SealFormData(db),
    q.residencesOf(db, id),
    q.listFacilities(db),
  ]);
  const ResidenceFields = ({ r }: { r?: q.Residence }) => (
    <>
      <select name="facility_id" aria-label="施設">
        {facilities.map((f) => (
          <option value={String(f.id)} selected={r?.facility_id === f.id}>
            {f.name}
          </option>
        ))}
      </select>
      <input type="text" name="start_date" value={r?.start_date ?? ""} placeholder="開始日" aria-label="開始日" />
      <select name="start_reason" aria-label="開始の理由">
        {Object.entries(START_REASON).map(([k, l]) => (
          <option value={k} selected={r?.start_reason === k}>
            {l}
          </option>
        ))}
      </select>
      <input
        type="text"
        name="end_date"
        value={r?.end_date ?? ""}
        placeholder="終了日（在籍中は空欄）"
        aria-label="終了日"
      />
      <select name="end_reason" aria-label="終了の理由">
        <option value="">—</option>
        {Object.entries(END_REASON).map(([k, l]) => (
          <option value={k} selected={r?.end_reason === k}>
            {l}
          </option>
        ))}
      </select>
    </>
  );
  return c.html(
    <Shell c={c} title={`個体を編集：${s.name}`} section="seals" error={error}>
      <a href={`/seals/${s.id}`}>公開ページ →</a>
      <SealForm action={`/admin/seals/${s.id}`} form={form} s={s} {...data} />
      <section class="card">
        <h2>在籍履歴</h2>
        <p class="small muted" style="margin:0">
          終了日が空の在籍が「いまいる施設」になります。同じ個体の在籍期間は重ねられません。
        </p>
        {residences.map((r) => (
          <div class="stack" style="border-top:1px solid var(--line);padding-top:12px">
            <form method="post" action={`/admin/residences/${r.id}`} class="form-grid">
              <ResidenceFields r={r} />
              <button class="btn plain small" type="submit">
                更新
              </button>
            </form>
            <form method="post" action={`/admin/residences/${r.id}/delete`} class="inline">
              <button class="btn danger small" type="submit">
                この在籍を削除
              </button>
            </form>
          </div>
        ))}
        <form
          method="post"
          action={`/admin/seals/${s.id}/residences`}
          class="form-grid"
          style="border-top:1px solid var(--line);padding-top:12px"
        >
          <ResidenceFields />
          <button class="btn small" type="submit">
            在籍を追加
          </button>
        </form>
      </section>
    </Shell>,
    status,
  );
}

adminRoutes.get("/admin/seals/:id{[0-9]+}", (c) => sealEditPage(c, Number(c.req.param("id"))));
adminRoutes.post("/admin/seals/:id{[0-9]+}", (c) => {
  const id = Number(c.req.param("id"));
  return handle(
    c,
    async (form) => {
      await c.env.DB.prepare(
        `UPDATE seals SET ${SEAL_COLS.split(", ")
          .map((col) => `${col} = ?`)
          .join(", ")}, updated_at = datetime('now') WHERE id = ?`,
      )
        .bind(...readSeal(form, id), id)
        .run();
      await touchSeal(c.env.DB, id);
      return c.redirect(`/admin/seals/${id}`);
    },
    (form, error) => sealEditPage(c, id, form, error, 400),
  );
});

async function readResidence(c: Context<AppEnv>, form: Form, sealId: number, selfId?: number) {
  const facilityId = optionalInt(form, "facility_id");
  if (!facilityId) throw new FormError("施設を選んでください");
  const start = partialDate(form, "start_date", "開始日");
  const end = partialDate(form, "end_date", "終了日");
  if (start && end && end < start) throw new FormError("終了日が開始日より前になっています");
  const endReasonRaw = text(form, "end_reason");
  const endReason = endReasonRaw
    ? oneOf(form, "end_reason", ["transfer", "loan_end", "death", "release", "other"] as const, "終了の理由")
    : null;
  if (end && !endReason) throw new FormError("終了の理由を選んでください");
  const startReason = oneOf(
    form,
    "start_reason",
    ["birth", "transfer", "breeding_loan", "rescue", "other"] as const,
    "開始の理由",
  );
  const others = (await q.residencesOf(c.env.DB, sealId)).filter((r) => r.id !== selfId);
  const clash = others.find((r) => periodsOverlap({ start, end }, { start: r.start_date, end: r.end_date }));
  if (clash) throw new FormError(`${clash.facility_name}の在籍期間と重なっています`);
  return [facilityId, start, end, startReason, end ? endReason : null] as const;
}

async function touchSeal(db: D1Database, sealId: number) {
  await db.batch([
    ...q.refreshLatestResidence(db, sealId),
    db.prepare(`UPDATE seals SET updated_at = datetime('now') WHERE id = ?`).bind(sealId),
    // いま暮らしている個体の種は、その施設で飼育している種として登録しておく
    db
      .prepare(
        `INSERT OR IGNORE INTO facility_species (facility_id, species_id)
       SELECT r.facility_id, s.species_id FROM residences r JOIN seals s ON s.id = r.seal_id
        WHERE r.seal_id = ? AND r.end_date IS NULL AND s.death_date IS NULL`,
      )
      .bind(sealId),
  ]);
}

adminRoutes.post("/admin/seals/:id{[0-9]+}/residences", (c) => {
  const sealId = Number(c.req.param("id"));
  return handle(
    c,
    async (form) => {
      const r = await readResidence(c, form, sealId);
      await c.env.DB.prepare(
        "INSERT INTO residences (seal_id, facility_id, start_date, end_date, start_reason, end_reason) VALUES (?, ?, ?, ?, ?, ?)",
      )
        .bind(sealId, ...r)
        .run();
      await touchSeal(c.env.DB, sealId);
      return c.redirect(`/admin/seals/${sealId}`);
    },
    (_form, error) => sealEditPage(c, sealId, undefined, error, 400),
  );
});

adminRoutes.post("/admin/residences/:id{[0-9]+}", async (c) => {
  const id = Number(c.req.param("id"));
  const row = await c.env.DB.prepare("SELECT seal_id FROM residences WHERE id = ?").bind(id).first<number>("seal_id");
  if (!row) return c.notFound();
  return handle(
    c,
    async (form) => {
      const r = await readResidence(c, form, row, id);
      await c.env.DB.prepare(
        "UPDATE residences SET facility_id = ?, start_date = ?, end_date = ?, start_reason = ?, end_reason = ? WHERE id = ?",
      )
        .bind(...r, id)
        .run();
      await touchSeal(c.env.DB, row);
      return c.redirect(`/admin/seals/${row}`);
    },
    (_form, error) => sealEditPage(c, row, undefined, error, 400),
  );
});

adminRoutes.post("/admin/residences/:id{[0-9]+}/delete", async (c) => {
  const id = Number(c.req.param("id"));
  const sealId = await c.env.DB.prepare("DELETE FROM residences WHERE id = ? RETURNING seal_id")
    .bind(id)
    .first<number>("seal_id");
  if (!sealId) return c.notFound();
  await touchSeal(c.env.DB, sealId);
  return c.redirect(`/admin/seals/${sealId}`);
});

// ---- 個体の登録提案 ----

const PROPOSAL_STATUS: Record<q.SealProposal["status"], string> = {
  pending: "承認待ち",
  approved: "承認",
  rejected: "却下",
};

adminRoutes.get("/admin/proposals", async (c) => {
  const proposals = await q.listProposals(c.env.DB);
  const pending = proposals.filter((p) => p.status === "pending").length;
  return c.html(
    <Shell c={c} title="個体の登録提案" section="proposals">
      <p class="small muted" style="margin:0">
        承認待ち {pending} 件。提案者の名前は公開されません。
      </p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>状態</th>
              <th>名前</th>
              <th>種</th>
              <th>施設</th>
              <th>提案者</th>
              <th>提案日</th>
            </tr>
          </thead>
          <tbody>
            {proposals.map((p) => (
              <tr class={p.status === "pending" ? undefined : "done"}>
                <td>
                  {p.status === "pending" ? <strong>{PROPOSAL_STATUS[p.status]}</strong> : PROPOSAL_STATUS[p.status]}
                </td>
                <td>
                  <a href={`/admin/proposals/${p.id}`}>{p.name}</a>
                </td>
                <td>{p.species_name}</td>
                <td>{p.facility_name}</td>
                <td>{p.proposer_name ?? "（未設定）"}</td>
                <td>{p.created_at.slice(0, 10)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Shell>,
  );
});

/** 提案の内容を、個体の登録フォームの初期値にする */
function proposalToForm(p: q.SealProposal): Form {
  const bornHere = p.birth_origin === "captive_here";
  return {
    name: p.name,
    name_kana: p.name_kana,
    species_id: String(p.species_id),
    sex: p.sex,
    birth_origin: bornHere ? "captive" : p.birth_origin,
    birth_date: p.birth_date ?? "",
    birth_date_estimated: p.birth_date_estimated ? "1" : "",
    death_date: "",
    father_id: p.father_id ? String(p.father_id) : "",
    mother_id: p.mother_id ? String(p.mother_id) : "",
    description: p.description,
    sources: p.sources,
    last_verified_on: todayJst(),
    // いまいる施設での在籍。「この施設で生まれた」なら誕生から、そうでなければ分からないまま
    facility_id: String(p.facility_id),
    start_date: bornHere ? (p.birth_date ?? "") : "",
    start_reason: bornHere ? "birth" : "other",
  };
}

async function proposalPage(c: Context<AppEnv>, id: number, form?: Form, error?: string, status: 200 | 400 = 200) {
  const db = c.env.DB;
  const p = await q.getProposal(db, id);
  if (!p) return c.notFound();
  const [data, facilities, candidates] = await Promise.all([
    SealFormData(db),
    q.listFacilities(db),
    q.similarSeals(db, p),
  ]);
  const f = form ?? proposalToForm(p);
  return c.html(
    <Shell c={c} title={`登録提案：${p.name}`} section="proposals" error={error}>
      <a href="/admin/proposals">← 提案の一覧</a>
      <section class="card stack">
        <h2>提案の内容</h2>
        <dl class="form-grid" style="margin:0">
          <div>
            <dt class="small muted">状態</dt>
            <dd style="margin:0">
              {PROPOSAL_STATUS[p.status]}
              {p.reviewed_at && `（${p.reviewed_at.slice(0, 10)}）`}
            </dd>
          </div>
          <div>
            <dt class="small muted">提案者・提案日</dt>
            <dd style="margin:0">
              {p.proposer_name ?? "（未設定）"} ・ {p.created_at.slice(0, 10)}
            </dd>
          </div>
          <div>
            <dt class="small muted">名前（読み）</dt>
            <dd style="margin:0">
              {p.name}
              {p.name_kana && `（${p.name_kana}）`}
            </dd>
          </div>
          <div>
            <dt class="small muted">種・性別</dt>
            <dd style="margin:0">
              {p.species_name}・{SEX[p.sex]}
            </dd>
          </div>
          <div>
            <dt class="small muted">生年月日</dt>
            <dd style="margin:0">
              {p.birth_date ? formatPartialDate(p.birth_date, p.birth_date_estimated === 1) : "—"}
            </dd>
          </div>
          <div>
            <dt class="small muted">いまいる施設</dt>
            <dd style="margin:0">{p.facility_name}</dd>
          </div>
          <div>
            <dt class="small muted">生まれ</dt>
            <dd style="margin:0">{PROPOSAL_BIRTH_ORIGIN[p.birth_origin]}</dd>
          </div>
          <div>
            <dt class="small muted">父・母</dt>
            <dd style="margin:0">
              {p.father_name ?? "—"} ・ {p.mother_name ?? "—"}
            </dd>
          </div>
          {p.description && (
            <div class="full">
              <dt class="small muted">紹介</dt>
              <dd style="margin:0;white-space:pre-line">{p.description}</dd>
            </div>
          )}
          <div class="full">
            <dt class="small muted">出典</dt>
            <dd style="margin:0;white-space:pre-line">{p.sources}</dd>
          </div>
          {p.note && (
            <div class="full">
              <dt class="small muted">提案者からのメモ</dt>
              <dd style="margin:0;white-space:pre-line">{p.note}</dd>
            </div>
          )}
          {p.review_note && (
            <div class="full">
              <dt class="small muted">却下の理由</dt>
              <dd style="margin:0">{p.review_note}</dd>
            </div>
          )}
        </dl>
        {p.status === "approved" && p.seal_id && <a href={`/admin/seals/${p.seal_id}`}>登録した個体を開く →</a>}
      </section>
      {p.status === "pending" && (
        <>
          <section class="card stack">
            <h2>重複の候補</h2>
            {candidates.length === 0 ? (
              <p class="muted small" style="margin:0">
                同じ種で名前が近い個体や、同じ施設にいまいる個体はいません。
              </p>
            ) : (
              <ul class="list">
                {candidates.map((s) => (
                  <li class="head-row">
                    <a href={`/admin/seals/${s.id}`}>{s.close ? <strong>{s.name}</strong> : s.name}</a>
                    <span class="small muted">
                      {s.species_name}・{SEX[s.sex]}・{s.death_date ? "永眠" : (s.facility_name ?? "施設不明")}
                      {s.birth_date && `・${s.birth_date}生まれ`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <h2>承認して登録する</h2>
          <p class="small muted" style="margin:0">
            出典を確かめ、必要なら手直ししてから登録してください。
          </p>
          <SealForm action={`/admin/proposals/${p.id}/approve`} form={f} {...data} submitLabel="承認して登録">
            <fieldset class="form-grid" style="border:0;padding:0;margin:0">
              <legend class="small muted">いまいる施設での在籍</legend>
              <label class="field">
                施設
                <select name="facility_id">
                  {facilities.map((x) => (
                    <option value={String(x.id)} selected={val(f, "facility_id") === String(x.id)}>
                      {x.name}
                    </option>
                  ))}
                </select>
              </label>
              <label class="field">
                開始日
                <input type="text" name="start_date" value={val(f, "start_date")} placeholder="分からなければ空欄" />
              </label>
              <label class="field">
                開始の理由
                <select name="start_reason">
                  {Object.entries(START_REASON).map(([k, l]) => (
                    <option value={k} selected={val(f, "start_reason") === k}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
            </fieldset>
          </SealForm>
          <form method="post" action={`/admin/proposals/${p.id}/reject`} class="card form">
            <h2>却下する</h2>
            <label class="field">
              理由（提案者のマイページにだけ表示）
              <input
                type="text"
                name="review_note"
                maxlength={200}
                placeholder="例：すでに「みぞれ」として掲載されています"
              />
            </label>
            <div>
              <button class="btn danger" type="submit">
                却下する
              </button>
            </div>
          </form>
        </>
      )}
    </Shell>,
    status,
  );
}

adminRoutes.get("/admin/proposals/:id{[0-9]+}", (c) => proposalPage(c, Number(c.req.param("id"))));

adminRoutes.post("/admin/proposals/:id{[0-9]+}/approve", (c) => {
  const id = Number(c.req.param("id"));
  const db = c.env.DB;
  return handle(
    c,
    async (form) => {
      const pending = await db
        .prepare(`SELECT id FROM seal_proposals WHERE id = ? AND status = 'pending'`)
        .bind(id)
        .first("id");
      if (!pending) throw new FormError("この提案はすでに処理されています");
      const seal = readSeal(form);
      const [, , speciesId, , birth, , , death] = seal;
      if (death)
        throw new FormError("提案から登録できるのは存命の個体だけです。登録してから個体の編集で死亡日を入れてください");
      const facilityId = optionalInt(form, "facility_id");
      if (!facilityId) throw new FormError("施設を選んでください");
      const start = partialDate(form, "start_date", "在籍の開始日");
      if (start && birth && start < birth) throw new FormError("在籍の開始日が生年月日より前になっています");
      const startReason = oneOf(
        form,
        "start_reason",
        ["birth", "transfer", "breeding_loan", "rescue", "other"] as const,
        "開始の理由",
      );
      const stillPending = `EXISTS (SELECT 1 FROM seal_proposals WHERE id = ? AND status = 'pending')`;
      // 承認待ちのときだけ作る。バッチは1つのトランザクションで順に実行されるので、
      // 在籍と提案は last_insert_rowid() で直前に作った行をたどる（facility_species の追加は最後に置く）
      await db.batch([
        insertSeal(db, seal, `WHERE ${stillPending}`, [id]),
        // 新しい個体の在籍は1件だけなので、これが最新の在籍履歴になる
        db
          .prepare(
            `INSERT INTO residences (seal_id, facility_id, start_date, end_date, start_reason, end_reason, is_latest)
           SELECT last_insert_rowid(), ?, ?, NULL, ?, NULL, 1 WHERE ${stillPending}`,
          )
          .bind(facilityId, start, startReason, id),
        db
          .prepare(
            `UPDATE seal_proposals SET status = 'approved', seal_id = (SELECT seal_id FROM residences WHERE id = last_insert_rowid()),
                  review_note = '', reviewed_at = datetime('now')
            WHERE id = ? AND status = 'pending'`,
          )
          .bind(id),
        db
          .prepare("INSERT OR IGNORE INTO facility_species (facility_id, species_id) VALUES (?, ?)")
          .bind(facilityId, speciesId),
      ]);
      const created = await db
        .prepare("SELECT seal_id FROM seal_proposals WHERE id = ?")
        .bind(id)
        .first<number>("seal_id");
      return c.redirect(`/admin/seals/${created}`);
    },
    (form, error) => proposalPage(c, id, form, error, 400),
  );
});

adminRoutes.post("/admin/proposals/:id{[0-9]+}/reject", async (c) => {
  const form = await c.req.parseBody();
  const res = await c.env.DB.prepare(
    `UPDATE seal_proposals SET status = 'rejected', review_note = ?, reviewed_at = datetime('now') WHERE id = ? AND status = 'pending'`,
  )
    .bind(text(form, "review_note", { max: 200 }), Number(c.req.param("id")))
    .run();
  if (res.meta.changes === 0) return c.text("この提案はすでに処理されています", 409);
  return c.redirect("/admin/proposals");
});

// ---- 投稿の管理 ----

adminRoutes.get("/admin/posts", async (c) => {
  const db = c.env.DB;
  const [photos, reports, comments] = await Promise.all([
    db
      .prepare(
        `SELECT p.id, p.status, p.hidden_reason, p.created_at, u.display_name, f.name AS facility_name
         FROM photos p JOIN users u ON u.id = p.user_id JOIN visits v ON v.id = p.visit_id JOIN facilities f ON f.id = v.facility_id
        ORDER BY p.created_at DESC LIMIT 60`,
      )
      .all<{
        id: string;
        status: string;
        hidden_reason: string;
        created_at: string;
        display_name: string;
        facility_name: string;
      }>(),
    db
      .prepare(
        `SELECT v.id, v.public_comment, v.comment_status, v.updated_at, u.display_name, f.name AS facility_name
         FROM visits v JOIN users u ON u.id = v.user_id JOIN facilities f ON f.id = v.facility_id
        WHERE v.public_comment != '' ORDER BY v.updated_at DESC LIMIT 60`,
      )
      .all<{
        id: number;
        public_comment: string;
        comment_status: string;
        updated_at: string;
        display_name: string;
        facility_name: string;
      }>(),
    db
      .prepare(
        `SELECT c.id, c.body, c.status, c.created_at, u.display_name, s.name AS seal_name
         FROM seal_comments c JOIN users u ON u.id = c.user_id JOIN seals s ON s.id = c.seal_id
        ORDER BY c.created_at DESC LIMIT 60`,
      )
      .all<{ id: number; body: string; status: string; created_at: string; display_name: string; seal_name: string }>(),
  ]);
  const Toggle = ({ action, hidden, reason }: { action: string; hidden: boolean; reason?: boolean }) => (
    <form method="post" action={action} class="tags">
      <input type="hidden" name="status" value={hidden ? "published" : "hidden"} />
      {reason && !hidden && (
        <input
          type="text"
          name="reason"
          placeholder="非表示の理由（本人に表示）"
          aria-label="非表示の理由"
          style="max-width:240px"
        />
      )}
      <button class={hidden ? "btn plain small" : "btn danger small"} type="submit">
        {hidden ? "再公開" : "非表示にする"}
      </button>
    </form>
  );
  return c.html(
    <Shell c={c} title="投稿の管理" section="posts">
      <section class="card">
        <h2>写真</h2>
        {photos.results.length === 0 && <p class="muted">まだありません。</p>}
        <div class="grid" style="--min:200px">
          {photos.results.map((p) => (
            <figure style="margin:0" class="stack">
              <img
                src={photoUrl(p.id, "thumb")}
                alt=""
                loading="lazy"
                style="aspect-ratio:1;object-fit:cover;border-radius:10px"
              />
              <span class="small">
                {p.display_name} ・ {p.facility_name}
              </span>
              {p.status === "hidden" && <span class="tag gray">非表示{p.hidden_reason && `：${p.hidden_reason}`}</span>}
              <Toggle action={`/admin/photos/${p.id}/status`} hidden={p.status === "hidden"} reason />
            </figure>
          ))}
        </div>
      </section>
      <section class="card">
        <h2>訪問レポート（感想）</h2>
        <ul class="list">
          {reports.results.map((r) => (
            <li class="stack" style="gap:6px">
              <span class="small muted">
                {r.display_name} ・ {r.facility_name} ・ {r.updated_at.slice(0, 10)}
              </span>
              <span style="white-space:pre-line">{r.public_comment}</span>
              <Toggle action={`/admin/visits/${r.id}/status`} hidden={r.comment_status === "hidden"} />
            </li>
          ))}
        </ul>
      </section>
      <section class="card">
        <h2>個体へのコメント</h2>
        <ul class="list">
          {comments.results.map((cm) => (
            <li class="stack" style="gap:6px">
              <span class="small muted">
                {cm.display_name} ・ {cm.seal_name} ・ {cm.created_at.slice(0, 10)}
              </span>
              <span style="white-space:pre-line">{cm.body}</span>
              <Toggle action={`/admin/seal-comments/${cm.id}/status`} hidden={cm.status === "hidden"} />
            </li>
          ))}
        </ul>
      </section>
    </Shell>,
  );
});

adminRoutes.post("/admin/photos/:id/status", async (c) => {
  const form = await c.req.parseBody();
  const status = form.status === "hidden" ? "hidden" : "published";
  const reason = status === "hidden" ? text(form, "reason", { max: 200 }) : "";
  await c.env.DB.prepare("UPDATE photos SET status = ?, hidden_reason = ? WHERE id = ?")
    .bind(status, reason, c.req.param("id"))
    .run();
  return c.redirect("/admin/posts");
});

adminRoutes.post("/admin/visits/:id{[0-9]+}/status", async (c) => {
  const form = await c.req.parseBody();
  const status = form.status === "hidden" ? "hidden" : "published";
  await c.env.DB.prepare("UPDATE visits SET comment_status = ? WHERE id = ?")
    .bind(status, Number(c.req.param("id")))
    .run();
  return c.redirect("/admin/posts");
});

adminRoutes.post("/admin/seal-comments/:id{[0-9]+}/status", async (c) => {
  const form = await c.req.parseBody();
  const status = form.status === "hidden" ? "hidden" : "published";
  await c.env.DB.prepare("UPDATE seal_comments SET status = ? WHERE id = ?")
    .bind(status, Number(c.req.param("id")))
    .run();
  return c.redirect("/admin/posts");
});

// ---- ユーザー ----

adminRoutes.get("/admin/users", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT u.id, u.display_name, u.role, u.created_at, u.banned_at,
            (SELECT COUNT(*) FROM photos p WHERE p.user_id = u.id) AS photos,
            (SELECT COUNT(*) FROM seal_comments s WHERE s.user_id = u.id) AS comments
       FROM users u ORDER BY u.created_at DESC LIMIT 200`,
  ).all<{
    id: number;
    display_name: string | null;
    role: string;
    created_at: string;
    banned_at: string | null;
    photos: number;
    comments: number;
  }>();
  const me = currentUser(c);
  return c.html(
    <Shell c={c} title="ユーザー" section="users">
      <p class="small muted" style="margin:0">
        利用停止にすると、そのユーザーはログインできなくなり、投稿もすべて表示されなくなります。
      </p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>表示名</th>
              <th>権限</th>
              <th>登録日</th>
              <th>写真</th>
              <th>コメント</th>
              <th>状態</th>
            </tr>
          </thead>
          <tbody>
            {results.map((u) => (
              <tr>
                <td>{u.display_name ?? "（未設定）"}</td>
                <td>{u.role === "admin" ? "管理者" : "一般"}</td>
                <td>{u.created_at.slice(0, 10)}</td>
                <td>{u.photos}</td>
                <td>{u.comments}</td>
                <td>
                  {u.id === me.id ? (
                    "—"
                  ) : (
                    <form method="post" action={`/admin/users/${u.id}/ban`} class="inline">
                      <input type="hidden" name="ban" value={u.banned_at ? "0" : "1"} />
                      <button class={u.banned_at ? "btn plain small" : "btn danger small"} type="submit">
                        {u.banned_at ? "停止を解除" : "利用停止"}
                      </button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Shell>,
  );
});

adminRoutes.post("/admin/users/:id{[0-9]+}/ban", async (c) => {
  const id = Number(c.req.param("id"));
  if (id === currentUser(c).id) return c.text("自分自身は停止できません", 400);
  const form = await c.req.parseBody();
  const ban = form.ban === "1";
  const db = c.env.DB;
  await db.batch([
    db.prepare(`UPDATE users SET banned_at = ${ban ? "datetime('now')" : "NULL"} WHERE id = ?`).bind(id),
    ...(ban ? [db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(id)] : []),
  ]);
  return c.redirect("/admin/users");
});
