// 写真の拡大表示。data-lightbox を付けた一覧の写真を、ページを離れずに画面いっぱいで見せる。
// 一覧の中の写真へは、< > のボタン・矢印キー・左右のスワイプで移動する。
// リンク先は表示用の画像のままなので、スクリプトが動かなければ従来どおり画像が開く。
(() => {
  const groups = document.querySelectorAll("[data-lightbox]");
  if (groups.length === 0 || typeof HTMLDialogElement !== "function") return;

  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const el = (tag, { label, ...props } = {}) => {
    const node = Object.assign(document.createElement(tag), props);
    if (label) node.setAttribute("aria-label", label);
    return node;
  };

  const img = el("img", { alt: "", draggable: false });
  const stage = el("div", { className: "lb-stage" });
  stage.append(img);
  const prev = el("button", { type: "button", className: "lb-nav lb-prev", label: "前の写真", textContent: "‹" });
  const next = el("button", { type: "button", className: "lb-nav lb-next", label: "次の写真", textContent: "›" });
  const close = el("button", { type: "button", className: "lb-close", label: "閉じる", textContent: "×" });
  const caption = el("span", { className: "lb-caption" });
  const count = el("span", { className: "lb-count" });
  const original = el("a", { className: "lb-original", textContent: "元の画像", target: "_blank", rel: "noopener" });
  const bar = el("div", { className: "lb-bar" });
  bar.append(caption, count, original);
  const dialog = el("dialog", { className: "lightbox", label: "写真" });
  dialog.append(stage, prev, next, close, bar);
  document.body.append(dialog);

  let items = [];
  let index = 0;

  const preload = (i) => {
    if (items[i]) el("img").src = items[i].full;
  };

  // サムネイルを先に出し、表示用の画像が読み込めたら差し替える
  const render = () => {
    const it = items[index];
    img.src = it.thumb;
    img.alt = it.alt;
    const full = el("img");
    full.onload = () => {
      if (items[index] === it) img.src = it.full;
    };
    full.src = it.full;
    caption.textContent = it.caption;
    count.textContent = items.length > 1 ? `${index + 1} / ${items.length}` : "";
    original.href = it.full;
    prev.hidden = next.hidden = items.length < 2;
    prev.disabled = index === 0;
    next.disabled = index === items.length - 1;
    preload(index - 1);
    preload(index + 1);
  };

  const slide = (x, animate) => {
    img.style.transition = animate && !reduceMotion.matches ? "transform .18s ease-out" : "none";
    img.style.transform = x ? `translateX(${x}px)` : "";
  };

  // dir は -1（前へ）か 1（次へ）。いまの写真を外へ送り出し、反対側から次の写真を入れる
  let moving = false;
  const go = (dir) => {
    const to = index + dir;
    if (moving || to < 0 || to >= items.length) {
      slide(0, true);
      return;
    }
    if (reduceMotion.matches) {
      index = to;
      render();
      slide(0, false);
      return;
    }
    moving = true;
    const w = stage.clientWidth;
    slide(-dir * w, true);
    setTimeout(() => {
      index = to;
      render();
      slide(dir * w, false);
      img.getBoundingClientRect(); // 位置を確定させてから戻す
      slide(0, true);
      moving = false;
    }, 180);
  };

  // 写真へのリンク。キャプションの撮影者名のリンクは含めない
  const PHOTO_LINK = "figure > a[href]";
  const open = (group, i) => {
    items = [...group.querySelectorAll(PHOTO_LINK)].map((a) => {
      const thumb = a.querySelector("img");
      return {
        full: a.href,
        thumb: thumb?.currentSrc || thumb?.src || a.href,
        alt: thumb?.alt ?? "",
        caption: a.closest("figure")?.querySelector("figcaption")?.textContent.trim() ?? "",
      };
    });
    index = i;
    render();
    slide(0, false);
    dialog.showModal();
    // 戻るボタン（Android など）で閉じられるよう、履歴を1つ積む
    history.pushState({ lightbox: true }, "");
  };

  groups.forEach((group) => {
    group.addEventListener("click", (e) => {
      const a = e.target.closest(PHOTO_LINK);
      if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      e.preventDefault();
      open(group, [...group.querySelectorAll(PHOTO_LINK)].indexOf(a));
    });
  });

  prev.addEventListener("click", () => go(-1));
  next.addEventListener("click", () => go(1));
  close.addEventListener("click", () => dialog.close());
  dialog.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") go(-1);
    else if (e.key === "ArrowRight") go(1);
  });
  // Esc・ボタン・背景のどれで閉じても、積んだ履歴を戻す
  dialog.addEventListener("close", () => {
    if (history.state?.lightbox) history.back();
  });
  addEventListener("popstate", () => {
    if (dialog.open) dialog.close();
  });

  // スワイプ。指に合わせて写真を動かし、離したときに一定以上動いていれば移動する
  let start = null;
  let dragged = false;
  stage.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" || moving || (window.visualViewport?.scale ?? 1) > 1.01) return;
    start = { x: e.clientX, y: e.clientY, t: e.timeStamp };
    dragged = false;
  });
  stage.addEventListener("pointermove", (e) => {
    if (!start) return;
    const dx = e.clientX - start.x;
    if (!dragged && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(e.clientY - start.y)) dragged = true;
    // 端の写真では、引っぱっても少ししか動かない
    if (dragged) slide((index === 0 && dx > 0) || (index === items.length - 1 && dx < 0) ? dx / 3 : dx, false);
  });
  const end = (e) => {
    if (!start) return;
    const dx = e.clientX - start.x;
    const fast = Math.abs(dx) / Math.max(e.timeStamp - start.t, 1) > 0.5;
    start = null;
    if (!dragged) return;
    if (e.type === "pointerup" && (Math.abs(dx) > stage.clientWidth / 5 || (fast && Math.abs(dx) > 30)))
      go(dx < 0 ? 1 : -1);
    else slide(0, true);
  };
  stage.addEventListener("pointerup", end);
  stage.addEventListener("pointercancel", end);
  // 写真の外側（背景）をタップしたら閉じる。スワイプの直後は閉じない
  stage.addEventListener("click", (e) => {
    if (dragged) {
      dragged = false;
      return;
    }
    if (e.target === stage) dialog.close();
  });
})();
