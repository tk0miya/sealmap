import { Hono, type Context } from 'hono'
import type { AppEnv } from '../env'
import { currentUser, logout, randomToken, requireUser, safeNext } from '../lib/auth'
import { formatPartialDate, todayJst } from '../lib/dates'
import { stripJpegMetadata } from '../lib/exif'
import { FormError, fullDate, oneOf, optionalInt, partialDate, text } from '../lib/form'
import { PROPOSAL_BIRTH_ORIGINS, SEX } from '../lib/labels'
import { prefectureName } from '../lib/prefectures'
import * as q from '../lib/queries'
import { Breadcrumb, FacilityCard, joinLabels, photoUrl, SealCard, SpeciesIcon, sealCountLabel } from '../views/components'
import { Layout, mapsConfig } from '../views/layout'
import { photoKey } from './public'

export const meRoutes = new Hono<AppEnv>()

meRoutes.use('/me/*', requireUser)
meRoutes.use('/me', requireUser)
meRoutes.use('/favorites/*', requireUser)
meRoutes.use('/seals/:id/comments', requireUser)
meRoutes.use('/seal-comments/*', requireUser)
meRoutes.use('/facilities/:slug/proposals', requireUser)
meRoutes.use('/facilities/:slug/proposals/*', requireUser)

const MAX_PHOTOS = 10
const MAX_FULL_BYTES = 4 * 1024 * 1024
const MAX_THUMB_BYTES = 600 * 1024

/** 同じサイト内の直前のページへ戻す */
function back(c: Context<AppEnv>, fallback: string): Response {
  const ref = c.req.header('referer')
  if (ref) {
    const u = new URL(ref)
    if (u.origin === new URL(c.req.url).origin) return c.redirect(u.pathname + u.search)
  }
  return c.redirect(fallback)
}

/**
 * フォームを開く前にいたページ。保存したらそこへ戻す。
 * ログインやプロフィール設定、フォーム自身から来たときは、元のページが分からないので fallback にする
 */
function cameFrom(c: Context<AppEnv>, fallback: string): string {
  const ref = c.req.header('referer')
  if (!ref) return fallback
  let u: URL
  try {
    u = new URL(ref)
  } catch {
    return fallback
  }
  if (u.origin !== new URL(c.req.url).origin) return fallback
  if (/^\/(auth\/|me\/profile|me\/visits\/)/.test(u.pathname)) return fallback
  return u.pathname + u.search
}

const VISITS_CRUMBS = [
  { label: 'トップ', href: '/' },
  { label: 'マイページ', href: '/me' },
  { label: '訪問記録', href: '/me/visits' },
]

// ---- マイページ ----

meRoutes.get('/me', async (c) => {
  const db = c.env.DB
  const user = currentUser(c)
  const today = todayJst()
  const [seals, facilities, visits, counts, met, species, cards, photos, proposals, shareToken] = await Promise.all([
    q.favoriteSealsOf(db, user.id),
    q.favoriteFacilitiesOf(db, user.id),
    q.visitsOf(db, user.id, 5),
    q.visitCountsOf(db, user.id),
    q.metSpeciesOf(db, user.id),
    q.listSpecies(db),
    q.facilityCards(db),
    q.photosOfUser(db, user.id),
    q.proposalsOf(db, user.id),
    db.prepare('SELECT visits_share_token FROM users WHERE id = ?').bind(user.id).first<string | null>('visits_share_token'),
  ])
  const shareUrl = shareToken ? new URL(`/api/visited/${shareToken}.json`, c.req.url).toString() : null
  const sharePrompt = shareUrl ? aiPrompt(shareUrl, new URL('/api/facilities.json', c.req.url).toString()) : null
  const totalVisits = [...counts.values()].reduce((a, b) => a + b, 0)
  const visitedCount = counts.size
  const located = cards.filter((f) => f.lat !== null && f.lng !== null)
  const visitMap = JSON.stringify(Object.fromEntries(located.map((f) => [f.slug, counts.get(f.id) ?? 0])))
  const birthdays = seals
    .filter((s) => !s.death_date && s.birth_date && s.birth_date.length === 10)
    .map((s) => ({ seal: s, next: nextBirthday(s.birth_date!, today) }))
    .sort((a, b) => (a.next < b.next ? -1 : 1))

  return c.html(
    <Layout title="マイページ" user={user} nav="me" maps={mapsConfig(c.env)} scripts={['/js/map.js', '/js/share.js']}>
      <section class="card">
        <div class="head-row">
          <h1>{user.displayName} さんのページ</h1>
          <div class="tags">
            <a class="btn plain small" href="/me/profile">プロフィール設定</a>
            {user.role === 'admin' && <a class="btn plain small" href="/admin">管理画面</a>}
            <form method="post" action="/auth/logout" class="inline"><button class="btn plain small" type="submit">ログアウト</button></form>
          </div>
        </div>
        <div class="tags">
          <span class="tag">推し {seals.length}頭・{facilities.length}施設</span>
          <span class="tag">訪問 {totalVisits}回</span>
          <span class="tag">写真 {photos.length}枚</span>
        </div>
      </section>

      <div class="row">
        <section class="stack main" aria-labelledby="oshi-h">
          <h2 id="oshi-h">推しの子たち</h2>
          {seals.length === 0 ? (
            <p class="empty">個体ページの「推しに登録」から登録できます。</p>
          ) : (
            <div class="grid" style="--min:160px">
              {seals.map((s) => (
                <SealCard seal={s} today={today} />
              ))}
            </div>
          )}
        </section>

        {seals.length > 0 && (
          <section class="card side" aria-labelledby="cal-h">
            <h2 id="cal-h">推しの誕生日</h2>
            {birthdays.length === 0 ? (
              <p class="muted small" style="margin:0">生年月日が分かっている推しの子がいません。</p>
            ) : (
              <ul class="list">
                {birthdays.map(({ seal, next }) => (
                  <li class="head-row">
                    <a href={`/seals/${seal.id}`}><strong>{seal.name}</strong></a>
                    <span class="small muted">{next === today ? '今日がお誕生日！' : formatPartialDate(next)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>

      <section class="stack" aria-labelledby="ofac-h">
        <h2 id="ofac-h">推しの施設</h2>
        {facilities.length === 0 ? (
          <p class="empty">施設ページの「推し施設に登録」から登録できます。</p>
        ) : (
          <div class="grid" style="--min:260px">
            {facilities.map((f) => (
              <FacilityCard facility={f} extra={joinLabels(`${counts.get(f.id) ?? 0}回訪問`, sealCountLabel(f.count))} />
            ))}
          </div>
        )}
      </section>

      <div class="row stretch">
        <section class="card main" aria-labelledby="visit-h">
          <div class="head-row">
            <h2 id="visit-h">全国制覇マップ</h2>
            <span class="muted"><strong style="font-size:22px;color:var(--warm-ink)">{visitedCount}</strong> / {cards.filter((f) => f.status !== 'closed').length} 施設 ・ のべ {totalVisits} 回</span>
          </div>
          <div class="map" data-map="visits" data-visits={visitMap}></div>
          <form method="post" action="/me/visits-sharing" class="share" data-share>
            <div class="share-row">
              <label class="switch">
                <input type="checkbox" role="switch" name="share" value="on" checked={!!sharePrompt} aria-describedby="share-hint" />
                <span>訪問済みの施設を公開</span>
              </label>
              <noscript><button class="btn plain small" type="submit">保存</button></noscript>
              {sharePrompt && (
                <button class="btn secondary small" type="button" data-copy hidden>AI 用のプロンプトをコピー</button>
              )}
            </div>
            <p id="share-hint" class="small muted">
              施設と訪問回数を JSON で公開し、AI（Muse など）に読ませられます。URL を知っている人なら誰でも見られます。訪問日とメモは公開しません。
            </p>
            {sharePrompt && (
              <details>
                <summary class="small">プロンプトの内容</summary>
                <pre class="prompt" data-prompt>{sharePrompt}</pre>
                <p class="small muted">AI に一度渡しておけば、あとは訪問先の相談などに使えます。記録の追加や公開の取りやめは、AI 側に届くまで最大10分かかります。公開をやめると中の URL は使えなくなり、もう一度公開すると別の URL になります。</p>
              </details>
            )}
          </form>
        </section>

        <section class="card side" aria-labelledby="log-h">
          <div class="head-row">
            <h2 id="log-h">訪問記録</h2>
            <a class="btn warm small" href="/me/visits/new">訪問を記録</a>
          </div>
          {visits.length === 0 ? (
            <p class="muted small">まだ訪問記録がありません。</p>
          ) : (
            <ul class="list">
              {visits.map((v) => (
                <li class="head-row">
                  <a href={`/facilities/${v.facility_slug}`}><strong>{v.facility_name}</strong></a>
                  <span class="small muted">{v.visited_on}・{v.nth}回目</span>
                </li>
              ))}
            </ul>
          )}
          <a href="/me/visits">すべての訪問記録を見る →</a>
        </section>
      </div>

      <section class="card" aria-labelledby="zukan-h">
        <div class="head-row">
          <h2 id="zukan-h">アザラシ図鑑</h2>
          <span class="small muted">種 {met.size} / {species.length}（訪問した日にその施設にいた子から集計）</span>
        </div>
        <div class="grid" style="--min:150px">
          {species.map((s) => {
            const n = met.get(s.id)
            return (
              <a href={`/species/${s.slug}`} class={n ? 'facility-card species-tile met' : 'facility-card species-tile unmet'}>
                <SpeciesIcon slug={s.slug} size={64} />
                <span class="name" style="font-size:15px">{s.name_ja}</span>
                <span class="small">{n ? `${n} 施設で` : 'まだ会えていません'}</span>
              </a>
            )
          })}
        </div>
      </section>

      <section class="card" aria-labelledby="photo-h">
        <div class="head-row">
          <h2 id="photo-h">投稿した写真</h2>
          <a class="btn" href="/me/photos/new">写真を投稿</a>
        </div>
        {photos.length === 0 ? (
          <p class="muted small">まだ写真を投稿していません。</p>
        ) : (
          <div class="photo-grid">
            {photos.map((p) => (
              <figure>
                <img src={photoUrl(p.id, 'thumb')} alt={`${p.facility_name}で撮影された写真`} loading="lazy" />
                <figcaption>
                  {p.facility_name} ・ {p.status === 'published' ? '公開中' : `非表示${p.hidden_reason ? `（${p.hidden_reason}）` : ''}`}
                </figcaption>
                <div class="tags">
                  <a class="btn plain small" href={`/me/photos/${p.id}/edit`}>写っている子を編集</a>
                  <form method="post" action={`/me/photos/${p.id}/delete`} class="inline">
                    <button class="btn plain small" type="submit">削除</button>
                  </form>
                </div>
              </figure>
            ))}
          </div>
        )}
      </section>

      {proposals.length > 0 && (
        <section class="card" aria-labelledby="proposal-h">
          <h2 id="proposal-h">個体の登録提案</h2>
          <ProposalList proposals={proposals.slice(0, 5)} />
          {proposals.length > 5 && <a href="/me/proposals">すべての提案を見る →</a>}
        </section>
      )}
    </Layout>,
  )
})

function nextBirthday(birth: string, today: string): string {
  const md = birth.slice(5)
  const thisYear = `${today.slice(0, 4)}-${md}`
  return thisYear >= today ? thisYear : `${Number(today.slice(0, 4)) + 1}-${md}`
}

function VisitList({ visits }: { visits: q.Visit[] }) {
  if (visits.length === 0) return <p class="muted small">まだ訪問記録がありません。</p>
  return (
    <ul class="list">
      {visits.map((v) => (
        <li class="row" style="gap:8px 18px">
          <div style="flex:0 0 120px">
            <strong>{v.visited_on}</strong>
            <div class="small muted">{v.nth}回目</div>
          </div>
          <div class="stack" style="flex:1 1 300px;gap:6px">
            <a href={`/facilities/${v.facility_slug}`}><strong>{v.facility_name}</strong></a>
            {v.public_comment && (
              <div><span class="tag ok">公開</span> {v.public_comment}{v.comment_status === 'hidden' && <span class="tag gray">非表示</span>}</div>
            )}
            {v.memo && <div class="small" style="color:var(--ink-2)"><span class="tag gray">メモ</span> {v.memo}</div>}
          </div>
          <div class="tags" style="flex:0 0 auto">
            <a class="btn plain small" href={`/me/visits/${v.id}/edit`}>編集</a>
            <a class="btn secondary small" href={`/me/photos/new?visit=${v.id}`}>写真を追加</a>
          </div>
        </li>
      ))}
    </ul>
  )
}

/** 訪問済みの施設を AI に読ませるときのプロンプトの例 */
function aiPrompt(visitedUrl: string, facilitiesUrl: string): string {
  return [
    'sealmap（国内でアザラシを公開している水族館・動物園のデータベース）に、私の訪問記録があります。',
    '',
    `- 私が訪問した施設と、施設ごとの訪問回数（住所・sealmap のページ・公式サイトのリンクつき）：${visitedUrl}`,
    `- 全国の施設の一覧（住所・リンク・飼育している種・登録されている頭数・赤ちゃんの有無・閉館しているか）：${facilitiesUrl}`,
    '',
    'このあとの質問や依頼で、必要に応じて参照してください。',
  ].join('\n')
}

// ---- プロフィール・退会 ----

meRoutes.get('/me/profile', (c) => {
  const user = currentUser(c)
  const next = c.req.query('next')
  return c.html(
    <Layout title="プロフィール設定" user={user} nav="me">
      <h1>プロフィール設定</h1>
      {!user.displayName && <p class="notice">はじめに、サイトで表示する名前を決めてください。Google アカウントの名前は表示しません。</p>}
      <form method="post" action="/me/profile" class="card form">
        <label class="field">表示名
          <input type="text" name="display_name" value={user.displayName ?? ''} required maxlength={30} />
          <span class="hint">写真・感想・コメントに表示されます（30文字以内）</span>
        </label>
        {next && <input type="hidden" name="next" value={next} />}
        <div><button class="btn" type="submit">保存</button></div>
      </form>
      {user.displayName && (
        <form method="post" action="/me/delete" class="card form">
          <h2>退会</h2>
          <p style="margin:0">退会すると、推し・訪問記録・写真・感想・コメント・登録提案がすべて削除され、元に戻せません。掲載された個体の情報は残ります。</p>
          <label class="check"><input type="checkbox" name="confirm" value="yes" required /> すべて削除されることを理解しました</label>
          <div><button class="btn danger" type="submit">退会する</button></div>
        </form>
      )}
    </Layout>,
  )
})

meRoutes.post('/me/profile', async (c) => {
  const form = await c.req.parseBody()
  const user = currentUser(c)
  try {
    const name = text(form, 'display_name', { required: true, max: 30, label: '表示名' })
    await c.env.DB.prepare('UPDATE users SET display_name = ? WHERE id = ?').bind(name, user.id).run()
  } catch (e) {
    if (e instanceof FormError) return c.text(e.message, 400)
    throw e
  }
  return c.redirect(safeNext(typeof form.next === 'string' ? form.next : undefined))
})

meRoutes.post('/me/visits-sharing', async (c) => {
  const form = await c.req.parseBody()
  const user = currentUser(c)
  const db = c.env.DB
  // スイッチを切ると share が送られない
  if (form.share === 'on') {
    // すでに公開していれば URL は変えない
    await db.prepare('UPDATE users SET visits_share_token = ? WHERE id = ? AND visits_share_token IS NULL').bind(randomToken(16), user.id).run()
  } else {
    await db.prepare('UPDATE users SET visits_share_token = NULL WHERE id = ?').bind(user.id).run()
  }
  return c.redirect('/me')
})

meRoutes.post('/me/delete', async (c) => {
  const form = await c.req.parseBody()
  if (form.confirm !== 'yes') return c.text('確認にチェックしてください', 400)
  const user = currentUser(c)
  const { results } = await c.env.DB.prepare('SELECT id FROM photos WHERE user_id = ?').bind(user.id).all<{ id: string }>()
  if (results.length) await c.env.PHOTOS.delete(results.flatMap((p) => [photoKey(p.id, 'full'), photoKey(p.id, 'thumb')]))
  await logout(c)
  await c.env.DB.prepare('DELETE FROM users WHERE id = ?').bind(user.id).run()
  return c.redirect('/')
})

// ---- 推し ----

meRoutes.post('/favorites/seals/:id{[0-9]+}', async (c) => {
  await toggle(c.env.DB, 'seal_favorites', 'seal_id', currentUser(c).id, Number(c.req.param('id')))
  return back(c, '/me')
})

meRoutes.post('/favorites/facilities/:id{[0-9]+}', async (c) => {
  await toggle(c.env.DB, 'facility_favorites', 'facility_id', currentUser(c).id, Number(c.req.param('id')))
  return back(c, '/me')
})

async function toggle(db: D1Database, table: 'seal_favorites' | 'facility_favorites', col: 'seal_id' | 'facility_id', userId: number, id: number) {
  const del = await db.prepare(`DELETE FROM ${table} WHERE user_id = ? AND ${col} = ?`).bind(userId, id).run()
  if (del.meta.changes === 0) await db.prepare(`INSERT INTO ${table} (user_id, ${col}) VALUES (?, ?)`).bind(userId, id).run()
}

// ---- 訪問記録 ----

meRoutes.get('/me/visits', async (c) => {
  const user = currentUser(c)
  const visits = await q.visitsOf(c.env.DB, user.id)
  return c.html(
    <Layout title="訪問記録" user={user} nav="me">
      <Breadcrumb items={[...VISITS_CRUMBS.slice(0, 2), { label: '訪問記録' }]} />
      <div class="head-row">
        <h1>訪問記録 <span class="small muted">のべ {visits.length} 回</span></h1>
        <a class="btn warm" href="/me/visits/new">訪問を記録</a>
      </div>
      <section class="card"><VisitList visits={visits} /></section>
    </Layout>,
  )
})

meRoutes.get('/me/visits/new', async (c) => {
  const facilities = await q.listFacilities(c.env.DB)
  const selected = c.req.query('facility')
  const facility = selected ? facilities.find((f) => f.slug === selected) : undefined
  const next = cameFrom(c, facility ? `/facilities/${facility.slug}` : '/me/visits')
  return c.html(
    <Layout title="訪問を記録" user={currentUser(c)} nav="me">
      <Breadcrumb items={[...VISITS_CRUMBS, { label: '訪問を記録' }]} />
      <h1>訪問を記録</h1>
      <VisitForm action="/me/visits" facilities={facilities} selectedSlug={selected} visitedOn={todayJst()} next={next} />
    </Layout>,
  )
})

meRoutes.get('/me/visits/:id{[0-9]+}/edit', async (c) => {
  const user = currentUser(c)
  const v = await c.env.DB.prepare('SELECT * FROM visits WHERE id = ? AND user_id = ?').bind(Number(c.req.param('id')), user.id).first<q.Visit>()
  if (!v) return c.notFound()
  const facilities = await q.listFacilities(c.env.DB)
  const next = cameFrom(c, '/me/visits')
  return c.html(
    <Layout title="訪問記録を編集" user={user} nav="me">
      <Breadcrumb items={[...VISITS_CRUMBS, { label: '編集' }]} />
      <h1>訪問記録を編集</h1>
      <VisitForm action={`/me/visits/${v.id}`} facilities={facilities} selectedId={v.facility_id} visitedOn={v.visited_on} memo={v.memo} comment={v.public_comment} next={next} />
      <form method="post" action={`/me/visits/${v.id}/delete`} class="card form">
        <input type="hidden" name="next" value={next} />
        <p style="margin:0">この訪問記録を削除すると、この訪問で投稿した写真も削除されます。</p>
        <div><button class="btn danger" type="submit">削除する</button></div>
      </form>
    </Layout>,
  )
})

function VisitForm(props: {
  action: string
  facilities: q.Facility[]
  selectedSlug?: string
  selectedId?: number
  visitedOn: string
  memo?: string
  comment?: string
  /** 保存したあとに戻るページ */
  next: string
}) {
  return (
    <form method="post" action={props.action} class="card form">
      <input type="hidden" name="next" value={props.next} />
      <div class="form-grid">
        <label class="field">施設
          <select name="facility_id" required>
            <option value="">選んでください</option>
            {props.facilities.map((f) => (
              <option value={String(f.id)} selected={f.slug === props.selectedSlug || f.id === props.selectedId}>
                {f.name}（{prefectureName(f.prefecture_code)}）
              </option>
            ))}
          </select>
        </label>
        <label class="field">行った日
          <input type="date" name="visited_on" value={props.visitedOn} required max={todayJst()} />
        </label>
        <label class="field full">感想（任意・施設ページに公開）
          <textarea name="public_comment" rows={4} maxlength={2000} placeholder="例：新しい水中窓から泳ぐ姿がよく見えました。">{props.comment ?? ''}</textarea>
          <span class="hint">公開されるのは感想と訪問した年月だけです。日付とメモは公開されません。</span>
        </label>
        <label class="field full">メモ（自分だけに表示）
          <textarea name="memo" rows={2} maxlength={2000}>{props.memo ?? ''}</textarea>
        </label>
      </div>
      <div class="tags" style="align-items:center;gap:12px">
        <button class="btn" type="submit">保存</button>
        <a href={props.next}>キャンセル</a>
      </div>
    </form>
  )
}

async function readVisitForm(c: Context<AppEnv>) {
  const form = await c.req.parseBody()
  const facilityId = optionalInt(form, 'facility_id')
  if (!facilityId) throw new FormError('施設を選んでください')
  const exists = await c.env.DB.prepare('SELECT id FROM facilities WHERE id = ?').bind(facilityId).first('id')
  if (!exists) throw new FormError('施設が見つかりません')
  const visitedOn = fullDate(form, 'visited_on', '行った日')
  if (visitedOn > todayJst()) throw new FormError('行った日に未来の日付は指定できません')
  return {
    facilityId,
    visitedOn,
    memo: text(form, 'memo', { max: 2000, label: 'メモ' }),
    comment: text(form, 'public_comment', { max: 2000, label: '感想' }),
    next: safeNext(text(form, 'next'), '/me/visits'),
  }
}

meRoutes.post('/me/visits', async (c) => {
  let next: string
  try {
    const v = await readVisitForm(c)
    next = v.next
    await c.env.DB.prepare('INSERT INTO visits (user_id, facility_id, visited_on, memo, public_comment) VALUES (?, ?, ?, ?, ?)')
      .bind(currentUser(c).id, v.facilityId, v.visitedOn, v.memo, v.comment)
      .run()
  } catch (e) {
    if (e instanceof FormError) return c.text(e.message, 400)
    throw e
  }
  return c.redirect(next)
})

meRoutes.post('/me/visits/:id{[0-9]+}', async (c) => {
  let next: string
  try {
    const v = await readVisitForm(c)
    next = v.next
    const res = await c.env.DB.prepare(
      `UPDATE visits SET facility_id = ?, visited_on = ?, memo = ?, public_comment = ?, updated_at = datetime('now') WHERE id = ? AND user_id = ?`,
    )
      .bind(v.facilityId, v.visitedOn, v.memo, v.comment, Number(c.req.param('id')), currentUser(c).id)
      .run()
    if (res.meta.changes === 0) return c.notFound()
  } catch (e) {
    if (e instanceof FormError) return c.text(e.message, 400)
    throw e
  }
  return c.redirect(next)
})

meRoutes.post('/me/visits/:id{[0-9]+}/delete', async (c) => {
  const user = currentUser(c)
  const form = await c.req.parseBody()
  const id = Number(c.req.param('id'))
  const { results } = await c.env.DB.prepare('SELECT id FROM photos WHERE visit_id = ? AND user_id = ?').bind(id, user.id).all<{ id: string }>()
  const res = await c.env.DB.prepare('DELETE FROM visits WHERE id = ? AND user_id = ?').bind(id, user.id).run()
  if (res.meta.changes === 0) return c.notFound()
  if (results.length) await c.env.PHOTOS.delete(results.flatMap((p) => [photoKey(p.id, 'full'), photoKey(p.id, 'thumb')]))
  return c.redirect(safeNext(typeof form.next === 'string' ? form.next : undefined, '/me/visits'))
})

// ---- 写真 ----

meRoutes.get('/me/photos/new', async (c) => {
  const db = c.env.DB
  const user = currentUser(c)
  const [visits, facilities] = await Promise.all([q.visitsOf(db, user.id, 50), q.listFacilities(db)])
  const facilitySlug = c.req.query('facility')
  const visitId = Number(c.req.query('visit')) || null
  const sealId = Number(c.req.query('seal')) || null
  const preset = sealId ? await db.prepare('SELECT id FROM seals WHERE id = ?').bind(sealId).first<number>('id') : null
  const facility = facilitySlug ? facilities.find((f) => f.slug === facilitySlug) : undefined
  const candidates = facility ? visits.filter((v) => v.facility_id === facility.id) : visits
  return c.html(
    <Layout title="写真を投稿" user={user} nav="me" scripts={['/js/upload.js']}>
      <h1>写真を投稿</h1>
      <form class="form" data-upload data-preset-seal={preset ? String(preset) : ''} data-today={todayJst()}>
        <section class="card">
          <h2>1. 写真を選ぶ</h2>
          <label class="field">写真（JPEG・PNG、最大 {MAX_PHOTOS} 枚）
            <input type="file" accept="image/*" multiple data-files />
            <span class="hint">送信前に、ブラウザで縮小と位置情報などの撮影データの削除を行います。</span>
          </label>
          <div class="grid" style="--min:200px" data-previews></div>
          <span class="small muted">写っている子が分からなくても投稿できます。その場合は施設のページに掲載されます。</span>
        </section>
        <section class="card">
          <h2>2. どの訪問の写真？</h2>
          <p class="small muted" style="margin:0" data-suggest-note></p>
          <div class="stack">
            {candidates.map((v) => (
              <label class="check">
                <input type="radio" name="visit_id" value={String(v.id)} data-date={v.visited_on} data-facility={String(v.facility_id)} checked={v.id === visitId} />
                {v.visited_on} {v.facility_name}（{v.nth}回目）
              </label>
            ))}
            <label class="check">
              <input type="radio" name="visit_id" value="new" checked={candidates.length === 0} />
              新しい訪問として記録する
            </label>
          </div>
          <div class="form-grid" data-new-visit>
            <label class="field">施設
              <select name="new_facility_id">
                {facilities.map((f) => (
                  <option value={String(f.id)} selected={f.id === facility?.id}>{f.name}</option>
                ))}
              </select>
            </label>
            <label class="field">行った日
              <input type="date" name="new_visited_on" value={todayJst()} max={todayJst()} />
            </label>
          </div>
        </section>
        <section class="card">
          <h2>3. 確認して投稿</h2>
          <label class="check"><input type="checkbox" name="consent" value="yes" required /> 自分で撮影した写真で、施設の撮影ルールを守り、他の来館者の顔がはっきり写っていません。sealmap で公開されることに同意します</label>
          <p class="notice error" data-error hidden></p>
          <div><button class="btn" type="submit" data-submit>投稿する</button></div>
          <span class="small muted">公開されるのは、写真・施設名・訪問した年月・表示名です。投稿するとすぐに公開されます。</span>
        </section>
      </form>
    </Layout>,
  )
})

/** 訪問した日にその施設にいた個体（写っている子の候補） */
meRoutes.get('/me/api/seals-at', async (c) => {
  const facilityId = Number(c.req.query('facility'))
  const on = c.req.query('on') ?? todayJst()
  const results = await q.sealsAt(c.env.DB, facilityId, on)
  return c.json(results)
})

meRoutes.post('/me/photos', async (c) => {
  const db = c.env.DB
  const user = currentUser(c)
  const form = await c.req.parseBody({ all: true })
  try {
    if (text(form, 'consent') !== 'yes') throw new FormError('確認事項にチェックしてください')

    const photos = collectPhotos(form)
    if (photos.length === 0) throw new FormError('写真を選んでください')

    // 写真は必ず訪問に結びつける
    let visitId: number
    if (text(form, 'visit_id') === 'new') {
      const facilityId = optionalInt(form, 'new_facility_id')
      const visitedOn = fullDate(form, 'new_visited_on', '行った日')
      if (!facilityId || !(await db.prepare('SELECT id FROM facilities WHERE id = ?').bind(facilityId).first('id'))) throw new FormError('施設を選んでください')
      if (visitedOn > todayJst()) throw new FormError('行った日に未来の日付は指定できません')
      visitId = (await db
        .prepare('INSERT INTO visits (user_id, facility_id, visited_on) VALUES (?, ?, ?) RETURNING id')
        .bind(user.id, facilityId, visitedOn)
        .first<number>('id'))!
    } else {
      const id = optionalInt(form, 'visit_id')
      const visit = id ? await q.getVisit(db, id) : null
      if (!visit || visit.user_id !== user.id) throw new FormError('訪問を選んでください')
      visitId = visit.id
    }

    const created: string[] = []
    for (const p of photos) {
      const full = stripJpegMetadata(new Uint8Array(await p.full.arrayBuffer()))
      const thumb = stripJpegMetadata(new Uint8Array(await p.thumb.arrayBuffer()))
      const id = crypto.randomUUID()
      await c.env.PHOTOS.put(photoKey(id, 'full'), full, { httpMetadata: { contentType: 'image/jpeg' } })
      await c.env.PHOTOS.put(photoKey(id, 'thumb'), thumb, { httpMetadata: { contentType: 'image/jpeg' } })
      const stmts = [
        db.prepare('INSERT INTO photos (id, user_id, visit_id) VALUES (?, ?, ?)').bind(id, user.id, visitId),
      ]
      for (const sealId of p.seals) {
        stmts.push(db.prepare('INSERT OR IGNORE INTO photo_seals (photo_id, seal_id) SELECT ?, id FROM seals WHERE id = ?').bind(id, sealId))
      }
      await db.batch(stmts)
      created.push(id)
    }
    return c.json({ ok: true, ids: created, redirect: '/me' })
  } catch (e) {
    if (e instanceof FormError) return c.json({ ok: false, error: e.message }, 400)
    if (e instanceof Error && /jpeg/.test(e.message)) return c.json({ ok: false, error: '画像を読み込めませんでした' }, 400)
    throw e
  }
})

type IncomingPhoto = { full: File; thumb: File; seals: number[] }

function collectPhotos(form: Record<string, string | File | (string | File)[]>): IncomingPhoto[] {
  const out: IncomingPhoto[] = []
  for (let i = 0; i < MAX_PHOTOS + 1; i++) {
    const full = form[`image_${i}`]
    if (!(full instanceof File)) break
    if (i >= MAX_PHOTOS) throw new FormError(`写真は ${MAX_PHOTOS} 枚までです`)
    const thumb = form[`thumb_${i}`]
    if (!(thumb instanceof File)) throw new FormError('サムネイルがありません')
    if (full.size > MAX_FULL_BYTES || thumb.size > MAX_THUMB_BYTES) throw new FormError('写真のサイズが大きすぎます')
    const sealsRaw = form[`seals_${i}`]
    const seals = typeof sealsRaw === 'string' && sealsRaw ? sealsRaw.split(',').map(Number).filter(Number.isInteger).slice(0, 20) : []
    out.push({ full, thumb, seals })
  }
  return out
}

meRoutes.get('/me/photos/:id/edit', async (c) => {
  const db = c.env.DB
  const user = currentUser(c)
  const photo = await q.getPhoto(db, c.req.param('id'))
  if (!photo || photo.user_id !== user.id) return c.notFound()
  const [candidates, tagged] = await Promise.all([q.sealsAt(db, photo.facility_id, photo.visited_on), q.sealsInPhoto(db, photo.id)])
  // いまは候補に入らない子（あとで在籍履歴が直された場合など）が付いていても、外せるように選択肢に残す
  const options = [...candidates, ...tagged.filter((t) => !candidates.some((s) => s.id === t.id))]
  const taggedIds = new Set(tagged.map((t) => t.id))
  return c.html(
    <Layout title="写っている子を編集" user={user} nav="me">
      <Breadcrumb items={[{ label: 'トップ', href: '/' }, { label: 'マイページ', href: '/me' }, { label: '写っている子を編集' }]} />
      <h1>写っている子を編集</h1>
      <form method="post" action={`/me/photos/${photo.id}/seals`} class="card form">
        <img src={photoUrl(photo.id, 'thumb')} alt={`${photo.facility_name}で撮影された写真`} width={400} height={400} style="max-width:240px;height:auto;border-radius:8px" />
        <p class="small muted" style="margin:0">{photo.visited_on} {photo.facility_name}</p>
        {options.length === 0 ? (
          <p class="small muted" style="margin:0">この訪問の日にいた子の登録がありません。</p>
        ) : (
          <fieldset class="stack" style="border:0;padding:0;margin:0">
            <legend>写っている子</legend>
            {options.map((s) => (
              <label class="check">
                <input type="checkbox" name="seal_id" value={String(s.id)} checked={taggedIds.has(s.id)} />
                {s.name}
              </label>
            ))}
          </fieldset>
        )}
        <span class="small muted">写っている子が分からなければ、チェックを外したままで構いません。</span>
        <div class="tags" style="align-items:center;gap:12px">
          <button class="btn" type="submit">保存</button>
          <a href="/me">キャンセル</a>
        </div>
      </form>
    </Layout>,
  )
})

/** 写っている子を、送られてきた個体でまるごと置き換える */
meRoutes.post('/me/photos/:id/seals', async (c) => {
  const db = c.env.DB
  const user = currentUser(c)
  const photo = await q.getPhoto(db, c.req.param('id'))
  if (!photo || photo.user_id !== user.id) return c.notFound()
  const form = await c.req.parseBody({ all: true })
  const raw = form.seal_id
  const ids = [...new Set((Array.isArray(raw) ? raw : raw === undefined ? [] : [raw]).map(Number).filter(Number.isInteger))].slice(0, 20)
  await db.batch([
    db.prepare('DELETE FROM photo_seals WHERE photo_id = ?').bind(photo.id),
    ...ids.map((sealId) => db.prepare('INSERT OR IGNORE INTO photo_seals (photo_id, seal_id) SELECT ?, id FROM seals WHERE id = ?').bind(photo.id, sealId)),
  ])
  return c.redirect('/me')
})

meRoutes.post('/me/photos/:id/delete', async (c) => {
  const id = c.req.param('id')
  const res = await c.env.DB.prepare('DELETE FROM photos WHERE id = ? AND user_id = ?').bind(id, currentUser(c).id).run()
  if (res.meta.changes === 0) return c.notFound()
  await c.env.PHOTOS.delete([photoKey(id, 'full'), photoKey(id, 'thumb')])
  return c.redirect('/me')
})

// ---- 個体へのコメント ----

meRoutes.post('/seals/:id{[0-9]+}/comments', async (c) => {
  const db = c.env.DB
  const user = currentUser(c)
  const seal = await db.prepare('SELECT id FROM seals WHERE id = ?').bind(Number(c.req.param('id'))).first<{ id: number }>()
  if (!seal) return c.notFound()
  const form = await c.req.parseBody()
  try {
    const body = text(form, 'body', { required: true, max: 1000, label: 'コメント' })
    const visitId = optionalInt(form, 'visit_id')
    if (visitId) {
      const v = await q.getVisit(db, visitId)
      if (!v || v.user_id !== user.id) throw new FormError('訪問が見つかりません')
    }
    await db.prepare('INSERT INTO seal_comments (user_id, seal_id, visit_id, body) VALUES (?, ?, ?, ?)').bind(user.id, seal.id, visitId, body).run()
  } catch (e) {
    if (e instanceof FormError) return c.text(e.message, 400)
    throw e
  }
  return c.redirect(`/seals/${seal.id}#cm-h`)
})

meRoutes.post('/seal-comments/:id{[0-9]+}/delete', async (c) => {
  const res = await c.env.DB.prepare('DELETE FROM seal_comments WHERE id = ? AND user_id = ?').bind(Number(c.req.param('id')), currentUser(c).id).run()
  if (res.meta.changes === 0) return c.notFound()
  return back(c, '/')
})


// ---- 個体の登録提案 ----
// 提案は施設ページから、施設ごとに行う。施設は URL で決まるので、ログインを挟んでも失われない

const PROPOSAL_STATUS: Record<q.SealProposal['status'], { label: string; cls: string }> = {
  pending: { label: '承認待ち', cls: 'tag' },
  approved: { label: '掲載されました', cls: 'tag ok' },
  rejected: { label: '見送り', cls: 'tag gray' },
}

type Form = Record<string, string | File | (string | File)[]>
const fv = (form: Form | undefined, key: string): string => (form && typeof form[key] === 'string' ? (form[key] as string) : '')

/** 提案を受け付ける施設。閉館した施設には提案できない */
async function proposableFacility(c: Context<AppEnv>): Promise<q.Facility | null> {
  const f = await q.getFacilityBySlug(c.env.DB, c.req.param('slug')!)
  return f && f.status !== 'closed' ? f : null
}

type Candidate = q.SealSummary & { close: boolean }

async function proposalFormPage(
  c: Context<AppEnv>,
  f: q.Facility,
  opts: { form?: Form; error?: string; candidates?: Candidate[]; status?: 200 | 400 } = {},
) {
  const db = c.env.DB
  const [species, kept, seals] = await Promise.all([q.listSpecies(db), q.facilitySpecies(db, f.id), q.listSeals(db, { includeDead: true })])
  const { form, candidates } = opts
  // 飼育している種が1つだけなら、はじめから選んでおく
  const selectedSpecies = fv(form, 'species_id') || (kept.length === 1 ? String(kept[0].species_id) : '')
  const birthOrigin: Record<(typeof PROPOSAL_BIRTH_ORIGINS)[number], string> = {
    captive_here: `${f.name}で生まれた`,
    captive: 'ほかの施設で生まれた',
    wild: '野生で生まれた（保護されたなど）',
    unknown: '分からない',
  }
  // 親は登録済みの個体から選ぶ。亡くなった子やほかの施設の子も親になりうるので、すべての個体を種ごとに並べる
  const parentSelect = (name: 'father_id' | 'mother_id', sex: string) => (
    <select name={name}>
      <option value="">分からない・掲載されていない</option>
      {species.map((sp) => {
        const list = seals.filter((x) => x.species_id === sp.id && (x.sex === sex || x.sex === 'unknown'))
        return list.length > 0 && (
          <optgroup label={sp.name_ja}>
            {list.map((x) => (
              <option value={String(x.id)} selected={fv(form, name) === String(x.id)}>{x.name}（{x.death_date ? '永眠' : (x.facility_name ?? '施設不明')}）</option>
            ))}
          </optgroup>
        )
      })}
    </select>
  )
  return c.html(
    <Layout title={`${f.name}の個体の登録を提案`} user={currentUser(c)} nav="me">
      <a href={`/facilities/${f.slug}`}>← {f.name}</a>
      <h1>{f.name}の個体の登録を提案</h1>
      <p class="muted" style="margin:0">
        この施設で暮らしているのに、まだ掲載されていない子を教えてください。管理者が出典を確認してから掲載します。提案した人の名前は公開されません。
      </p>
      {opts.error && <p class="notice error" role="alert">{opts.error}</p>}
      {candidates && (
        <section class="card" aria-labelledby="dup-h">
          <h2 id="dup-h">この中にいませんか？</h2>
          <p class="small muted" style="margin:0">{f.name}で暮らす子として、すでに掲載されている子です。</p>
          <ul class="list">
            {candidates.map((s) => (
              <li class="head-row">
                <a href={`/seals/${s.id}`} target="_blank" rel="noopener">{s.close ? <strong>{s.name}</strong> : s.name}</a>
                <span class="small muted">
                  {s.species_name}・{SEX[s.sex]}
                  {s.birth_date && `・${formatPartialDate(s.birth_date)}生まれ`}
                </span>
              </li>
            ))}
          </ul>
          <p class="small" style="margin:0">どの子とも違う場合は、このまま下の「提案する」を押してください。</p>
        </section>
      )}
      <form method="post" action={`/facilities/${f.slug}/proposals`} class="card form">
        {candidates && <input type="hidden" name="checked" value="1" />}
        <div class="form-grid">
          <label class="field">名前<input type="text" name="name" value={fv(form, 'name')} required maxlength={50} /></label>
          <label class="field">読み（ひらがな）<input type="text" name="name_kana" value={fv(form, 'name_kana')} maxlength={50} /></label>
          <label class="field">種
            <select name="species_id" required>
              <option value="">選んでください</option>
              {species.map((sp) => <option value={String(sp.id)} selected={selectedSpecies === String(sp.id)}>{sp.name_ja}</option>)}
            </select>
          </label>
          <label class="field">性別
            <select name="sex">{Object.entries(SEX).map(([k, l]) => <option value={k} selected={(fv(form, 'sex') || 'unknown') === k}>{l}</option>)}</select>
          </label>
          <label class="field">生年月日（任意）
            <input type="text" name="birth_date" value={fv(form, 'birth_date')} placeholder="YYYY / YYYY-MM / YYYY-MM-DD" />
            <span class="hint">分かるところまでで構いません（例：2019、2019-04）</span>
          </label>
          <label class="check"><input type="checkbox" name="birth_date_estimated" value="1" checked={fv(form, 'birth_date_estimated') === '1'} /> 生年月日は推定</label>
          <label class="field">生まれ
            <select name="birth_origin">
              {PROPOSAL_BIRTH_ORIGINS.map((k) => <option value={k} selected={(fv(form, 'birth_origin') || 'unknown') === k}>{birthOrigin[k]}</option>)}
            </select>
          </label>
          <label class="field">父（任意）{parentSelect('father_id', 'male')}</label>
          <label class="field">母（任意）{parentSelect('mother_id', 'female')}</label>
          <p class="small muted full" style="margin:0">親がまだ掲載されていないときは、管理者へのメモに書いてください</p>
          <label class="field full">紹介（任意）
            <textarea name="description" rows={3} maxlength={2000}>{fv(form, 'description')}</textarea>
            <span class="hint">見分け方、性格、エピソードなど。施設の文章をそのまま写さず、自分の言葉で書いてください</span>
          </label>
          <label class="field full">出典
            <textarea name="sources" rows={3} required maxlength={4000}>{fv(form, 'sources')}</textarea>
            <span class="hint">施設の公式サイトや公式 SNS など、この子が紹介されているページの URL を書いてください</span>
          </label>
          <label class="field full">管理者へのメモ（任意・公開しません）
            <textarea name="note" rows={2} maxlength={2000}>{fv(form, 'note')}</textarea>
          </label>
        </div>
        <div><button class="btn" type="submit">提案する</button></div>
      </form>
    </Layout>,
    opts.status ?? 200,
  )
}

async function readProposal(db: D1Database, form: Form) {
  const speciesId = optionalInt(form, 'species_id')
  if (!speciesId) throw new FormError('種を選んでください')
  const sp = await db.prepare('SELECT id FROM species WHERE id = ?').bind(speciesId).first('id')
  if (!sp) throw new FormError('種が見つかりません')
  const birth = partialDate(form, 'birth_date', '生年月日')
  if (birth && birth > todayJst()) throw new FormError('生年月日に未来の日付は指定できません')
  const fatherId = await parent(db, form, 'father_id', 'male', '父')
  const motherId = await parent(db, form, 'mother_id', 'female', '母')
  if (fatherId !== null && fatherId === motherId) throw new FormError('父と母に同じ個体は選べません')
  return {
    name: text(form, 'name', { required: true, max: 50, label: '名前' }),
    name_kana: text(form, 'name_kana', { max: 50, label: '読み' }),
    species_id: speciesId,
    sex: oneOf(form, 'sex', ['male', 'female', 'unknown'] as const, '性別'),
    birth_date: birth,
    birth_date_estimated: text(form, 'birth_date_estimated') === '1' ? 1 : 0,
    birth_origin: oneOf(form, 'birth_origin', PROPOSAL_BIRTH_ORIGINS, '生まれ'),
    father_id: fatherId,
    mother_id: motherId,
    description: text(form, 'description', { max: 2000, label: '紹介' }),
    sources: text(form, 'sources', { required: true, max: 4000, label: '出典' }),
    note: text(form, 'note', { max: 2000, label: '管理者へのメモ' }),
  }
}

/** 提案の親。登録済みの個体のうち、その性別か性別不明の子だけを選べる */
async function parent(db: D1Database, form: Form, key: 'father_id' | 'mother_id', sex: 'male' | 'female', label: string): Promise<number | null> {
  const id = optionalInt(form, key)
  if (!id) return null
  const found = await db.prepare(`SELECT id FROM seals WHERE id = ? AND sex IN (?, 'unknown')`).bind(id, sex).first('id')
  if (!found) throw new FormError(`${label}に選んだ個体が見つかりません`)
  return id
}

meRoutes.get('/facilities/:slug/proposals/new', async (c) => {
  const f = await proposableFacility(c)
  if (!f) return c.notFound()
  return proposalFormPage(c, f)
})

meRoutes.post('/facilities/:slug/proposals', async (c) => {
  const db = c.env.DB
  const f = await proposableFacility(c)
  if (!f) return c.notFound()
  const form = await c.req.parseBody()
  try {
    const p = await readProposal(db, form)
    // この施設にすでに掲載されている子がいれば、一度見てもらってから受け付ける。名前が近い子を先に並べる
    if (fv(form, 'checked') !== '1') {
      const residents = await q.currentSealsAt(db, f.id)
      if (residents.length > 0) {
        const candidates = residents
          .map((s) => ({ ...s, close: q.isNameClose(s, [p.name, p.name_kana]) }))
          .sort((a, b) => Number(b.close) - Number(a.close))
        return proposalFormPage(c, f, { form, candidates })
      }
    }
    await db
      .prepare(
        `INSERT INTO seal_proposals (user_id, name, name_kana, species_id, sex, birth_date, birth_date_estimated, facility_id,
                                     birth_origin, father_id, mother_id, description, sources, note)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        currentUser(c).id, p.name, p.name_kana, p.species_id, p.sex, p.birth_date, p.birth_date_estimated, f.id,
        p.birth_origin, p.father_id, p.mother_id, p.description, p.sources, p.note,
      )
      .run()
  } catch (e) {
    if (e instanceof FormError) return proposalFormPage(c, f, { form, error: e.message, status: 400 })
    throw e
  }
  return c.redirect('/me/proposals')
})

meRoutes.get('/me/proposals', async (c) => {
  const user = currentUser(c)
  const proposals = await q.proposalsOf(c.env.DB, user.id)
  return c.html(
    <Layout title="個体の登録提案" user={user} nav="me">
      <h1>個体の登録提案</h1>
      <p class="muted" style="margin:0">掲載されていない子の登録は、その子が暮らす施設のページから提案できます。</p>
      <section class="card">
        <ProposalList proposals={proposals} />
      </section>
    </Layout>,
  )
})

function ProposalList({ proposals }: { proposals: q.SealProposalView[] }) {
  if (proposals.length === 0) return <p class="muted small">まだ提案していません。</p>
  return (
    <ul class="list">
      {proposals.map((p) => (
        <li class="stack" style="gap:6px">
          <div class="head-row">
            <span>
              {p.status === 'approved' && p.seal_id ? <a href={`/seals/${p.seal_id}`}><strong>{p.name}</strong></a> : <strong>{p.name}</strong>}
              <span class="small muted">（{p.species_name}・{p.facility_name}）</span>
            </span>
            <span class={PROPOSAL_STATUS[p.status].cls}>{PROPOSAL_STATUS[p.status].label}</span>
          </div>
          <span class="small muted">{p.created_at.slice(0, 10)} に提案</span>
          {p.status === 'rejected' && p.review_note && <span class="small">理由：{p.review_note}</span>}
          {p.status === 'pending' && (
            <form method="post" action={`/me/proposals/${p.id}/withdraw`} class="inline">
              <button class="btn plain small" type="submit">取り下げる</button>
            </form>
          )}
        </li>
      ))}
    </ul>
  )
}

meRoutes.post('/me/proposals/:id{[0-9]+}/withdraw', async (c) => {
  const res = await c.env.DB.prepare(`DELETE FROM seal_proposals WHERE id = ? AND user_id = ? AND status = 'pending'`)
    .bind(Number(c.req.param('id')), currentUser(c).id)
    .run()
  if (res.meta.changes === 0) return c.notFound()
  return c.redirect('/me/proposals')
})
