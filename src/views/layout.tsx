import { raw } from "hono/html";
import type { Child } from "hono/jsx";
import type { CurrentUser } from "../env";
import { LOGIN_LABEL } from "./components";

export type NavKey = "map" | "facilities" | "seals" | "species" | "news" | "me" | null;

type Props = {
  title: string;
  user: CurrentUser | null;
  nav?: NavKey;
  children: Child;
  /** 地図を表示するページで渡す。キーが未設定なら地図の代わりに案内を出す */
  maps?: MapsConfig;
  scripts?: string[];
  hero?: Child;
  /** 検索結果や SNS でのシェアに出す説明文。省略するとサイトの説明を使う */
  description?: string;
  /** ページの正規の URL（canonicalUrl で求める）。シェアされうるページで渡す */
  url?: string;
};

const SITE_DESCRIPTION = "水族館・動物園で暮らすアザラシの情報と、みんなの観察レポートをあつめたデータベースです。";

/** クエリ（絞り込みや並び順）を除いた URL。シェアされた URL の表記ゆれをそろえる */
export function canonicalUrl(c: { req: { url: string } }): string {
  const u = new URL(c.req.url);
  return u.origin + u.pathname;
}

/** 説明文用に、改行や連続する空白をまとめて長さを抑える */
export function excerpt(text: string, max = 100): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

export type MapsConfig = { apiKey: string; mapId: string };

export function mapsConfig(env: { GOOGLE_MAPS_API_KEY?: string; GOOGLE_MAPS_MAP_ID?: string }): MapsConfig {
  return { apiKey: env.GOOGLE_MAPS_API_KEY ?? "", mapId: env.GOOGLE_MAPS_MAP_ID || "DEMO_MAP_ID" };
}

export function Layout({
  title,
  user,
  nav = null,
  children,
  maps,
  scripts = [],
  hero,
  description = SITE_DESCRIPTION,
  url,
}: Props) {
  const current = (key: NavKey) => (nav === key ? "page" : undefined);
  const isTop = title === "sealmap";
  const image = url ? new URL("/img/ogp.png", url).href : undefined;
  return (
    <>
      {raw("<!DOCTYPE html>")}
      <html lang="ja">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <title>{isTop ? title : `${title} | sealmap`}</title>
          <meta name="description" content={description} />
          {url && (
            <>
              <link rel="canonical" href={url} />
              <meta property="og:type" content={isTop ? "website" : "article"} />
              <meta property="og:site_name" content="sealmap" />
              <meta property="og:locale" content="ja_JP" />
              <meta property="og:title" content={title} />
              <meta property="og:description" content={description} />
              <meta property="og:url" content={url} />
              <meta property="og:image" content={image} />
              <meta property="og:image:width" content="1200" />
              <meta property="og:image:height" content="630" />
              <meta property="og:image:alt" content="sealmap ― 会いに行けるアザラシを、全国から。" />
              <meta name="twitter:card" content="summary_large_image" />
            </>
          )}
          <link rel="icon" href="/favicon.ico" sizes="32x32" />
          <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
          <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
          <link rel="preconnect" href="https://fonts.googleapis.com" />
          <link
            rel="stylesheet"
            href="https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;500;700&family=Zen+Maru+Gothic:wght@500;700&display=swap"
          />
          <link rel="stylesheet" href="/css/app.css" />
        </head>
        <body>
          <header class="site-header">
            <div class="inner">
              <a href="/" class="logo">
                <SealIcon />
                sealmap
              </a>
              <nav class="site-nav" aria-label="メイン">
                <a href="/map" aria-current={current("map")}>
                  地図
                </a>
                <a href="/facilities" aria-current={current("facilities")}>
                  施設
                </a>
                <a href="/seals" aria-current={current("seals")}>
                  個体
                </a>
                <a href="/species" aria-current={current("species")}>
                  種の図鑑
                </a>
                <a href="/news" aria-current={current("news")}>
                  ニュース
                </a>
              </nav>
              <div class="spacer"></div>
              {user ? (
                <a href="/me" class="account" aria-current={current("me")}>
                  {user.displayName ?? "マイページ"}
                </a>
              ) : (
                <a href="/auth/login" class="account">
                  {LOGIN_LABEL}
                </a>
              )}
            </div>
          </header>
          {hero}
          <main>{children}</main>
          <footer class="site-footer">
            <div class="inner">
              <span>sealmap</span>
              <a href="/about">このサイトについて</a>
              <a href="/privacy">プライバシーポリシー</a>
            </div>
          </footer>
          {scripts.map((src) => (
            <script src={src} defer></script>
          ))}
          {maps && (
            <script
              id="maps-config"
              type="application/json"
              dangerouslySetInnerHTML={{ __html: JSON.stringify(maps).replace(/</g, "\\u003c") }}
            ></script>
          )}
        </body>
      </html>
    </>
  );
}

/** 地図のピンにアザラシの顔を入れた形。public/favicon.svg も同じ図案 */
export function SealIcon() {
  return (
    <svg width="28" height="34" viewBox="0 0 28 34" aria-hidden="true">
      <path d="M14 33.2S2.5 21.8 2.5 13.2a11.5 11.5 0 0 1 23 0c0 8.6-11.5 20-11.5 20z" fill="#1D6A85"></path>
      <circle cx="14" cy="13.2" r="9" fill="#86aebf"></circle>
      <circle cx="10.6" cy="11.8" r="1.8" fill="#1b2a33"></circle>
      <circle cx="17.4" cy="11.8" r="1.8" fill="#1b2a33"></circle>
      <circle cx="11.2" cy="11.1" r=".65" fill="#fff"></circle>
      <circle cx="18" cy="11.1" r=".65" fill="#fff"></circle>
      <ellipse cx="8.3" cy="15.4" rx="1.5" ry=".95" fill="#f3a2b6"></ellipse>
      <ellipse cx="19.7" cy="15.4" rx="1.5" ry=".95" fill="#f3a2b6"></ellipse>
      <ellipse cx="12.5" cy="16.4" rx="2.2" ry="1.75" fill="#eaf3f6"></ellipse>
      <ellipse cx="15.5" cy="16.4" rx="2.2" ry="1.75" fill="#eaf3f6"></ellipse>
      <path d="M13 14.2h2c.35 0 .5.35.3.6L14 15.9l-1.3-1.1c-.2-.25-.05-.6.3-.6z" fill="#1b2a33"></path>
    </svg>
  );
}
