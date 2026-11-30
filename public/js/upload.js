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
  /** @type {{full: Blob, thumb: Blob, takenOn: string | null, seals: Set<number>, el: HTMLElement}[]} */
  let items = []
  let candidates = []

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

  const process = async (file) => {
    const buf = await file.arrayBuffer()
    const takenOn = readExifDate(buf)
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
    const res = await fetch(`/me/api/seals-at?facility=${encodeURIComponent(v.facility)}&on=${encodeURIComponent(v.on)}`)
    candidates = res.ok ? await res.json() : []
    for (const item of items) renderSealChips(item)
  }

  const renderSealChips = (item) => {
    const box = item.el.querySelector('[data-seal-chips]')
    for (const id of [...item.seals]) if (!candidates.some((c) => c.id === id)) item.seals.delete(id)
    if (candidates.length === 0) {
      box.textContent = 'この訪問の日にいた子の登録がありません'
      return
    }
    box.replaceChildren(
      ...candidates.map((c) => {
        const b = document.createElement('button')
        b.type = 'button'
        b.className = 'chip'
        b.textContent = c.name
        b.setAttribute('aria-pressed', String(item.seals.has(c.id)))
        b.addEventListener('click', () => {
          if (item.seals.has(c.id)) item.seals.delete(c.id)
          else item.seals.add(c.id)
          b.setAttribute('aria-pressed', String(item.seals.has(c.id)))
        })
        return b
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

  filesInput.addEventListener('change', async () => {
    showError('')
    const files = [...filesInput.files].slice(0, MAX_PHOTOS)
    if (filesInput.files.length > MAX_PHOTOS) showError(`写真は ${MAX_PHOTOS} 枚までです。先頭の ${MAX_PHOTOS} 枚を使います。`)
    items = []
    previews.replaceChildren()
    submit.disabled = true
    for (const file of files) {
      try {
        const p = await process(file)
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
        chips.className = 'chips small'
        chips.dataset.sealChips = ''
        el.append(img, label, chips)
        previews.append(el)
        const item = { ...p, seals: new Set(presetSeal ? [Number(presetSeal)] : []), el }
        items.push(item)
      } catch {
        showError(`${file.name} を読み込めませんでした。JPEG または PNG で選び直してください。`)
      }
    }
    suggestVisit(items.find((i) => i.takenOn)?.takenOn)
    await refreshCandidates()
    submit.disabled = false
  })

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
    for (const name of ['visit_id', 'new_facility_id', 'new_visited_on', 'next']) {
      const el = form.querySelector(name === 'visit_id' ? 'input[name=visit_id]:checked' : `[name=${name}]`)
      if (el) data.append(name, el.value)
    }
    if (form.querySelector('[name=consent]').checked) data.append('consent', 'yes')
    items.forEach((item, i) => {
      data.append(`image_${i}`, item.full, `photo_${i}.jpg`)
      data.append(`thumb_${i}`, item.thumb, `thumb_${i}.jpg`)
      data.append(`seals_${i}`, [...item.seals].join(','))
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
