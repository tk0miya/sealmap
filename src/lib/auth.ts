import type { Context, MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { AppEnv, CurrentUser } from "../env";
import { must } from "./must";

const SESSION_COOKIE = "sid";
const STATE_COOKIE = "oauth_state";
const SESSION_DAYS = 30;

export function randomToken(bytes = 32): string {
  const buf = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...buf))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export async function sha256(s: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function isSecure(c: Context): boolean {
  return new URL(c.req.url).protocol === "https:";
}

function redirectUri(c: Context): string {
  return new URL("/auth/callback", c.req.url).toString();
}

/** セッションからログイン中のユーザーを読み込む */
export const loadUser: MiddlewareHandler<AppEnv> = async (c, next) => {
  c.set("user", null);
  const token = getCookie(c, SESSION_COOKIE);
  if (token) {
    const row = await c.env.DB.prepare(
      `SELECT u.id, u.public_id, u.display_name, u.role
         FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ? AND s.expires_at > datetime('now') AND u.banned_at IS NULL`,
    )
      .bind(await sha256(token))
      .first<{ id: number; public_id: string; display_name: string | null; role: "user" | "admin" }>();
    if (row) {
      c.set("user", {
        id: row.id,
        publicId: row.public_id,
        displayName: row.display_name,
        role: row.role,
      });
    }
  }
  await next();
};

export const requireUser: MiddlewareHandler<AppEnv> = async (c, next) => {
  const user = c.get("user");
  const url = new URL(c.req.url);
  const here = url.pathname + url.search;
  if (!user) return c.redirect(`/auth/login?next=${encodeURIComponent(here)}`);
  // 表示名を決めるまでは他の機能を使わせない。決めたら、しようとしていた操作に戻す
  if (!user.displayName && !url.pathname.startsWith("/me/profile")) {
    return c.redirect(profileSetupUrl(here));
  }
  await next();
};

export const requireAdmin: MiddlewareHandler<AppEnv> = async (c, next) => {
  const user = c.get("user");
  if (!user) return c.redirect("/auth/login?next=/admin");
  if (user.role !== "admin") return c.text("管理者のみ利用できます", 403);
  await next();
};

export function startLogin(c: Context<AppEnv>): Response {
  const state = randomToken(16);
  const nonce = randomToken(16);
  const next = safeNext(c.req.query("next"));
  setCookie(c, STATE_COOKIE, `${state}.${nonce}.${encodeURIComponent(next)}`, {
    httpOnly: true,
    secure: isSecure(c),
    sameSite: "Lax",
    path: "/auth",
    maxAge: 600,
  });
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", c.env.GOOGLE_CLIENT_ID);
  url.searchParams.set("redirect_uri", redirectUri(c));
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email");
  url.searchParams.set("state", state);
  url.searchParams.set("nonce", nonce);
  url.searchParams.set("prompt", "select_account");
  return c.redirect(url.toString());
}

type IdTokenClaims = {
  iss: string;
  aud: string;
  sub: string;
  exp: number;
  nonce?: string;
  email?: string;
  email_verified?: boolean;
};

/**
 * ID トークンの署名を検証せず、中身だけを読む。
 * TLS で Google のトークンエンドポイントから直接受け取った ID トークンにだけ使う
 */
export function decodeJwtPayload(jwt: string): IdTokenClaims {
  const part = jwt.split(".")[1];
  const json = atob(part.replace(/-/g, "+").replace(/_/g, "/"));
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(json, (ch) => ch.charCodeAt(0))));
}

/**
 * Google から返ってきた認可コードを ID トークンに交換し、ユーザーを作成・特定してセッションを開始する。
 */
export async function finishLogin(c: Context<AppEnv>): Promise<Response> {
  const stored = getCookie(c, STATE_COOKIE);
  deleteCookie(c, STATE_COOKIE, { path: "/auth" });
  // 戻り先には '.' が含まれうるので、3つ目以降はまとめて戻り先とする
  const [state, nonce, ...rest] = (stored ?? "").split(".");
  const nextEnc = rest.join(".");
  const code = c.req.query("code");
  if (!stored || !code || c.req.query("state") !== state) return c.text("ログインに失敗しました（state 不一致）", 400);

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
  if (!res.ok) return c.text("ログインに失敗しました", 400);
  const { id_token } = await res.json<{ id_token?: string }>();
  if (!id_token) return c.text("ログインに失敗しました", 400);
  const claims = decodeJwtPayload(id_token);
  const validIss = claims.iss === "https://accounts.google.com" || claims.iss === "accounts.google.com";
  if (!validIss || claims.aud !== c.env.GOOGLE_CLIENT_ID || claims.exp * 1000 < Date.now() || claims.nonce !== nonce) {
    return c.text("ログインに失敗しました（トークン不正）", 400);
  }

  const isAdmin =
    claims.email_verified === true &&
    !!claims.email &&
    (c.env.ADMIN_EMAILS ?? "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .includes(claims.email.toLowerCase());
  const userId = await upsertUser(c.env.DB, claims.sub, isAdmin);
  const banned = await c.env.DB.prepare("SELECT banned_at FROM users WHERE id = ?")
    .bind(userId)
    .first<string>("banned_at");
  if (banned) return c.text("このアカウントは利用停止中です", 403);
  await startSession(c, userId);
  const next = safeNext(nextEnc ? decodeURIComponent(nextEnc) : "/me");
  // 初めてログインした人は、表示名を決めてから元のページへ戻る
  const displayName = await c.env.DB.prepare("SELECT display_name FROM users WHERE id = ?")
    .bind(userId)
    .first<string | null>("display_name");
  return c.redirect(displayName ? next : profileSetupUrl(next));
}

/** メールアドレスは保存しない。管理者かどうかの判定にだけ使う */
export async function upsertUser(db: D1Database, googleSub: string, isAdmin: boolean): Promise<number> {
  const existing = await db.prepare("SELECT id FROM users WHERE google_sub = ?").bind(googleSub).first<number>("id");
  if (existing) {
    if (isAdmin) await db.prepare(`UPDATE users SET role = 'admin' WHERE id = ?`).bind(existing).run();
    return existing;
  }
  const row = await db
    .prepare("INSERT INTO users (google_sub, role) VALUES (?, ?) RETURNING id")
    .bind(googleSub, isAdmin ? "admin" : "user")
    .first<number>("id");
  return must(row, "登録したユーザーの ID");
}

export async function startSession(c: Context<AppEnv>, userId: number): Promise<void> {
  const token = randomToken();
  const expires = new Date(Date.now() + SESSION_DAYS * 86400 * 1000).toISOString().replace("T", " ").slice(0, 19);
  await c.env.DB.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)")
    .bind(await sha256(token), userId, expires)
    .run();
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    secure: isSecure(c),
    sameSite: "Lax",
    path: "/",
    maxAge: SESSION_DAYS * 86400,
  });
}

export async function logout(c: Context<AppEnv>): Promise<void> {
  const token = getCookie(c, SESSION_COOKIE);
  if (token)
    await c.env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?")
      .bind(await sha256(token))
      .run();
  deleteCookie(c, SESSION_COOKIE, { path: "/" });
}

/** ログイン後などの戻り先は同じサイト内のパスに限る */
export function safeNext(next: string | undefined, fallback = "/me"): string {
  // ブラウザは「/\」を「//」と同じに扱うので、これも外のサイトとみなす
  if (!next?.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}

function profileSetupUrl(next: string): string {
  return next === "/me" ? "/me/profile" : `/me/profile?next=${encodeURIComponent(next)}`;
}

/** requireUser か requireAdmin を通ったルートで使う */
export function currentUser(c: Context<AppEnv>): CurrentUser {
  return must(c.get("user"), "ログイン中のユーザー");
}
