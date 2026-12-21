/** テスト用の最小限の JPEG（APP0・APP1(EXIF)・DQT・SOS・EOI） */
export function jpegWithExif(): Uint8Array {
  const seg = (marker: number, payload: number[]) => [
    0xff,
    marker,
    ((payload.length + 2) >> 8) & 0xff,
    (payload.length + 2) & 0xff,
    ...payload,
  ];
  const ascii = (s: string) => [...s].map((ch) => ch.charCodeAt(0));
  return new Uint8Array([
    0xff,
    0xd8,
    ...seg(0xe0, [...ascii("JFIF"), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]),
    ...seg(0xe1, [...ascii("Exif"), 0, 0, ...ascii("GPS 35.0 139.0 secret location data")]),
    ...seg(0xdb, new Array(65).fill(1)),
    0xff,
    0xda,
    0x00,
    0x08,
    1,
    1,
    0,
    0,
    0x3f,
    0,
    0x12,
    0x34,
    0x56,
    0xff,
    0xd9,
  ]);
}
