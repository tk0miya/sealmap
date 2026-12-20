// マイページの「訪問済みの施設を公開」。スイッチを切り替えたらすぐ保存し、プロンプトをコピーできるようにする。
// スクリプトが動かなければ、保存ボタン（noscript）で送信し、プロンプトは「プロンプトの内容」を開いて写す。
;(() => {
  const form = document.querySelector('[data-share]')
  if (!form) return
  const toggle = form.querySelector('input[name=share]')
  toggle.addEventListener('change', () => {
    toggle.disabled = true
    // 無効にした項目は送られないので、送る値をあらためて入れる
    if (toggle.checked) {
      const hidden = Object.assign(document.createElement('input'), { type: 'hidden', name: 'share', value: 'on' })
      form.append(hidden)
    }
    form.submit()
  })

  const copy = form.querySelector('[data-copy]')
  const prompt = form.querySelector('[data-prompt]')
  if (!copy || !prompt || !navigator.clipboard) return
  copy.hidden = false
  const label = copy.textContent
  let timer
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(prompt.textContent)
      copy.textContent = 'コピーしました'
    } catch {
      // コピーできなければ内容を開いて選択し、手で写してもらう
      form.querySelector('details').open = true
      getSelection().selectAllChildren(prompt)
      return
    }
    clearTimeout(timer)
    timer = setTimeout(() => (copy.textContent = label), 2000)
  })
})()
