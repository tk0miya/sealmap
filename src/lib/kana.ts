/** 検索で比べる前に表記ゆれをそろえる（全角・半角、カタカナ・ひらがな、大文字・小文字） */
export function normalizeForSearch(s: string): string {
  return s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60))
    .replace(/\s+/g, "");
}
