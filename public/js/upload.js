// 写真の投稿。送信前にブラウザで縮小・サムネイル作成・撮影データの削除を行う。
;(() => {
  const form = document.querySelector('[data-upload]')
  if (!form) return
  const MAX_PHOTOS = 10
  const FULL_EDGE = 1600
  const THUMB_EDGE = 400
  const filesInput = form.querySelector('[data-files]')
  const previews = form.querySelector('[data-previews]')
  const errorBox = form.querySelector('[data-error]')
  const submit = form.querySelector('[data-submit]')
  const note = form.querySelector('[data-suggest-note]')
  const newVisit = form.querySelector('[data-new-visit]')
  const presetSeal = form.dataset.presetSeal
  /**
   * species は「どの子か分からない」を選んだ種。touched は本人が選び直したかどうか（はじめの選択を入れ直さないため）
   * @type {{full: Blob, thumb: Blob, takenOn: string | null, seals: Set<number>, species: Set<number>, touched: boolean, el: HTMLElement}[]}
   */
  let items = []
  /** 種ごとにまとめた、写っている子の候補 @type {{id: number, slug: string, name_ja: string, seals: {id: number, name: string}[]}[]} */
  let groups = []

  const showError = (msg) => {
    errorBox.textContent = msg
    errorBox.hidden = !msg
  }

  // ---- 撮影日の読み取り（撮影データを消す前に行う） ----
  const readExifDate = (buf) => {
    const v = new DataView(buf)
    if (v.byteLength < 4 || v.getUint16(0) !== 0xffd8) return null
    let i = 2
    while (i + 4 < v.byteLength) {
      const marker = v.getUint16(i)
      const len = v.getUint16(i + 2)
      if (marker === 0xffe1 && v.getUint32(i + 4) === 0x45786966) return readTiff(v, i + 10)
      if (marker === 0xffda) break
      i += 2 + len
    }
    return null
  }
  const readTiff = (v, start) => {
    const le = v.getUint16(start) === 0x4949
    const u16 = (o) => v.getUint16(start + o, le)
    const u32 = (o) => v.getUint32(start + o, le)
    const findTag = (ifd, tag) => {
      const n = u16(ifd)
      for (let k = 0; k < n; k++) {
        const e = ifd + 2 + k * 12
        if (u16(e) === tag) return e
      }
      return null
    }
    const ascii = (entry) => {
      const count = u32(entry + 4)
      const off = count > 4 ? u32(entry + 8) : entry + 8
      let s = ''
      for (let k = 0; k < count - 1; k++) s += String.fromCharCode(v.getUint8(start + off + k))
      return s
    }
    try {
      const ifd0 = u32(4)
      const exifPtr = findTag(ifd0, 0x8769)
      const original = exifPtr ? findTag(u32(exifPtr + 8), 0x9003) : null
      const entry = original ?? findTag(ifd0, 0x0132)
      if (!entry) return null
      const m = /^(\d{4}):(\d{2}):(\d{2})/.exec(ascii(entry))
      return m ? `${m[1]}-${m[2]}-${m[3]}` : null
    } catch {
      return null
    }
  }

  // ---- 縮小（描き直すことで撮影データも消える） ----
  const resize = async (bitmap, edge) => {
    const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height))
    const w = Math.round(bitmap.width * scale)
    const h = Math.round(bitmap.height * scale)
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    canvas.getContext('2d').drawImage(bitmap, 0, 0, w, h)
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85))
    return { blob, w, h }
  }

  /** takenOnHint を渡したときは、撮影データの代わりにそれを撮影日とする */
  const process = async (file, takenOnHint = null) => {
    const buf = await file.arrayBuffer()
    const takenOn = takenOnHint ?? readExifDate(buf)
    // 画像の向き（EXIF の Orientation）はブラウザが反映して読み込む
    const bitmap = await createImageBitmap(file)
    const full = await resize(bitmap, FULL_EDGE)
    const thumb = await resize(bitmap, THUMB_EDGE)
    bitmap.close?.()
    return { full: full.blob, thumb: thumb.blob, takenOn }
  }

  // ---- 訪問の選択と、写っている子の候補 ----
  const selectedVisit = () => {
    const radio = form.querySelector('input[name=visit_id]:checked')
    if (!radio) return null
    if (radio.value === 'new') {
      return { facility: form.querySelector('[name=new_facility_id]').value, on: form.querySelector('[name=new_visited_on]').value }
    }
    return { facility: radio.dataset.facility, on: radio.dataset.date }
  }

  const refreshCandidates = async () => {
    const radio = form.querySelector('input[name=visit_id]:checked')
    newVisit.hidden = !radio || radio.value !== 'new'
    const v = selectedVisit()
    if (!v || !v.facility || !v.on) return
    const res = await fetch(`/me/api/photo-tags?facility=${encodeURIComponent(v.facility)}&on=${encodeURIComponent(v.on)}`)
    groups = res.ok ? await res.json() : []
    for (const item of items) renderSealChips(item)
  }

  const chip = (label, pressed, onClick) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'chip'
    b.textContent = label
    b.setAttribute('aria-pressed', String(pressed))
    b.addEventListener('click', onClick)
    return b
  }

  /**
   * 写っている子を種ごとに並べ、各種の先頭に「どの子か分からない」を置く。
   * 同じ種の中では、個体と「どの子か分からない」はどちらか一方だけを選べる
   */
  const renderSealChips = (item) => {
    const box = item.el.querySelector('[data-seal-chips]')
    const sealIds = new Set(groups.flatMap((g) => g.seals.map((s) => s.id)))
    for (const id of [...item.seals]) if (!sealIds.has(id)) item.seals.delete(id)
    for (const id of [...item.species]) if (!groups.some((g) => g.id === id)) item.species.delete(id)
    // 飼育している種が1種だけなら、その種をはじめから選んでおく。本人が外せば、そのままにする
    if (!item.touched && groups.length === 1 && item.seals.size === 0) item.species.add(groups[0].id)
    if (groups.length === 0) {
      box.textContent = 'この施設の種と、訪問の日にいた子の登録がありません'
      return
    }
    const rerender = () => {
      item.touched = true
      renderSealChips(item)
    }
    box.replaceChildren(
      ...groups.map((g) => {
        const row = document.createElement('div')
        row.className = 'photo-tag-group'
        const head = document.createElement('span')
        head.className = 'small with-icon'
        const icon = document.createElement('img')
        icon.className = 'sp-icon'
        icon.src = `/img/species/${g.slug}.svg`
        icon.alt = ''
        icon.width = icon.height = 22
        head.append(icon, g.name_ja)
        const chips = document.createElement('div')
        chips.className = 'chips'
        chips.append(
          chip('どの子か分からない', item.species.has(g.id), () => {
            if (item.species.has(g.id)) item.species.delete(g.id)
            else {
              item.species.add(g.id)
              for (const s of g.seals) item.seals.delete(s.id)
            }
            rerender()
          }),
          ...g.seals.map((s) =>
            chip(s.name, item.seals.has(s.id), () => {
              if (item.seals.has(s.id)) item.seals.delete(s.id)
              else {
                item.seals.add(s.id)
                item.species.delete(g.id)
              }
              rerender()
            }),
          ),
        )
        row.append(head, chips)
        return row
      }),
    )
  }

  const suggestVisit = (date) => {
    if (!date || form.querySelector('input[name=visit_id]:checked:not([value=new])')) return
    const match = form.querySelector(`input[name=visit_id][data-date="${date}"]`)
    if (match) {
      match.checked = true
      note.textContent = `写真の撮影日（${date}）と同じ日の訪問を選びました`
    } else {
      form.querySelector('input[name=visit_id][value=new]').checked = true
      if (date <= form.dataset.today) form.querySelector('[name=new_visited_on]').value = date
      note.textContent = `写真の撮影日（${date}）の訪問記録がないため、新しい訪問として記録します`
    }
  }

  /**
   * 写真を読み込んで一覧を作り直す。sources は { load: () => Promise<{ blob, takenOn }>, failed: 読み込めなかったときの案内 } の並び。
   * ファイルからでも Google フォトからでも同じ加工を通す
   */
  const loadItems = async (sources) => {
    items = []
    previews.replaceChildren()
    submit.disabled = true
    for (const source of sources) {
      try {
        const { blob, takenOn } = await source.load()
        const p = await process(blob, takenOn)
        const el = document.createElement('div')
        el.className = 'stack'
        el.style.gap = '6px'
        const img = document.createElement('img')
        img.src = URL.createObjectURL(p.thumb)
        img.alt = '選んだ写真'
        img.style.cssText = 'aspect-ratio:4/3;object-fit:cover;border-radius:10px;width:100%'
        const label = document.createElement('span')
        label.className = 'small muted'
        label.textContent = '写っている子（任意）'
        const chips = document.createElement('div')
        chips.className = 'stack'
        chips.style.gap = '8px'
        chips.dataset.sealChips = ''
        el.append(img, label, chips)
        previews.append(el)
        const item = { ...p, seals: new Set(presetSeal ? [Number(presetSeal)] : []), species: new Set(), touched: false, el }
        items.push(item)
      } catch {
        showError(source.failed)
      }
    }
    suggestVisit(items.find((i) => i.takenOn)?.takenOn)
    await refreshCandidates()
    submit.disabled = false
  }

  filesInput.addEventListener('change', async () => {
    showError('')
    if (filesInput.files.length > MAX_PHOTOS) showError(`写真は ${MAX_PHOTOS} 枚までです。先頭の ${MAX_PHOTOS} 枚を使います。`)
    const files = [...filesInput.files].slice(0, MAX_PHOTOS)
    await loadItems(files.map((file) => ({ failed: `${file.name} を読み込めませんでした。JPEG または PNG で選び直してください。`, load: async () => ({ blob: file, takenOn: null }) })))
  })

  // ---- Google フォトから選ぶ ----
  // 選択画面は別のタブで開き、選び終わるまでサーバーに問い合わせて待つ。
  // このサイトは別オリジンの画面との行き来を切る設定（COOP）のため、開いたタブが閉じたかどうかは分からない
  const google = form.querySelector('[data-google-photos]')
  if (google) {
    google.hidden = false
    const openButton = google.querySelector('[data-google-photos-open]')
    const statusBox = google.querySelector('[data-google-photos-status]')
    // 問い合わせの間隔と待つ上限は、選択画面が開いたあとは Google の指示（pollingConfig）に従う。
    // それまで（同意画面の途中）は、次の値を使う。同意の途中で待つ上限は、サーバーの state の期限と同じ
    const DEFAULT_POLL_MS = 5000
    const CONSENT_TIMEOUT_MS = 10 * 60 * 1000
    let waiting = null

    const setStatus = (msg) => {
      statusBox.textContent = msg
    }
    const randomPick = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('')
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

    const waitForPicked = async (pick) => {
      let pollMs = DEFAULT_POLL_MS
      let deadline = Date.now() + CONSENT_TIMEOUT_MS
      while (waiting === pick && Date.now() < deadline) {
        await sleep(pollMs)
        if (waiting !== pick) return null
        const res = await fetch(`/me/google-photos/status?pick=${pick}`).catch(() => null)
        if (!res || !res.ok) continue
        const json = await res.json()
        if (json.status === 'ready') return json.items
        if (json.status === 'expired') throw new Error('Google フォトとの接続が切れました。もう一度選んでください。')
        if (json.status === 'waiting') {
          if (json.pollMs) pollMs = json.pollMs
          if (json.timeoutMs !== null && json.timeoutMs !== undefined) deadline = Date.now() + json.timeoutMs
        }
        // none は同意画面の途中なので、そのまま待つ
      }
      if (waiting === pick) throw new Error('時間内に写真が選ばれなかったため、待つのをやめました。')
      return null
    }

    openButton.addEventListener('click', async () => {
      showError('')
      const pick = randomPick()
      // ポップアップを止められないよう、クリックの処理の中ですぐに開く
      const tab = window.open(`/me/google-photos/connect?pick=${pick}`, '_blank')
      if (!tab) return showError('Google フォトの画面を開けませんでした。ポップアップを許可してください。')
      waiting = pick
      setStatus(`開いた画面で写真を選んでください（最大 ${MAX_PHOTOS} 枚）。選び終わると、ここに読み込みます。うまく進まないときは、もう一度ボタンを押してください。`)
      try {
        const picked = await waitForPicked(pick)
        if (!picked) return
        if (picked.length === 0) return setStatus('写真が選ばれませんでした。')
        if (picked.length > MAX_PHOTOS) showError(`写真は ${MAX_PHOTOS} 枚までです。先頭の ${MAX_PHOTOS} 枚を使います。`)
        setStatus('選んだ写真を読み込んでいます…')
        filesInput.value = ''
        await loadItems(
          picked.slice(0, MAX_PHOTOS).map((p, i) => ({
            failed: `Google フォトの ${i + 1} 枚目の写真を取得できませんでした。もう一度選んでください。`,
            load: async () => {
              const query = new URLSearchParams({ pick, ref: p.ref, sig: p.sig })
              const res = await fetch(`/me/google-photos/media?${query}`)
              if (!res.ok) throw new Error()
              return { blob: await res.blob(), takenOn: p.takenOn }
            },
          })),
        )
        setStatus(`Google フォトから ${items.length} 枚を読み込みました。`)
      } catch (err) {
        setStatus('')
        showError(err.message)
      } finally {
        if (waiting === pick) {
          waiting = null
          // 受け取り終えたら、Google 側の選択とトークンを捨てる
          fetch('/me/google-photos/finish', { method: 'POST' }).catch(() => {})
        }
      }
    })
  }

  for (const el of form.querySelectorAll('input[name=visit_id], [name=new_facility_id], [name=new_visited_on]')) {
    el.addEventListener('change', refreshCandidates)
  }
  refreshCandidates()

  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    showError('')
    if (items.length === 0) return showError('写真を選んでください')
    if (!form.querySelector('input[name=visit_id]:checked')) return showError('どの訪問の写真かを選んでください')
    const data = new FormData()
    for (const name of ['visit_id', 'new_facility_id', 'new_visited_on']) {
      const el = form.querySelector(name === 'visit_id' ? 'input[name=visit_id]:checked' : `[name=${name}]`)
      if (el) data.append(name, el.value)
    }
    if (form.querySelector('[name=consent]').checked) data.append('consent', 'yes')
    items.forEach((item, i) => {
      data.append(`image_${i}`, item.full, `photo_${i}.jpg`)
      data.append(`thumb_${i}`, item.thumb, `thumb_${i}.jpg`)
      data.append(`seals_${i}`, [...item.seals].join(','))
      data.append(`species_${i}`, [...item.species].join(','))
    })
    submit.disabled = true
    submit.textContent = '送信中…'
    try {
      const res = await fetch('/me/photos', { method: 'POST', body: data })
      const json = await res.json().catch(() => ({ ok: false, error: '送信に失敗しました' }))
      if (!json.ok) throw new Error(json.error)
      location.href = json.redirect
    } catch (err) {
      showError(err.message || '送信に失敗しました')
      submit.disabled = false
      submit.textContent = '投稿する'
    }
  })
})()
