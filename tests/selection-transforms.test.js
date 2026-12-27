// Tests for the request editor's selection transforms
import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  transformText,
  applyTransformToTextarea,
  applyTransformToEditable
} from '../js/ui/selection-transforms.js';

describe('transformText', () => {
  it('encodes and decodes', () => {
    expect(transformText('url-encode-key', 'a b&c=d')).toBe('a%20b%26c%3Dd');
    expect(transformText('url-encode-key', '../')).toBe('%2E%2E%2F');
    expect(transformText('url-encode-key', "a-b_c.d!~*'()é")).toBe('a-b_c%2Ed%21%7E%2A%27%28%29%C3%A9');
    expect(transformText('url-decode', 'a%20b%26c')).toBe('a b&c');
    expect(transformText('url-encode-all', 'a/')).toBe('%61%2F');
    expect(transformText('url-encode-unicode', 'aé')).toBe('%61%C3%A9');
    expect(transformText('base64-encode', 'héllo')).toBe('aMOpbGxv');
    expect(transformText('base64-decode', 'aMOpbGxv')).toBe('héllo');
  });

  it('returns null for malformed input, empty text, and unknown actions', () => {
    expect(transformText('url-decode', '100%')).toBeNull();
    expect(transformText('base64-decode', '***')).toBeNull();
    expect(transformText('jwt-decode', 'not-a-jwt')).toBeNull();
    expect(transformText('url-encode-key', '')).toBeNull();
    expect(transformText('rot13', 'abc')).toBeNull();
  });
});

describe('applyTransformToTextarea', () => {
  let textarea;

  beforeEach(() => {
    document.body.innerHTML = '<textarea></textarea>';
    textarea = document.querySelector('textarea');
    textarea.value = 'GET /?q=a b&x=1 HTTP/1.1';
    textarea.focus();
  });

  it('replaces only the selection, keeps it selected, and fires input', () => {
    const onInput = vi.fn();
    textarea.addEventListener('input', onInput);
    textarea.setSelectionRange(8, 11);

    expect(applyTransformToTextarea(textarea, 'url-encode-key')).toBe(true);

    expect(textarea.value).toBe('GET /?q=a%20b&x=1 HTTP/1.1');
    expect(textarea.value.substring(textarea.selectionStart, textarea.selectionEnd)).toBe('a%20b');
    expect(onInput).toHaveBeenCalledTimes(1);
  });

  it('round-trips with decode', () => {
    const original = textarea.value;
    textarea.setSelectionRange(8, 15);
    applyTransformToTextarea(textarea, 'url-encode-key');
    applyTransformToTextarea(textarea, 'url-decode');
    expect(textarea.value).toBe(original);
  });

  it('does nothing without a selection or for malformed input', () => {
    textarea.setSelectionRange(5, 5);
    expect(applyTransformToTextarea(textarea, 'url-encode-key')).toBe(false);

    textarea.value = 'rate=100%';
    textarea.setSelectionRange(5, 9);
    expect(applyTransformToTextarea(textarea, 'url-decode')).toBe(false);
    expect(textarea.value).toBe('rate=100%');
  });
});

describe('applyTransformToEditable', () => {
  let editor;

  const select = (startNode, startOffset, endNode, endOffset) => {
    const range = document.createRange();
    range.setStart(startNode, startOffset);
    range.setEnd(endNode, endOffset);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  };

  beforeEach(() => {
    document.body.innerHTML =
      '<div id="editor" contenteditable="true"><span class="m">GET</span> <span class="p">/?q=a b</span><span class="p">&amp;x=1</span> HTTP/1.1</div><p id="outside">a b</p>';
    editor = document.getElementById('editor');
  });

  it('replaces a selection spanning highlight spans and keeps it selected', () => {
    const [, first, second] = editor.querySelectorAll('span');
    const beforeChange = vi.fn();
    select(first.firstChild, 4, second.firstChild, 2); // "a b&x"

    expect(applyTransformToEditable(editor, 'url-encode-key', beforeChange)).toBe(true);

    expect(editor.textContent).toBe('GET /?q=a%20b%26x=1 HTTP/1.1');
    expect(window.getSelection().toString()).toBe('a%20b%26x');
    expect(beforeChange).toHaveBeenCalledTimes(1);
  });

  it('round-trips with decode', () => {
    const original = editor.textContent;
    const first = editor.querySelectorAll('span')[1];
    select(first.firstChild, 4, first.firstChild, 7);
    applyTransformToEditable(editor, 'url-encode-key');
    applyTransformToEditable(editor, 'url-decode');
    expect(editor.textContent).toBe(original);
  });

  it('ignores a collapsed selection, a selection outside the editor, and malformed input', () => {
    const beforeChange = vi.fn();
    const first = editor.querySelectorAll('span')[1];
    const original = editor.innerHTML;

    select(first.firstChild, 2, first.firstChild, 2);
    expect(applyTransformToEditable(editor, 'url-encode-key', beforeChange)).toBe(false);

    const outside = document.getElementById('outside');
    select(outside.firstChild, 0, outside.firstChild, 3);
    expect(applyTransformToEditable(editor, 'url-encode-key', beforeChange)).toBe(false);
    expect(outside.textContent).toBe('a b');

    first.firstChild.textContent = '/?q=100%';
    select(first.firstChild, 4, first.firstChild, 8);
    expect(applyTransformToEditable(editor, 'url-decode', beforeChange)).toBe(false);

    expect(editor.innerHTML).toBe(original.replace('/?q=a b', '/?q=100%'));
    expect(beforeChange).not.toHaveBeenCalled();
  });
});
