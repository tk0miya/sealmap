/** 必ずあるはずの値を受け取る。無ければバグなので、null のまま先へ進めずその場で例外にする */
export function must<T>(value: T, what: string): NonNullable<T> {
  if (value === null || value === undefined) throw new Error(`${what} がありません`);
  return value;
}
