import type { Child } from 'hono/jsx'
import type { CurrentUser } from '../env'
import { LOGIN_LABEL } from './components'

export type NavKey = 'map' | 'facilities' | 'seals' | 'species' | 'me' | null

type Props = {
  title: string
  user: CurrentUser | null
  nav?: NavKey
  children: Child
  /** 地図を表示するページで渡す。キーが未設定なら地図の代わりに案内を出す */
  maps?: MapsConfig
  scripts?: string[]
  hero?: Child
}

export type MapsConfig = { apiKey: string; mapId: string }

export function mapsConfig(env: { GOOGLE_MAPS_API_KEY?: string; GOOGLE_MAPS_MAP_ID?: string }): MapsConfig {
  return { apiKey: env.GOOGLE_MAPS_API_KEY ?? '', mapId: env.GOOGLE_MAPS_MAP_ID || 'DEMO_MAP_ID' }
}

export function Layout({ title, user, nav = null, children, maps, scripts = [], hero }: Props) {
  const current = (key: NavKey) => (nav === key ? 'page' : undefined)
  return (
    <html lang="ja">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{title === 'sealmap' ? title : `${title} | sealmap`}</title>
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
              <a href="/map" aria-current={current('map')}>地図</a>
              <a href="/facilities" aria-current={current('facilities')}>施設</a>
              <a href="/seals" aria-current={current('seals')}>個体</a>
              <a href="/species" aria-current={current('species')}>種の図鑑</a>
            </nav>
            <div class="spacer"></div>
            {user ? (
              <a href="/me" class="account" aria-current={current('me')}>
                {user.displayName ?? 'マイページ'}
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
          </div>
        </footer>
        {scripts.map((src) => (
          <script src={src} defer></script>
        ))}
        {maps && (
          <script
            id="maps-config"
            type="application/json"
            dangerouslySetInnerHTML={{ __html: JSON.stringify(maps).replace(/</g, '\\u003c') }}
          ></script>
        )}
      </body>
    </html>
  )
}

/** 腹ばいで頭を上げたアザラシを横から見た形。public/favicon.svg も同じ図案 */
export function SealIcon() {
  return (
    <svg width="45" height="30" viewBox="0 0 48 32" fill="#1D6A85" aria-hidden="true">
      <path d="M37 5.5c4 0 7 3 7.5 6.5 2 .6 2.5 2.5 1 3.5-1 .7-2.5.8-3.5.7-1 6.3-4.5 10.8-11 10.8H15c-5 0-8-3-9-7l-3.5-1.5c-1-.5-1-1.4-.2-1.9L5.5 15.5 4 12c-.2-1 .6-1.5 1.4-1L9 15c6-3.5 15-2 20-5.5 2.5-2 4.5-4 8-4z"></path>
      <path d="M30.5 23.5c-1 3-3.5 5.5-6.5 6-1 .1-1.2-.7-.5-1.2L27 25z"></path>
      <circle cx="38.6" cy="10.2" r="1.4" fill="#fff"></circle>
      <path d="M44 15.6l3.3-.2M43.8 17.1l3 1.1" stroke="#1D6A85" stroke-width="1" stroke-linecap="round"></path>
    </svg>
  )
}
