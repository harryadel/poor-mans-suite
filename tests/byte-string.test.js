import { describe, it, expect } from 'vitest';
import { byteStringToBytes } from '../js/core/utils/byte-string.js';

describe('byteStringToBytes', () => {
  it('maps each character code to the literal byte it represents, 0 through 255', () => {
    const text = String.fromCharCode(0x00, 0x0a, 0x0d, 0x41, 0x80, 0xff);
    expect(Array.from(byteStringToBytes(text))).toEqual([0x00, 0x0a, 0x0d, 0x41, 0x80, 0xff]);
  });

  it('does not reinterpret bytes 0x0A/0x0D as line endings to normalize', () => {
    const text = '\x0d\x0a\x0a\x0d'; // CR LF LF CR, in that exact order
    expect(Array.from(byteStringToBytes(text))).toEqual([0x0d, 0x0a, 0x0a, 0x0d]);
  });

  it('round-trips an empty string', () => {
    expect(byteStringToBytes('')).toHaveLength(0);
  });
});

describe('bytesToByteString', () => {
  it('maps every byte 0 through 255 to its code point', async () => {
    const { bytesToByteString } = await import('../js/core/utils/byte-string.js');
    const bytes = Uint8Array.from({ length: 256 }, (_, i) => i);
    const text = bytesToByteString(bytes);
    expect(text.length).toBe(256);
    for (let i = 0; i < 256; i++) expect(text.charCodeAt(i)).toBe(i);
  });

  it('round-trips raw file bytes through byteStringToBytes', async () => {
    const { bytesToByteString } = await import('../js/core/utils/byte-string.js');
    const bytes = new Uint8Array([0x00, 0x0a, 0x0d, 0x0d, 0x0a, 0x80, 0xff, 0x50, 0x4b]);
    expect(Array.from(byteStringToBytes(bytesToByteString(bytes)))).toEqual(Array.from(bytes));
  });

  it('handles a large file without a call-stack error', async () => {
    const { bytesToByteString } = await import('../js/core/utils/byte-string.js');
    const bytes = new Uint8Array(200_000).fill(0x89);
    const text = bytesToByteString(bytes);
    expect(text.length).toBe(200_000);
    expect(text.charCodeAt(0)).toBe(0x89);
    expect(text.charCodeAt(text.length - 1)).toBe(0x89);
  });
});
