import type { Child } from 'hono/jsx'
import { raw } from 'hono/html'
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
    <>
      {raw('<!DOCTYPE html>')}
      <html lang="ja">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <title>{title === 'sealmap' ? title : `${title} | sealmap`}</title>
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
    </>
  )
}

export function SealIcon() {
  return (
    <svg width="32" height="32" viewBox="0 0 34 34" fill="none" stroke="#1D6A85" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M4 24c0-6 5-11 12-11 4 0 6-4 9-4 3 0 5 2 5 5 0 2-1 3-3 4 1 3 0 8-6 10-5 2-12 1-15-1-1-1-2-2-2-3z"></path>
      <circle cx="25.5" cy="13" r="0.8" fill="#1D6A85"></circle>
      <path d="M8 27l-3 3M14 28l1 3"></path>
    </svg>
  )
}
