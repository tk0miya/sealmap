import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { AppEnv } from "../env";
import { currentUser, decodeJwtPayload, randomToken } from "./auth";
import { todayJst } from "./dates";
import { must } from "./must";

/**
 * Google Photos Picker API で、本人が Google フォトから選んだ写真を受け取る。
 * アクセストークンはブラウザのスクリプトに渡さず、このパスに限った HttpOnly の Cookie に置く。
 * 写真の取得もサーバーが中継し、加工はこれまでどおりブラウザで行う。
 */

export const PICKER_SCOPE = "https://www.googleapis.com/auth/photospicker.mediaitems.readonly";
const API = "https://photospicker.googleapis.com/v1";
const BASE_PATH = "/me/google-photos";
const TOKEN_COOKIE = "gp_token";
const SESSION_COOKIE = "gp_session";
const STATE_COOKIE = "gp_state";
/** 表示用の写真（upload.js の FULL_EDGE）と同じ大きさで受け取る */
const FETCH_EDGE = 1600;

function cookieOpts(c: Context, maxAge: number) {
  return {
    httpOnly: true,
    secure: new URL(c.req.url).protocol === "https:",
    sameSite: "Lax" as const,
    path: BASE_PATH,
    maxAge,
  };
}

function redirectUri(c: Context): string {
  return new URL(`${BASE_PATH}/callback`, c.req.url).toString();
}

/** Cookie はログイン中のユーザーに結びつけ、同じブラウザで別の人がログインしても使えないようにする */
function readOwned(c: Context<AppEnv>, name: string): string | null {
  const raw = getCookie(c, name);
  if (!raw) return null;
  const dot = raw.indexOf(".");
  if (dot < 0 || raw.slice(0, dot) !== String(currentUser(c).id)) return null;
  return raw.slice(dot + 1);
}

function writeOwned(c: Context<AppEnv>, name: string, value: string, maxAge: number): void {
  setCookie(c, name, `${currentUser(c).id}.${value}`, cookieOpts(c, maxAge));
}

function clearAll(c: Context): void {
  for (const name of [TOKEN_COOKIE, SESSION_COOKIE]) deleteCookie(c, name, { path: BASE_PATH });
}

/**
 * 選択の取り違えを防ぐ合言葉。ブラウザが選択画面を開くたびに作り、待っている間の問い合わせに添える。
 * 前に選んだまま受け取らなかった写真を、新しく選んだ写真と取り違えないため
 */
function pickOf(c: Context): string | null {
  const pick = c.req.query("pick") ?? "";
  return /^[A-Za-z0-9_-]{8,64}$/.test(pick) ? pick : null;
}

type StoredSession = { token: string; sessionId: string; signKey: string };

/** いま待っている選択のセッション。合言葉が違えば無いものとする */
function currentSession(c: Context<AppEnv>): StoredSession | null {
  const token = readOwned(c, TOKEN_COOKIE);
  const stored = readOwned(c, SESSION_COOKIE);
  const pick = pickOf(c);
  if (!token || !stored || !pick) return null;
  const s = splitSession(stored);
  return s.pick === pick && s.sessionId ? { token, sessionId: s.sessionId, signKey: s.signKey } : null;
}

/** Cookie の値は「合言葉.署名の鍵.セッションの ID」。合言葉と鍵はドットを含まないので、ID は最後に置く */
function splitSession(stored: string): { pick: string; signKey: string; sessionId: string } {
  const [pick = "", signKey = "", ...rest] = stored.split(".");
  return { pick, signKey, sessionId: rest.join(".") };
}

/** 選択画面を開く。まだ写真を読む許可がなければ、先に Google の同意画面へ送る */
export async function connect(c: Context<AppEnv>, maxItems: number): Promise<Response> {
  const pick = pickOf(c);
  if (!pick) return message(c, "Google フォトを開けませんでした。", 400);
  const token = readOwned(c, TOKEN_COOKIE);
  if (token) {
    const res = await openPicker(c, token, pick, maxItems);
    if (res) return res;
  }
  const state = randomToken(16);
  setCookie(c, STATE_COOKIE, `${state}.${pick}`, cookieOpts(c, 600));
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", c.env.GOOGLE_CLIENT_ID);
  url.searchParams.set("redirect_uri", redirectUri(c));
  url.searchParams.set("response_type", "code");
  // openid は、許可したアカウントがログイン中のアカウントかを callback で確かめるため
  url.searchParams.set("scope", `openid ${PICKER_SCOPE}`);
  url.searchParams.set("state", state);
  // ログイン中のアカウントを伝え、複数のアカウントでログインしているブラウザでもアカウントの選択を省く
  url.searchParams.set("login_hint", await googleSubOf(c));
  return c.redirect(url.toString());
}

export async function callback(c: Context<AppEnv>, maxItems: number): Promise<Response> {
  const [state, pick] = (getCookie(c, STATE_COOKIE) ?? "").split(".");
  deleteCookie(c, STATE_COOKIE, { path: BASE_PATH });
  if (c.req.query("error")) return message(c, "Google フォトの利用を取りやめました。このタブを閉じてください。");
  const code = c.req.query("code");
  if (!state || !pick || !code || c.req.query("state") !== state)
    return message(c, "Google フォトにつなげませんでした（state 不一致）。", 400);

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: c.env.GOOGLE_CLIENT_ID,
      client_secret: c.env.GOOGLE_CLIENT_SECRET,
      redirect_uri: redirectUri(c),
      grant_type: "authorization_code",
    }),
  });
  if (!res.ok) return message(c, "Google フォトにつなげませんでした。", 400);
  const { access_token, expires_in, scope, id_token } = await res.json<{
    access_token?: string;
    expires_in?: number;
    scope?: string;
    id_token?: string;
  }>();
  // 同意画面で写真へのアクセスのチェックを外されると、許可のないトークンが返る
  if (!access_token || !(scope ?? "").split(" ").includes(PICKER_SCOPE)) {
    return message(c, "Google フォトの写真を選ぶには、写真へのアクセスを許可してください。", 400);
  }
  // 写真を選ぶアカウントは、sealmap にログインしているアカウントに限る
  const claims = id_token ? decodeJwtPayload(id_token) : null;
  if (!claims || claims.aud !== c.env.GOOGLE_CLIENT_ID || claims.sub !== (await googleSubOf(c))) {
    return message(c, "sealmap にログインしている Google アカウントで許可してください。", 400);
  }
  // 期限の少し前に Cookie ごと捨てる。リフレッシュトークンは受け取らない
  writeOwned(c, TOKEN_COOKIE, access_token, Math.max(60, (expires_in ?? 3600) - 60));
  return (await openPicker(c, access_token, pick, maxItems)) ?? message(c, "Google フォトを開けませんでした。", 502);
}

async function googleSubOf(c: Context<AppEnv>): Promise<string> {
  const sub = await c.env.DB.prepare("SELECT google_sub FROM users WHERE id = ?")
    .bind(currentUser(c).id)
    .first<string>("google_sub");
  return must(sub, "ログイン中のユーザーの google_sub");
}

async function openPicker(c: Context<AppEnv>, token: string, pick: string, maxItems: number): Promise<Response | null> {
  const res = await fetch(`${API}/sessions`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ pickingConfig: { maxItemCount: String(maxItems) } }),
  });
  if (!res.ok) return null;
  const session = await res.json<{ id: string; pickerUri: string }>();
  writeOwned(c, SESSION_COOKIE, `${pick}.${randomToken(32)}.${session.id}`, 3600);
  // 末尾に /autoclose を付けると、選び終えたときに Google フォトの画面が閉じる
  return c.redirect(`${session.pickerUri}/autoclose`);
}

function message(c: Context<AppEnv>, text: string, status: 400 | 502 | 200 = 200): Response {
  return c.html(
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Google フォト</title><p style="font-family:sans-serif;padding:16px">${text}</p>`,
    status,
  );
}

type PickedMediaItem = {
  id: string;
  createTime?: string;
  type?: string;
  mediaFile?: { baseUrl: string; mimeType?: string; filename?: string };
};

async function listPicked(token: string, sessionId: string): Promise<PickedMediaItem[] | null> {
  const items: PickedMediaItem[] = [];
  let pageToken = "";
  do {
    const url = new URL(`${API}/mediaItems`);
    url.searchParams.set("sessionId", sessionId);
    url.searchParams.set("pageSize", "100");
    if (pageToken) url.searchParams.set("pageToken", pageToken);
    const res = await fetch(url, { headers: { authorization: `Bearer ${token}` } });
    if (!res.ok) return null;
    const json = await res.json<{ mediaItems?: PickedMediaItem[]; nextPageToken?: string }>();
    items.push(...(json.mediaItems ?? []));
    pageToken = json.nextPageToken ?? "";
  } while (pageToken);
  return items;
}

/** Google が返す期間（"5s" や "1799.5s"）をミリ秒にする */
export function durationToMs(duration: string | undefined): number | null {
  const m = /^(\d+(?:\.\d+)?)s$/.exec(duration ?? "");
  return m ? Math.round(Number(m[1]) * 1000) : null;
}

/**
 * ブラウザが待っている間に呼ぶ。選び終わっていなければ、次に問い合わせるまでの間隔と待てる残り時間を
 * Google の指示（pollingConfig）のまま返す。選び終わっていれば、選ばれた写真の一覧を返す
 */
export async function status(c: Context<AppEnv>): Promise<Response> {
  const current = currentSession(c);
  if (!current) return c.json({ status: "none" });
  const { token, sessionId, signKey } = current;
  const res = await fetch(`${API}/sessions/${encodeURIComponent(sessionId)}`, {
    headers: { authorization: `Bearer ${token}` },
  });
  if (!res.ok) return c.json({ status: "expired" });
  const session = await res.json<{
    mediaItemsSet?: boolean;
    pollingConfig?: { pollInterval?: string; timeoutIn?: string };
  }>();
  if (!session.mediaItemsSet) {
    return c.json({
      status: "waiting",
      pollMs: durationToMs(session.pollingConfig?.pollInterval),
      timeoutMs: durationToMs(session.pollingConfig?.timeoutIn),
    });
  }
  const items = await listPicked(token, sessionId);
  if (!items) return c.json({ status: "expired" });
  const photos = items.flatMap((i) =>
    i.type !== "VIDEO" && i.mediaFile ? [{ baseUrl: i.mediaFile.baseUrl, createTime: i.createTime }] : [],
  );
  return c.json({
    status: "ready",
    items: await Promise.all(
      photos.map(async (i) => ({
        ref: i.baseUrl,
        sig: await sign(signKey, i.baseUrl),
        takenOn: createTimeToJstDate(i.createTime),
      })),
    ),
  });
}

async function hmacKey(signKey: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", new TextEncoder().encode(signKey), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
    "verify",
  ]);
}

function toHex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function sign(signKey: string, ref: string): Promise<string> {
  return toHex(await crypto.subtle.sign("HMAC", await hmacKey(signKey), new TextEncoder().encode(ref)));
}

async function verify(signKey: string, ref: string, sig: string): Promise<boolean> {
  if (!/^[0-9a-f]{64}$/.test(sig)) return false;
  const bytes = Uint8Array.from(sig.match(/../g) ?? [], (h) => parseInt(h, 16));
  return crypto.subtle.verify("HMAC", await hmacKey(signKey), bytes, new TextEncoder().encode(ref));
}

/** 選ばれた写真をサーバーが Google から取ってきて返す（加工はしない）。取得先は、status が署名して渡したものに限る */
export async function media(c: Context<AppEnv>): Promise<Response> {
  const current = currentSession(c);
  if (!current) return c.notFound();
  const { token, signKey } = current;
  const ref = c.req.query("ref") ?? "";
  if (!ref || !(await verify(signKey, ref, c.req.query("sig") ?? ""))) return c.notFound();
  const res = await fetch(`${ref}=w${FETCH_EDGE}-h${FETCH_EDGE}`, { headers: { authorization: `Bearer ${token}` } });
  if (!res.ok || !res.body) return c.text("写真を取得できませんでした", 502);
  return new Response(res.body, {
    headers: { "content-type": res.headers.get("content-type") ?? "image/jpeg", "cache-control": "no-store" },
  });
}

/** 写真を受け取り終えたら、選択のセッションを消し、トークンも捨てる */
export async function finish(c: Context<AppEnv>): Promise<Response> {
  const token = readOwned(c, TOKEN_COOKIE);
  const sessionId = splitSession(readOwned(c, SESSION_COOKIE) ?? "").sessionId;
  if (token && sessionId) {
    await fetch(`${API}/sessions/${encodeURIComponent(sessionId)}`, {
      method: "DELETE",
      headers: { authorization: `Bearer ${token}` },
    });
  }
  clearAll(c);
  return c.json({ ok: true });
}

/** Google フォトの作成日時（UTC）を、日本時間の日付にする。訪問記録の候補選びに使う */
export function createTimeToJstDate(createTime: string | undefined): string | null {
  if (!createTime) return null;
  const t = Date.parse(createTime);
  if (Number.isNaN(t)) return null;
  return todayJst(new Date(t));
}
