// 地図（Google Maps JavaScript API）
;(() => {
  const configEl = document.getElementById('maps-config')
  const maps = document.querySelectorAll('[data-map]')
  if (!configEl || maps.length === 0) return
  const config = JSON.parse(configEl.textContent)

  if (!config.apiKey) {
    for (const el of maps) {
      el.classList.add('map-unavailable')
      el.textContent = '地図を表示するには Google Maps の API キーの設定が必要です'
    }
    return
  }

  const JAPAN = { south: 30.5, west: 128.5, north: 45.6, east: 146.0 }
  // 個体の登録が済んでいない施設（0頭）は頭数を出さない（src/views/components.tsx と同じ）
  const sealCountLabel = (count) => (count > 0 ? `登録されている個体 ${count} 頭` : '')
  const pinEl = (cls, text = '') => {
    const div = document.createElement('div')
    div.className = `pin ${cls}`
    div.textContent = text
    return div
  }

  let facilitiesPromise = null
  const facilities = () => (facilitiesPromise ??= fetch('/api/facilities.json').then((r) => r.json()))

  const facilityCard = (f) => {
    const a = document.createElement('a')
    a.className = 'facility-card'
    a.href = '/facilities/' + f.slug
    const head = document.createElement('span')
    head.className = 'head-row'
    const name = document.createElement('span')
    name.className = 'name'
    name.textContent = f.name
    const pref = document.createElement('span')
    pref.className = 'small muted'
    pref.textContent = f.prefecture
    head.append(name, pref)
    const tags = document.createElement('span')
    tags.className = 'tags'
    for (const s of f.species) {
      const t = document.createElement('span')
      t.className = 'tag icon-tag'
      const img = document.createElement('img')
      img.className = 'sp-icon'
      img.src = s.icon
      img.alt = ''
      img.width = img.height = 18
      t.append(img, s.name)
      tags.append(t)
    }
    if (f.baby) {
      const t = document.createElement('span')
      t.className = 'tag warm'
      t.textContent = '赤ちゃん'
      tags.append(t)
    }
    const count = document.createElement('span')
    count.className = 'small muted'
    count.textContent = sealCountLabel(f.count)
    a.append(head, tags)
    if (count.textContent) a.append(count)
    return a
  }

  window.__sealmapInitMaps = async () => {
    const { Map, InfoWindow } = await google.maps.importLibrary('maps')
    const { AdvancedMarkerElement } = await google.maps.importLibrary('marker')
    const info = new InfoWindow()

    // 吹き出しは施設名（リンク）を見出し欄に置き、本文には補足の 1 行だけを出す
    const addMarker = (map, f, content, text) => {
      const marker = new AdvancedMarkerElement({ map, position: { lat: f.lat, lng: f.lng }, content, title: f.name })
      marker.addListener('click', () => {
        const title = document.createElement('a')
        title.className = 'map-info-title'
        title.href = '/facilities/' + f.slug
        title.textContent = f.name
        const body = document.createElement('div')
        body.className = 'map-info-body'
        body.textContent = text
        info.setHeaderContent(title)
        info.setContent(body)
        info.open({ map, anchor: marker })
      })
      return marker
    }

    for (const el of maps) {
      const kind = el.dataset.map
      const map = new Map(el, {
        mapId: config.mapId,
        gestureHandling: 'cooperative',
        streetViewControl: false,
        mapTypeControl: false,
        fullscreenControl: false,
      })

      if (kind === 'point') {
        const position = { lat: Number(el.dataset.lat), lng: Number(el.dataset.lng) }
        map.setCenter(position)
        map.setZoom(14)
        new AdvancedMarkerElement({ map, position, content: pinEl('') })
        continue
      }

      map.fitBounds(JAPAN, 0)

      if (kind === 'visits') {
        const counts = JSON.parse(el.dataset.visits || '{}')
        for (const f of await facilities()) {
          const n = counts[f.slug] || 0
          if (f.closed && !n) continue
          addMarker(
            map,
            f,
            n ? pinEl('count', String(n)) : pinEl('none'),
            n ? n + '回訪問' : 'まだ行っていません',
          )
        }
        continue
      }

      // 施設の地図。地図ページでは絞り込みと一覧に連動する
      const root = el.closest('[data-map-filter]')
      // ログイン中は訪問したことがある施設に訪問回数を添える
      const visits = JSON.parse(el.dataset.visits || '{}')
      const state = { species: '', region: '', baby: false }
      let markers = []
      const draw = (list) => {
        const hit = list.filter(
          (f) =>
            (!state.species || f.species.some((s) => s.slug === state.species)) &&
            (!state.region || f.region === state.region) &&
            (!state.baby || f.baby),
        )
        for (const m of markers) m.map = null
        markers = hit.map((f) =>
          addMarker(map, f, pinEl(f.baby ? 'baby' : ''), [f.prefecture, sealCountLabel(f.count), visits[f.slug] ? `${visits[f.slug]}回訪問` : ''].filter(Boolean).join(' ・ ')),
        )
        if (!root) return
        root.querySelector('[data-result-count]').textContent = `${hit.length} 施設が見つかりました`
        root.querySelector('[data-result-list]').replaceChildren(...hit.map(facilityCard))
      }
      // 閉館した施設は探す地図には出さない
      const list = (await facilities()).filter((f) => !f.closed)
      draw(list)
      if (!root) continue
      for (const chip of root.querySelectorAll('[data-species]')) {
        chip.addEventListener('click', () => {
          state.species = chip.dataset.species
          for (const c of root.querySelectorAll('[data-species]')) c.setAttribute('aria-pressed', String(c === chip))
          draw(list)
        })
      }
      root.querySelector('[data-region]').addEventListener('change', (e) => {
        state.region = e.target.value
        draw(list)
      })
      root.querySelector('[data-baby]').addEventListener('change', (e) => {
        state.baby = e.target.checked
        draw(list)
      })
    }
  }

  const script = document.createElement('script')
  script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(config.apiKey)}&v=weekly&language=ja&region=JP&loading=async&callback=__sealmapInitMaps`
  script.async = true
  document.head.append(script)
})()
