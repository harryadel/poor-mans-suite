// Tests for request body fidelity: lossless JSON indentation and sending the captured body
import { describe, it, expect } from 'vitest';
import { formatJsonBody, getCapturedBody, toWireRequestText } from '../js/core/utils/request-body.js';
import { parseRequest } from '../js/network/capture.js';

const HEAD = 'POST /api/items HTTP/1.1\nHost: example.com\nContent-Type: application/json\n\n';

describe('formatJsonBody', () => {
  it('indents like JSON.stringify for ordinary values', () => {
    const body = '{"user":"amy","tags":["a","b"],"nested":{"ok":true,"none":null},"n":-1.5}';

    expect(formatJsonBody(body)).toBe(JSON.stringify(JSON.parse(body), null, 2));
  });

  it('keeps integers beyond 2^53 digit for digit', () => {
    expect(formatJsonBody('{"id":12345678901234567890}')).toBe('{\n  "id": 12345678901234567890\n}');
  });

  it('keeps number spellings', () => {
    expect(formatJsonBody('[1.0,1e400,-0,1E+2,0.10]')).toBe('[\n  1.0,\n  1e400,\n  -0,\n  1E+2,\n  0.10\n]');
  });

  it('keeps string escapes and structural characters inside strings', () => {
    const body = '{"note":"caf\\u00e9 \\/ \\"q\\" \\\\","raw":"{[,:]} \\n"}';

    expect(formatJsonBody(body)).toBe('{\n  "note": "caf\\u00e9 \\/ \\"q\\" \\\\",\n  "raw": "{[,:]} \\n"\n}');
  });

  it('keeps duplicate keys and key order', () => {
    expect(formatJsonBody('{"role":"user","2":"b","1":"a","role":"admin"}'))
      .toBe('{\n  "role": "user",\n  "2": "b",\n  "1": "a",\n  "role": "admin"\n}');
  });

  it('keeps empty containers compact', () => {
    expect(formatJsonBody('{"a":{},"b":[ ],"c":[{}]}')).toBe('{\n  "a": {},\n  "b": [],\n  "c": [\n    {}\n  ]\n}');
    expect(formatJsonBody('[]')).toBe('[]');
  });

  it('re-indents a body that was captured with its own whitespace', () => {
    expect(formatJsonBody('{\r\n\t"a" : 1 ,\r\n\t"b":[ 1 , 2 ]\r\n}\n')).toBe('{\n  "a": 1,\n  "b": [\n    1,\n    2\n  ]\n}');
  });

  it('leaves scalar documents as they are', () => {
    expect(formatJsonBody('"text"')).toBe('"text"');
    expect(formatJsonBody('0')).toBe('0');
    expect(formatJsonBody('null')).toBe('null');
  });

  it('returns anything that is not valid JSON unchanged', () => {
    for (const body of ['user=amy&role=admin', '{"a":1', "{'a':1}", '<x>1</x>', '{"a":1} trailing', '']) {
      expect(formatJsonBody(body)).toBe(body);
    }
    expect(formatJsonBody(undefined)).toBeUndefined();
  });
});

describe('getCapturedBody', () => {
  it('returns the captured body text', () => {
    expect(getCapturedBody({ request: { postData: { text: '{"a":1}' } } })).toBe('{"a":1}');
  });

  it('returns an empty string when there is no body', () => {
    expect(getCapturedBody({ request: {} })).toBe('');
    expect(getCapturedBody(null)).toBe('');
  });
});

describe('toWireRequestText', () => {
  const captured = '{"id":12345678901234567890,"price":1.0}';
  const editorText = HEAD + formatJsonBody(captured);

  it('sends the captured body when the editor body is unedited', () => {
    expect(toWireRequestText(editorText, captured)).toBe(HEAD + captured);
  });

  it('parses to a request whose body is the captured bytes', () => {
    const { options } = parseRequest(toWireRequestText(editorText, captured), true);

    expect(options.body).toBe(captured);
  });

  it('keeps the captured body when only headers or the request line were edited', () => {
    const edited = editorText
      .replace('/api/items', '/api/items?debug=1')
      .replace('Host: example.com', 'Host: example.com\nX-Role: admin');
    const { url, options } = parseRequest(toWireRequestText(edited, captured), true);

    expect(url).toBe('https://example.com/api/items?debug=1');
    expect(options.headers['X-Role']).toBe('admin');
    expect(options.body).toBe(captured);
  });

  it('keeps the original whitespace of a body captured indented', () => {
    const spaced = '{\r\n\t"a" : 1\r\n}\n';

    expect(toWireRequestText(HEAD + formatJsonBody(spaced), spaced)).toBe(HEAD + spaced);
  });

  it('sends an edited body exactly as shown', () => {
    const edited = editorText.replace('1.0', '2.50');

    expect(toWireRequestText(edited, captured)).toBe(edited);
    expect(parseRequest(toWireRequestText(edited, captured), true).options.body)
      .toBe('{\n  "id": 12345678901234567890,\n  "price": 2.50\n}');
  });

  it('sends a body edited into invalid JSON as shown', () => {
    const edited = editorText.replace('"price": 1.0', '"price": §§');

    expect(toWireRequestText(edited, captured)).toBe(edited);
  });

  it('sends a body with trailing text added as shown', () => {
    expect(toWireRequestText(editorText + '\n', captured)).toBe(editorText + '\n');
  });

  it('leaves non-JSON bodies alone', () => {
    const form = 'user=amy&role=admin';
    const text = 'POST /login HTTP/1.1\nHost: example.com\n\n' + form;

    expect(toWireRequestText(text, form)).toBe(text);
  });

  it('leaves requests without a body or without a capture alone', () => {
    const get = 'GET / HTTP/1.1\nHost: example.com';

    expect(toWireRequestText(get, captured)).toBe(get);
    expect(toWireRequestText(get + '\n', captured)).toBe(get + '\n');
    expect(toWireRequestText(get + '\n\n', captured)).toBe(get + '\n\n');
    expect(toWireRequestText(editorText, '')).toBe(editorText);
    expect(toWireRequestText('', captured)).toBe('');
  });

  it('splits at the same blank line as the request parser', () => {
    // A whitespace-only separator line still starts the body.
    const text = 'POST /api/items HTTP/1.1\nHost: example.com\n \t\n' + formatJsonBody(captured);

    expect(parseRequest(toWireRequestText(text, captured), true).options.body).toBe(captured);
  });

  it('maps several captured bodies independently', () => {
    const other = '{"b":[1,2]}';

    expect(toWireRequestText(HEAD + formatJsonBody(other), other)).toBe(HEAD + other);
    expect(toWireRequestText(editorText, captured)).toBe(HEAD + captured);
    expect(toWireRequestText(HEAD + formatJsonBody(other), captured)).toBe(HEAD + formatJsonBody(other));
  });
});
