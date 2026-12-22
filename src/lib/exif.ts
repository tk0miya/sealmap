/**
 * JPEG から撮影データ（EXIF・XMP の APP1、IPTC の APP13）を取り除く。
 * ブラウザで加工済みの画像でも、ブラウザを経由しない送信に備えてサーバーで必ず通す。
 */
export function isJpeg(buf: Uint8Array): boolean {
  return buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
}

export function stripJpegMetadata(input: Uint8Array): Uint8Array {
  if (!isJpeg(input)) throw new Error("not a jpeg");
  const parts: Uint8Array[] = [input.subarray(0, 2)];
  let i = 2;
  while (i + 4 <= input.length) {
    if (input[i] !== 0xff) throw new Error("broken jpeg");
    const marker = input[i + 1];
    // SOS 以降は画像データなので、そのまま残す
    if (marker === 0xda) {
      parts.push(input.subarray(i));
      return concat(parts);
    }
    const len = (input[i + 2] << 8) | input[i + 3];
    const end = i + 2 + len;
    if (end > input.length) throw new Error("broken jpeg");
    if (marker !== 0xe1 && marker !== 0xed) parts.push(input.subarray(i, end));
    i = end;
  }
  throw new Error("broken jpeg");
}

function concat(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
