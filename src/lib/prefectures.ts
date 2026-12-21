export const REGIONS = ["北海道", "東北", "関東", "中部", "近畿", "中国・四国", "九州・沖縄"] as const;
export type Region = (typeof REGIONS)[number];

const NAMES = [
  "北海道",
  "青森県",
  "岩手県",
  "宮城県",
  "秋田県",
  "山形県",
  "福島県",
  "茨城県",
  "栃木県",
  "群馬県",
  "埼玉県",
  "千葉県",
  "東京都",
  "神奈川県",
  "新潟県",
  "富山県",
  "石川県",
  "福井県",
  "山梨県",
  "長野県",
  "岐阜県",
  "静岡県",
  "愛知県",
  "三重県",
  "滋賀県",
  "京都府",
  "大阪府",
  "兵庫県",
  "奈良県",
  "和歌山県",
  "鳥取県",
  "島根県",
  "岡山県",
  "広島県",
  "山口県",
  "徳島県",
  "香川県",
  "愛媛県",
  "高知県",
  "福岡県",
  "佐賀県",
  "長崎県",
  "熊本県",
  "大分県",
  "宮崎県",
  "鹿児島県",
  "沖縄県",
];

export function prefectureName(code: number): string {
  return NAMES[code - 1] ?? "";
}

export function regionOf(code: number): Region {
  if (code === 1) return "北海道";
  if (code <= 7) return "東北";
  if (code <= 14) return "関東";
  if (code <= 23) return "中部";
  if (code <= 30) return "近畿";
  if (code <= 39) return "中国・四国";
  return "九州・沖縄";
}

export const PREFECTURES = NAMES.map((name, i) => ({ code: i + 1, name }));
