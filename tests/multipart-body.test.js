// Tests for multipart body fidelity: recovering a file upload's true
// captured bytes when chrome.devtools.network's HAR capture dropped them.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  isMultipartContentType,
  getCapturedMultipartBody,
  toWireMultipartBody,
  hasEmptyFilePart,
  listMultipartFileParts,
  listEmptyFileParts,
  applyMultipartFileContents
} from '../js/core/utils/multipart-body.js';
import { byteStringToBytes } from '../js/core/utils/byte-string.js';
import { parseRequest } from '../js/network/capture.js';
import { recordRawCapture, clearRawCaptureCache } from '../js/network/raw-body-cache.js';

const CAPTURED_BODY =
  '------BOUNDARY\r\n' +
  'Content-Disposition: form-data; name="avatar"; filename="shell.php"\r\n' +
  'Content-Type: application/octet-stream\r\n\r\n' +
  '\xff\xd8\xff\xe0PHPBYTES\r\n' + // stand-in binary-safe (latin1) "file content"
  '------BOUNDARY\r\n' +
  'Content-Disposition: form-data; name="csrf"\r\n\r\n' +
  'abc123\r\n' +
  '------BOUNDARY--';

function makeRequest({ method = 'POST', url = 'https://example.com/my-account/avatar', capturedAt = Date.now(), tabId } = {}) {
  return {
    capturedAt,
    ...(tabId !== undefined ? { tabId } : {}),
    request: {
      method,
      url,
      headers: [{ name: 'Content-Type', value: 'multipart/form-data; boundary=----BOUNDARY' }]
    }
  };
}

describe('isMultipartContentType', () => {
  it('recognizes multipart/form-data with parameters', () => {
    expect(isMultipartContentType('multipart/form-data; boundary=----X')).toBe(true);
    expect(isMultipartContentType('Multipart/Form-Data;boundary=X')).toBe(true);
  });

  it('rejects other content types and non-strings', () => {
    expect(isMultipartContentType('application/json')).toBe(false);
    expect(isMultipartContentType(null)).toBe(false);
    expect(isMultipartContentType(undefined)).toBe(false);
  });
});

describe('getCapturedMultipartBody', () => {
  const inspectedTabId = 99;

  beforeEach(() => {
    clearRawCaptureCache();
    global.chrome = { devtools: { inspectedWindow: { tabId: inspectedTabId } } };
  });

  afterEach(() => {
    delete global.chrome;
  });

  it('returns the cached raw body for a matching multipart request', () => {
    const request = makeRequest();
    recordRawCapture({
      method: request.request.method,
      url: request.request.url,
      tabId: inspectedTabId,
      timeStamp: request.capturedAt,
      requestBody: CAPTURED_BODY
    });

    expect(getCapturedMultipartBody(request)).toBe(CAPTURED_BODY);
  });

  it('matches a request carrying its source tab id, such as another tab capture', () => {
    const request = makeRequest({ tabId: 7 });
    recordRawCapture({
      method: request.request.method,
      url: request.request.url,
      tabId: 7,
      timeStamp: request.capturedAt,
      requestBody: CAPTURED_BODY
    });

    expect(getCapturedMultipartBody(request)).toBe(CAPTURED_BODY);
  });

  it('returns null when the request is not multipart', () => {
    const request = makeRequest();
    request.request.headers = [{ name: 'Content-Type', value: 'application/json' }];
    recordRawCapture({
      method: request.request.method, url: request.request.url, tabId: inspectedTabId,
      timeStamp: request.capturedAt, requestBody: CAPTURED_BODY
    });

    expect(getCapturedMultipartBody(request)).toBeNull();
  });

  it('returns null when no raw capture matches', () => {
    expect(getCapturedMultipartBody(makeRequest())).toBeNull();
  });

  it('returns null for a request with no headers at all', () => {
    expect(getCapturedMultipartBody({ capturedAt: Date.now(), request: { method: 'POST', url: 'https://x/', headers: [] } })).toBeNull();
  });
});

describe('toWireMultipartBody', () => {
  it('substitutes the pristine captured body when the editor body matches modulo line endings, and flags it raw', () => {
    const editorText =
      'POST /my-account/avatar HTTP/1.1\nHost: example.com\nContent-Type: multipart/form-data; boundary=----BOUNDARY\n\n' +
      CAPTURED_BODY.replace(/\r\n/g, '\n'); // simulates the contenteditable editor's innerText collapse

    const result = toWireMultipartBody(editorText, CAPTURED_BODY);

    expect(result.text.endsWith(CAPTURED_BODY)).toBe(true);
    expect(result.text).toContain('\r\n'); // real CRLF restored, not just the collapsed \n
    expect(result.raw).toBe(true);
  });

  it('returns the editor text unchanged, not raw, when the body was edited', () => {
    const editorText =
      'POST /my-account/avatar HTTP/1.1\nHost: example.com\n\n' +
      CAPTURED_BODY.replace(/\r\n/g, '\n').replace('abc123', 'edited-value');

    expect(toWireMultipartBody(editorText, CAPTURED_BODY)).toEqual({ text: editorText, raw: false });
  });

  it('returns the request text unchanged, not raw, when there is no captured body', () => {
    const editorText = 'POST / HTTP/1.1\nHost: example.com\n\nsomebody';
    expect(toWireMultipartBody(editorText, null)).toEqual({ text: editorText, raw: false });
    expect(toWireMultipartBody(editorText, '')).toEqual({ text: editorText, raw: false });
  });

  it('returns non-string request text unchanged, not raw', () => {
    expect(toWireMultipartBody(undefined, CAPTURED_BODY)).toEqual({ text: undefined, raw: false });
  });

  it('returns the request text unchanged, not raw, when there is no body separator', () => {
    const headersOnly = 'GET / HTTP/1.1\nHost: example.com';
    expect(toWireMultipartBody(headersOnly, CAPTURED_BODY)).toEqual({ text: headersOnly, raw: false });
  });
});

describe('hasEmptyFilePart', () => {
  const CONTENT_TYPE = 'multipart/form-data; boundary=----BOUNDARY';

  it('detects a file part with no content', () => {
    const body =
      '------BOUNDARY\r\n' +
      'Content-Disposition: form-data; name="avatar"; filename="shell.php"\r\n' +
      'Content-Type: application/octet-stream\r\n\r\n\r\n' +
      '------BOUNDARY--';

    expect(hasEmptyFilePart(body, CONTENT_TYPE)).toBe(true);
  });

  it('does not flag a file part that has content', () => {
    expect(hasEmptyFilePart(CAPTURED_BODY, CONTENT_TYPE)).toBe(false);
  });

  it('does not flag a text field with no content (no filename=)', () => {
    const body =
      '------BOUNDARY\r\n' +
      'Content-Disposition: form-data; name="comment"\r\n\r\n\r\n' +
      '------BOUNDARY--';

    expect(hasEmptyFilePart(body, CONTENT_TYPE)).toBe(false);
  });

  it('returns false for a non-multipart content type', () => {
    expect(hasEmptyFilePart(CAPTURED_BODY, 'application/json')).toBe(false);
  });

  it('returns false when the content type has no boundary', () => {
    expect(hasEmptyFilePart(CAPTURED_BODY, 'multipart/form-data')).toBe(false);
  });

  it('returns false for non-string body text', () => {
    expect(hasEmptyFilePart(undefined, CONTENT_TYPE)).toBe(false);
    expect(hasEmptyFilePart(null, CONTENT_TYPE)).toBe(false);
  });
});


const EMPTY_UPLOAD_BODY =
    '------BOUNDARY\r\n' +
    'Content-Disposition: form-data; name="csrf"\r\n\r\n' +
    'abc123\r\n' +
    '------BOUNDARY\r\n' +
    'Content-Disposition: form-data; name="avatar"; filename="shell.php"\r\n' +
    'Content-Type: application/octet-stream\r\n\r\n\r\n' +
    '------BOUNDARY--';

const FILE_BYTES = '\x00\xff\xd8\x0a\x0d\x80\x41'; // invalid UTF-8, lone 0x0A/0x0D included

function requestWithBody(body, lineEnding = '\n') {
    return [
        'POST /my-account/avatar HTTP/1.1',
        'Host: example.com',
        'Content-Type: multipart/form-data; boundary=----BOUNDARY',
        '',
        body
    ].join(lineEnding);
}

describe('listMultipartFileParts / listEmptyFileParts', () => {
    const CONTENT_TYPE = 'multipart/form-data; boundary=----BOUNDARY';

    it('lists file parts with filenames and empty state, ignoring text fields', () => {
        const parts = listMultipartFileParts(EMPTY_UPLOAD_BODY, CONTENT_TYPE);
        expect(parts).toEqual([{ index: 0, filename: 'shell.php', hasContent: false }]);

        const captured = listMultipartFileParts(CAPTURED_BODY, CONTENT_TYPE);
        expect(captured).toEqual([{ index: 0, filename: 'shell.php', hasContent: true }]);
    });

    it('returns only empty file parts', () => {
        expect(listEmptyFileParts(EMPTY_UPLOAD_BODY, CONTENT_TYPE)).toEqual([
            { index: 0, filename: 'shell.php', hasContent: false }
        ]);
        expect(listEmptyFileParts(CAPTURED_BODY, CONTENT_TYPE)).toEqual([]);
    });

    it('detects empty uploads with LF-only collapsed line endings too', () => {
        const lfBody = EMPTY_UPLOAD_BODY.replace(/\r\n/g, '\n');
        expect(listEmptyFileParts(lfBody, CONTENT_TYPE)).toEqual([
            { index: 0, filename: 'shell.php', hasContent: false }
        ]);
    });
});

describe('applyMultipartFileContents', () => {
    const CONTENT_TYPE = 'multipart/form-data; boundary=----BOUNDARY';

    it('inserts user-supplied bytes into the matching file part only', () => {
        const result = applyMultipartFileContents(EMPTY_UPLOAD_BODY, CONTENT_TYPE, [
            { index: 0, filename: 'shell.php', bytes: FILE_BYTES }
        ]);

        const expected =
            '------BOUNDARY\r\n' +
            'Content-Disposition: form-data; name="csrf"\r\n\r\n' +
            'abc123\r\n' +
            '------BOUNDARY\r\n' +
            'Content-Disposition: form-data; name="avatar"; filename="shell.php"\r\n' +
            'Content-Type: application/octet-stream\r\n\r\n' +
            FILE_BYTES + '\r\n' +
            '------BOUNDARY--';
        expect(result).toBe(expected);
        expect(listEmptyFileParts(result, CONTENT_TYPE)).toEqual([]);
    });

    it('skips an attachment whose filename no longer matches the part', () => {
        const result = applyMultipartFileContents(EMPTY_UPLOAD_BODY, CONTENT_TYPE, [
            { index: 0, filename: 'other.png', bytes: FILE_BYTES }
        ]);
        expect(result).toBe(EMPTY_UPLOAD_BODY);
    });

    it('replaces by file-part index even when an earlier file part has content', () => {
        const twoFiles =
            '------BOUNDARY\r\n' +
            'Content-Disposition: form-data; name="a"; filename="a.txt"\r\n\r\n' +
            'first\r\n' +
            '------BOUNDARY\r\n' +
            'Content-Disposition: form-data; name="b"; filename="b.bin"\r\n\r\n\r\n' +
            '------BOUNDARY--';
        const result = applyMultipartFileContents(twoFiles, CONTENT_TYPE, [
            { index: 1, filename: 'b.bin', bytes: FILE_BYTES }
        ]);
        expect(result).toContain('first\r\n');
        expect(result).toContain('\r\n\r\n' + FILE_BYTES + '\r\n------BOUNDARY--');
        expect(listMultipartFileParts(result, CONTENT_TYPE)).toEqual([
            { index: 0, filename: 'a.txt', hasContent: true },
            { index: 1, filename: 'b.bin', hasContent: true }
        ]);
    });
});

describe('toWireMultipartBody with user-attached files', () => {
    const CONTENT_TYPE = 'multipart/form-data; boundary=----BOUNDARY';

    it('injects attached file bytes into an unedited captured body and marks it raw', () => {
        const editorText = requestWithBody(EMPTY_UPLOAD_BODY.replace(/\r\n/g, '\n'));
        const result = toWireMultipartBody(editorText, EMPTY_UPLOAD_BODY, [
            { index: 0, filename: 'shell.php', bytes: FILE_BYTES }
        ]);

        expect(result.raw).toBe(true);
        expect(result.text.endsWith('\r\n\r\n' + FILE_BYTES + '\r\n------BOUNDARY--')).toBe(true);

        const parsed = parseRequest(result.text, false, { rawMultipartBody: result.raw });
        expect(parsed.options.body).toBeInstanceOf(Uint8Array);
        const sent = Array.from(parsed.options.body).map(b => String.fromCharCode(b)).join('');
        expect(sent).toContain('\r\n\r\n' + FILE_BYTES + '\r\n------BOUNDARY--');
        expect(listEmptyFileParts(sent, CONTENT_TYPE)).toEqual([]);
    });

    it('works without a captured body, turning an LF editor body into CRLF bytes', () => {
        const editorText = requestWithBody(EMPTY_UPLOAD_BODY.replace(/\r\n/g, '\n'));
        const result = toWireMultipartBody(editorText, null, [
            { index: 0, filename: 'shell.php', bytes: FILE_BYTES }
        ]);

        expect(result.raw).toBe(true);
        const body = result.text.split('\n\n')[1];
        expect(body).toContain('\r\nContent-Disposition: form-data; name="avatar"');
        expect(body).toContain('\r\n\r\n' + FILE_BYTES + '\r\n------BOUNDARY--');
    });

    it('applies attached files even when the editor body was edited, preserving the edit', () => {
        const editedEditorText = requestWithBody(
            EMPTY_UPLOAD_BODY.replace('abc123', 'edited-token').replace(/\r\n/g, '\n')
        );
        const result = toWireMultipartBody(editedEditorText, EMPTY_UPLOAD_BODY, [
            { index: 0, filename: 'shell.php', bytes: FILE_BYTES }
        ]);

        expect(result.raw).toBe(true);
        expect(result.text).toContain('edited-token');
        expect(result.text).toContain('\r\n\r\n' + FILE_BYTES + '\r\n------BOUNDARY--');
    });

    it('leaves the result unchanged when none of the attachments match a file part', () => {
        const editorText = requestWithBody(EMPTY_UPLOAD_BODY.replace(/\r\n/g, '\n'));
        const baseline = toWireMultipartBody(editorText, EMPTY_UPLOAD_BODY);
        const result = toWireMultipartBody(editorText, EMPTY_UPLOAD_BODY, [
            { index: 0, filename: 'wrong.bin', bytes: FILE_BYTES }
        ]);
        expect(result).toEqual(baseline);
        expect(listEmptyFileParts(parseRequest(result.text, false, { rawMultipartBody: result.raw }).bodyText, CONTENT_TYPE))
            .toHaveLength(1);
    });
});
