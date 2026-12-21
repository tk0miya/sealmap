// マイページの「プロンプトをコピー」。スクリプトが動かなければ、ボタンは出さず、折りたたみの中のプロンプトを手で写してもらう
(() => {
  const box = document.querySelector("[data-share]");
  if (!box) return;
  const copy = box.querySelector("[data-copy]");
  const prompt = box.querySelector("[data-prompt]");
  if (!copy || !prompt || !navigator.clipboard) return;
  copy.hidden = false;
  const label = copy.textContent;
  let timer;
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(prompt.textContent);
      copy.textContent = "コピーしました";
    } catch {
      // コピーできなければ内容を開いて選択し、手で写してもらう
      box.querySelector("details").open = true;
      getSelection().selectAllChildren(prompt);
      return;
    }
    clearTimeout(timer);
    timer = setTimeout(() => (copy.textContent = label), 2000);
  });
})();
