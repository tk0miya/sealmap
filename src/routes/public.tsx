import { Hono } from "hono";
import type { AppEnv } from "../env";
import { ageLabel, formatPartialDate, todayJst, yearMonthLabel } from "../lib/dates";
import { BIRTH_ORIGIN, END_REASON, FACILITY_KIND, FACILITY_STATUS, SEX, SEX_MARK, START_REASON } from "../lib/labels";
import { prefectureName, REGIONS } from "../lib/prefectures";
import * as q from "../lib/queries";
import {
  Avatar,
  Breadcrumb,
  FacilityCard,
  FacilityTile,
  FavoriteButton,
  joinLabels,
  LOGIN_LABEL,
  LoginNote,
  loginHref,
  NewsList,
  NewsNote,
  PhotoGrid,
  PhotoStrip,
  SealCard,
  SpeciesIcon,
  sealCountLabel,
  speciesIconUrl,
} from "../views/components";
import { canonicalUrl, excerpt, Layout, mapsConfig } from "../views/layout";

/** プライバシーポリシーに載せる問い合わせ先 */
const CONTACT_EMAIL = "i.tkomiya@gmail.com";

export const publicRoutes = new Hono<AppEnv>();

publicRoutes.get("/", async (c) => {
  const db = c.env.DB;
  const today = todayJst();
  const user = c.get("user");
  const [species, stats, recent, photos, birthdays, news, visits] = await Promise.all([
    q.listSpecies(db),
    q.speciesStats(db),
    q.recentlyUpdated(db),
    q.recentPhotos(db),
    q.birthdaysOn(db, today),
    q.recentNews(db, 5),
    user ? q.visitCountsBySlugOf(db, user.id) : undefined,
  ]);
  const hero = (
    <section class="hero">
      <div class="inner">
        <h1>会いに行けるアザラシを、全国から。</h1>
        <p>
          水族館・動物園で暮らすアザラシの施設情報と、一頭一頭のプロフィール・家族・移動の記録をまとめたデータベースです。
        </p>
        {/* biome-ignore lint/a11y/useSemanticElements: 検索フォームを form のまま検索のランドマークにする */}
        <form class="search" action="/search" method="get" role="search" data-search>
          <label for="q" class="visually-hidden">
            施設名・個体名で検索
          </label>
          <input id="q" name="q" type="search" placeholder="施設名・個体名で検索" autocomplete="off" />
          <button class="btn warm" type="submit">
            さがす
          </button>
          <ul class="search-results" data-search-results style="flex-basis:100%"></ul>
        </form>
        <div class="chips scroll">
          {species.map((s) => (
            <a class="chip icon-chip" href={`/species/${s.slug}`}>
              <SpeciesIcon slug={s.slug} size={28} />
              {s.name_ja}
            </a>
          ))}
        </div>
      </div>
    </section>
  );
  return c.html(
    <Layout
      title="sealmap"
      user={user}
      url={canonicalUrl(c)}
      hero={hero}
      maps={mapsConfig(c.env)}
      scripts={["/js/search.js", "/js/map.js", "/js/lightbox.js"]}
    >
      <section class="card" aria-labelledby="map-h">
        <div class="head-row">
          <h2 id="map-h">アザラシに会える場所</h2>
          <a href="/map">地図で詳しく見る →</a>
        </div>
        <div class="map wide" data-map="facilities" data-visits={visits && JSON.stringify(visits)}></div>
      </section>

      {photos.length > 0 && (
        <section class="stack" aria-labelledby="photos-h">
          <h2 id="photos-h">新しく投稿された写真</h2>
          <PhotoStrip photos={photos} withFacility />
        </section>
      )}

      {news.length > 0 && (
        <section class="card" aria-labelledby="news-h">
          <div class="head-row">
            <h2 id="news-h">アザラシニュース</h2>
            <a href="/news">ニュースをすべて見る →</a>
          </div>
          <NewsList news={news} />
        </section>
      )}

      <section class="stack" aria-labelledby="recent-h">
        <h2 id="recent-h">最近更新されたページ</h2>
        {recent.length === 0 ? (
          <p class="muted">まだ登録がありません。</p>
        ) : (
          <div class="grid" style="--min:160px">
            {recent.map((r) => {
              const extra = `${r.updated_at.slice(0, 10)} 更新`;
              return r.kind === "seal" ? (
                <SealCard seal={r.seal} today={today} extra={extra} />
              ) : (
                <FacilityTile facility={r.facility} extra={extra} />
              );
            })}
          </div>
        )}
      </section>

      {birthdays.length > 0 && (
        <section class="stack" aria-labelledby="bd-h">
          <h2 id="bd-h">今日がお誕生日</h2>
          <div class="grid" style="--min:150px">
            {birthdays.map((s) => (
              <SealCard seal={s} today={today} />
            ))}
          </div>
        </section>
      )}

      <section class="stack" aria-labelledby="sp-h">
        <div class="head-row">
          <h2 id="sp-h">種から探す</h2>
          <a href="/species">図鑑をすべて見る →</a>
        </div>
        <div class="grid" style="--min:160px">
          {species.map((s) => (
            <a href={`/species/${s.slug}`} class="facility-card species-tile">
              <SpeciesIcon slug={s.slug} size={72} />
              <span class="name">{s.name_ja}</span>
              <span class="small muted">
                <i>{s.name_latin}</i>
              </span>
              <span class="small" style="color:var(--accent-ink);font-weight:700">
                {stats.get(s.id)?.facilities ?? 0} 施設
              </span>
            </a>
          ))}
        </div>
      </section>
    </Layout>,
  );
});

publicRoutes.get("/map", async (c) => {
  const user = c.get("user");
  const [species, visits] = await Promise.all([
    q.listSpecies(c.env.DB),
    user ? q.visitCountsBySlugOf(c.env.DB, user.id) : undefined,
  ]);
  return c.html(
    <Layout
      title="地図から探す"
      description="アザラシに会える全国の水族館・動物園を地図で探せます。種・地域・赤ちゃんの有無で絞り込めます。"
      url={canonicalUrl(c)}
      user={user}
      nav="map"
      maps={mapsConfig(c.env)}
      scripts={["/js/map.js"]}
    >
      <h1>地図から探す</h1>
      <div class="row" data-map-filter>
        <aside class="card side" aria-label="絞り込み" style="flex-basis:260px">
          <fieldset style="border:0;margin:0;padding:0">
            <legend style="font-weight:700;margin-bottom:8px">種</legend>
            <div class="chips">
              <button type="button" class="chip" aria-pressed="true" data-species="">
                すべて
              </button>
              {species.map((s) => (
                <button type="button" class="chip icon-chip" aria-pressed="false" data-species={s.slug}>
                  <SpeciesIcon slug={s.slug} size={26} />
                  {s.name_ja.replace("アザラシ", "")}
                </button>
              ))}
            </div>
          </fieldset>
          <label class="field">
            地域
            <select data-region>
              <option value="">すべての地域</option>
              {REGIONS.map((r) => (
                <option value={r}>{r}</option>
              ))}
            </select>
          </label>
          <label class="check">
            <input type="checkbox" data-baby /> 赤ちゃんがいる施設のみ
          </label>
        </aside>
        <div class="main stack">
          <div
            class="map tall"
            data-map="facilities"
            data-filterable
            data-visits={visits && JSON.stringify(visits)}
          ></div>
          <p class="small muted" data-result-count></p>
          <div class="grid" style="--min:280px" data-result-list></div>
        </div>
      </div>
    </Layout>,
  );
});

publicRoutes.get("/facilities", async (c) => {
  const species = await q.listSpecies(c.env.DB);
  const selected = c.req.query("species") ?? "";
  // 閉館した施設は記録として残すが、探す画面には出さない
  const cards = (await q.facilityCards(c.env.DB)).filter(
    (f) => f.status !== "closed" && (!selected || f.species.some((s) => s.slug === selected)),
  );
  return c.html(
    <Layout
      title="施設一覧"
      description="アザラシに会える全国の水族館・動物園の一覧です。"
      url={canonicalUrl(c)}
      user={c.get("user")}
      nav="facilities"
    >
      <div class="head-row">
        <h1>
          施設一覧 <span class="small muted">{cards.length} 施設</span>
        </h1>
        <a href="/map" class="btn plain">
          地図で見る
        </a>
      </div>
      <nav class="chips scroll" aria-label="種で絞り込み">
        <a class={selected ? "chip" : "chip on"} href="/facilities">
          すべて
        </a>
        {species.map((s) => (
          <a
            class={selected === s.slug ? "chip icon-chip on" : "chip icon-chip"}
            href={`/facilities?species=${s.slug}`}
          >
            <SpeciesIcon slug={s.slug} size={26} />
            {s.name_ja}
          </a>
        ))}
      </nav>
      {cards.length === 0 && <p class="empty">条件に合う施設がありません。</p>}
      {REGIONS.map((region) => {
        const items = cards.filter((f) => f.region === region);
        if (items.length === 0) return null;
        return (
          <section class="stack">
            <h2>
              {region} <span class="small muted">{items.length} 施設</span>
            </h2>
            <div class="grid" style="--min:300px">
              {items.map((f) => (
                <FacilityCard facility={f} />
              ))}
            </div>
          </section>
        );
      })}
    </Layout>,
  );
});

publicRoutes.get("/facilities/:slug", async (c) => {
  const db = c.env.DB;
  const user = c.get("user");
  const f = await q.getFacilityBySlug(db, c.req.param("slug"));
  if (!f) return c.notFound();
  const today = todayJst();
  const [kept, current, past, reports, photos, news, favorite, myVisits] = await Promise.all([
    q.facilitySpecies(db, f.id),
    q.currentSealsAt(db, f.id),
    q.pastSealsAt(db, f.id),
    q.visitReportsAt(db, f.id),
    q.photosAtFacility(db, f.id),
    q.newsOfFacility(db, f.id),
    user ? q.isFavoriteFacility(db, user.id, f.id) : Promise.resolve(false),
    user ? q.visitsOf(db, user.id).then((vs) => vs.filter((v) => v.facility_id === f.id)) : Promise.resolve([]),
  ]);
  return c.html(
    <Layout
      title={f.name}
      description={facilityDescription(f, kept, current.length)}
      url={canonicalUrl(c)}
      user={user}
      nav="facilities"
      maps={mapsConfig(c.env)}
      scripts={["/js/map.js", "/js/lightbox.js"]}
    >
      <Breadcrumb
        items={[{ label: "トップ", href: "/" }, { label: "施設一覧", href: "/facilities" }, { label: f.name }]}
      />
      <div class="row">
        <section class="main stack">
          <div class="tags">
            <span class="tag gray">{FACILITY_KIND[f.kind]}</span>
            {f.status !== "open" && <span class="tag gray">{FACILITY_STATUS[f.status]}</span>}
            {kept.map((sp) => (
              <a class="tag icon-tag" href={`/species/${sp.slug}`}>
                <SpeciesIcon slug={sp.slug} size={18} />
                {sp.name_ja}
              </a>
            ))}
          </div>
          <div class="head-row" style="align-items:center">
            <h1>{f.name}</h1>
            <FavoriteButton
              action={`/favorites/facilities/${f.id}`}
              on={favorite}
              label="推し施設"
              loginNext={user ? undefined : `/facilities/${f.slug}`}
            />
          </div>
          {f.description && <p style="margin:0;white-space:pre-line">{f.description}</p>}
          {photos.length > 0 ? (
            <PhotoStrip photos={photos} />
          ) : (
            <p class="small muted" style="margin:0">
              この施設の写真はまだありません。
              <a href={user ? `/me/photos/new?facility=${f.slug}` : loginHref(`/me/photos/new?facility=${f.slug}`)}>
                最初の1枚を投稿
              </a>
              しませんか。
            </p>
          )}
          <section class="stack" aria-labelledby="now-h" style="margin-top:12px">
            <h2 id="now-h">
              暮らしているアザラシ{" "}
              {current.length > 0 && <span class="small muted">{sealCountLabel(current.length)}</span>}
            </h2>
            {current.length === 0 ? (
              <p class="empty">この施設の個体の情報は準備中です。</p>
            ) : (
              <div class="grid" style="--min:160px">
                {current.map((s) => (
                  <SealCard seal={s} today={today} />
                ))}
              </div>
            )}
            {f.status !== "closed" && (
              <p class="small muted" style="margin:0">
                掲載されていない子がいたら <a href={`/facilities/${f.slug}/proposals/new`}>登録を提案</a> してください。
              </p>
            )}
          </section>
        </section>
        <aside class="card side">
          <h2 style="font-size:17px">基本情報</h2>
          <dl class="facts">
            <dt>住所</dt>
            <dd>{f.address || "—"}</dd>
            {f.features && (
              <>
                <dt>展示</dt>
                <dd>{f.features}</dd>
              </>
            )}
          </dl>
          {f.official_url && (
            <a class="btn plain" href={f.official_url} target="_blank" rel="noopener">
              公式サイトを見る ↗
            </a>
          )}
          {f.lat !== null && f.lng !== null && (
            <div
              class="map"
              data-map="point"
              data-lat={String(f.lat)}
              data-lng={String(f.lng)}
              data-icon={speciesIconUrl(kept[0]?.slug ?? "")}
            ></div>
          )}
          {user ? (
            <div class="stack" style="border-top:1px solid var(--line);padding-top:14px">
              <div class="head-row">
                <strong>あなたの訪問</strong>
                <span>
                  <strong style="font-size:20px;color:var(--warm-ink)">{myVisits.length}</strong> 回
                </span>
              </div>
              {myVisits.length > 0 && <span class="small muted">最後に行った日：{myVisits[0].visited_on}</span>}
              <a class="btn warm" href={`/me/visits/new?facility=${f.slug}`}>
                訪問を記録
              </a>
              <a class="btn secondary" href={`/me/photos/new?facility=${f.slug}`}>
                この施設の写真を投稿
              </a>
            </div>
          ) : (
            <div class="stack" style="border-top:1px solid var(--line);padding-top:14px">
              <a class="btn warm" href={loginHref(`/me/visits/new?facility=${f.slug}`)}>
                訪問を記録
              </a>
              <a class="btn secondary" href={loginHref(`/me/photos/new?facility=${f.slug}`)}>
                この施設の写真を投稿
              </a>
              <LoginNote next={`/facilities/${f.slug}`} can="推し施設の登録・訪問の記録・写真の投稿ができます" />
            </div>
          )}
        </aside>
      </div>

      {news.length > 0 && (
        <section class="card" aria-labelledby="news-h">
          <div class="head-row">
            <h2 id="news-h">ニュース</h2>
            <a href="/news">アザラシニュース →</a>
          </div>
          <NewsList news={news} links={false} />
        </section>
      )}

      <section class="card" aria-labelledby="rep-h">
        <div class="head-row">
          <h2 id="rep-h">
            訪問レポート <span class="small muted">{reports.length} 件</span>
          </h2>
          <a
            class="btn warm small"
            href={user ? `/me/visits/new?facility=${f.slug}` : loginHref(`/me/visits/new?facility=${f.slug}`)}
          >
            行った記録と感想を書く
          </a>
        </div>
        <p class="small muted" style="margin:0">
          この施設を訪問した人の感想です。訪問記録に感想を書くと、ここに掲載されます。
        </p>
        {reports.map((r) => (
          <article class="comment">
            <Avatar name={r.display_name} />
            <div class="stack" style="gap:6px">
              <div class="tags" style="align-items:baseline">
                <a href={`/users/${r.user_public_id}`}>
                  <strong>{r.display_name}</strong>
                </a>
                <span class="tag ok">{yearMonthLabel(r.visited_on)}に訪問</span>
                <span class="small muted">{r.nth === 1 ? "はじめての訪問" : `${r.nth}回目の訪問`}</span>
              </div>
              <p style="margin:0;white-space:pre-line">{r.public_comment}</p>
            </div>
          </article>
        ))}
      </section>

      {past.length > 0 && (
        <section class="card" aria-labelledby="past-h">
          <h2 id="past-h">かつて暮らしたアザラシ</h2>
          <ul class="list">
            {past.map((s) => (
              <li class="head-row">
                <span class="with-icon">
                  <SpeciesIcon slug={s.species_slug} size={32} name={s.species_name} class="faded" />
                  <span>
                    <a href={`/seals/${s.id}`}>
                      <strong>{s.name}</strong>
                    </a>{" "}
                    <span class="small muted">{s.species_name}</span>
                  </span>
                </span>
                <span class="small muted">
                  {s.end_date
                    ? `${formatPartialDate(s.end_date)} ${END_REASON[s.end_reason ?? "other"]}`
                    : `${formatPartialDate(s.death_date)} 死亡`}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Sources sources={f.sources} verified={f.last_verified_on} />
    </Layout>,
  );
});

publicRoutes.get("/seals", async (c) => {
  const db = c.env.DB;
  const filter: q.SealFilter = {
    species: c.req.query("species") || undefined,
    sex: c.req.query("sex") || undefined,
    facility: c.req.query("facility") || undefined,
    includeDead: c.req.query("dead") === "1",
    sort: (["name", "young", "old"] as const).find((s) => s === c.req.query("sort")) ?? "name",
  };
  const [seals, species, facilities] = await Promise.all([
    q.listSeals(db, filter),
    q.listSpecies(db),
    q.listFacilities(db),
  ]);
  const today = todayJst();
  return c.html(
    <Layout
      title="個体一覧"
      description="水族館・動物園で暮らすアザラシの一覧です。種・性別・施設で絞り込めます。"
      url={canonicalUrl(c)}
      user={c.get("user")}
      nav="seals"
    >
      <h1>
        個体一覧 <span class="small muted">{seals.length} 頭</span>
      </h1>
      <div class="row">
        <form class="card side" method="get" action="/seals" style="flex-basis:240px">
          <label class="field">
            種
            <select name="species">
              <option value="">すべて</option>
              {species.map((s) => (
                <option value={s.slug} selected={filter.species === s.slug}>
                  {s.name_ja}
                </option>
              ))}
            </select>
          </label>
          <label class="field">
            性別
            <select name="sex">
              <option value="">すべて</option>
              {(["male", "female", "unknown"] as const).map((s) => (
                <option value={s} selected={filter.sex === s}>
                  {SEX[s]}
                </option>
              ))}
            </select>
          </label>
          <label class="field">
            施設
            <select name="facility">
              <option value="">すべての施設</option>
              {facilities.map((f) => (
                <option value={f.slug} selected={filter.facility === f.slug}>
                  {f.name}
                </option>
              ))}
            </select>
          </label>
          <label class="field">
            並び順
            <select name="sort">
              <option value="name" selected={filter.sort === "name"}>
                名前順
              </option>
              <option value="young" selected={filter.sort === "young"}>
                若い順
              </option>
              <option value="old" selected={filter.sort === "old"}>
                年長順
              </option>
            </select>
          </label>
          <label class="check">
            <input type="checkbox" name="dead" value="1" checked={filter.includeDead} /> 亡くなった個体も表示
          </label>
          <button class="btn" type="submit">
            絞り込む
          </button>
        </form>
        <section class="main">
          {seals.length === 0 ? (
            <p class="empty">条件に合う個体がいません。</p>
          ) : (
            <div class="grid" style="--min:160px">
              {seals.map((s) => (
                <SealCard seal={s} today={today} />
              ))}
            </div>
          )}
        </section>
      </div>
    </Layout>,
  );
});

function facilityDescription(f: q.Facility, kept: { name_ja: string }[], sealCount: number): string {
  const head = `${prefectureName(f.prefecture_code)}の${FACILITY_KIND[f.kind]}${f.status === "open" ? "" : `（${FACILITY_STATUS[f.status]}）`}。`;
  const species = kept.length > 0 ? `${kept.map((s) => s.name_ja).join("・")}に会えます。` : "";
  const count = sealCount > 0 ? `いま暮らすアザラシは${sealCount}頭。` : "";
  return head + species + count + excerpt(f.description);
}

function sealDescription(seal: q.SealSummary, today: string): string {
  const who = `${seal.species_name}${seal.sex === "unknown" ? "" : `の${SEX[seal.sex]}`}`;
  const age = ageLabel(seal.birth_date, !!seal.birth_date_estimated, seal.death_date, today);
  const head = seal.death_date
    ? `${who}。${formatPartialDate(seal.death_date)}に永眠（${age}）。`
    : seal.facility_name
      ? `${seal.facility_name}で暮らす${who}（${age}）。`
      : `${who}（${age}）。`;
  return head + excerpt(seal.description);
}

publicRoutes.get("/seals/:id{[0-9]+}", async (c) => {
  const db = c.env.DB;
  const user = c.get("user");
  const seal = await q.getSeal(db, Number(c.req.param("id")));
  if (!seal) return c.notFound();
  const today = todayJst();
  const [family, residences, photos, comments, news, favorite, myVisits] = await Promise.all([
    q.familyOf(db, seal),
    q.residencesOf(db, seal.id),
    q.photosOfSeal(db, seal.id),
    q.sealCommentsOf(db, seal.id),
    q.newsOfSeal(db, seal.id),
    user ? q.isFavoriteSeal(db, user.id, seal.id) : Promise.resolve(false),
    user ? q.visitsOf(db, user.id, 20) : Promise.resolve([]),
  ]);
  const birthPlace = residences.find((r) => r.start_reason === "birth");
  const timeline = buildTimeline(seal, residences);
  const FamilyLink = ({ s, relation, self }: { s: q.SealSummary; relation: string; self?: boolean }) => (
    <a href={`/seals/${s.id}`} class={self ? "self" : undefined}>
      <SpeciesIcon slug={s.species_slug} size={40} name={s.species_name} />
      <span>{relation}</span>
      <strong>{s.name}</strong>
      <span>{s.death_date ? "永眠" : (s.facility_name ?? "")}</span>
    </a>
  );
  return c.html(
    <Layout
      title={seal.name}
      description={sealDescription(seal, today)}
      url={canonicalUrl(c)}
      user={user}
      nav="seals"
      scripts={["/js/lightbox.js"]}
    >
      <Breadcrumb
        items={[{ label: "トップ", href: "/" }, { label: "個体一覧", href: "/seals" }, { label: seal.name }]}
      />
      <div class="row">
        <section class="side stack" style="flex-basis:360px">
          <PhotoGrid photos={photos.slice(0, 6)} />
          <a
            class="btn secondary"
            href={user ? `/me/photos/new?seal=${seal.id}` : loginHref(`/me/photos/new?seal=${seal.id}`)}
          >
            写真を投稿
          </a>
        </section>
        <section class="main stack">
          <div class="tags">
            <a class="tag icon-tag" href={`/species/${seal.species_slug}`}>
              <SpeciesIcon slug={seal.species_slug} size={18} />
              {seal.species_name}
            </a>
            {seal.death_date ? <span class="tag gray">永眠</span> : <span class="tag ok">飼育中</span>}
          </div>
          <div>
            {seal.name_kana && <span class="small muted">{seal.name_kana}</span>}
            <h1>
              {seal.name}{" "}
              <span class="muted" style="font-size:20px;font-weight:500">
                {SEX_MARK[seal.sex]} {SEX[seal.sex]} ・{" "}
                {ageLabel(seal.birth_date, !!seal.birth_date_estimated, seal.death_date, today)}
              </span>
            </h1>
          </div>
          <dl class="facts card">
            <dt>いまいる所</dt>
            <dd>
              {seal.death_date ? (
                `${formatPartialDate(seal.death_date)} 死亡`
              ) : seal.facility_slug ? (
                <a href={`/facilities/${seal.facility_slug}`}>{seal.facility_name}</a>
              ) : (
                "不明"
              )}
            </dd>
            <dt>生年月日</dt>
            <dd>{formatPartialDate(seal.birth_date, !!seal.birth_date_estimated)}</dd>
            <dt>生まれ</dt>
            <dd>
              {birthPlace ? (
                <a href={`/facilities/${birthPlace.facility_slug}`}>{birthPlace.facility_name}</a>
              ) : (
                BIRTH_ORIGIN[seal.birth_origin]
              )}
            </dd>
          </dl>
          {seal.description && <p style="margin:0;white-space:pre-line">{seal.description}</p>}
          <div>
            <FavoriteButton
              action={`/favorites/seals/${seal.id}`}
              on={favorite}
              label="推し"
              loginNext={user ? undefined : `/seals/${seal.id}`}
            />
          </div>
          {!user && <LoginNote next={`/seals/${seal.id}`} can="推しの登録・写真の投稿・コメントができます" />}
        </section>
      </div>

      {(family.father || family.mother || family.siblings.length > 0 || family.children.length > 0) && (
        <section class="card" aria-labelledby="fam-h">
          <h2 id="fam-h">家族</h2>
          <div class="family">
            {(family.father || family.mother) && (
              <>
                <div class="gen">
                  {family.father && <FamilyLink s={family.father} relation="父" />}
                  {family.mother && <FamilyLink s={family.mother} relation="母" />}
                </div>
                <span class="link"></span>
              </>
            )}
            <div class="gen">
              {family.siblings.map((s) => (
                <FamilyLink s={s} relation="きょうだい" />
              ))}
              <FamilyLink s={seal} relation="この子" self />
              {family.partners.map((s) => (
                <FamilyLink s={s} relation="パートナー" />
              ))}
            </div>
            {family.children.length > 0 && (
              <>
                <span class="link"></span>
                <div class="gen">
                  {family.children.map((s) => (
                    <FamilyLink s={s} relation={`子${s.birth_date ? `（${s.birth_date.slice(0, 4)}）` : ""}`} />
                  ))}
                </div>
              </>
            )}
          </div>
        </section>
      )}

      {timeline.length > 0 && (
        <section class="card" aria-labelledby="tl-h">
          <h2 id="tl-h">これまでの歩み</h2>
          <ol class="timeline">
            {timeline.map((t) => (
              <li class={t.kind}>
                <div>
                  <div class="small muted">{t.date}</div>
                  <strong>{t.title}</strong>
                  {t.detail && (
                    <div class="small" style="color:var(--ink-2)">
                      {t.detail}
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      {news.length > 0 && (
        <section class="card" aria-labelledby="news-h">
          <div class="head-row">
            <h2 id="news-h">ニュース</h2>
            <a href="/news">アザラシニュース →</a>
          </div>
          <NewsList news={news} links={false} />
        </section>
      )}

      <section class="card" aria-labelledby="cm-h">
        <h2 id="cm-h">
          みんなのコメント <span class="small muted">{comments.length} 件</span>
        </h2>
        {user ? (
          <form
            method="post"
            action={`/seals/${seal.id}/comments`}
            class="form"
            style="background:var(--bg);padding:16px;border-radius:12px"
          >
            <label class="field">
              コメント
              <textarea
                name="body"
                rows={3}
                required
                maxlength={1000}
                placeholder="会いに行った感想や、見分け方のコツなど"
              ></textarea>
            </label>
            <label class="field">
              会った訪問（任意）
              <select name="visit_id">
                <option value="">選ばない</option>
                {myVisits.map((v) => (
                  <option value={String(v.id)}>
                    {v.visited_on} {v.facility_name}
                  </option>
                ))}
              </select>
            </label>
            <div>
              <button class="btn" type="submit">
                投稿する
              </button>
            </div>
            <span class="small muted">
              投稿は即時に公開されます。ルールに合わない投稿は管理者が非表示にすることがあります。
            </span>
          </form>
        ) : (
          <p class="muted">
            <a href={loginHref(`/seals/${seal.id}#cm-h`)}>{LOGIN_LABEL}</a>するとコメントできます。
          </p>
        )}
        {comments.map((cm) => (
          <article class="comment">
            <Avatar name={cm.display_name} />
            <div class="stack" style="gap:6px;flex:1">
              <div class="tags" style="align-items:baseline">
                <a href={`/users/${cm.user_public_id}`}>
                  <strong>{cm.display_name}</strong>
                </a>
                <span class="small muted">{cm.created_at.slice(0, 10)}</span>
                {cm.visited_on && <span class="tag ok">{yearMonthLabel(cm.visited_on)}に会いました</span>}
              </div>
              <p style="margin:0;white-space:pre-line">{cm.body}</p>
              {user && user.id === cm.user_id && (
                <form method="post" action={`/seal-comments/${cm.id}/delete`} class="inline">
                  <button class="btn plain small" type="submit">
                    削除
                  </button>
                </form>
              )}
            </div>
          </article>
        ))}
      </section>

      <Sources sources={seal.sources} verified={seal.last_verified_on} />
    </Layout>,
  );
});

publicRoutes.get("/species", async (c) => {
  const [species, stats] = await Promise.all([q.listSpecies(c.env.DB), q.speciesStats(c.env.DB)]);
  return c.html(
    <Layout
      title="種の図鑑"
      description="国内の水族館・動物園で会えるアザラシの種の解説と、会える施設をまとめた図鑑です。"
      url={canonicalUrl(c)}
      user={c.get("user")}
      nav="species"
    >
      <h1>種の図鑑</h1>
      <div class="grid" style="--min:280px">
        {species.map((s) => {
          const stat = stats.get(s.id);
          const label = joinLabels(`会える施設 ${stat?.facilities ?? 0}`, sealCountLabel(stat?.seals ?? 0));
          return (
            <a href={`/species/${s.slug}`} class="card" style="text-decoration:none;color:inherit">
              <div class="species-head">
                <SpeciesIcon slug={s.slug} size={64} />
                <div>
                  <h2>{s.name_ja}</h2>
                  <span class="small muted">
                    <i>{s.name_latin}</i>
                  </span>
                </div>
              </div>
              <p style="margin:0">{s.description}</p>
              <span class="small" style="margin-top:auto;color:var(--accent-ink);font-weight:700">
                {label}
              </span>
            </a>
          );
        })}
      </div>
    </Layout>,
  );
});

publicRoutes.get("/species/:slug", async (c) => {
  const db = c.env.DB;
  const s = await q.getSpeciesBySlug(db, c.req.param("slug"));
  if (!s) return c.notFound();
  const [cards, photos] = await Promise.all([q.facilityCards(db), q.photosOfSpecies(db, s.id)]);
  const facilities = q.facilitiesOfSpecies(cards, s.slug);
  return c.html(
    <Layout
      title={s.name_ja}
      description={`${s.name_ja}（${s.name_latin}）に会える施設は${facilities.length}か所。${excerpt(s.description)}`}
      url={canonicalUrl(c)}
      user={c.get("user")}
      nav="species"
      scripts={["/js/lightbox.js"]}
    >
      <Breadcrumb
        items={[{ label: "トップ", href: "/" }, { label: "種の図鑑", href: "/species" }, { label: s.name_ja }]}
      />
      <section class="card">
        <div class="species-head">
          <SpeciesIcon slug={s.slug} size={120} class="hero-icon" />
          <div>
            <h1>{s.name_ja}</h1>
            <span class="muted">
              <i>{s.name_latin}</i>
            </span>
          </div>
        </div>
        <p style="margin:0;white-space:pre-line">{s.description}</p>
      </section>
      {photos.length > 0 && (
        <section class="stack" aria-labelledby="photos-h">
          <h2 id="photos-h">{s.name_ja}の写真</h2>
          <PhotoStrip photos={photos} withFacility />
        </section>
      )}
      <section class="stack">
        <div class="head-row">
          <h2>{s.name_ja}に会える施設</h2>
          <a href={`/seals?species=${s.slug}`}>個体を見る →</a>
        </div>
        {facilities.length === 0 ? (
          <p class="empty">いま会える施設の登録はありません。</p>
        ) : (
          <div class="grid" style="--min:280px">
            {facilities.map((f) => (
              <FacilityCard facility={f} />
            ))}
          </div>
        )}
      </section>
    </Layout>,
  );
});

// ---- ニュース ----

/** ニュースの一覧の 1 ページの件数。スマホで数画面に収まるようにする */
const NEWS_PAGE_SIZE = 20;

const NEWS_DESCRIPTION = "インターネット上で公開された、水族館・動物園や野生のアザラシのニュースへのリンク集です。";

function NewsYears({ years, current }: { years: number[]; current?: number }) {
  if (years.length === 0) return null;
  return (
    <nav class="chips scroll" aria-label="年ごとのニュース">
      <a class={current === undefined ? "chip on" : "chip"} href="/news">
        すべて
      </a>
      {years.map((y) => (
        <a class={current === y ? "chip on" : "chip"} href={`/news/${y}`}>{`${y}年`}</a>
      ))}
    </nav>
  );
}

/** ページ送り。1 ページに収まるときは出さない */
function NewsPager({ path, page, pages }: { path: string; page: number; pages: number }) {
  if (pages <= 1) return null;
  const href = (p: number) => (p === 1 ? path : `${path}?page=${p}`);
  return (
    <nav class="pager" aria-label="ページ送り">
      {page > 1 ? (
        <a href={href(page - 1)} rel="prev">
          ← 新しいニュース
        </a>
      ) : (
        <span />
      )}
      <span class="small muted">{`${page} / ${pages} ページ`}</span>
      {page < pages ? (
        <a href={href(page + 1)} rel="next">
          過去のニュース →
        </a>
      ) : (
        <span />
      )}
    </nav>
  );
}

/** クエリの page を読む。ないときは 1 ページ目。数字でないものや 0 は undefined（404 にする） */
function pageParam(value: string | undefined): number | undefined {
  if (value === undefined) return 1;
  if (!/^[0-9]+$/.test(value)) return undefined;
  const n = Number(value);
  return n >= 1 ? n : undefined;
}

/** ニュースの一覧の 1 ページ分を引く。範囲外のページなら undefined */
async function loadNewsPage(db: D1Database, page: number, year?: number) {
  const { news, total } = await q.newsPage(db, { year, offset: (page - 1) * NEWS_PAGE_SIZE, limit: NEWS_PAGE_SIZE });
  const pages = Math.max(1, Math.ceil(total / NEWS_PAGE_SIZE));
  if (page > pages) return undefined;
  return { news, total, pages };
}

/** 2 ページ目以降は、そのページ自身を正規の URL にする */
const pagedUrl = (url: string, page: number) => (page === 1 ? url : `${url}?page=${page}`);
const pagedTitle = (title: string, page: number) => (page === 1 ? title : `${title}（${page}ページ目）`);

publicRoutes.get("/news", async (c) => {
  const db = c.env.DB;
  const page = pageParam(c.req.query("page"));
  if (page === undefined) return c.notFound();
  const [result, years] = await Promise.all([loadNewsPage(db, page), q.newsYears(db)]);
  if (!result) return c.notFound();
  return c.html(
    <Layout
      title={pagedTitle("アザラシニュース", page)}
      description={NEWS_DESCRIPTION}
      url={pagedUrl(canonicalUrl(c), page)}
      user={c.get("user")}
      nav="news"
    >
      <h1>アザラシニュース</h1>
      <NewsNote />
      <NewsYears years={years} />
      {result.news.length === 0 ? (
        <p class="empty">まだニュースがありません。</p>
      ) : (
        <section class="card">
          <NewsList news={result.news} />
        </section>
      )}
      <NewsPager path="/news" page={page} pages={result.pages} />
    </Layout>,
  );
});

publicRoutes.get("/news/:year{[0-9]{4}}", async (c) => {
  const db = c.env.DB;
  const year = Number(c.req.param("year"));
  const page = pageParam(c.req.query("page"));
  if (page === undefined) return c.notFound();
  const [result, years] = await Promise.all([loadNewsPage(db, page, year), q.newsYears(db)]);
  if (!result || result.total === 0) return c.notFound();
  const title = `${year}年のアザラシニュース`;
  return c.html(
    <Layout
      title={pagedTitle(title, page)}
      description={NEWS_DESCRIPTION}
      url={pagedUrl(canonicalUrl(c), page)}
      user={c.get("user")}
      nav="news"
    >
      <Breadcrumb
        items={[{ label: "トップ", href: "/" }, { label: "アザラシニュース", href: "/news" }, { label: `${year}年` }]}
      />
      <h1>
        {title} <span class="small muted">{result.total} 件</span>
      </h1>
      <NewsNote />
      <NewsYears years={years} current={year} />
      <section class="card">
        <NewsList news={result.news} />
      </section>
      <NewsPager path={`/news/${year}`} page={page} pages={result.pages} />
    </Layout>,
  );
});

// ---- ユーザーの公開プロフィール ----

/** ユーザーの公開用の ID（UUID）。番号の ID では引けないようにする */
const PUBLIC_ID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

publicRoutes.get(`/users/:id{${PUBLIC_ID}}`, async (c) => {
  const db = c.env.DB;
  const viewer = c.get("user");
  const u = await q.publicUser(db, c.req.param("id"));
  if (!u) return c.notFound();
  const [visits, facilities] = await Promise.all([q.publicVisitsOf(db, u.id), q.listFacilities(db)]);
  const counts = new Map<string, number>();
  for (const v of visits) counts.set(v.facility_slug, (counts.get(v.facility_slug) ?? 0) + 1);
  const openCount = facilities.filter((f) => f.status !== "closed").length;
  return c.html(
    <Layout
      title={`${u.display_name} さんの訪問記録`}
      description={`${u.display_name} さんが訪れた、アザラシに会える水族館・動物園。${counts.size} 施設・のべ ${visits.length} 回。`}
      url={canonicalUrl(c)}
      user={viewer}
      maps={mapsConfig(c.env)}
      scripts={["/js/map.js"]}
    >
      <section class="card">
        <div class="head-row">
          <h1>{u.display_name} さんの訪問記録</h1>
          {viewer?.id === u.id && (
            <a class="btn plain small" href="/me">
              マイページへ
            </a>
          )}
        </div>
      </section>

      <section class="card" aria-labelledby="visit-h">
        <div class="head-row">
          <h2 id="visit-h">全国制覇マップ</h2>
          <span class="muted">
            <strong style="font-size:22px;color:var(--warm-ink)">{counts.size}</strong> / {openCount} 施設 ・ のべ{" "}
            {visits.length} 回
          </span>
        </div>
        <div class="map" data-map="visits" data-visits={JSON.stringify(Object.fromEntries(counts))}></div>
      </section>

      <section class="card" aria-labelledby="log-h">
        <h2 id="log-h">訪問履歴</h2>
        {visits.length === 0 ? (
          <p class="muted small">まだ訪問記録がありません。</p>
        ) : (
          <ul class="list">
            {visits.map((v) => (
              <li class="head-row">
                <a href={`/facilities/${v.facility_slug}`}>
                  <strong>{v.facility_name}</strong>
                </a>
                <span class="small muted">
                  {v.visited_on}・{v.nth}回目
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </Layout>,
  );
});

publicRoutes.get("/search", (c) =>
  c.html(
    <Layout title="検索" user={c.get("user")} scripts={["/js/search.js"]}>
      <h1>検索</h1>
      {/* biome-ignore lint/a11y/useSemanticElements: 検索フォームを form のまま検索のランドマークにする */}
      <form class="search" action="/search" method="get" role="search" data-search data-search-page>
        <label for="q" class="visually-hidden">
          施設名・個体名で検索
        </label>
        <input
          id="q"
          name="q"
          type="search"
          value={c.req.query("q") ?? ""}
          placeholder="施設名・個体名で検索"
          autocomplete="off"
          style="border:1px solid var(--border-2)"
        />
        <button class="btn" type="submit">
          さがす
        </button>
        <ul class="search-results card" data-search-results style="flex-basis:100%;padding:0"></ul>
      </form>
      <noscript>
        <p class="empty">検索には JavaScript を有効にしてください。</p>
      </noscript>
    </Layout>,
  ),
);

publicRoutes.get("/about", (c) =>
  c.html(
    <Layout title="このサイトについて" url={canonicalUrl(c)} user={c.get("user")}>
      <section class="card">
        <h1>このサイトについて</h1>
        <p>
          sealmap
          は、国内の水族館・動物園で暮らすアザラシの情報をまとめたファンサイトです。掲載情報は各施設の公式発表などをもとにしています。最新の情報は各施設の公式サイトでご確認ください。
        </p>
        <p>
          投稿された写真の著作権は撮影者にあります。写真は sealmap
          上での掲載のためにだけ使い、撮影者の許可なく他で利用することはできません。
        </p>
      </section>
    </Layout>,
  ),
);

publicRoutes.get("/privacy", (c) =>
  c.html(
    <Layout
      title="プライバシーポリシー"
      description="sealmap での利用者の情報の扱いについて。"
      url={canonicalUrl(c)}
      user={c.get("user")}
    >
      <section class="card">
        <h1>プライバシーポリシー</h1>
        <p>
          sealmap（以下「本サイト」）は、sealmap
          運営者が運営しています。本サイトで利用者の情報をどのように受け取り、使い、守るかを定めます。
        </p>

        <h2>受け取る情報</h2>
        <h3>Google アカウントでのログイン</h3>
        <ul>
          <li>Google のユーザー ID を受け取り、利用者を見分けるために保存します。</li>
          <li>メールアドレスは、ログインのときに管理者かどうかを判定するためだけに使い、保存しません。</li>
          <li>
            Google
            アカウントの名前やプロフィール写真は受け取りません。表示名は、初めてログインしたときに利用者が決めます。
          </li>
        </ul>
        <h3>利用者が登録する情報</h3>
        <ul>
          <li>表示名</li>
          <li>推し（お気に入りの個体・施設）</li>
          <li>訪問記録（施設・行った日・メモ・感想）</li>
          <li>写真と、写っている個体</li>
          <li>個体へのコメント</li>
          <li>個体の登録提案</li>
        </ul>
        <h3>写真</h3>
        <p>
          写真は送信する前に、利用者のブラウザで縮小し、撮影場所（位置情報）などの撮影データを取り除きます。サーバーでも撮影データを取り除いてから保存します。撮影日は、訪問記録を選ぶ手助けのためにブラウザの中でだけ読み取り、保存しません。
        </p>
        <h3>Cookie</h3>
        <p>
          ログインした状態を保つための Cookie と、Google フォトから写真を選ぶ間だけ使う Cookie
          を使います。広告や、ほかのサイトをまたいだ追跡のための Cookie
          は使いません。アクセス解析のツールも使っていません。
        </p>

        <h2>Google フォトから受け取る情報</h2>
        <p>写真を投稿するときに、Google フォトから写真を選べます。このとき、次のとおりに扱います。</p>
        <ul>
          <li>
            Google フォトについて求める許可は、Google フォトで利用者が選んだ写真や動画を参照する許可（
            <code>photospicker.mediaitems.readonly</code>
            ）だけです。利用者が選んでいない写真や、アルバム、ライブラリの内容は受け取りません。
          </li>
          <li>
            写真を選べるのは、sealmap にログインしている Google アカウントの Google
            フォトだけです。許可したのがそのアカウントかを確かめるために、Google のユーザー ID を受け取ります。
          </li>
          <li>
            選ばれた写真を、投稿の画面に読み込むためにだけ使います。読み込んだ写真は、ほかの写真と同じように縮小し、撮影データを取り除きます。本サイトに保存するのは、利用者が投稿した写真だけです。
          </li>
          <li>撮影日は、訪問記録を選ぶ手助けのためにだけ使い、保存しません。</li>
          <li>
            Google から受け取るアクセストークンは、データベースに保存しません。利用者のブラウザの Cookie に最長 1
            時間だけ置き、写真を読み込み終えたら破棄します。長く使える許可（リフレッシュトークン）は受け取りません。
          </li>
          <li>
            Google
            フォトから受け取った情報を、第三者に提供したり販売したりしません。広告や、AI・機械学習のモデルの学習にも使いません。
          </li>
          <li>
            本サイトの Google API から受け取った情報の利用と、ほかのアプリへの転送は、
            <a href="https://developers.google.com/terms/api-services-user-data-policy">
              Google API サービスのユーザーデータに関するポリシー
            </a>
            （限定使用の要件を含む）に従います。
          </li>
          <li>
            本サイトへの許可は、
            <a href="https://myaccount.google.com/permissions">
              Google アカウントの「サードパーティ製のアプリとサービス」
            </a>
            からいつでも取り消せます。
          </li>
        </ul>

        <h2>情報の使い道</h2>
        <ul>
          <li>ログインした状態を保ち、利用者を見分けるため</li>
          <li>利用者が登録した推し・訪問記録・写真・感想・コメントを表示するため</li>
          <li>不適切な投稿の非表示や、利用停止などの対応のため</li>
        </ul>

        <h2>公開される情報</h2>
        <p>次の情報は、投稿するとすぐに本サイトで公開されます。</p>
        <ul>
          <li>表示名</li>
          <li>写真と、写っている個体</li>
          <li>写真や感想に添える、施設名・訪問した年月・何回目の訪問か</li>
          <li>感想</li>
          <li>個体へのコメントと、その投稿日・その子に会った年月</li>
          <li>利用者ごとの訪問記録のページに、訪問した施設と日付。このページは、投稿に添えた表示名からたどれます</li>
        </ul>
        <p>訪問記録のメモは、本人以外には公開しません。</p>

        <h2>第三者への提供</h2>
        <p>
          利用者の情報を第三者に提供したり販売したりしません。ただし、法令に基づく場合を除きます。本サイトの運営には、次のサービスを使っています。
        </p>
        <ul>
          <li>
            <strong>Cloudflare</strong>：本サイトの配信と、データ・写真の保存に使います。配信やセキュリティのため、IP
            アドレスなどの通信の情報が Cloudflare で処理されます。
          </li>
          <li>
            <strong>Google</strong>：ログイン、地図（Google マップ）、文字の表示（Google Fonts）、Google
            フォトからの写真の選択に使います。地図や文字を表示するとき、利用者のブラウザから Google に IP
            アドレスなどが送られます。詳しくは{" "}
            <a href="https://policies.google.com/privacy">Google のプライバシーポリシー</a>をご覧ください。
          </li>
        </ul>

        <h2>削除と退会</h2>
        <ul>
          <li>訪問記録・写真・感想・コメントは、本人がいつでも削除できます。</li>
          <li>
            退会すると、その利用者の推し・訪問記録・写真・感想・コメント・登録提案をすべて削除します。ただし、登録提案が承認されて登録された個体は、本サイトの掲載情報として残ります。
          </li>
          <li>削除したデータは、障害に備えたデータベースの復元用の記録に、最長 30 日残ることがあります。</li>
        </ul>

        <h2>このポリシーの変更</h2>
        <p>このポリシーを変更するときは、このページでお知らせします。</p>

        <h2>お問い合わせ</h2>
        <p>
          このポリシーや、利用者の情報の扱いについてのお問い合わせは、
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> までご連絡ください。
        </p>

        <p class="small muted">制定日：2026 年 12 月 20 日</p>
      </section>
    </Layout>,
  ),
);

// ---- JSON / ファイル ----

// 受け取った側に持たせるキャッシュの時間。アプリからは消せないので、変更が届くまでの遅れとして扱う
const MASTER_DATA_CACHE = "public, max-age=86400";
const USER_DATA_CACHE = "public, max-age=600";

const GEOJSON_HEADERS = { "content-type": "application/geo+json" };

type Place = { lat: number | null; lng: number | null; properties: Record<string, unknown> };

function featureCollection(places: Place[]) {
  return {
    type: "FeatureCollection",
    features: places.map(({ lat, lng, properties }) => ({
      type: "Feature",
      // 座標は経度・緯度の順。位置が分からないものは、GeoJSON の決まりに従って null にする
      geometry: lat === null || lng === null ? null : { type: "Point", coordinates: [lng, lat] },
      properties,
    })),
  };
}

/** 地図に出せる（緯度経度のある）施設。GeoJSON と旧形式の JSON で共通の項目を組み立てる */
async function locatedFacilities(db: D1Database, baseUrl: string) {
  const cards = await q.facilityCards(db);
  return cards.flatMap((f) =>
    f.lat === null || f.lng === null
      ? []
      : [
          {
            lat: f.lat,
            lng: f.lng,
            properties: {
              slug: f.slug,
              name: f.name,
              prefecture: f.prefecture,
              region: f.region,
              address: f.address,
              url: new URL(`/facilities/${f.slug}`, baseUrl).toString(),
              official_url: f.official_url,
              count: f.count,
              baby: f.baby,
              species: f.species.map((sp) => ({ ...sp, icon: new URL(speciesIconUrl(sp.slug), baseUrl).toString() })),
              closed: f.status === "closed",
            },
          },
        ],
  );
}

publicRoutes.get("/api/facilities.geojson", async (c) => {
  const facilities = await locatedFacilities(c.env.DB, c.req.url);
  c.header("cache-control", MASTER_DATA_CACHE);
  return c.json(featureCollection(facilities), 200, GEOJSON_HEADERS);
});

/** GeoJSON にする前の形式。この URL をすでに読んでいる相手のために残している */
publicRoutes.get("/api/facilities.json", async (c) => {
  const facilities = await locatedFacilities(c.env.DB, c.req.url);
  c.header("cache-control", MASTER_DATA_CACHE);
  return c.json(facilities.map(({ lat, lng, properties }) => ({ ...properties, lat, lng })));
});

publicRoutes.get("/api/search-index.json", async (c) => {
  c.header("cache-control", MASTER_DATA_CACHE);
  return c.json(await q.searchIndex(c.env.DB));
});

/** 訪問した施設と、その訪問日・回数。GeoJSON と旧形式の JSON で共通の項目を組み立てる */
async function visitedFacilities(db: D1Database, userId: number, baseUrl: string) {
  const visits = await q.publicVisitsOf(db, userId);
  const facilities = new Map<
    string,
    {
      lat: number | null;
      lng: number | null;
      properties: {
        slug: string;
        name: string;
        prefecture: string;
        address: string;
        url: string;
        official_url: string;
        visits: number;
        visited_on: string[];
      };
    }
  >();
  // 古い訪問から並べる
  for (const v of [...visits].reverse()) {
    let f = facilities.get(v.facility_slug);
    if (!f) {
      f = {
        lat: v.lat,
        lng: v.lng,
        properties: {
          slug: v.facility_slug,
          name: v.facility_name,
          prefecture: prefectureName(v.prefecture_code),
          address: v.address,
          url: new URL(`/facilities/${v.facility_slug}`, baseUrl).toString(),
          official_url: v.official_url,
          visits: 0,
          visited_on: [],
        },
      };
      facilities.set(v.facility_slug, f);
    }
    f.properties.visits += 1;
    f.properties.visited_on.push(v.visited_on);
  }
  return [...facilities.values()];
}

/** ユーザーの訪問履歴の GeoJSON。AI などのツールに読ませる */
publicRoutes.get(`/users/:id{${PUBLIC_ID}}/visits.geojson`, async (c) => {
  const u = await q.publicUser(c.env.DB, c.req.param("id"));
  if (!u) return c.json({ error: "not found" }, 404);
  const facilities = await visitedFacilities(c.env.DB, u.id, c.req.url);
  c.header("cache-control", USER_DATA_CACHE);
  return c.json(
    {
      ...featureCollection(facilities),
      // だれの記録かを示す、GeoJSON にはない独自の項目
      name: u.display_name,
      url: new URL(`/users/${u.public_id}`, c.req.url).toString(),
    },
    200,
    GEOJSON_HEADERS,
  );
});

/** GeoJSON にする前の形式。利用者がすでに AI に渡した URL のために残している */
publicRoutes.get(`/users/:id{${PUBLIC_ID}}/visits.json`, async (c) => {
  const u = await q.publicUser(c.env.DB, c.req.param("id"));
  if (!u) return c.json({ error: "not found" }, 404);
  const facilities = await visitedFacilities(c.env.DB, u.id, c.req.url);
  c.header("cache-control", USER_DATA_CACHE);
  return c.json({
    name: u.display_name,
    url: new URL(`/users/${u.public_id}`, c.req.url).toString(),
    facilities: facilities.map((f) => f.properties),
  });
});

publicRoutes.get("/photos/:id/:size{full|thumb}", async (c) => {
  const { id, size } = c.req.param();
  const user = c.get("user");
  const photo = await c.env.DB.prepare("SELECT user_id, status FROM photos WHERE id = ?")
    .bind(id)
    .first<{ user_id: number; status: string }>();
  if (!photo) return c.notFound();
  if (photo.status !== "published" && user?.id !== photo.user_id && user?.role !== "admin") return c.notFound();
  const obj = await c.env.PHOTOS.get(photoKey(id, size as "full" | "thumb"));
  if (!obj) return c.notFound();
  return new Response(obj.body, {
    headers: {
      "content-type": "image/jpeg",
      "cache-control": photo.status === "published" ? "public, max-age=86400" : "private, no-store",
    },
  });
});

export function photoKey(id: string, size: "full" | "thumb"): string {
  return `photos/${id}/${size}.jpg`;
}

function Sources({ sources, verified }: { sources: string; verified: string | null }) {
  if (!sources && !verified) return null;
  return (
    <section class="small muted" style="white-space:pre-line">
      {sources && <div>出典：{sources}</div>}
      {verified && <div>最終確認日：{verified}</div>}
    </section>
  );
}

type TimelineItem = { kind: "birth" | "move" | "death" | "now"; date: string; title: string; detail?: string };

/** これまでの歩みは、誕生日・在籍履歴・死亡日から組み立てる */
function buildTimeline(seal: q.Seal, residences: (q.Residence & { facility_name: string })[]): TimelineItem[] {
  const items: TimelineItem[] = [];
  residences.forEach((r, i) => {
    if (r.start_reason === "birth") {
      items.push({
        kind: "birth",
        date: formatPartialDate(r.start_date ?? seal.birth_date, !!seal.birth_date_estimated),
        title: "誕生",
        detail: r.facility_name,
      });
    } else {
      const prev = residences[i - 1];
      items.push({
        kind: "move",
        date: r.start_date ? formatPartialDate(r.start_date) : "時期不明",
        title: `${START_REASON[r.start_reason]}`,
        detail: prev ? `${prev.facility_name} → ${r.facility_name}` : r.facility_name,
      });
    }
  });
  if (!residences.some((r) => r.start_reason === "birth") && seal.birth_date) {
    items.unshift({
      kind: "birth",
      date: formatPartialDate(seal.birth_date, !!seal.birth_date_estimated),
      title: "誕生",
    });
  }
  if (seal.death_date) {
    const last = residences[residences.length - 1];
    items.push({ kind: "death", date: formatPartialDate(seal.death_date), title: "永眠", detail: last?.facility_name });
  } else {
    const now = residences.find((r) => r.end_date === null);
    if (now) items.push({ kind: "now", date: "現在", title: `${now.facility_name}で暮らしています` });
  }
  return items;
}
