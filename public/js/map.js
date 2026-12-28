// 地図（Google Maps JavaScript API）
(() => {
  const configEl = document.getElementById("maps-config");
  const maps = document.querySelectorAll("[data-map]");
  if (!configEl || maps.length === 0) return;
  const config = JSON.parse(configEl.textContent);

  if (!config.apiKey) {
    for (const el of maps) {
      el.classList.add("map-unavailable");
      el.textContent = "地図を表示するには Google Maps の API キーの設定が必要です";
    }
    return;
  }

  const JAPAN = { south: 30.5, west: 128.5, north: 45.6, east: 146.0 };
  // 個体の登録が済んでいない施設（0頭）は頭数を出さない（src/views/components.tsx と同じ）
  const sealCountLabel = (count) => (count > 0 ? `登録されている個体 ${count} 頭` : "");
  // マーカーは 2 種類。遠景は種の顔だけの小さな丸（密集しても重なりにくい）、近景は種の顔が入ったピン
  const NEAR_ZOOM = 7;
  // 全国制覇マップの未訪問の施設。訪問済みの顔のピンを隠さないよう小さく控えめにする
  const unvisitedEl = () => {
    const div = document.createElement("div");
    div.className = "pin-unvisited";
    return div;
  };
  const facePinEl = (icon, { badge = "", badgeClass = "" } = {}) => {
    const div = document.createElement("div");
    div.className = "pin-face";
    const img = document.createElement("img");
    img.src = icon;
    img.alt = "";
    div.append(img);
    if (badge) {
      const b = document.createElement("span");
      b.className = `pin-badge ${badgeClass}`;
      b.textContent = badge;
      div.append(b);
    }
    return div;
  };
  // 施設の代表の種（先頭の種）の顔。種が複数いれば残りの数を添える
  const iconOf = (f) => f.species[0]?.icon ?? "/img/species/default.svg";
  const dotEl = (f) => {
    const div = document.createElement("div");
    div.className = "pin-dot";
    const img = document.createElement("img");
    img.src = iconOf(f);
    img.alt = "";
    div.append(img);
    return div;
  };
  const facilityPinEl = (f) => facePinEl(iconOf(f), { badge: f.species.length > 1 ? `+${f.species.length - 1}` : "" });

  let facilitiesPromise = null;
  const facilities = () =>
    (facilitiesPromise ??= fetch("/api/facilities.geojson")
      .then((r) => r.json())
      .then(({ features }) =>
        features.map(({ geometry, properties }) => {
          const [lng, lat] = geometry.coordinates;
          return { ...properties, lat, lng };
        }),
      ));

  // 会える種のタグ（アイコン付き）。地図のピンには代表の種しか出ないので、吹き出しと一覧で全部を見せる
  const speciesTags = (f) => {
    const tags = document.createElement("span");
    tags.className = "tags";
    for (const s of f.species) {
      const t = document.createElement("span");
      t.className = "tag icon-tag";
      const img = document.createElement("img");
      img.className = "sp-icon";
      img.src = s.icon;
      img.alt = "";
      img.width = img.height = 18;
      t.append(img, s.name);
      tags.append(t);
    }
    return tags;
  };

  const facilityCard = (f) => {
    const a = document.createElement("a");
    a.className = "facility-card";
    a.href = `/facilities/${f.slug}`;
    const head = document.createElement("span");
    head.className = "head-row";
    const name = document.createElement("span");
    name.className = "name";
    name.textContent = f.name;
    const pref = document.createElement("span");
    pref.className = "small muted";
    pref.textContent = f.prefecture;
    head.append(name, pref);
    const tags = speciesTags(f);
    if (f.baby) {
      const t = document.createElement("span");
      t.className = "tag warm";
      t.textContent = "赤ちゃん";
      tags.append(t);
    }
    const count = document.createElement("span");
    count.className = "small muted";
    count.textContent = sealCountLabel(f.count);
    a.append(head, tags);
    if (count.textContent) a.append(count);
    return a;
  };

  // 全画面表示。iPhone の Safari は要素の全画面表示（Fullscreen API）に対応せず、
  // 標準の全画面ボタンが出ないため、地図を画面いっぱいに広げる表示を自前で切り替える
  const EXPAND =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" fill="none" stroke="currentColor" stroke-width="2.2"/></svg>';
  const SHRINK =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5" fill="none" stroke="currentColor" stroke-width="2.2"/></svg>';
  let fullscreenExit = null;
  const addFullscreenControl = (map, el, ControlPosition) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "map-fullscreen-button";
    const set = (on) => {
      el.classList.toggle("map-fullscreen", on);
      document.documentElement.classList.toggle("map-fullscreen-open", on);
      button.innerHTML = on ? SHRINK : EXPAND;
      button.setAttribute("aria-label", on ? "全画面表示を終了" : "全画面表示");
      button.title = button.getAttribute("aria-label");
      // 全画面ではページのスクロールと取り合わないので、1 本指で動かせるようにする
      map.setOptions({ gestureHandling: on ? "greedy" : "cooperative" });
      fullscreenExit = on ? () => set(false) : null;
    };
    button.addEventListener("click", () => set(!el.classList.contains("map-fullscreen")));
    set(false);
    map.controls[ControlPosition.RIGHT_TOP].push(button);
  };
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && fullscreenExit) fullscreenExit();
  });

  window.__sealmapInitMaps = async () => {
    const { ControlPosition } = await google.maps.importLibrary("core");
    const { Map: GoogleMap, InfoWindow } = await google.maps.importLibrary("maps");
    const { AdvancedMarkerElement } = await google.maps.importLibrary("marker");
    const info = new InfoWindow();

    // 吹き出しは施設名（リンク）を見出し欄に置き、本文には補足を短く出す。
    // 場所は地図で見えているので、都道府県は出さない
    const infoBody = (...parts) => {
      const body = document.createElement("div");
      body.className = "map-info-body";
      body.append(...parts);
      return body;
    };
    const addMarker = (map, f, content, body, zIndex) => {
      const marker = new AdvancedMarkerElement({
        map,
        position: { lat: f.lat, lng: f.lng },
        content,
        title: f.name,
        zIndex,
      });
      marker.addListener("click", () => {
        const title = document.createElement("a");
        title.className = "map-info-title";
        title.href = `/facilities/${f.slug}`;
        title.textContent = f.name;
        info.setHeaderContent(title);
        info.setContent(body);
        info.open({ map, anchor: marker });
      });
      marker.facility = f;
      return marker;
    };

    for (const el of maps) {
      const kind = el.dataset.map;
      const map = new GoogleMap(el, {
        mapId: config.mapId,
        gestureHandling: "cooperative",
        streetViewControl: false,
        mapTypeControl: false,
        fullscreenControl: false,
      });
      addFullscreenControl(map, el, ControlPosition);
      // マーカー以外の場所をタップ・クリックしたら吹き出しを閉じる
      map.addListener("click", () => info.close());

      if (kind === "point") {
        const position = { lat: Number(el.dataset.lat), lng: Number(el.dataset.lng) };
        map.setCenter(position);
        map.setZoom(14);
        new AdvancedMarkerElement({ map, position, content: facePinEl(el.dataset.icon) });
        continue;
      }

      map.fitBounds(JAPAN, 0);

      if (kind === "visits") {
        const counts = JSON.parse(el.dataset.visits || "{}");
        for (const f of await facilities()) {
          const n = counts[f.slug] || 0;
          if (f.closed && !n) continue;
          addMarker(
            map,
            f,
            n ? facePinEl(iconOf(f), { badge: String(n), badgeClass: "warm" }) : unvisitedEl(),
            infoBody(n ? `${n}回訪問` : "まだ行っていません"),
            // 訪問済みは未訪問より常に手前に出す。よく行った施設ほど手前
            n ? 1000 + n : 0,
          );
        }
        continue;
      }

      // 施設の地図。地図ページでは絞り込みと一覧に連動する
      const root = el.closest("[data-map-filter]");
      // ログイン中は訪問したことがある施設に訪問回数を添える
      const visits = JSON.parse(el.dataset.visits || "{}");
      const state = { species: "", region: "", baby: false };
      let markers = [];
      // ズームに応じてマーカーを遠景用と近景用で差し替える
      let near = map.getZoom() >= NEAR_ZOOM;
      const pins = new Map();
      const pinFor = (f) => {
        if (!pins.has(f.slug)) pins.set(f.slug, { far: dotEl(f), near: facilityPinEl(f) });
        return pins.get(f.slug)[near ? "near" : "far"];
      };
      map.addListener("zoom_changed", () => {
        if (map.getZoom() >= NEAR_ZOOM === near) return;
        near = !near;
        for (const m of markers) m.content = pinFor(m.facility);
      });
      const draw = (list) => {
        const hit = list.filter(
          (f) =>
            (!state.species || f.species.some((s) => s.slug === state.species)) &&
            (!state.region || f.region === state.region) &&
            (!state.baby || f.baby),
        );
        for (const m of markers) m.map = null;
        markers = hit.map((f) => {
          const note = document.createElement("div");
          note.className = "small muted";
          note.textContent = [sealCountLabel(f.count), visits[f.slug] ? `${visits[f.slug]}回訪問` : ""]
            .filter(Boolean)
            .join(" ・ ");
          const body = note.textContent ? infoBody(speciesTags(f), note) : infoBody(speciesTags(f));
          return addMarker(map, f, pinFor(f), body);
        });
        if (!root) return;
        root.querySelector("[data-result-count]").textContent = `${hit.length} 施設が見つかりました`;
        root.querySelector("[data-result-list]").replaceChildren(...hit.map(facilityCard));
      };
      // 閉館した施設は探す地図には出さない
      const list = (await facilities()).filter((f) => !f.closed);
      draw(list);
      if (!root) continue;
      for (const chip of root.querySelectorAll("[data-species]")) {
        chip.addEventListener("click", () => {
          state.species = chip.dataset.species;
          for (const c of root.querySelectorAll("[data-species]")) c.setAttribute("aria-pressed", String(c === chip));
          draw(list);
        });
      }
      root.querySelector("[data-region]").addEventListener("change", (e) => {
        state.region = e.target.value;
        draw(list);
      });
      root.querySelector("[data-baby]").addEventListener("change", (e) => {
        state.baby = e.target.checked;
        draw(list);
      });
    }
  };

  const script = document.createElement("script");
  script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(config.apiKey)}&v=weekly&language=ja&region=JP&loading=async&callback=__sealmapInitMaps`;
  script.async = true;
  document.head.append(script);
})();
