// Tests for the keyboard shortcut registry and the panel keymap
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  RESERVED_STROKES,
  parseKeys,
  eventStrokes,
  formatKeys,
  validateKeymap,
  createShortcutRegistry
} from '../js/core/shortcuts.js';
import { KEYMAP, TRANSFORM_SHORTCUTS } from '../js/ui/keymap.js';
import { TRANSFORMS } from '../js/ui/selection-transforms.js';
import { setupShortcutHints } from '../js/ui/shortcut-hints.js';

const press = (target, init) => {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
};

describe('the panel keymap', () => {
  it('follows the shortcut rules', () => {
    expect(validateKeymap(KEYMAP)).toEqual([]);
  });

  it('maps every transform shortcut to a known keymap entry and transform', () => {
    for (const [id, action] of Object.entries(TRANSFORM_SHORTCUTS)) {
      expect(KEYMAP[id], id).toBeDefined();
      expect(TRANSFORMS[action], action).toBeTypeOf('function');
    }
  });
});

describe('validateKeymap', () => {
  const entry = (keys) => ({ keys, description: 'x' });

  it('rejects reserved keys with the reason', () => {
    const problems = validateKeymap({ a: entry('Mod+Shift+U'), b: entry('Mod+W'), c: entry('Mod+Shift+P') });
    expect(problems).toHaveLength(3);
    expect(problems[0]).toContain(RESERVED_STROKES['Mod+Shift+KeyU']);
  });

  it('rejects duplicates, leader clashes, bare keys, and missing descriptions', () => {
    expect(validateKeymap({ a: entry('Mod+U'), b: entry('Mod+u') })[0]).toContain('already bound to a');
    expect(validateKeymap({ a: entry('Mod+E'), b: entry('Mod+E U') })[0]).toContain('leader');
    expect(validateKeymap({ a: entry('U') })[0]).toContain('must use Mod');
    expect(validateKeymap({ a: { keys: 'Mod+U' } })[0]).toContain('description');
  });
});

describe('key parsing', () => {
  it('normalizes definitions and events to the same strokes', () => {
    expect(parseKeys('Mod+E Shift+U')).toEqual(['Mod+KeyE', 'Shift+KeyU']);
    expect(parseKeys('Mod+Shift+Period')).toEqual(['Mod+Shift+Period']);
    expect(eventStrokes(new KeyboardEvent('keydown', { code: 'KeyU', key: 'ع', ctrlKey: true }))).toContain('Mod+KeyU');
    expect(eventStrokes(new KeyboardEvent('keydown', { key: 'Enter', code: 'NumpadEnter', ctrlKey: true }))).toContain('Mod+Enter');
    expect(eventStrokes(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true }))).toEqual(['Mod+KeyZ']);
    expect(eventStrokes(new KeyboardEvent('keydown', { code: 'KeyU', ctrlKey: true, metaKey: true }))).toEqual([]);
  });

  it('formats keys for display', () => {
    expect(formatKeys('Mod+E Shift+U')).toBe('Ctrl+E then Shift+U');
    expect(formatKeys('Mod+Shift+Period')).toBe('Ctrl+Shift+Period');
  });
});

describe('createShortcutRegistry', () => {
  const keymap = {
    send: { keys: 'Mod+Enter', description: 'Send' },
    encode: { keys: 'Mod+U', description: 'Encode' },
    'menu.encode': { keys: 'Mod+E U', description: 'URL encode' },
    'menu.decode': { keys: 'Mod+E Shift+U', description: 'URL decode' }
  };
  let registry, editor, other;

  beforeEach(() => {
    document.body.innerHTML = '<textarea id="editor"></textarea><input id="other">';
    editor = document.getElementById('editor');
    other = document.getElementById('other');
    registry = createShortcutRegistry(keymap);
  });

  afterEach(() => registry.destroy());

  it('runs a shortcut and keeps the event from the browser and from DevTools forwarding', () => {
    const run = vi.fn();
    const bubbled = vi.fn();
    document.addEventListener('keydown', bubbled);
    registry.register('encode', { target: editor, run });

    const event = press(editor, { code: 'KeyU', key: 'u', ctrlKey: true });

    expect(run).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
    expect(bubbled).not.toHaveBeenCalled();
    document.removeEventListener('keydown', bubbled);
  });

  it('limits a shortcut to its target and honours when()', () => {
    const run = vi.fn();
    let enabled = false;
    registry.register('encode', { target: editor, when: () => enabled, run });

    expect(press(other, { code: 'KeyU', ctrlKey: true }).defaultPrevented).toBe(false);
    expect(press(editor, { code: 'KeyU', ctrlKey: true }).defaultPrevented).toBe(false);
    enabled = true;
    press(editor, { code: 'KeyU', ctrlKey: true });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('prefers an element-scoped handler and lets a handler decline the key', () => {
    const global = vi.fn();
    const scoped = vi.fn(() => false);
    registry.register('send', { run: global });
    registry.register('send', { target: editor, run: scoped });

    const event = press(editor, { key: 'Enter', code: 'Enter', ctrlKey: true });
    expect(scoped).toHaveBeenCalledTimes(1);
    expect(global).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);

    press(other, { key: 'Enter', code: 'Enter', ctrlKey: true });
    expect(global).toHaveBeenCalledTimes(1);
  });

  it('ignores unbound keys, plain typing, and unregistered handlers', () => {
    const run = vi.fn();
    const unregister = registry.register('encode', { target: editor, run });
    expect(press(editor, { code: 'KeyU', key: 'u' }).defaultPrevented).toBe(false);
    expect(press(editor, { code: 'KeyI', key: 'i', ctrlKey: true }).defaultPrevented).toBe(false);
    unregister();
    expect(press(editor, { code: 'KeyU', ctrlKey: true }).defaultPrevented).toBe(false);
    expect(run).not.toHaveBeenCalled();
    expect(() => registry.register('nope', { run })).toThrow(/keymap/);
  });

  describe('leader keys', () => {
    let encode, decode, pending;

    beforeEach(() => {
      encode = vi.fn();
      decode = vi.fn();
      pending = vi.fn();
      registry.register('menu.encode', { target: editor, run: encode });
      registry.register('menu.decode', { target: editor, run: decode });
      registry.onPendingChange(pending);
    });

    it('announces the options, then runs the chosen one', () => {
      expect(press(editor, { code: 'KeyE', ctrlKey: true }).defaultPrevented).toBe(true);
      expect(pending).toHaveBeenLastCalledWith({
        keys: 'Mod+E',
        anchor: editor,
        options: [
          { id: 'menu.encode', keys: 'U', description: 'URL encode' },
          { id: 'menu.decode', keys: 'Shift+U', description: 'URL decode' }
        ]
      });

      press(editor, { key: 'Shift', code: 'ShiftLeft', shiftKey: true }); // modifier alone keeps waiting
      expect(press(editor, { code: 'KeyU', key: 'U', shiftKey: true }).defaultPrevented).toBe(true);

      expect(decode).toHaveBeenCalledTimes(1);
      expect(encode).not.toHaveBeenCalled();
      expect(pending).toHaveBeenLastCalledWith(null);
    });

    it('cancels on Escape or any other key and swallows that key', () => {
      press(editor, { code: 'KeyE', ctrlKey: true });
      expect(press(editor, { key: 'Escape', code: 'Escape' }).defaultPrevented).toBe(true);
      expect(pending).toHaveBeenLastCalledWith(null);

      press(editor, { code: 'KeyE', ctrlKey: true });
      expect(press(editor, { code: 'KeyX', key: 'x' }).defaultPrevented).toBe(true);
      // Back to normal: the next plain key types as usual.
      expect(press(editor, { code: 'KeyU', key: 'u' }).defaultPrevented).toBe(false);
      expect(encode).not.toHaveBeenCalled();
    });

    it('cancels when the pointer is used', () => {
      press(editor, { code: 'KeyE', ctrlKey: true });
      editor.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      expect(pending).toHaveBeenLastCalledWith(null);
      expect(press(editor, { code: 'KeyU', key: 'u' }).defaultPrevented).toBe(false);
    });

    it('shows and hides the hint popup', () => {
      const remove = setupShortcutHints({ registry });
      const popup = document.querySelector('.shortcut-hints');
      expect(popup.hidden).toBe(true);

      press(editor, { code: 'KeyE', ctrlKey: true });
      expect(popup.hidden).toBe(false);
      expect([...popup.querySelectorAll('.shortcut-hints-row')].map((row) => row.textContent)).toEqual([
        'UURL encode',
        'Shift+UURL decode'
      ]);

      press(editor, { code: 'KeyU', key: 'u' });
      expect(popup.hidden).toBe(true);
      expect(encode).toHaveBeenCalledTimes(1);
      remove();
      expect(document.querySelector('.shortcut-hints')).toBeNull();
    });
  });
});
