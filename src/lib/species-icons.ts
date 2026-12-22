/** 種アイコンの画像がある種（public/img/species/<slug>.svg）。管理画面で追加した種は既定のアイコンになる */
const SPECIES_ICONS = new Set([
  "spotted-seal",
  "harbor-seal",
  "ringed-seal",
  "bearded-seal",
  "baikal-seal",
  "grey-seal",
]);

export function speciesIconUrl(slug: string): string {
  return `/img/species/${SPECIES_ICONS.has(slug) ? slug : "default"}.svg`;
}
