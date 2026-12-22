// 写真に写っている種と子を選ぶチップ。写真の投稿と、投稿したあとの付け替えで同じものを使う。
// item は { species: Set<number>, seals: Set<number>, touched: boolean, onChange?: () => void }。
// groups は種ごとにまとめた候補 [{ id, slug, name_ja, seals: [{ id, name }] }]
(() => {
  const chip = (label, pressed, onClick) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "chip";
    b.append(label);
    b.setAttribute("aria-pressed", String(pressed));
    b.addEventListener("click", onClick);
    return b;
  };

  const speciesIcon = (slug) => {
    const icon = document.createElement("img");
    icon.className = "sp-icon";
    icon.src = `/img/species/${slug}.svg`;
    icon.alt = "";
    icon.width = icon.height = 26;
    return icon;
  };

  const caption = (text) => {
    const el = document.createElement("span");
    el.className = "small muted";
    el.textContent = text;
    return el;
  };

  /**
   * 先に写っている種を選び、次に写っている子を選ぶ。子の候補は、選んだ種の個体に絞る。
   * 種を外すと、その種の子も外す
   */
  const render = (box, item, groups) => {
    for (const id of [...item.species]) if (!groups.some((g) => g.id === id)) item.species.delete(id);
    // 飼育している種が1種だけなら、その種をはじめから選んでおく。本人が外せば、そのままにする
    if (!item.touched && groups.length === 1) item.species.add(groups[0].id);
    // 個体のページから投稿したときは、その子の種も選んでおく
    if (!item.touched) for (const g of groups) if (g.seals.some((s) => item.seals.has(s.id))) item.species.add(g.id);
    const selected = groups.filter((g) => item.species.has(g.id));
    const sealIds = new Set(selected.flatMap((g) => g.seals.map((s) => s.id)));
    for (const id of [...item.seals]) if (!sealIds.has(id)) item.seals.delete(id);
    if (groups.length === 0) {
      box.replaceChildren(caption("この施設の種の登録がありません"));
      return;
    }
    const rerender = () => {
      item.touched = true;
      render(box, item, groups);
      item.onChange?.();
    };

    const speciesRow = document.createElement("div");
    speciesRow.className = "chips";
    speciesRow.append(
      ...groups.map((g) => {
        const b = chip(g.name_ja, item.species.has(g.id), () => {
          if (item.species.has(g.id)) item.species.delete(g.id);
          else item.species.add(g.id);
          rerender();
        });
        b.classList.add("icon-chip");
        b.prepend(speciesIcon(g.slug));
        return b;
      }),
    );
    const parts = [caption("写っている種（任意）"), speciesRow];

    if (selected.length > 0) {
      parts.push(caption("写っている子（分かれば）"));
      const seals = selected.flatMap((g) => g.seals);
      if (seals.length === 0) {
        parts.push(caption("この訪問の日にいた子の登録がありません"));
      } else {
        const sealRow = document.createElement("div");
        sealRow.className = "chips";
        sealRow.append(
          ...seals.map((s) =>
            chip(s.name, item.seals.has(s.id), () => {
              if (item.seals.has(s.id)) item.seals.delete(s.id);
              else item.seals.add(s.id);
              rerender();
            }),
          ),
        );
        parts.push(sealRow);
      }
    }
    box.replaceChildren(...parts);
  };

  window.sealmapPhotoTags = { render };

  // 付け替えの画面：スクリプトが動かないときのためのチェックボックスを隠し、チップに置き換える。
  // 送信はチェックボックスで行うので、チップの選択をチェックボックスに写す
  for (const form of document.querySelectorAll("[data-photo-tags-form]")) {
    const groups = JSON.parse(form.dataset.photoTagsForm);
    const inputs = [...form.querySelectorAll("input[name=species_id], input[name=seal_id]")];
    const checked = (name) => new Set(inputs.filter((i) => i.name === name && i.checked).map((i) => Number(i.value)));
    const item = { species: checked("species_id"), seals: checked("seal_id"), touched: true };
    item.onChange = () => {
      for (const i of inputs) i.checked = (i.name === "species_id" ? item.species : item.seals).has(Number(i.value));
    };
    form.querySelector("[data-photo-tags-fallback]").hidden = true;
    const box = form.querySelector("[data-photo-tags]");
    box.hidden = false;
    render(box, item, groups);
    item.onChange();
  }
})();
