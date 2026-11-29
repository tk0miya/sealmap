// 施設と個体の検索。索引の JSON を一度だけ読み込み、ブラウザで絞り込む。
;(() => {
  // サーバー側 src/lib/kana.ts の normalizeForSearch と同じ規則
  const normalize = (s) =>
    s
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[ァ-ヶ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60))
      .replace(/\s+/g, '')

  let index = null
  const load = async () => {
    if (!index) {
      const res = await fetch('/api/search-index.json')
      index = (await res.json()).map((e) => ({ ...e, key: normalize(e.name) + ' ' + normalize(e.kana || '') }))
    }
    return index
  }

  const render = (list, items) => {
    list.replaceChildren(
      ...items.map((e) => {
        const li = document.createElement('li')
        const a = document.createElement('a')
        a.href = (e.t === 'f' ? '/facilities/' : '/seals/') + e.slug
        const name = document.createElement('strong')
        name.textContent = e.name
        const sub = document.createElement('span')
        sub.className = 'small muted'
        sub.textContent = (e.t === 'f' ? '施設' : '個体') + (e.sub ? ' ・ ' + e.sub : '')
        // 個体は種のアイコン、施設は施設のアイコン
        const icon = document.createElement('img')
        icon.className = 'sp-icon'
        Object.assign(icon, { src: e.icon || '/img/facility.svg', alt: '', width: 32, height: 32 })
        const label = document.createElement('span')
        label.className = 'label'
        label.append(name, sub)
        a.append(icon, label)
        li.append(a)
        return li
      }),
    )
  }

  for (const form of document.querySelectorAll('[data-search]')) {
    const input = form.querySelector('input[type=search]')
    const list = form.querySelector('[data-search-results]')
    const isPage = form.hasAttribute('data-search-page')
    const run = async () => {
      const q = normalize(input.value)
      if (!q) return render(list, [])
      const items = (await load()).filter((e) => e.key.includes(q)).slice(0, isPage ? 100 : 8)
      if (isPage && items.length === 0) {
        const li = document.createElement('li')
        li.className = 'empty'
        li.textContent = '見つかりませんでした'
        return list.replaceChildren(li)
      }
      render(list, items)
    }
    input.addEventListener('input', run)
    input.addEventListener('focus', load, { once: true })
    if (isPage) {
      form.addEventListener('submit', (e) => {
        e.preventDefault()
        history.replaceState(null, '', '?q=' + encodeURIComponent(input.value))
        run()
      })
      run()
    }
  }
})()
