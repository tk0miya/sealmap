export const FACILITY_KIND: Record<string, string> = { aquarium: "水族館", zoo: "動物園", other: "その他" };
export const FACILITY_STATUS: Record<string, string> = { open: "営業中", suspended: "休館中", closed: "閉館" };
export const SEX: Record<string, string> = { male: "オス", female: "メス", unknown: "不明" };
export const SEX_MARK: Record<string, string> = { male: "♂", female: "♀", unknown: "" };
export const BIRTH_ORIGIN: Record<string, string> = { captive: "飼育下で誕生", wild: "野生（保護）", unknown: "不明" };
/** 登録提案の生まれ。個体の「飼育下で誕生」を、提案した施設で生まれたかどうかで分ける */
export const PROPOSAL_BIRTH_ORIGINS = ["captive_here", "captive", "wild", "unknown"] as const;
export const PROPOSAL_BIRTH_ORIGIN: Record<string, string> = {
  captive_here: "この施設で誕生",
  captive: "ほかの施設で誕生",
  wild: "野生（保護）",
  unknown: "不明",
};
export const START_REASON: Record<string, string> = {
  birth: "誕生",
  transfer: "搬入",
  breeding_loan: "ブリーディングローン",
  rescue: "保護",
  other: "その他",
};
export const END_REASON: Record<string, string> = {
  transfer: "移動",
  loan_end: "貸与の終了",
  death: "死亡",
  release: "放流",
  other: "その他",
};
