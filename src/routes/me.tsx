import { Hono, type Context } from 'hono'
import type { AppEnv } from '../env'
import { currentUser, logout, requireUser, safeNext } from '../lib/auth'
import { formatPartialDate, todayJst } from '../lib/dates'
import { stripJpegMetadata } from '../lib/exif'
import { FormError, fullDate, optionalInt, text } from '../lib/form'
import { prefectureName } from '../lib/prefectures'
import * as q from '../lib/queries'
import { FacilityCard, joinLabels, photoUrl, SealCard, SpeciesIcon, sealCountLabel } from '../views/components'
import { Layout, mapsConfig } from '../views/layout'
import { photoKey } from './public'

export const meRoutes = new Hono<AppEnv>()

meRoutes.use('/me/*', requireUser)
meRoutes.use('/me', requireUser)
meRoutes.use('/favorites/*', requireUser)
meRoutes.use('/seals/:slug/comments', requireUser)
meRoutes.use('/seal-comments/*', requireUser)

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

// ---- マイページ ----

meRoutes.get('/me', async (c) => {
  const db = c.env.DB
  const user = currentUser(c)
  const today = todayJst()
  const [seals, facilities, visits, counts, met, species, cards, photos] = await Promise.all([
    q.favoriteSealsOf(db, user.id),
    q.favoriteFacilitiesOf(db, user.id),
    q.visitsOf(db, user.id, 5),
    q.visitCountsOf(db, user.id),
    q.metSpeciesOf(db, user.id),
    q.listSpecies(db),
    q.facilityCards(db),
    q.photosOfUser(db, user.id),
  ])
  const totalVisits = [...counts.values()].reduce((a, b) => a + b, 0)
  const visitedCount = counts.size
  const located = cards.filter((f) => f.lat !== null && f.lng !== null)
  const visitMap = JSON.stringify(Object.fromEntries(located.map((f) => [f.slug, counts.get(f.id) ?? 0])))
  const birthdays = seals
    .filter((s) => !s.death_date && s.birth_date && s.birth_date.length === 10)
    .map((s) => ({ seal: s, next: nextBirthday(s.birth_date!, today) }))
    .sort((a, b) => (a.next < b.next ? -1 : 1))

  return c.html(
    <Layout title="マイページ" user={user} nav="me" maps={mapsConfig(c.env)} scripts={['/js/map.js']}>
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

      <section class="stack" aria-labelledby="oshi-h">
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
        </section>

        <section class="card side" aria-labelledby="cal-h">
          <h2 id="cal-h">推しの誕生日</h2>
          {birthdays.length === 0 ? (
            <p class="muted small" style="margin:0">生年月日が分かっている推しの子がいません。</p>
          ) : (
            <ul class="list">
              {birthdays.map(({ seal, next }) => (
                <li class="head-row">
                  <a href={`/seals/${seal.slug}`}><strong>{seal.name}</strong></a>
                  <span class="small muted">{next === today ? '今日がお誕生日！' : formatPartialDate(next)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section class="card" aria-labelledby="log-h">
        <div class="head-row">
          <h2 id="log-h">訪問記録</h2>
          <a class="btn warm" href="/me/visits/new">訪問を記録</a>
        </div>
        <VisitList visits={visits} />
        <a href="/me/visits">すべての訪問記録を見る →</a>
      </section>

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
                <form method="post" action={`/me/photos/${p.id}/delete`} class="inline">
                  <button class="btn plain small" type="submit">削除</button>
                </form>
              </figure>
            ))}
          </div>
        )}
      </section>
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
          <p style="margin:0">退会すると、推し・訪問記録・写真・感想・コメントがすべて削除され、元に戻せません。</p>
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
  return c.html(
    <Layout title="訪問を記録" user={currentUser(c)} nav="me">
      <h1>訪問を記録</h1>
      <VisitForm action="/me/visits" facilities={facilities} selectedSlug={selected} visitedOn={todayJst()} />
    </Layout>,
  )
})

meRoutes.get('/me/visits/:id{[0-9]+}/edit', async (c) => {
  const user = currentUser(c)
  const v = await c.env.DB.prepare('SELECT * FROM visits WHERE id = ? AND user_id = ?').bind(Number(c.req.param('id')), user.id).first<q.Visit>()
  if (!v) return c.notFound()
  const facilities = await q.listFacilities(c.env.DB)
  return c.html(
    <Layout title="訪問記録を編集" user={user} nav="me">
      <h1>訪問記録を編集</h1>
      <VisitForm action={`/me/visits/${v.id}`} facilities={facilities} selectedId={v.facility_id} visitedOn={v.visited_on} memo={v.memo} comment={v.public_comment} />
      <form method="post" action={`/me/visits/${v.id}/delete`} class="card form">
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
}) {
  return (
    <form method="post" action={props.action} class="card form">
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
      <div><button class="btn" type="submit">保存</button></div>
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
  }
}

meRoutes.post('/me/visits', async (c) => {
  try {
    const v = await readVisitForm(c)
    await c.env.DB.prepare('INSERT INTO visits (user_id, facility_id, visited_on, memo, public_comment) VALUES (?, ?, ?, ?, ?)')
      .bind(currentUser(c).id, v.facilityId, v.visitedOn, v.memo, v.comment)
      .run()
  } catch (e) {
    if (e instanceof FormError) return c.text(e.message, 400)
    throw e
  }
  return c.redirect('/me/visits')
})

meRoutes.post('/me/visits/:id{[0-9]+}', async (c) => {
  try {
    const v = await readVisitForm(c)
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
  return c.redirect('/me/visits')
})

meRoutes.post('/me/visits/:id{[0-9]+}/delete', async (c) => {
  const user = currentUser(c)
  const id = Number(c.req.param('id'))
  const { results } = await c.env.DB.prepare('SELECT id FROM photos WHERE visit_id = ? AND user_id = ?').bind(id, user.id).all<{ id: string }>()
  const res = await c.env.DB.prepare('DELETE FROM visits WHERE id = ? AND user_id = ?').bind(id, user.id).run()
  if (res.meta.changes === 0) return c.notFound()
  if (results.length) await c.env.PHOTOS.delete(results.flatMap((p) => [photoKey(p.id, 'full'), photoKey(p.id, 'thumb')]))
  return c.redirect('/me/visits')
})

// ---- 写真 ----

meRoutes.get('/me/photos/new', async (c) => {
  const db = c.env.DB
  const user = currentUser(c)
  const [visits, facilities] = await Promise.all([q.visitsOf(db, user.id, 50), q.listFacilities(db)])
  const facilitySlug = c.req.query('facility')
  const visitId = Number(c.req.query('visit')) || null
  const sealSlug = c.req.query('seal')
  const preset = sealSlug ? await db.prepare('SELECT id FROM seals WHERE slug = ?').bind(sealSlug).first<number>('id') : null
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
  const { results } = await c.env.DB.prepare(
    `SELECT s.id, s.name FROM residences r JOIN seals s ON s.id = r.seal_id
      WHERE r.facility_id = ?1
        AND (r.start_date IS NULL OR substr(?2, 1, length(r.start_date)) >= r.start_date)
        AND (r.end_date IS NULL OR substr(?2, 1, length(r.end_date)) <= r.end_date)
        AND (s.death_date IS NULL OR substr(?2, 1, length(s.death_date)) <= s.death_date)
      ORDER BY s.name_kana`,
  )
    .bind(facilityId, on)
    .all<{ id: number; name: string }>()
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

meRoutes.post('/me/photos/:id/delete', async (c) => {
  const id = c.req.param('id')
  const res = await c.env.DB.prepare('DELETE FROM photos WHERE id = ? AND user_id = ?').bind(id, currentUser(c).id).run()
  if (res.meta.changes === 0) return c.notFound()
  await c.env.PHOTOS.delete([photoKey(id, 'full'), photoKey(id, 'thumb')])
  return c.redirect('/me')
})

// ---- 個体へのコメント ----

meRoutes.post('/seals/:slug/comments', async (c) => {
  const db = c.env.DB
  const user = currentUser(c)
  const seal = await db.prepare('SELECT id, slug FROM seals WHERE slug = ?').bind(c.req.param('slug')).first<{ id: number; slug: string }>()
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
  return c.redirect(`/seals/${seal.slug}#cm-h`)
})

meRoutes.post('/seal-comments/:id{[0-9]+}/delete', async (c) => {
  const res = await c.env.DB.prepare('DELETE FROM seal_comments WHERE id = ? AND user_id = ?').bind(Number(c.req.param('id')), currentUser(c).id).run()
  if (res.meta.changes === 0) return c.notFound()
  return back(c, '/')
})

