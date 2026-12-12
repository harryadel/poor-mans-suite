// Tests for the raw-captured-body cache used to recover a multipart file
// upload's true bytes at Send/Bulk Replay time.
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { recordRawCapture, matchRawCapture, clearRawCaptureCache } from '../js/network/raw-body-cache.js';

describe('raw-body-cache', () => {
  beforeEach(() => {
    clearRawCaptureCache();
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('matches a recorded capture by method, url and tab', () => {
    recordRawCapture({
      method: 'POST', url: 'https://example.com/upload', tabId: 5,
      timeStamp: Date.now(), requestBody: 'captured-body'
    });

    expect(matchRawCapture({ method: 'POST', url: 'https://example.com/upload', tabId: 5, capturedAt: Date.now() }))
      .toBe('captured-body');
  });

  it('does not match a different method, url or tab', () => {
    recordRawCapture({ method: 'POST', url: 'https://example.com/upload', tabId: 5, timeStamp: Date.now(), requestBody: 'body' });

    expect(matchRawCapture({ method: 'GET', url: 'https://example.com/upload', tabId: 5, capturedAt: Date.now() })).toBeNull();
    expect(matchRawCapture({ method: 'POST', url: 'https://example.com/other', tabId: 5, capturedAt: Date.now() })).toBeNull();
    expect(matchRawCapture({ method: 'POST', url: 'https://example.com/upload', tabId: 6, capturedAt: Date.now() })).toBeNull();
  });

  it('does not match outside the time window', () => {
    recordRawCapture({ method: 'POST', url: 'https://example.com/upload', tabId: 5, timeStamp: Date.now(), requestBody: 'body' });

    vi.advanceTimersByTime(10_000); // past the 5s match window

    expect(matchRawCapture({ method: 'POST', url: 'https://example.com/upload', tabId: 5, capturedAt: Date.now() })).toBeNull();
  });

  it('does not consume an entry: it can be looked up more than once', () => {
    recordRawCapture({ method: 'POST', url: 'https://example.com/upload', tabId: 5, timeStamp: Date.now(), requestBody: 'body' });

    const query = { method: 'POST', url: 'https://example.com/upload', tabId: 5, capturedAt: Date.now() };
    expect(matchRawCapture(query)).toBe('body');
    expect(matchRawCapture(query)).toBe('body');
    expect(matchRawCapture(query)).toBe('body');
  });

  it('picks the closest-in-time match when several share method, url and tab', () => {
    recordRawCapture({ method: 'POST', url: 'https://example.com/upload', tabId: 5, timeStamp: 1_000_000, requestBody: 'first' });
    vi.advanceTimersByTime(1000);
    recordRawCapture({ method: 'POST', url: 'https://example.com/upload', tabId: 5, timeStamp: Date.now(), requestBody: 'second' });

    expect(matchRawCapture({ method: 'POST', url: 'https://example.com/upload', tabId: 5, capturedAt: Date.now() }))
      .toBe('second');
  });

  it('prunes entries older than the max age', () => {
    recordRawCapture({ method: 'POST', url: 'https://example.com/upload', tabId: 5, timeStamp: Date.now(), requestBody: 'body' });

    vi.advanceTimersByTime(61_000); // past the 60s max age
    recordRawCapture({ method: 'POST', url: 'https://example.com/other', tabId: 5, timeStamp: Date.now(), requestBody: 'other' });

    expect(matchRawCapture({ method: 'POST', url: 'https://example.com/upload', tabId: 5, capturedAt: Date.now() })).toBeNull();
  });

  it('ignores a capture with no decodable body', () => {
    recordRawCapture({ method: 'POST', url: 'https://example.com/upload', tabId: 5, timeStamp: Date.now(), requestBody: null });
    expect(matchRawCapture({ method: 'POST', url: 'https://example.com/upload', tabId: 5, capturedAt: Date.now() })).toBeNull();
  });

  it('returns null for a query missing method or url', () => {
    expect(matchRawCapture({ method: 'POST', tabId: 5, capturedAt: Date.now() })).toBeNull();
    expect(matchRawCapture({ url: 'https://example.com/upload', tabId: 5, capturedAt: Date.now() })).toBeNull();
  });
});
