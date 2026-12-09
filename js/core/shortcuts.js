// Keyboard shortcut registry.
//
// Every shortcut is declared once in a keymap (see js/ui/keymap.js) and dispatched from a
// single capture-phase keydown listener. DevTools forwards its own global shortcuts from a
// bubble-phase listener on the panel document, so a shortcut handled here never reaches it.
//
// Key syntax: steps separated by spaces, each step `[Mod+][Shift+][Alt+]Key`.
//   'Mod+U'        one step. Mod is Cmd on macOS and Ctrl elsewhere.
//   'Mod+E Shift+U' a leader step followed by a second key.
// Letters, digits and punctuation names (Period, Comma, ...) match the physical key, so the
// shortcuts stay put on non-Latin layouts. Named keys such as Enter match the produced key.

/**
 * Key strokes a shortcut may never use, with the reason. Stored in normalized form.
 */
export const RESERVED_STROKES = {
    // The browser handles these before the page and they cannot be intercepted.
    'Mod+KeyN': 'browser: new window',
    'Mod+KeyT': 'browser: new tab',
    'Mod+KeyW': 'browser: close tab',
    'Mod+KeyQ': 'browser: quit',
    'Mod+Shift+KeyN': 'browser: new incognito window',
    'Mod+Shift+KeyT': 'browser: reopen closed tab',
    'Mod+Shift+KeyW': 'browser: close window',
    'Mod+Shift+KeyQ': 'browser: quit',
    // Linux input methods take this for Unicode code point entry before the page sees it.
    'Mod+Shift+KeyU': 'Linux input methods: Unicode entry',
    // DevTools shortcuts people rely on while the panel has focus.
    'Mod+KeyP': 'DevTools: open file',
    'Mod+Shift+KeyP': 'DevTools: command menu',
    'Mod+Shift+KeyC': 'DevTools: inspect element',
    'Mod+Shift+KeyI': 'DevTools: close DevTools',
    'Mod+Shift+KeyJ': 'DevTools: close DevTools',
    'Mod+Shift+KeyM': 'DevTools: device mode',
    'Mod+Shift+KeyD': 'DevTools: dock side',
    'Mod+KeyR': 'DevTools: reload inspected page',
    'Mod+Shift+KeyR': 'DevTools: hard reload inspected page',
    'Mod+KeyF': 'find',
    'Mod+BracketLeft': 'DevTools: previous panel',
    'Mod+BracketRight': 'DevTools: next panel',
    'Mod+Backquote': 'DevTools: focus console',
    'F12': 'DevTools: close DevTools',
    // Text editing basics.
    'Mod+KeyA': 'select all',
    'Mod+KeyC': 'copy',
    'Mod+KeyX': 'cut',
    'Mod+KeyV': 'paste'
};

const MODIFIER_KEYS = new Set(['Control', 'Shift', 'Alt', 'Meta', 'AltGraph', 'OS']);

function isMacPlatform() {
    return typeof navigator !== 'undefined' && String(navigator.platform).toUpperCase().indexOf('MAC') >= 0;
}

function normalizeKeyToken(token) {
    if (/^[a-z]$/i.test(token)) return `Key${token.toUpperCase()}`;
    if (/^[0-9]$/.test(token)) return `Digit${token}`;
    return token;
}

function strokeString({ mod, shift, alt, key }) {
    return `${mod ? 'Mod+' : ''}${shift ? 'Shift+' : ''}${alt ? 'Alt+' : ''}${key}`;
}

/**
 * Parses a key definition such as 'Mod+E Shift+U' into normalized stroke strings.
 * @returns {string[]} e.g. ['Mod+KeyE', 'Shift+KeyU']
 */
export function parseKeys(keys) {
    return String(keys).trim().split(/\s+/).map((step) => {
        const parts = step.split('+');
        const key = parts.pop();
        const mods = new Set(parts);
        return strokeString({
            mod: mods.has('Mod'),
            shift: mods.has('Shift'),
            alt: mods.has('Alt'),
            key: normalizeKeyToken(key)
        });
    });
}

/**
 * Normalized stroke candidates for a keydown event. Physical position first, then the
 * produced key so named keys (Enter) and events without a code still match.
 * @returns {string[]}
 */
export function eventStrokes(event) {
    const mac = isMacPlatform();
    const mod = mac ? event.metaKey : event.ctrlKey;
    // The other platform's modifier means this is some other combination.
    if (mac ? event.ctrlKey : event.metaKey) return [];

    const names = [];
    if (event.code) names.push(event.code);
    if (typeof event.key === 'string' && event.key) {
        names.push(event.key.length === 1 ? normalizeKeyToken(event.key) : event.key);
    }
    return [...new Set(names)].map((key) => strokeString({ mod, shift: event.shiftKey, alt: event.altKey, key }));
}

/**
 * Human-readable form of a key definition, e.g. 'Ctrl+E then Shift+U' or '⌘U'.
 */
export function formatKeys(keys) {
    const mac = isMacPlatform();
    return parseKeys(keys).map((stroke) => {
        const parts = stroke.split('+');
        const key = parts.pop().replace(/^Key|^Digit/, '');
        const names = parts.map((p) => {
            if (p === 'Mod') return mac ? '⌘' : 'Ctrl';
            if (p === 'Shift') return mac ? '⇧' : 'Shift';
            return mac ? '⌥' : 'Alt';
        });
        return mac ? names.join('') + key : [...names, key].join('+');
    }).join(' then ');
}

/**
 * Checks a keymap for bindings that break the shortcut rules.
 * @param {Object<string, {keys: string, description: string}>} keymap
 * @returns {string[]} One message per problem; empty when the keymap is sound
 */
export function validateKeymap(keymap) {
    const problems = [];
    const seen = new Map(); // full sequence -> id
    const firstStrokes = new Map(); // first stroke -> { id, length }

    for (const [id, def] of Object.entries(keymap)) {
        if (!def || !def.keys || !def.description) {
            problems.push(`${id}: needs both keys and a description`);
            continue;
        }
        const strokes = parseKeys(def.keys);
        if (strokes.length > 2) problems.push(`${id}: at most two steps are supported`);

        const first = strokes[0];
        if (RESERVED_STROKES[first]) {
            problems.push(`${id}: ${def.keys} is reserved (${RESERVED_STROKES[first]})`);
        }
        if (!first.startsWith('Mod+') && !/^(Shift\+|Alt\+)*F\d+$/.test(first)) {
            problems.push(`${id}: the first step must use Mod so it cannot fire while typing`);
        }

        const sequence = strokes.join(' ');
        if (seen.has(sequence)) {
            problems.push(`${id}: ${def.keys} is already bound to ${seen.get(sequence)}`);
        }
        seen.set(sequence, id);

        const other = firstStrokes.get(first);
        if (other && (other.length === 1) !== (strokes.length === 1)) {
            problems.push(`${id}: ${first} is both a shortcut and a leader key (see ${other.id})`);
        }
        if (!other) firstStrokes.set(first, { id, length: strokes.length });
    }
    return problems;
}

/**
 * Creates a registry that dispatches the shortcuts of a keymap.
 * @param {Object<string, {keys: string, description: string}>} keymap
 * @param {{ target?: EventTarget }} [options] Where to listen; defaults to `document`
 */
export function createShortcutRegistry(keymap, { target } = {}) {
    const parsed = new Map(); // id -> strokes[]
    for (const [id, def] of Object.entries(keymap)) parsed.set(id, parseKeys(def.keys));

    const handlers = new Map(); // id -> Set<{ target, when, run }>
    const pendingListeners = new Set();
    let pending = null; // { stroke, candidates: [{ id, handler }] }
    let listening = false;

    const root = () => target || document;

    function setPending(next) {
        pending = next;
        const detail = next ? {
            keys: keymap[next.candidates[0].id].keys.trim().split(/\s+/)[0],
            anchor: next.anchor,
            options: [...new Set(next.candidates.map((c) => c.id))].map((id) => ({
                id,
                keys: keymap[id].keys.trim().split(/\s+/).slice(1).join(' '),
                description: keymap[id].description
            }))
        } : null;
        pendingListeners.forEach((listener) => listener(detail));
    }

    // Handlers bound to an element only apply while the event comes from inside it.
    function activeHandlers(id, event) {
        const result = [];
        for (const handler of handlers.get(id) || []) {
            const scope = typeof handler.target === 'function' ? handler.target() : handler.target;
            if (scope && !(event.target instanceof Node && scope.contains(event.target))) continue;
            if (handler.when && !handler.when(event)) continue;
            result.push(handler);
        }
        // Element-scoped handlers win over panel-wide ones.
        return result.sort((a, b) => Number(Boolean(b.target)) - Number(Boolean(a.target)));
    }

    function candidatesFor(strokes, stepIndex, pool) {
        const result = [];
        for (const { id, handler } of pool) {
            if (strokes.includes(parsed.get(id)[stepIndex])) result.push({ id, handler });
        }
        return result;
    }

    function swallow(event) {
        event.preventDefault();
        event.stopPropagation();
    }

    function onKeydown(event) {
        if (MODIFIER_KEYS.has(event.key)) return;
        const strokes = eventStrokes(event);

        if (pending) {
            const matches = candidatesFor(strokes, 1, pending.candidates);
            setPending(null);
            // The key after a leader is always consumed, so a miss never types into the editor.
            swallow(event);
            if (matches.length) matches[0].handler.run(event);
            return;
        }
        if (!strokes.length) return;

        const pool = [];
        for (const id of parsed.keys()) {
            for (const handler of activeHandlers(id, event)) pool.push({ id, handler });
        }
        const matches = candidatesFor(strokes, 0, pool);
        if (!matches.length) return;

        const sequences = matches.filter(({ id }) => parsed.get(id).length > 1);
        if (sequences.length) {
            swallow(event);
            setPending({ stroke: parsed.get(sequences[0].id)[0], candidates: sequences, anchor: event.target });
            return;
        }

        // A handler that returns false declines the key and lets it through.
        if (matches[0].handler.run(event) !== false) swallow(event);
    }

    const cancelPending = () => { if (pending) setPending(null); };

    function listen() {
        if (listening) return;
        listening = true;
        root().addEventListener('keydown', onKeydown, true);
        root().addEventListener('mousedown', cancelPending, true);
        root().addEventListener('focusout', cancelPending, true);
    }

    return {
        /**
         * Attaches behavior to a keymap entry.
         * @param {string} id Keymap id
         * @param {{ target?: Element|Function, when?: Function, run: Function }} handler
         *   `target` limits the shortcut to events from inside that element.
         * @returns {Function} Removes the handler
         */
        register(id, handler) {
            if (!parsed.has(id)) throw new Error(`Unknown shortcut "${id}". Add it to the keymap first.`);
            if (!handlers.has(id)) handlers.set(id, new Set());
            handlers.get(id).add(handler);
            listen();
            return () => handlers.get(id).delete(handler);
        },

        /**
         * Subscribes to leader-key state: called with `{ keys, anchor, options }` while a
         * second key is awaited and with `null` when that ends.
         * @returns {Function} Unsubscribes
         */
        onPendingChange(listener) {
            pendingListeners.add(listener);
            return () => pendingListeners.delete(listener);
        },

        /** Display label for a keymap entry, e.g. 'Ctrl+U'. */
        label(id) {
            return formatKeys(keymap[id].keys);
        },

        destroy() {
            handlers.clear();
            pendingListeners.clear();
            pending = null;
            if (!listening) return;
            listening = false;
            root().removeEventListener('keydown', onKeydown, true);
            root().removeEventListener('mousedown', cancelPending, true);
            root().removeEventListener('focusout', cancelPending, true);
        }
    };
}
