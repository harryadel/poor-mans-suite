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
