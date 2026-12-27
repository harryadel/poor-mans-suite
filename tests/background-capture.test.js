// Tests for the background service worker's pure capture logic
import { describe, it, expect } from 'vitest';
import { decodeRawBody, buildCapturedRequestRecord } from '../js/network/background-capture.js';

function rawOf(byteArray) {
  return { raw: [{ bytes: new Uint8Array(byteArray).buffer }] };
}

describe('decodeRawBody', () => {
  it('reconstructs plain ASCII bytes unchanged', () => {
    const bytes = Array.from('hello world').map(c => c.charCodeAt(0));
    const result = decodeRawBody(rawOf(bytes));
    expect(result).toBe('hello world');
  });

  it('preserves every byte value of a sequence that is not valid UTF-8', () => {
    // JPEG SOI + APP0 marker start: 0xFF 0xD8 0xFF 0xE0 - not valid UTF-8 on its own
    const bytes = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46];
    const result = decodeRawBody(rawOf(bytes));

    expect(result.length).toBe(bytes.length);
    for (let i = 0; i < bytes.length; i++) {
      expect(result.charCodeAt(i)).toBe(bytes[i]);
    }
  });

  it('preserves bytes across the full 0x00-0xFF range', () => {
    const bytes = Array.from({ length: 256 }, (_, i) => i);
    const result = decodeRawBody(rawOf(bytes));

    expect(result.length).toBe(256);
    for (let i = 0; i < 256; i++) {
      expect(result.charCodeAt(i)).toBe(i);
    }
  });

  it('concatenates multiple raw chunks in order', () => {
    const requestBody = {
      raw: [
        { bytes: new Uint8Array([0x61, 0x62]).buffer }, // 'ab'
        { bytes: new Uint8Array([0x63, 0x64]).buffer }  // 'cd'
      ]
    };
    expect(decodeRawBody(requestBody)).toBe('abcd');
  });

  it('skips a chunk with no bytes rather than throwing', () => {
    const requestBody = { raw: [{ file: 'blob:...' }, { bytes: new Uint8Array([0x61]).buffer }] };
    expect(decodeRawBody(requestBody)).toBe('a');
  });

  it('falls back to URL-encoded formData when there is no raw body', () => {
    const requestBody = { formData: { username: ['wiener'], tags: ['a', 'b'] } };
    expect(decodeRawBody(requestBody)).toBe('username=wiener&tags=a&tags=b');
  });

  it('returns null for a missing or empty request body', () => {
    expect(decodeRawBody(null)).toBeNull();
    expect(decodeRawBody(undefined)).toBeNull();
    expect(decodeRawBody({})).toBeNull();
    expect(decodeRawBody({ raw: [] })).toBeNull();
  });

  it('handles a large body without a call-stack error', () => {
    const bytes = new Uint8Array(200_000).fill(0x41);
    const result = decodeRawBody({ raw: [{ bytes: bytes.buffer }] });
    expect(result.length).toBe(200_000);
    expect(result[0]).toBe('A');
    expect(result[result.length - 1]).toBe('A');
  });
});

describe('buildCapturedRequestRecord', () => {
  it('builds a record with the decoded body and passthrough fields', () => {
    const details = {
      requestId: '42',
      url: 'https://example.com/upload',
      method: 'POST',
      type: 'xmlhttprequest',
      tabId: 7,
      initiator: 'https://example.com',
      requestBody: rawOf([0x61, 0x62, 0x63])
    };

    const record = buildCapturedRequestRecord(details);

    expect(record.requestId).toBe('42');
    expect(record.url).toBe('https://example.com/upload');
    expect(record.method).toBe('POST');
    expect(record.type).toBe('xmlhttprequest');
    expect(record.tabId).toBe(7);
    expect(record.initiator).toBe('https://example.com');
    expect(record.requestBody).toBe('abc');
    expect(typeof record.timeStamp).toBe('number');
  });

  it('builds a record with a null body when there is none to capture', () => {
    const record = buildCapturedRequestRecord({
      requestId: '1', url: 'https://example.com/', method: 'GET', type: 'main_frame', tabId: 1
    });
    expect(record.requestBody).toBeNull();
  });
});
