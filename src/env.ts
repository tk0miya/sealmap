export type Bindings = {
  DB: D1Database
  PHOTOS: R2Bucket
  ASSETS: Fetcher
  GOOGLE_CLIENT_ID: string
  GOOGLE_CLIENT_SECRET: string
  /** Google Maps JavaScript API のキー。ブラウザに渡すため、HTTP リファラーで利用元を制限して発行する */
  GOOGLE_MAPS_API_KEY?: string
  /** 高度なマーカーに必要なマップ ID。未設定ならデモ用の ID を使う */
  GOOGLE_MAPS_MAP_ID?: string
  /** '1' のとき、写真の投稿で Google フォトから選べるようにする（Google Cloud で Picker API の設定が要る） */
  GOOGLE_PHOTOS_PICKER?: string
  /** カンマ区切り。ログイン時にこのメールアドレスのユーザーを管理者にする */
  ADMIN_EMAILS?: string
}

export type CurrentUser = {
  id: number
  /** 公開する URL に使う、推測できない ID */
  publicId: string
  displayName: string | null
  role: 'user' | 'admin'
}

export type AppEnv = {
  Bindings: Bindings
  Variables: { user: CurrentUser | null }
}
