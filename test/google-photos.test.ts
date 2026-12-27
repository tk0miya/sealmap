import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTimeToJstDate, durationToMs, PICKER_SCOPE } from "../src/lib/google-photos";
import { must } from "../src/lib/must";
import { get, login, ORIGIN, post } from "./helpers";

const PICK = "pick0123456789ab";

/** 同意画面で許可した Google アカウント。connect が login_hint で伝えたアカウントを、利用者がそのまま使ったものとする */
let grantedSub = "";

function idToken(sub: string): string {
  const enc = (o: object) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `${enc({ alg: "none" })}.${enc({ iss: "https://accounts.google.com", aud: "test-client-id", sub, exp: 9999999999 })}.sig`;
}

async function googleSubOf(userId: number): Promise<string> {
  return must(
    await env.DB.prepare("SELECT google_sub FROM users WHERE id = ?").bind(userId).first<string>("google_sub"),
    "google_sub",
  );
}

/** Google の API への問い合わせを差し替える。呼ばれた URL を記録する */
function stubGoogle(opts: { scope?: string; mediaItemsSet?: boolean; sub?: string } = {}) {
  const calls: { url: string; method: string; auth: string | null }[] = [];
  const realFetch = globalThis.fetch;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const req = new Request(input, init);
    const url = new URL(req.url);
    if (url.hostname === "sealmap.test") return realFetch(input, init);
    calls.push({ url: req.url, method: req.method, auth: req.headers.get("authorization") });
    if (url.href === "https://oauth2.googleapis.com/token") {
      return Response.json({
        access_token: "access-1",
        expires_in: 3599,
        scope: opts.scope ?? `openid ${PICKER_SCOPE}`,
        id_token: idToken(opts.sub ?? grantedSub),
      });
    }
    if (url.pathname === "/v1/sessions" && req.method === "POST") {
      return Response.json({ id: "session-1", pickerUri: "https://photos.google.com/picker/abc" });
    }
    if (url.pathname === "/v1/sessions/session-1") {
      if (req.method === "DELETE") return new Response("{}");
      return Response.json({
        id: "session-1",
        mediaItemsSet: opts.mediaItemsSet ?? true,
        pollingConfig: { pollInterval: "5s", timeoutIn: "1799.5s" },
      });
    }
    if (url.pathname === "/v1/mediaItems") {
      return Response.json({
        mediaItems: [
          {
            id: "item-1",
            type: "PHOTO",
            createTime: "2026-11-22T16:30:00Z",
            mediaFile: { baseUrl: "https://lh3.googleusercontent.com/xyz", mimeType: "image/jpeg" },
          },
          {
            id: "item-2",
            type: "VIDEO",
            createTime: "2026-11-22T01:00:00Z",
            mediaFile: { baseUrl: "https://lh3.googleusercontent.com/video" },
          },
        ],
      });
    }
    if (url.href === "https://lh3.googleusercontent.com/xyz=w1600-h1600") {
      return new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), { headers: { "content-type": "image/jpeg" } });
    }
    return new Response("not stubbed", { status: 500 });
  });
  return calls;
}

function cookiesOf(res: Response): string {
  return res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .filter((c) => !c.endsWith("="))
    .join("; ");
}

/** 同意画面を経て、選択画面を開くところまで進める。そのときの Cookie を返す */
async function connectAndConsent(cookie: string): Promise<string> {
  const start = await get(`/me/google-photos/connect?pick=${PICK}`, cookie);
  const auth = new URL(must(start.headers.get("location"), "location"));
  grantedSub = must(auth.searchParams.get("login_hint"), "login_hint");
  const back = await get(
    `/me/google-photos/callback?code=c1&state=${auth.searchParams.get("state")}`,
    `${cookie}; ${cookiesOf(start)}`,
  );
  expect(back.status).toBe(302);
  expect(back.headers.get("location")).toBe("https://photos.google.com/picker/abc/autoclose");
  return `${cookie}; ${cookiesOf(back)}`;
}

afterEach(() => vi.restoreAllMocks());

describe("Google フォトから写真を選ぶ", () => {
  it("写真の投稿画面に Google フォトから選ぶボタンを出す", async () => {
    const { cookie } = await login();
    const page = await (await get("/me/photos/new", cookie)).text();
    expect(page).toContain("data-google-photos-open");
  });

  it("初めは Google の同意画面へ送り、ログイン中のアカウントで写真を選ぶ許可を求める", async () => {
    const { id, cookie } = await login();
    const res = await get(`/me/google-photos/connect?pick=${PICK}`, cookie);
    expect(res.status).toBe(302);
    const url = new URL(must(res.headers.get("location"), "location"));
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(url.searchParams.get("scope")).toBe(`openid ${PICKER_SCOPE}`);
    // アカウントの選択を省くため、ログイン中のアカウントを伝える
    expect(url.searchParams.get("login_hint")).toBe(await googleSubOf(id));
    expect(url.searchParams.get("redirect_uri")).toBe(`${ORIGIN}/me/google-photos/callback`);
  });

  it("同意したら選択画面を開き、選んだ写真の一覧と画像を返す", async () => {
    const calls = stubGoogle();
    const { cookie } = await login();
    const all = await connectAndConsent(cookie);

    const status = await (await get(`/me/google-photos/status?pick=${PICK}`, all)).json<{
      status: string;
      items: { ref: string; sig: string; takenOn: string }[];
    }>();
    // 動画は除き、作成日時は日本時間の日付にする
    expect(status.status).toBe("ready");
    expect(status.items).toHaveLength(1);
    const [item] = status.items;
    expect(item).toMatchObject({ ref: "https://lh3.googleusercontent.com/xyz", takenOn: "2026-11-23" });

    const mediaUrl = (ref: string, sig: string) =>
      `/me/google-photos/media?${new URLSearchParams({ pick: PICK, ref, sig })}`;
    const media = await get(mediaUrl(item.ref, item.sig), all);
    expect(media.status).toBe(200);
    expect(new Uint8Array(await media.arrayBuffer())).toEqual(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]));
    // 写真ごとに一覧を取り直さない
    expect(calls.filter((c) => c.url.includes("/v1/mediaItems"))).toHaveLength(1);
    // 署名の合わない取得先には、トークンを送らない
    expect((await get(mediaUrl("https://evil.example/steal", item.sig), all)).status).toBe(404);
    expect((await get(mediaUrl(item.ref, "0".repeat(64)), all)).status).toBe(404);
    expect(calls.some((c) => new URL(c.url).hostname === "evil.example")).toBe(false);

    // 署名の鍵は選択ごとに作るので、選び直したら前の署名は使えない
    const again = await get(`/me/google-photos/connect?pick=${PICK}`, all);
    const renewed = [...all.split("; ").filter((c) => !c.startsWith("gp_session=")), cookiesOf(again)].join("; ");
    expect((await get(mediaUrl(item.ref, item.sig), renewed)).status).toBe(404);
    // Google の API にはトークンを付けて問い合わせる
    expect(
      calls
        .filter((c) => new URL(c.url).hostname === "photospicker.googleapis.com")
        .every((c) => c.auth === "Bearer access-1"),
    ).toBe(true);

    // 受け取り終えたら、選択のセッションを消し、トークンを捨てる
    const done = await post("/me/google-photos/finish", {}, all);
    expect(calls.some((c) => c.method === "DELETE" && c.url.endsWith("/v1/sessions/session-1"))).toBe(true);
    expect(done.headers.getSetCookie().some((c) => c.startsWith("gp_token=;"))).toBe(true);
  });

  it("選んでいる途中は、Google が指示した間隔と残り時間で待つように返す", async () => {
    stubGoogle({ mediaItemsSet: false });
    const { cookie } = await login();
    const all = await connectAndConsent(cookie);
    expect(await (await get(`/me/google-photos/status?pick=${PICK}`, all)).json()).toEqual({
      status: "waiting",
      pollMs: 5000,
      timeoutMs: 1799500,
    });
  });

  it("合言葉が違う問い合わせや、別のユーザーには、選んだ写真を渡さない", async () => {
    stubGoogle();
    const owner = await login();
    const all = await connectAndConsent(owner.cookie);
    expect(await (await get("/me/google-photos/status?pick=otherpick0123456", all)).json()).toEqual({ status: "none" });
    const items = (
      await (await get(`/me/google-photos/status?pick=${PICK}`, all)).json<{ items: { ref: string; sig: string }[] }>()
    ).items;
    const otherPick = `/me/google-photos/media?${new URLSearchParams({ pick: "otherpick0123456", ref: items[0].ref, sig: items[0].sig })}`;
    expect((await get(otherPick, all)).status).toBe(404);

    // 同じブラウザで別の人がログインしても、前の人の Cookie は使えない
    const other = await login();
    const swapped = all.replace(owner.cookie, other.cookie);
    expect(await (await get(`/me/google-photos/status?pick=${PICK}`, swapped)).json()).toEqual({ status: "none" });
  });

  it("写真へのアクセスを許可されなければ、選択画面を開かない", async () => {
    stubGoogle({ scope: "openid" });
    const { cookie } = await login();
    const start = await get(`/me/google-photos/connect?pick=${PICK}`, cookie);
    const state = new URL(must(start.headers.get("location"), "location")).searchParams.get("state");
    const back = await get(`/me/google-photos/callback?code=c1&state=${state}`, `${cookie}; ${cookiesOf(start)}`);
    expect(back.status).toBe(400);
    expect(back.headers.getSetCookie().some((c) => c.startsWith("gp_token=") && !c.startsWith("gp_token=;"))).toBe(
      false,
    );
  });

  it("ログイン中のアカウントとは別のアカウントで許可されたら、選択画面を開かない", async () => {
    stubGoogle({ sub: "someone-else" });
    const { cookie } = await login();
    const start = await get(`/me/google-photos/connect?pick=${PICK}`, cookie);
    const state = new URL(must(start.headers.get("location"), "location")).searchParams.get("state");
    const back = await get(`/me/google-photos/callback?code=c1&state=${state}`, `${cookie}; ${cookiesOf(start)}`);
    expect(back.status).toBe(400);
    expect(await back.text()).toContain("sealmap にログインしている Google アカウントで許可してください");
    expect(back.headers.getSetCookie().some((c) => c.startsWith("gp_token=") && !c.startsWith("gp_token=;"))).toBe(
      false,
    );
  });

  it("state が一致しなければ受け付けない", async () => {
    const { cookie } = await login();
    const start = await get(`/me/google-photos/connect?pick=${PICK}`, cookie);
    const back = await get("/me/google-photos/callback?code=c1&state=wrong", `${cookie}; ${cookiesOf(start)}`);
    expect(back.status).toBe(400);
  });
});

describe("durationToMs", () => {
  it("Google の期間の表記をミリ秒にする", () => {
    expect(durationToMs("5s")).toBe(5000);
    expect(durationToMs("1799.5s")).toBe(1799500);
    expect(durationToMs("0s")).toBe(0);
    expect(durationToMs(undefined)).toBeNull();
    expect(durationToMs("5m")).toBeNull();
  });
});

describe("createTimeToJstDate", () => {
  it("UTC の日時を日本時間の日付にする", () => {
    expect(createTimeToJstDate("2026-11-22T14:59:59Z")).toBe("2026-11-22");
    expect(createTimeToJstDate("2026-11-22T15:00:00Z")).toBe("2026-11-23");
    expect(createTimeToJstDate(undefined)).toBeNull();
    expect(createTimeToJstDate("broken")).toBeNull();
  });
});
