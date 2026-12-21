import { isFullDate, isPartialDate } from "./dates";

export class FormError extends Error {}

type Form = Record<string, string | File | (string | File)[]>;

/** 文字列の値を取り出す。前後の空白は落とす */
export function text(form: Form, key: string, opts: { max?: number; required?: boolean; label?: string } = {}): string {
  const raw = form[key];
  const v = typeof raw === "string" ? raw.trim() : "";
  const label = opts.label ?? key;
  if (opts.required && !v) throw new FormError(`${label}を入力してください`);
  if (opts.max && v.length > opts.max) throw new FormError(`${label}は${opts.max}文字以内で入力してください`);
  return v;
}

export function optionalText(form: Form, key: string, opts: { max?: number; label?: string } = {}): string | null {
  return text(form, key, opts) || null;
}

export function oneOf<T extends string>(form: Form, key: string, values: readonly T[], label = key): T {
  const v = text(form, key);
  if (!(values as readonly string[]).includes(v)) throw new FormError(`${label}の値が不正です`);
  return v as T;
}

export function partialDate(form: Form, key: string, label: string, required = false): string | null {
  const v = text(form, key, { required, label });
  if (!v) return null;
  if (!isPartialDate(v)) throw new FormError(`${label}は YYYY / YYYY-MM / YYYY-MM-DD の形で入力してください`);
  return v;
}

export function fullDate(form: Form, key: string, label: string): string {
  const v = text(form, key, { required: true, label });
  if (!isFullDate(v)) throw new FormError(`${label}は YYYY-MM-DD の形で入力してください`);
  return v;
}

export function optionalInt(form: Form, key: string): number | null {
  const v = text(form, key);
  if (!v) return null;
  const n = Number(v);
  if (!Number.isInteger(n)) throw new FormError(`${key}の値が不正です`);
  return n;
}

export function optionalNumber(form: Form, key: string, label: string): number | null {
  const v = text(form, key);
  if (!v) return null;
  const n = Number(v);
  if (!Number.isFinite(n)) throw new FormError(`${label}は数値で入力してください`);
  return n;
}

export function slug(form: Form, key = "slug"): string {
  const v = text(form, key, { required: true, label: "スラッグ", max: 80 });
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v))
    throw new FormError("スラッグは半角英小文字・数字・ハイフンで入力してください");
  return v;
}
