import { SELF } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { must } from "../src/lib/must";
import { getSeal, metSpeciesOf } from "../src/lib/queries";
import { photoKey } from "../src/routes/public";
import { get, login, ORIGIN, post, seed } from "./helpers";
import { jpegWithExif } from "./jpeg";

beforeEach(seed);

describe("公開ページ", () => {
  it("主要なページが表示できる", async () => {
    for (const path of [
      "/",
      "/map",
      "/facilities",
      "/facilities/kita-misaki",
      "/seals",
      "/seals/3",
      "/species",
      "/species/spotted-seal",
      "/search",
      "/about",
      "/privacy",
    ]) {
      const res = await get(path);
      expect(res.status, path).toBe(200);
    }
    expect((await get("/seals/999")).status).toBe(404);
    expect((await get("/seals/nobody")).status).toBe(404);
  });

  it("トップページの最近更新されたページは、個体と施設を更新の新しい順にカードで並べる", async () => {
    await env.DB.batch([
      env.DB.prepare("UPDATE seals SET updated_at = '2000-01-01 00:00:00'"),
      env.DB.prepare("UPDATE facilities SET updated_at = '2000-01-01 00:00:00'"),
      env.DB.prepare("UPDATE seals SET updated_at = '2026-12-02 00:00:00' WHERE id = 3"),
      env.DB.prepare("UPDATE facilities SET updated_at = '2026-12-01 00:00:00' WHERE slug = 'kita-misaki'"),
    ]);
    const html = await (await get("/")).text();
    const section = html.slice(
      html.indexOf('id="recent-h"'),
      html.indexOf("</section>", html.indexOf('id="recent-h"')),
    );
    const seal = section.indexOf('href="/seals/3" class="seal-card');
    const facility = section.indexOf('href="/facilities/kita-misaki" class="seal-card facility"');
    expect(seal).toBeGreaterThan(-1);
    expect(facility).toBeGreaterThan(seal);
    expect(section).toContain("2026-12-02 更新");
  });

  it("シェアされたときのために、ページごとの説明と URL・共通の画像を OGP で出す。クエリは URL から除く", async () => {
    const html = await (await get("/seals/3?from=x")).text();
    expect(html).toContain('<meta property="og:title" content="みぞれ"/>');
    expect(html).toContain('<meta property="og:url" content="https://sealmap.test/seals/3"/>');
    expect(html).toContain('<meta property="og:image" content="https://sealmap.test/img/ogp.png"/>');
    expect(html).toMatch(/<meta property="og:description" content="北のみさき海洋館で暮らす[^"]+"\/>/);
    const facility = await (await get("/facilities/kita-misaki")).text();
    expect(facility).toMatch(/<meta property="og:description" content="[^"]+の水族館。/);
  });

  it("施設ページには、いま暮らしている個体だけが並び、転出した個体は過去の欄に出る", async () => {
    const html = await (await get("/facilities/ryuhyo")).text();
    const now = html.slice(
      html.indexOf("暮らしているアザラシ"),
      html.indexOf("</section>", html.indexOf("暮らしているアザラシ")),
    );
    expect(now).toContain("つらら");
    expect(now).not.toContain("みぞれ");
    expect(html.slice(html.indexOf("かつて暮らしたアザラシ"))).toContain("みぞれ");
  });

  it("個体ページに家族とこれまでの歩みを表示する", async () => {
    const html = await (await get("/seals/3")).text();
    expect(html).toContain("ゴマ吉");
    expect(html).toContain("ふぶき");
    expect(html).toContain("つらら"); // きょうだい
    expect(html).toContain("流氷の丘水族館 → 北のみさき海洋館");
    expect(html).toContain("北のみさき海洋館で暮らしています");
  });

  it("永眠した個体のカードには、最後にいた施設を表示する", async () => {
    const { cookie } = await login({ admin: true });
    await env.DB.prepare(
      `INSERT INTO seals (id, name, name_kana, species_id, sex, birth_date, death_date) VALUES (90, 'ながれ', 'ながれ', 1, 'female', '2000', '2025-08-01')`,
    ).run();
    // 管理画面から在籍履歴を登録すると、最新の在籍履歴の印が付け直される
    for (const r of [
      { facility_id: "2", start_date: "2000", start_reason: "birth", end_date: "2010-04-01", end_reason: "transfer" },
      {
        facility_id: "3",
        start_date: "2010-04-01",
        start_reason: "transfer",
        end_date: "2025-08-01",
        end_reason: "death",
      },
    ]) {
      expect((await post("/admin/seals/90/residences", r, cookie)).status).toBe(302);
    }
    const html = await (await get("/seals?dead=1")).text();
    const card = html.slice(html.indexOf('href="/seals/90"'), html.indexOf("</a>", html.indexOf('href="/seals/90"')));
    expect(card).toContain("永眠");
    expect(card).toContain("みなとシーパーク");
    expect(card).not.toContain("流氷の丘水族館");
  });

  it("地図のあるページに Google Maps の設定を埋め込む。キーが未設定なら空にして、地図の代わりに案内を出す", async () => {
    const html = await (await get("/map")).text();
    expect(html).toContain('id="maps-config"');
    expect(html).toContain('"apiKey":""');
    expect(html).toContain("/js/map.js");
  });

  it("個体が未登録の施設も、飼育している種で探せる。0頭のときは頭数を表示しない", async () => {
    const list = await (await get("/facilities?species=harbor-seal")).text();
    expect(list).toContain("かもめ浜水族館");
    expect(list).not.toContain("登録されている個体 0");
    expect(list).not.toContain("個体の情報は準備中");
    expect(await (await get("/species/harbor-seal")).text()).toContain("かもめ浜水族館");
    const page = await (await get("/facilities/kamome")).text();
    expect(page).toContain("この施設の個体の情報は準備中です");
    expect(page).not.toContain("0頭");
  });

  it("管理画面で施設の飼育している種を登録できる", async () => {
    const { cookie } = await login({ admin: true });
    const form = new URLSearchParams({
      slug: "new-zoo",
      name: "新しい動物園",
      name_kana: "",
      kind: "zoo",
      prefecture_code: "23",
      status: "open",
      lat: "35.1",
      lng: "137.0",
    });
    form.append("species", "1");
    form.append("species", "3");
    const created = await post("/admin/facilities/new", form, cookie);
    expect(created.status).toBe(302);
    const html = await (await get("/facilities/new-zoo")).text();
    expect(html).toContain("ゴマフアザラシ");
    expect(html).toContain("ワモンアザラシ");
  });

  it("閉館した施設は記録として残すが、探す画面には出さない", async () => {
    await env.DB.prepare(
      `INSERT OR IGNORE INTO facilities (id, slug, name, prefecture_code, lat, lng, status) VALUES (9, 'old-aquarium', '閉館した水族館', 13, 35.6, 139.7, 'closed')`,
    ).run();
    expect(await (await get("/facilities")).text()).not.toContain("閉館した水族館");
    const { features } = await (await get("/api/facilities.geojson")).json<{
      features: { properties: { slug: string; closed: boolean } }[];
    }>();
    expect(features.find((f) => f.properties.slug === "old-aquarium")?.properties.closed).toBe(true);
    expect((await get("/facilities/old-aquarium")).status).toBe(200);
  });

  it("検索の索引に施設と個体を含める", async () => {
    const index = await (await get("/api/search-index.json")).json<{ t: string; url: string }[]>();
    expect(index.some((e) => e.t === "f" && e.url === "/facilities/kita-misaki")).toBe(true);
    expect(index.some((e) => e.t === "s" && e.url === "/seals/3")).toBe(true);
  });

  it("施設の一覧の GeoJSON に種と頭数を含める", async () => {
    const { features } = await (await get("/api/facilities.geojson")).json<{
      features: { properties: { slug: string; count: number; species: { slug: string }[] } }[];
    }>();
    const ryuhyo = must(
      features.find((f) => f.properties.slug === "ryuhyo"),
      "ryuhyo",
    ).properties;
    expect(ryuhyo.count).toBe(3);
    expect(ryuhyo.species.map((s) => s.slug)).toEqual(["spotted-seal"]);
  });

  it("施設の一覧を GeoJSON で返し、旧形式の JSON と同じ施設・項目を含める", async () => {
    const res = await get("/api/facilities.geojson");
    expect(res.headers.get("content-type")).toContain("application/geo+json");
    const geojson = await res.json<{
      type: string;
      features: {
        type: string;
        geometry: { type: string; coordinates: [number, number] };
        properties: Record<string, unknown>;
      }[];
    }>();
    expect(geojson.type).toBe("FeatureCollection");
    expect(geojson.features.length).toBeGreaterThan(0);
    for (const f of geojson.features) {
      expect(f.type).toBe("Feature");
      expect(f.geometry.type).toBe("Point");
    }
    const legacy = await (await get("/api/facilities.json")).json();
    expect(
      geojson.features.map(({ geometry: { coordinates }, properties }) => ({
        ...properties,
        lng: coordinates[0],
        lat: coordinates[1],
      })),
    ).toEqual(legacy);
  });
});

describe("プライバシーポリシー", () => {
  it("Google の審査で求められる、Google のデータの扱いと問い合わせ先を載せ、フッターからリンクする", async () => {
    const html = await (await get("/privacy")).text();
    expect(html).toContain("photospicker.mediaitems.readonly");
    expect(html).toContain("https://developers.google.com/terms/api-services-user-data-policy");
    expect(html).toContain("限定使用の要件");
    expect(html).toContain("mailto:i.tkomiya@gmail.com");
    expect(await (await get("/")).text()).toContain('href="/privacy"');
  });
});

describe("ログインと権限", () => {
  it("未ログインでマイページを開くとログインへ誘導する", async () => {
    const res = await get("/me");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/auth/login?next=%2Fme");
  });

  it("表示名を決めるまではプロフィール設定へ誘導する", async () => {
    const { cookie } = await login({ displayName: null });
    const res = await get("/me", cookie);
    expect(res.headers.get("location")).toBe("/me/profile");
    await post("/me/profile", { display_name: "しろくま" }, cookie);
    expect((await get("/me", cookie)).status).toBe(200);
  });

  it("表示名を決めたら、しようとしていた操作に戻る", async () => {
    const { cookie } = await login({ displayName: null });
    const res = await get("/me/visits/new?facility=ryuhyo", cookie);
    expect(res.headers.get("location")).toBe("/me/profile?next=%2Fme%2Fvisits%2Fnew%3Ffacility%3Dryuhyo");
    expect(await (await get("/me/profile?next=%2Fme%2Fvisits%2Fnew%3Ffacility%3Dryuhyo", cookie)).text()).toContain(
      'name="next" value="/me/visits/new?facility=ryuhyo"',
    );
    const saved = await post(
      "/me/profile",
      { display_name: "しろくま", next: "/me/visits/new?facility=ryuhyo" },
      cookie,
    );
    expect(saved.headers.get("location")).toBe("/me/visits/new?facility=ryuhyo");
  });

  it("ログインしていない人にも推しや投稿のボタンを見せ、押すとログイン / 新規登録へ進む", async () => {
    const seal = await (await get("/seals/3")).text();
    expect(seal).toContain("ログイン / 新規登録");
    expect(seal).toContain('href="/auth/login?next=%2Fseals%2F3"');
    expect(seal).toContain('href="/auth/login?next=%2Fme%2Fphotos%2Fnew%3Fseal%3D3"');
    const facility = await (await get("/facilities/ryuhyo")).text();
    expect(facility).toContain("推し施設に登録");
    expect(facility).toContain('href="/auth/login?next=%2Fme%2Fvisits%2Fnew%3Ffacility%3Dryuhyo"');
  });

  it("表示名を保存したあとの戻り先は同じサイト内に限る", async () => {
    const { cookie } = await login({ displayName: null });
    for (const next of ["https://evil.example/", "//evil.example/", "/\\evil.example/"]) {
      const saved = await post("/me/profile", { display_name: "しろくま", next }, cookie);
      expect(saved.headers.get("location")).toBe("/me");
    }
  });

  it("管理画面は管理者だけが使える", async () => {
    const user = await login();
    expect((await get("/admin/seals", user.cookie)).status).toBe(403);
    const admin = await login({ admin: true });
    expect((await get("/admin/seals", admin.cookie)).status).toBe(200);
  });

  it("ほかのサイトからのフォーム送信は拒否する", async () => {
    const { cookie } = await login();
    const res = await post("/favorites/seals/3", {}, cookie, "https://evil.example");
    expect(res.status).toBe(403);
  });

  it("Google ログインは state と nonce を付けて送り出す", async () => {
    const res = await get("/auth/login?next=/seals/3");
    const url = new URL(must(res.headers.get("location"), "location"));
    expect(url.host).toBe("accounts.google.com");
    expect(url.searchParams.get("state")).toBeTruthy();
    expect(url.searchParams.get("nonce")).toBeTruthy();
    expect(res.headers.get("set-cookie")).toContain("oauth_state=");
  });
});

describe("管理：在籍履歴", () => {
  it("同じ個体の在籍期間が重なる登録は拒否する", async () => {
    const { cookie } = await login({ admin: true });
    const res = await post(
      "/admin/seals/3/residences",
      { facility_id: "3", start_date: "2022-01", start_reason: "transfer", end_date: "", end_reason: "" },
      cookie,
    );
    expect(res.status).toBe(400);
    expect(await res.text()).toContain("在籍期間と重なっています");
  });

  it("在籍を終えてから次の施設へ移る登録はできる", async () => {
    const { cookie } = await login({ admin: true });
    const current = await env.DB.prepare(
      "SELECT id FROM residences WHERE seal_id = 5 AND end_date IS NULL",
    ).first<number>("id");
    const ended = await post(
      `/admin/residences/${current}`,
      { facility_id: "3", start_date: "", start_reason: "other", end_date: "2025-04", end_reason: "transfer" },
      cookie,
    );
    expect(ended.status).toBe(302);
    const moved = await post(
      "/admin/seals/5/residences",
      { facility_id: "1", start_date: "2025-04", start_reason: "transfer", end_date: "", end_reason: "" },
      cookie,
    );
    expect(moved.status).toBe(302);
    const html = await (await get("/seals/5")).text();
    expect(html).toContain("みなとシーパーク → 北のみさき海洋館");
    const latest = await env.DB.prepare("SELECT facility_id FROM residences WHERE seal_id = 5 AND is_latest = 1").all<{
      facility_id: number;
    }>();
    expect(latest.results).toEqual([{ facility_id: 1 }]);
  });

  it("個体の生年月日は分かっている精度で登録できる", async () => {
    const { cookie } = await login({ admin: true });
    const res = await post(
      "/admin/seals/new",
      {
        name: "うみ",
        name_kana: "うみ",
        species_id: "2",
        sex: "female",
        birth_origin: "wild",
        birth_date: "1994",
        birth_date_estimated: "1",
        death_date: "2026-10-28",
        father_id: "",
        mother_id: "",
      },
      cookie,
    );
    expect(res.status).toBe(302);
    const bad = await post(
      "/admin/seals/new",
      { name: "x", species_id: "1", sex: "male", birth_origin: "unknown", birth_date: "2019-02-30" },
      cookie,
    );
    expect(bad.status).toBe(400);
  });
});

describe("訪問記録と訪問レポート", () => {
  it("感想は施設ページに公開されるが、訪問日の詳細とメモは公開しない", async () => {
    const { cookie } = await login({ displayName: "しろくま" });
    await post(
      "/me/visits",
      { facility_id: "1", visited_on: "2026-11-23", public_comment: "水中窓がよく見えました", memo: "ひみつのメモ" },
      cookie,
    );
    const html = await (await get("/facilities/kita-misaki")).text();
    expect(html).toContain("水中窓がよく見えました");
    expect(html).toContain("2026年11月に訪問");
    expect(html).not.toContain("2026-11-23");
    expect(html).not.toContain("ひみつのメモ");
  });

  it("管理者が非表示にした感想は表示しない", async () => {
    const { id, cookie } = await login();
    await post("/me/visits", { facility_id: "2", visited_on: "2026-08-01", public_comment: "不適切な感想" }, cookie);
    const visitId = await env.DB.prepare("SELECT id FROM visits WHERE user_id = ?").bind(id).first<number>("id");
    const admin = await login({ admin: true });
    await post(`/admin/visits/${visitId}/status`, { status: "hidden" }, admin.cookie);
    expect(await (await get("/facilities/ryuhyo")).text()).not.toContain("不適切な感想");
  });

  it("訪問を記録したら、記録を始めたページに戻る", async () => {
    const { cookie } = await login();
    const form = await (
      await SELF.fetch(`${ORIGIN}/me/visits/new?facility=ryuhyo`, { headers: { cookie, referer: `${ORIGIN}/me` } })
    ).text();
    expect(form).toContain('aria-label="パンくず"');
    expect(form).toContain('href="/me/visits">訪問記録</a>');
    expect(form).toContain('name="next" value="/me"');
    const res = await post("/me/visits", { facility_id: "2", visited_on: "2026-11-01", next: "/me" }, cookie);
    expect(res.headers.get("location")).toBe("/me");
  });

  it("施設を指定して開いたとき、元のページが分からなければ施設ページに戻る", async () => {
    const { cookie } = await login();
    expect(await (await get("/me/visits/new?facility=ryuhyo", cookie)).text()).toContain(
      'name="next" value="/facilities/ryuhyo"',
    );
    expect(await (await get("/me/visits/new", cookie)).text()).toContain('name="next" value="/me/visits"');
  });

  it("外のサイトへは戻さない", async () => {
    const { cookie } = await login();
    const res = await post(
      "/me/visits",
      { facility_id: "2", visited_on: "2026-11-01", next: "//evil.example" },
      cookie,
    );
    expect(res.headers.get("location")).toBe("/me/visits");
  });

  it("未来の日付の訪問は記録できない", async () => {
    const { cookie } = await login();
    const res = await post("/me/visits", { facility_id: "1", visited_on: "2999-01-01" }, cookie);
    expect(res.status).toBe(400);
  });

  it("アザラシ図鑑は訪問した日にその施設にいた子の種から求める", async () => {
    const { id, cookie } = await login();
    // 2021年の流氷の丘にはゴマフアザラシがいた。2024年のみなとシーパークにはゼニガタアザラシ（なぎさ）がいた
    await post("/me/visits", { facility_id: "2", visited_on: "2021-06-01" }, cookie);
    await post("/me/visits", { facility_id: "3", visited_on: "2024-01-10" }, cookie);
    const met = await metSpeciesOf(env.DB, id);
    expect([...met.keys()].sort((a, b) => a - b)).toEqual([1, 2]);
  });

  it("アザラシ図鑑は個体が未登録でも、施設が飼育している種を数える", async () => {
    const { id, cookie } = await login();
    // かもめ浜水族館は個体が未登録だが、ゼニガタアザラシを飼育している
    await post("/me/visits", { facility_id: "4", visited_on: "2024-01-10" }, cookie);
    const met = await metSpeciesOf(env.DB, id);
    expect([...met.entries()]).toEqual([[2, 1]]);
  });

  it("アザラシ図鑑は在籍していた子と飼育している種が同じでも、施設を重ねて数えない", async () => {
    const { id, cookie } = await login();
    await post("/me/visits", { facility_id: "2", visited_on: "2021-06-01" }, cookie);
    await post("/me/visits", { facility_id: "2", visited_on: "2024-06-01" }, cookie);
    // 流氷の丘水族館は、在籍していた子もいま飼育している種もゴマフアザラシ。1施設として数える
    expect([...(await metSpeciesOf(env.DB, id)).entries()]).toEqual([[1, 1]]);
  });

  it("種ごとの図鑑は、いま会える施設のうち訪問した施設を上に出し、訪問回数を添える", async () => {
    const { cookie } = await login();
    await post("/me/visits", { facility_id: "2", visited_on: "2021-06-01" }, cookie);
    await post("/me/visits", { facility_id: "2", visited_on: "2024-06-01" }, cookie);
    const res = await get("/me/species/spotted-seal", cookie);
    expect(res.status).toBe(200);
    const html = await res.text();
    // ゴマフアザラシに会える施設のうち、行ったのは流氷の丘水族館だけ。ほかのテストで施設が増えるので、総数は決め打ちしない
    expect(html).toMatch(/<strong>1<\/strong><span class="muted">\/ \d+ 施設に行きました<\/span>/);
    const visited = html.slice(
      html.indexOf("facility-card visited"),
      html.indexOf("</a>", html.indexOf("facility-card visited")),
    );
    expect(visited).toContain("流氷の丘水族館");
    expect(visited).toContain("訪問 2回 ・ 最後に 2024年6月");
    expect(html.indexOf("流氷の丘水族館")).toBeLessThan(html.indexOf("北のみさき海洋館"));
    const unvisited = html.slice(
      html.indexOf("facility-card unvisited"),
      html.indexOf("</a>", html.indexOf("facility-card unvisited")),
    );
    expect(unvisited).toContain("北のみさき海洋館");
    expect(unvisited).toContain("まだ行っていません");
  });

  it("マイページの図鑑は、種ごとの図鑑と同じく「訪問した施設 / いま会える施設」を出す", async () => {
    const { cookie } = await login();
    await post("/me/visits", { facility_id: "2", visited_on: "2021-06-01" }, cookie);
    const html = await (await get("/me", cookie)).text();
    const tile = html.slice(
      html.indexOf('href="/me/species/spotted-seal"'),
      html.indexOf("</a>", html.indexOf('href="/me/species/spotted-seal"')),
    );
    expect(tile).toMatch(/>1 \/ \d+ 施設で</);
  });

  it("マイページの図鑑は、閉館した施設でだけ会えた種を「以前に会えました」と出す", async () => {
    const { id, cookie } = await login();
    // ワモンアザラシを飼育していた施設が閉館した。いまワモンアザラシに会える施設はない
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO facilities (id, slug, name, name_kana, kind, prefecture_code, status) VALUES (90, 'closed-aquarium', '閉館した水族館', 'へいかんしたすいぞくかん', 'aquarium', 1, 'closed')`,
      ),
      env.DB.prepare(
        `INSERT INTO facility_species (facility_id, species_id) SELECT 90, id FROM species WHERE slug = 'ringed-seal'`,
      ),
      env.DB.prepare(`INSERT INTO visits (user_id, facility_id, visited_on) VALUES (?, 90, '2020-05-01')`).bind(id),
    ]);
    const html = await (await get("/me", cookie)).text();
    const start = html.indexOf('href="/me/species/ringed-seal"');
    const tile = html.slice(start, html.indexOf("</a>", start));
    expect(tile).toContain("species-tile met");
    expect(tile).toContain("以前に会えました");
  });

  it("種ごとの図鑑はログインが必要で、知らない種は 404 にする", async () => {
    expect((await get("/me/species/spotted-seal")).status).toBe(302);
    const { cookie } = await login();
    expect((await get("/me/species/no-such-seal", cookie)).status).toBe(404);
  });
});

describe("公開プロフィール", () => {
  it("訪問履歴を訪問日まで公開する。メモは出さない", async () => {
    const { publicId, cookie } = await login({ displayName: "あざらし好き" });
    await post("/me/visits", { facility_id: "2", visited_on: "2026-03-01", memo: "ひみつのメモ" }, cookie);
    await post("/me/visits", { facility_id: "2", visited_on: "2026-09-01" }, cookie);
    await post("/me/visits", { facility_id: "3", visited_on: "2026-10-01", public_comment: "楽しかった" }, cookie);
    const html = await (await get(`/users/${publicId}`)).text();
    expect(html).toContain("あざらし好き さんの訪問記録");
    expect(html).toContain("2026-03-01・1回目");
    expect(html).toContain("2026-09-01・2回目");
    expect(html).not.toContain("ひみつのメモ");
    expect(html).toContain(`<link rel="canonical" href="https://sealmap.test/users/${publicId}"/>`);
  });

  it("訪問履歴を JSON で読める。施設ごとに訪問日とリンクを含め、メモと感想は含めない", async () => {
    const { publicId, cookie } = await login({ displayName: "あざらし好き" });
    await post("/me/visits", { facility_id: "2", visited_on: "2026-09-01", memo: "ひみつのメモ" }, cookie);
    await post("/me/visits", { facility_id: "2", visited_on: "2026-03-01" }, cookie);
    await post("/me/visits", { facility_id: "3", visited_on: "2026-10-01", public_comment: "楽しかった" }, cookie);
    const res = await get(`/users/${publicId}/visits.json`);
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).not.toContain("ひみつのメモ");
    expect(body).not.toContain("楽しかった");
    expect(JSON.parse(body)).toEqual({
      name: "あざらし好き",
      url: `https://sealmap.test/users/${publicId}`,
      facilities: [
        {
          slug: "ryuhyo",
          name: "流氷の丘水族館",
          prefecture: "北海道",
          address: "",
          url: "https://sealmap.test/facilities/ryuhyo",
          official_url: "",
          visits: 2,
          visited_on: ["2026-03-01", "2026-09-01"],
        },
        {
          slug: "minato",
          name: "みなとシーパーク",
          prefecture: "神奈川県",
          address: "",
          url: "https://sealmap.test/facilities/minato",
          official_url: "",
          visits: 1,
          visited_on: ["2026-10-01"],
        },
      ],
    });
  });

  it("訪問履歴を GeoJSON で読める。位置の分からない施設も含め、メモと感想は含めない", async () => {
    const { publicId, cookie } = await login({ displayName: "あざらし好き" });
    await env.DB.prepare(
      `INSERT INTO facilities (id, slug, name, name_kana, kind, prefecture_code) VALUES (91, 'no-location', '位置の分からない水族館', 'いちのわからないすいぞくかん', 'aquarium', 1)`,
    ).run();
    await post("/me/visits", { facility_id: "2", visited_on: "2026-09-01", memo: "ひみつのメモ" }, cookie);
    await post("/me/visits", { facility_id: "2", visited_on: "2026-03-01" }, cookie);
    await post("/me/visits", { facility_id: "91", visited_on: "2026-10-01", public_comment: "楽しかった" }, cookie);
    const res = await get(`/users/${publicId}/visits.geojson`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/geo+json");
    const body = await res.text();
    expect(body).not.toContain("ひみつのメモ");
    expect(body).not.toContain("楽しかった");
    expect(JSON.parse(body)).toEqual({
      type: "FeatureCollection",
      name: "あざらし好き",
      url: `https://sealmap.test/users/${publicId}`,
      features: [
        {
          type: "Feature",
          geometry: { type: "Point", coordinates: [144.2, 43.9] },
          properties: {
            slug: "ryuhyo",
            name: "流氷の丘水族館",
            prefecture: "北海道",
            address: "",
            url: "https://sealmap.test/facilities/ryuhyo",
            official_url: "",
            visits: 2,
            visited_on: ["2026-03-01", "2026-09-01"],
          },
        },
        {
          type: "Feature",
          geometry: null,
          properties: {
            slug: "no-location",
            name: "位置の分からない水族館",
            prefecture: "北海道",
            address: "",
            url: "https://sealmap.test/facilities/no-location",
            official_url: "",
            visits: 1,
            visited_on: ["2026-10-01"],
          },
        },
      ],
    });
  });

  it("マイページの、AI に訪問した施設を教えるプロンプトに、訪問履歴と施設の一覧の GeoJSON の URL が入る", async () => {
    const { publicId, cookie } = await login();
    const me = await (await get("/me", cookie)).text();
    const prompt = me.slice(me.indexOf("data-prompt"), me.indexOf("</pre>"));
    expect(prompt).toContain(`https://sealmap.test/users/${publicId}/visits.geojson`);
    expect(prompt).toContain("https://sealmap.test/api/facilities.geojson");
  });

  it("訪問レポートの投稿者名から、その人のプロフィールに行ける", async () => {
    const { publicId, cookie } = await login({ displayName: "しろくま" });
    await post("/me/visits", { facility_id: "1", visited_on: "2026-11-01", public_comment: "よかった" }, cookie);
    expect(await (await get("/facilities/kita-misaki")).text()).toContain(
      `<a href="/users/${publicId}"><strong>しろくま</strong></a>`,
    );
  });

  it("利用停止中や表示名を決めていないユーザーのプロフィールは出さない", async () => {
    const banned = await login();
    await env.DB.prepare(`UPDATE users SET banned_at = datetime('now') WHERE id = ?`).bind(banned.id).run();
    const unnamed = await login({ displayName: null });
    for (const id of [banned.publicId, unnamed.publicId, crypto.randomUUID()]) {
      expect((await get(`/users/${id}`)).status).toBe(404);
      expect((await get(`/users/${id}/visits.json`)).status).toBe(404);
      expect((await get(`/users/${id}/visits.geojson`)).status).toBe(404);
    }
  });

  it("公開用の ID は推測できない UUID で、番号の ID では引けない", async () => {
    const { id, publicId } = await login();
    expect(publicId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect((await get(`/users/${publicId}`)).status).toBe(200);
    expect((await get(`/users/${id}`)).status).toBe(404);
    expect((await get(`/users/${id}/visits.json`)).status).toBe(404);
    expect((await get(`/users/${id}/visits.geojson`)).status).toBe(404);
  });
});

describe("写真の投稿", () => {
  async function upload(cookie: string, fields: Record<string, string>) {
    const form = new FormData();
    for (const [k, v] of Object.entries(fields)) form.append(k, v);
    form.append("image_0", new File([jpegWithExif()], "a.jpg", { type: "image/jpeg" }));
    form.append("thumb_0", new File([jpegWithExif()], "a_t.jpg", { type: "image/jpeg" }));
    form.append("seals_0", "3");
    return post("/me/photos", form, cookie);
  }

  it("新しい訪問として投稿すると訪問記録も作られ、保存した画像から撮影データが消えている", async () => {
    const { id, cookie } = await login();
    const res = await upload(cookie, {
      visit_id: "new",
      new_facility_id: "1",
      new_visited_on: "2026-11-23",
      consent: "yes",
    });
    expect(res.status).toBe(200);
    const { ids } = await res.json<{ ids: string[] }>();
    const visit = await env.DB.prepare("SELECT facility_id, visited_on FROM visits WHERE user_id = ?").bind(id).first();
    expect(visit).toEqual({ facility_id: 1, visited_on: "2026-11-23" });
    const obj = await env.PHOTOS.get(photoKey(ids[0], "full"));
    const bytes = new Uint8Array(await must(obj, "写真").arrayBuffer());
    expect(new TextDecoder().decode(bytes)).not.toContain("secret location");
    // 写っている子として登録され、個体ページに載る
    const sealPage = await (await get("/seals/3")).text();
    expect(sealPage).toContain(`/photos/${ids[0]}/thumb`);
    expect((await get(`/photos/${ids[0]}/thumb`)).status).toBe(200);
    // 写真の一覧は拡大表示の対象になり、そのスクリプトを読み込む
    expect(sealPage).toContain("data-lightbox");
    expect(sealPage).toContain('src="/js/lightbox.js"');
  });

  it("写っている個体のカードには、公開中の写真のうち最新のものを載せる", async () => {
    await env.DB.prepare("DELETE FROM photos").run();
    const owner = await login();
    const first = (
      await (
        await upload(owner.cookie, {
          visit_id: "new",
          new_facility_id: "1",
          new_visited_on: "2026-10-01",
          consent: "yes",
        })
      ).json<{ ids: string[] }>()
    ).ids[0];
    await env.DB.prepare("UPDATE photos SET created_at = '2026-10-01 00:00:00' WHERE id = ?").bind(first).run();
    const second = (
      await (
        await upload(owner.cookie, {
          visit_id: "new",
          new_facility_id: "1",
          new_visited_on: "2026-11-01",
          consent: "yes",
        })
      ).json<{ ids: string[] }>()
    ).ids[0];
    expect((await getSeal(env.DB, 3))?.photo_id).toBe(second);
    expect(await (await get("/seals")).text()).toContain(`/photos/${second}/thumb`);

    // 非表示にした写真は使わない
    const admin = await login({ admin: true });
    await post(`/admin/photos/${second}/status`, { status: "hidden", reason: "不鮮明" }, admin.cookie);
    expect((await getSeal(env.DB, 3))?.photo_id).toBe(first);

    // 利用停止中のユーザーの写真も使わない
    await env.DB.prepare("UPDATE users SET banned_at = datetime('now') WHERE id = ?").bind(owner.id).run();
    expect((await getSeal(env.DB, 3))?.photo_id).toBeNull();
  });

  it("トップページには新しい写真を、種のページにはその種の個体が写っている写真を載せる", async () => {
    const owner = await login();
    const tagged = (
      await (
        await upload(owner.cookie, {
          visit_id: "new",
          new_facility_id: "1",
          new_visited_on: "2026-11-01",
          consent: "yes",
        })
      ).json<{ ids: string[] }>()
    ).ids[0];
    const untagged = (
      await (
        await upload(owner.cookie, {
          visit_id: "new",
          new_facility_id: "1",
          new_visited_on: "2026-11-02",
          consent: "yes",
        })
      ).json<{ ids: string[] }>()
    ).ids[0];
    await env.DB.prepare("DELETE FROM photo_seals WHERE photo_id = ?").bind(untagged).run();

    const top = await (await get("/")).text();
    expect(top).toContain(`/photos/${tagged}/thumb`);
    expect(top).toContain(`/photos/${untagged}/thumb`);
    expect(top).toContain('src="/js/lightbox.js"');

    // みぞれ（seal 3）の種のページには載るが、個体を付けていない写真は種が分からないので載せない
    const slug = must(
      await env.DB.prepare(
        "SELECT sp.slug FROM seals s JOIN species sp ON sp.id = s.species_id WHERE s.id = 3",
      ).first<string>("slug"),
      "slug",
    );
    const otherSlug = must(
      await env.DB.prepare("SELECT slug FROM species WHERE slug <> ? LIMIT 1").bind(slug).first<string>("slug"),
      "slug",
    );
    const page = await (await get(`/species/${slug}`)).text();
    expect(page).toContain(`/photos/${tagged}/thumb`);
    expect(page).not.toContain(`/photos/${untagged}/thumb`);
    expect(await (await get(`/species/${otherSlug}`)).text()).not.toContain(`/photos/${tagged}/thumb`);

    // 非表示にした写真は載せない
    const admin = await login({ admin: true });
    await post(`/admin/photos/${tagged}/status`, { status: "hidden", reason: "不鮮明" }, admin.cookie);
    expect(await (await get("/")).text()).not.toContain(`/photos/${tagged}/thumb`);
    expect(await (await get(`/species/${slug}`)).text()).not.toContain(`/photos/${tagged}/thumb`);
  });

  it("他人の訪問には写真を付けられない", async () => {
    const owner = await login();
    await post("/me/visits", { facility_id: "1", visited_on: "2026-11-01" }, owner.cookie);
    const visitId = await env.DB.prepare("SELECT id FROM visits WHERE user_id = ?").bind(owner.id).first<number>("id");
    const other = await login();
    const res = await upload(other.cookie, { visit_id: String(visitId), consent: "yes" });
    expect(res.status).toBe(400);
  });

  it("確認事項に同意しないと投稿できない", async () => {
    const { cookie } = await login();
    const res = await upload(cookie, { visit_id: "new", new_facility_id: "1", new_visited_on: "2026-11-23" });
    expect(res.status).toBe(400);
  });

  it("どの子か分からなくても、種を付ければ種のページに載る", async () => {
    const owner = await login();
    const speciesOf = async (photoId: string) =>
      (
        await env.DB.prepare("SELECT species_id FROM photo_species WHERE photo_id = ? ORDER BY species_id")
          .bind(photoId)
          .all<{ species_id: number }>()
      ).results.map((r) => r.species_id);
    const slugOf = async (speciesId: number) =>
      must(await env.DB.prepare("SELECT slug FROM species WHERE id = ?").bind(speciesId).first<string>("slug"), "slug");

    // 個体が未登録のかもめ浜（施設 4）でも、飼育している種は候補に出る
    const options = await (await get("/me/api/photo-tags?facility=4&on=2026-11-01", owner.cookie)).json<
      { id: number; seals: unknown[] }[]
    >();
    expect(options).toEqual([expect.objectContaining({ id: 2, seals: [] })]);

    const form = new FormData();
    for (const [k, v] of Object.entries({
      visit_id: "new",
      new_facility_id: "4",
      new_visited_on: "2026-11-01",
      consent: "yes",
      seals_0: "",
      species_0: "2",
    }))
      form.append(k, v);
    form.append("image_0", new File([jpegWithExif()], "a.jpg", { type: "image/jpeg" }));
    form.append("thumb_0", new File([jpegWithExif()], "a_t.jpg", { type: "image/jpeg" }));
    const id = (await (await post("/me/photos", form, owner.cookie)).json<{ ids: string[] }>()).ids[0];
    expect(await speciesOf(id)).toEqual([2]);
    expect(await (await get(`/species/${await slugOf(2)}`)).text()).toContain(`/photos/${id}/thumb`);
    expect(await (await get(`/species/${await slugOf(1)}`)).text()).not.toContain(`/photos/${id}/thumb`);

    // 同じ種の個体を付けたときは、種は個体から分かるので持たない。ほかの種は持つ
    await post(
      `/me/photos/${id}/seals`,
      new URLSearchParams([
        ["seal_id", "3"],
        ["species_id", "1"],
        ["species_id", "2"],
      ]),
      owner.cookie,
    );
    expect(await speciesOf(id)).toEqual([2]);
    expect(await (await get(`/species/${await slugOf(1)}`)).text()).toContain(`/photos/${id}/thumb`);
    expect(await (await get(`/me/photos/${id}/edit`, owner.cookie)).text()).toMatch(
      /name="species_id" value="2" checked/,
    );

    // 外せば種のページから消える
    await post(`/me/photos/${id}/seals`, {}, owner.cookie);
    expect(await speciesOf(id)).toEqual([]);
    expect(await (await get(`/species/${await slugOf(2)}`)).text()).not.toContain(`/photos/${id}/thumb`);
  });

  it("投稿したあとで、写っている子を付け替えられる", async () => {
    const owner = await login();
    // 流氷の丘水族館の 2026-10-01 にいたのはゴマ吉・ふぶき・つらら。みぞれはもういない
    const res = await upload(owner.cookie, {
      visit_id: "new",
      new_facility_id: "2",
      new_visited_on: "2026-10-01",
      consent: "yes",
    });
    const id = (await res.json<{ ids: string[] }>()).ids[0];
    expect(await (await get("/me", owner.cookie)).text()).toContain(`/me/photos/${id}/edit`);

    // 候補はその日にいた子。候補にない子が付いていても、外せるように選択肢に残す
    const page = await (await get(`/me/photos/${id}/edit`, owner.cookie)).text();
    for (const name of ["ゴマ吉", "ふぶき", "つらら", "みぞれ"]) expect(page).toContain(name);
    expect(page).toMatch(/value="3" checked/);

    const tagged = async () =>
      (
        await env.DB.prepare("SELECT seal_id FROM photo_seals WHERE photo_id = ? ORDER BY seal_id")
          .bind(id)
          .all<{ seal_id: number }>()
      ).results.map((r) => r.seal_id);
    const form = new URLSearchParams([
      ["seal_id", "1"],
      ["seal_id", "4"],
      ["seal_id", "999"],
    ]);
    expect((await post(`/me/photos/${id}/seals`, form, owner.cookie)).status).toBe(302);
    expect(await tagged()).toEqual([1, 4]);
    expect(await (await get("/seals/3")).text()).not.toContain(`/photos/${id}/thumb`);
    expect(await (await get("/seals/4")).text()).toContain(`/photos/${id}/thumb`);

    // すべて外すこともできる
    await post(`/me/photos/${id}/seals`, {}, owner.cookie);
    expect(await tagged()).toEqual([]);

    // 他人の写真は編集できない
    const other = await login();
    expect((await get(`/me/photos/${id}/edit`, other.cookie)).status).toBe(404);
    expect((await post(`/me/photos/${id}/seals`, { seal_id: "2" }, other.cookie)).status).toBe(404);
    expect(await tagged()).toEqual([]);
  });

  it("非表示にした写真は本人と管理者以外には見えない", async () => {
    const owner = await login();
    const res = await upload(owner.cookie, {
      visit_id: "new",
      new_facility_id: "2",
      new_visited_on: "2026-10-01",
      consent: "yes",
    });
    const { ids } = await res.json<{ ids: string[] }>();
    const admin = await login({ admin: true });
    await post(
      `/admin/photos/${ids[0]}/status`,
      { status: "hidden", reason: "他の来館者が写っています" },
      admin.cookie,
    );
    expect((await get(`/photos/${ids[0]}/thumb`)).status).toBe(404);
    expect((await get(`/photos/${ids[0]}/thumb`, owner.cookie)).status).toBe(200);
    expect(await (await get("/me", owner.cookie)).text()).toContain("他の来館者が写っています");
  });
});

describe("推し・コメント・退会", () => {
  it("推しの個体を登録するとマイページに出て、もう一度押すと解除される", async () => {
    const { cookie } = await login();
    const oshi = async () => {
      const html = await (await get("/me", cookie)).text();
      return html.slice(html.indexOf("推しの子たち"), html.indexOf("推しの施設"));
    };
    await post("/favorites/seals/3", {}, cookie);
    expect(await oshi()).toContain("みぞれ");
    await post("/favorites/seals/3", {}, cookie);
    expect(await oshi()).not.toContain("みぞれ");
  });

  it("推し施設を登録するとマイページに出る", async () => {
    const { cookie } = await login();
    await post("/favorites/facilities/3", {}, cookie);
    const html = await (await get("/me", cookie)).text();
    expect(html.slice(html.indexOf("推しの施設"))).toContain("みなとシーパーク");
  });

  it("個体へのコメントは投稿者だけが削除できる", async () => {
    const author = await login({ displayName: "ごまふ推し" });
    await post("/seals/3/comments", { body: "鼻先の白い点で分かります", visit_id: "" }, author.cookie);
    expect(await (await get("/seals/3")).text()).toContain("鼻先の白い点で分かります");
    const commentId = await env.DB.prepare("SELECT id FROM seal_comments WHERE user_id = ?")
      .bind(author.id)
      .first<number>("id");
    const other = await login();
    expect((await post(`/seal-comments/${commentId}/delete`, {}, other.cookie)).status).toBe(404);
    expect((await post(`/seal-comments/${commentId}/delete`, {}, author.cookie)).status).toBe(302);
  });

  it("退会すると投稿もすべて削除される", async () => {
    const { id, cookie } = await login();
    await post("/me/visits", { facility_id: "1", visited_on: "2026-11-01", public_comment: "退会前の感想" }, cookie);
    await post("/me/delete", { confirm: "yes" }, cookie);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM visits WHERE user_id = ?").bind(id).first("n")).toBe(0);
    expect(await (await get("/facilities/kita-misaki")).text()).not.toContain("退会前の感想");
  });
});

describe("個体の登録提案", () => {
  const proposal = (over: Record<string, string> = {}) => ({
    name: "あられ",
    name_kana: "あられ",
    species_id: "1",
    sex: "female",
    birth_date: "2024-05-03",
    birth_origin: "captive_here",
    sources: "https://example.com/arare",
    note: "公式ブログで紹介されていました",
    ...over,
  });
  /** すでに掲載されている子が示されたら、確かめたことにしてもう一度送る */
  const propose = async (facility: string, body: Record<string, string>, cookie: string) => {
    const res = await post(`/facilities/${facility}/proposals`, body, cookie);
    if (res.status !== 200) return res;
    return post(`/facilities/${facility}/proposals`, { ...body, checked: "1" }, cookie);
  };

  it("施設ページから提案する。その施設にいまいる子を一度見せてから受け付ける", async () => {
    expect(await (await get("/facilities/ryuhyo")).text()).toContain('href="/facilities/ryuhyo/proposals/new"');
    const { id, cookie } = await login();
    const first = await post("/facilities/ryuhyo/proposals", proposal({ name: "ツララ", name_kana: "" }), cookie);
    expect(first.status).toBe(200);
    const html = await first.text();
    const start = html.indexOf("<ul", html.indexOf("この中にいませんか？"));
    const list = html.slice(start, html.indexOf("</ul>", start));
    expect(list).toContain("<strong>つらら</strong>"); // 名前が近い子は目立たせる
    expect(list).toContain("ゴマ吉");
    expect(list).not.toContain("みぞれ"); // 転出した子は出さない
    expect(list).not.toContain("流氷の丘水族館"); // 候補ごとの施設名は出さない
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM seal_proposals WHERE user_id = ?").bind(id).first("n")).toBe(
      0,
    );

    expect((await post("/facilities/ryuhyo/proposals", proposal({ checked: "1" }), cookie)).status).toBe(302);
    expect(
      await env.DB.prepare("SELECT facility_id FROM seal_proposals WHERE user_id = ?").bind(id).first("facility_id"),
    ).toBe(2);
    const mine = await (await get("/me/proposals", cookie)).text();
    expect(mine).toContain("あられ");
    expect(mine).toContain("承認待ち");
  });

  it("未ログインで開くと、施設を保ったままログインへ誘導する", async () => {
    const res = await get("/facilities/ryuhyo/proposals/new");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toContain(encodeURIComponent("/facilities/ryuhyo/proposals/new"));
  });

  it("飼育している種が1つだけの施設では、種を選んだ状態で開く", async () => {
    const { cookie } = await login();
    const html = await (await get("/facilities/kamome/proposals/new", cookie)).text();
    expect(html).toContain('<option value="2" selected');
  });

  it("出典は必須で、閉館した施設には提案できない", async () => {
    const { cookie } = await login();
    expect(
      (await post("/facilities/kamome/proposals", proposal({ species_id: "2", sources: "" }), cookie)).status,
    ).toBe(400);
    await env.DB.prepare(`UPDATE facilities SET status = 'closed' WHERE id = 4`).run();
    const closed = await post("/facilities/kamome/proposals", proposal({ species_id: "2" }), cookie);
    const page = await get("/facilities/kamome/proposals/new", cookie);
    await env.DB.prepare(`UPDATE facilities SET status = 'open' WHERE id = 4`).run();
    expect(closed.status).toBe(404);
    expect(page.status).toBe(404);
  });

  it("両親は登録済みの個体から選ぶ。性別の合わない個体は選べない", async () => {
    const { id, cookie } = await login();
    const page = await (await get("/facilities/kamome/proposals/new", cookie)).text();
    const father = page.slice(
      page.indexOf('name="father_id"'),
      page.indexOf("</select>", page.indexOf('name="father_id"')),
    );
    expect(father).toContain("ゴマ吉（流氷の丘水族館）");
    expect(father).not.toContain("ふぶき"); // メスは父に出さない
    const body = proposal({ species_id: "2", name: "しおん", name_kana: "しおん" });
    expect((await propose("kamome", { ...body, father_id: "2" }, cookie)).status).toBe(400);
    expect((await propose("kamome", { ...body, mother_id: "1" }, cookie)).status).toBe(400);
    expect((await propose("kamome", { ...body, father_id: "9999" }, cookie)).status).toBe(400);
    expect((await propose("kamome", { ...body, birth_origin: "somewhere" }, cookie)).status).toBe(400);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM seal_proposals WHERE user_id = ?").bind(id).first("n")).toBe(
      0,
    );
  });

  it("承認すると個体と在籍履歴ができ、提案者の名前は公開されない", async () => {
    const proposer = await login({ displayName: "提案した人" });
    await propose(
      "kamome",
      proposal({
        species_id: "2",
        name: "しおん",
        name_kana: "しおん",
        mother_id: "5",
        description: "目の上に薄い模様",
      }),
      proposer.cookie,
    );
    const pid = await env.DB.prepare("SELECT id FROM seal_proposals WHERE user_id = ?")
      .bind(proposer.id)
      .first<number>("id");

    const admin = await login({ admin: true });
    const page = await (await get(`/admin/proposals/${pid}`, admin.cookie)).text();
    expect(page).toContain("提案した人");
    // 承認待ちがあれば、管理メニューに件数を出す
    const pending = must(
      await env.DB.prepare(`SELECT COUNT(*) AS n FROM seal_proposals WHERE status = 'pending'`).first<number>("n"),
      "承認待ちの件数",
    );
    expect(page).toContain(
      `<span class="nav-badge"><span class="visually-hidden">承認待ち </span>${pending}<span class="visually-hidden"> 件</span></span>`,
    );
    // 「この施設で生まれた」から、在籍の開始理由と開始日が入った状態で開く
    expect(page).toContain('<option value="birth" selected');
    expect(page).toContain('name="start_date" value="2024-05-03"');
    // 生まれは個体の「飼育下で誕生」に、両親と紹介はそのまま入った状態で開く
    expect(page).toContain('<option value="captive" selected');
    expect(page).toContain('<option value="5" selected');
    expect(page).toContain("目の上に薄い模様</textarea>");

    // 提案者は普通のユーザーなので承認できない
    expect((await post(`/admin/proposals/${pid}/approve`, {}, proposer.cookie)).status).toBe(403);

    const res = await post(
      `/admin/proposals/${pid}/approve`,
      {
        name: "しおん",
        name_kana: "しおん",
        species_id: "2",
        sex: "female",
        birth_origin: "captive",
        mother_id: "5",
        birth_date: "2024-05-03",
        sources: "https://example.com/arare",
        last_verified_on: "2026-11-29",
        facility_id: "4",
        start_date: "2024-05-03",
        start_reason: "birth",
      },
      admin.cookie,
    );
    expect(res.status).toBe(302);
    const sealId = await env.DB.prepare("SELECT seal_id FROM seal_proposals WHERE id = ?")
      .bind(pid)
      .first<number>("seal_id");
    expect(res.headers.get("location")).toBe(`/admin/seals/${sealId}`);
    const html = await (await get(`/seals/${sealId}`)).text();
    expect(html).toContain("かもめ浜水族館で暮らしています");
    expect(html).not.toContain("提案した人");
    const latest = await env.DB.prepare(
      `SELECT COUNT(*) AS n FROM residences r WHERE r.seal_id = ? AND r.is_latest = 1`,
    )
      .bind(sealId)
      .first("n");
    expect(latest).toBe(1);
    expect(await env.DB.prepare("SELECT mother_id FROM seals WHERE id = ?").bind(sealId).first("mother_id")).toBe(5);

    const mine = await (await get("/me/proposals", proposer.cookie)).text();
    expect(mine).toContain("掲載されました");
    expect(mine).toContain(`href="/seals/${sealId}"`);

    // 承認するとバッジの件数が減り、処理済みの提案の行はグレーアウトする
    const list = await (await get("/admin/proposals", admin.cookie)).text();
    if (pending > 1)
      expect(list).toContain(
        `<span class="visually-hidden">承認待ち </span>${pending - 1}<span class="visually-hidden"> 件</span>`,
      );
    else expect(list).not.toContain('class="nav-badge"');
    expect(list).toContain('<tr class="done">');

    // 二度目の承認はできない
    const twice = await post(
      `/admin/proposals/${pid}/approve`,
      {
        name: "しおん2",
        species_id: "2",
        sex: "female",
        birth_origin: "captive",
        facility_id: "4",
        start_reason: "birth",
      },
      admin.cookie,
    );
    expect(twice.status).toBe(400);
    expect(await env.DB.prepare(`SELECT COUNT(*) AS n FROM seals WHERE name = 'しおん2'`).first("n")).toBe(0);

    // 提案者が退会しても、承認された個体は残る
    await post("/me/delete", { confirm: "yes" }, proposer.cookie);
    expect(
      await env.DB.prepare("SELECT COUNT(*) AS n FROM seal_proposals WHERE user_id = ?").bind(proposer.id).first("n"),
    ).toBe(0);
    expect((await get(`/seals/${sealId}`)).status).toBe(200);
  });

  it("却下すると理由が提案者のマイページに出る。取り下げは承認待ちのうちだけできる", async () => {
    const proposer = await login();
    await propose("kamome", proposal({ species_id: "2", name: "くるみ", name_kana: "くるみ" }), proposer.cookie);
    await propose("kamome", proposal({ species_id: "2", name: "もなか", name_kana: "もなか" }), proposer.cookie);
    const ids = (
      await env.DB.prepare("SELECT id FROM seal_proposals WHERE user_id = ? ORDER BY id")
        .bind(proposer.id)
        .all<{ id: number }>()
    ).results.map((r) => r.id);

    const admin = await login({ admin: true });
    expect(
      (await post(`/admin/proposals/${ids[0]}/reject`, { review_note: "出典で確認できませんでした" }, admin.cookie))
        .status,
    ).toBe(302);
    const mine = await (await get("/me/proposals", proposer.cookie)).text();
    expect(mine).toContain("見送り");
    expect(mine).toContain("出典で確認できませんでした");

    // 却下済みは取り下げられない。他人の提案も取り下げられない
    expect((await post(`/me/proposals/${ids[0]}/withdraw`, {}, proposer.cookie)).status).toBe(404);
    const other = await login();
    expect((await post(`/me/proposals/${ids[1]}/withdraw`, {}, other.cookie)).status).toBe(404);
    expect((await post(`/me/proposals/${ids[1]}/withdraw`, {}, proposer.cookie)).status).toBe(302);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM seal_proposals WHERE id = ?").bind(ids[1]).first("n")).toBe(
      0,
    );
  });
});
