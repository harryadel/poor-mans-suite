import { beforeEach, describe, expect, it, vi } from 'vitest';

const uiMocks = vi.hoisted(() => ({ elements: {} }));

vi.mock('../js/ui/main-ui.js', () => ({ elements: uiMocks.elements }));

import { state } from '../js/core/state.js';
import { addPreviewBase, refreshActivePreview, updatePreview } from '../js/ui/request-editor.js';

const PAGE = '<!DOCTYPE html>\n<html lang="en"><head><link rel="stylesheet" href="/style.css"></head>' +
    '<body><img src="img/logo.png"></body></html>';

function rawResponse(body) {
    return `HTTP/1.1 200 OK\ncontent-type: text/html\n\n${body}`;
}

function parse(html) {
    return new DOMParser().parseFromString(html, 'text/html');
}

describe('addPreviewBase', () => {
    it('points relative URLs at the site the response came from', () => {
        const doc = parse(addPreviewBase(PAGE, 'https://shop.test/shop/page'));

        expect(doc.querySelector('img').src).toBe('https://shop.test/shop/img/logo.png');
        expect(doc.querySelector('link').href).toBe('https://shop.test/style.css');
        expect(doc.documentElement.lang).toBe('en');
    });

    it('keeps the doctype first so the page stays in standards mode', () => {
        const withBase = addPreviewBase(`<!-- banner -->\n${PAGE}`, 'https://shop.test/');

        expect(withBase.startsWith('<!-- banner -->\n<!DOCTYPE html><base href="https://shop.test/">')).toBe(true);
        expect(parse(withBase).compatMode).toBe('CSS1Compat');
    });

    it('prepends the base when the page has no doctype', () => {
        const withBase = addPreviewBase('<html><body><img src="/a.png"></body></html>', 'http://shop.test/x');

        expect(withBase.startsWith('<base href="http://shop.test/x"><html>')).toBe(true);
        expect(parse(withBase).querySelector('img').src).toBe('http://shop.test/a.png');
    });

    it('escapes the URL for use inside the attribute', () => {
        const withBase = addPreviewBase(PAGE, 'https://shop.test/p?a=1&b="2"');

        expect(withBase).toContain('<base href="https://shop.test/p?a=1&amp;b=&quot;2&quot;">');
        expect(parse(withBase).querySelectorAll('base')).toHaveLength(1);
    });

    it("resolves the page's own base against the document URL", () => {
        const page = '<!DOCTYPE html><html><head><base href="/app/"></head><body><img src="logo.png"></body></html>';
        const doc = parse(addPreviewBase(page, 'https://shop.test/shop/page'));

        expect(doc.querySelector('base').getAttribute('href')).toBe('https://shop.test/app/');
        expect(doc.querySelector('img').src).toBe('https://shop.test/app/logo.png');
    });

    it("keeps the page's own absolute base", () => {
        const page = '<html><head><base href="https://cdn.test/assets/"></head><body></body></html>';

        expect(addPreviewBase(page, 'https://shop.test/')).toContain('<base href="https://cdn.test/assets/">');
    });

    it('falls back to the document URL when the page declares an unusable base', () => {
        const page = '<html><head><base href="javascript:void(0)"></head><body></body></html>';

        expect(addPreviewBase(page, 'https://shop.test/')).toContain('<base href="https://shop.test/">');
    });
});

describe('response preview', () => {
    let iframe;
    let previewView;

    beforeEach(() => {
        iframe = document.createElement('iframe');
        previewView = document.createElement('div');
        previewView.classList.add('active');

        const rawRequestInput = document.createElement('div');
        rawRequestInput.textContent = 'GET /shop/page?id=1 HTTP/1.1\nHost: shop.test\nAccept: text/html';

        for (const key of Object.keys(uiMocks.elements)) delete uiMocks.elements[key];
        Object.assign(uiMocks.elements, {
            rawRequestInput,
            useHttpsCheckbox: Object.assign(document.createElement('input'), { type: 'checkbox', checked: true }),
            responsePreviewIframe: iframe,
            previewAllowScriptsCheckbox: Object.assign(document.createElement('input'), { type: 'checkbox' }),
            resViewPreview: previewView
        });
        state.currentResponse = null;
    });

    it('resolves the page against the request shown in the editor', () => {
        updatePreview(rawResponse(PAGE));

        const doc = parse(iframe.srcdoc);
        expect(doc.querySelector('base').getAttribute('href')).toBe('https://shop.test/shop/page?id=1');
        expect(doc.querySelector('img').src).toBe('https://shop.test/shop/img/logo.png');
    });

    it('follows the HTTPS toggle', () => {
        uiMocks.elements.useHttpsCheckbox.checked = false;

        updatePreview(rawResponse(PAGE));

        expect(parse(iframe.srcdoc).querySelector('base').getAttribute('href')).toBe('http://shop.test/shop/page?id=1');
    });

    it('renders the page unchanged when the request has no usable target', () => {
        uiMocks.elements.rawRequestInput.textContent = 'GET /shop/page HTTP/1.1';

        updatePreview(rawResponse(PAGE));

        expect(iframe.srcdoc).toBe(PAGE);
    });

    it('leaves non-HTML bodies as escaped text', () => {
        updatePreview(rawResponse('{"html": "<img src=x>"}'));

        expect(iframe.srcdoc).not.toContain('<base');
        expect(iframe.srcdoc).toContain('&lt;img src=x&gt;');
    });

    it('refreshes from the current response while the Preview tab is showing', () => {
        state.currentResponse = rawResponse(PAGE);

        refreshActivePreview();

        expect(iframe.srcdoc).toContain('<base href="https://shop.test/shop/page?id=1">');
    });

    it('does not render while another response tab is showing', () => {
        state.currentResponse = rawResponse(PAGE);
        previewView.classList.remove('active');
        previewView.style.display = 'none';

        refreshActivePreview();

        expect(iframe.srcdoc).toBe('');
    });
});
