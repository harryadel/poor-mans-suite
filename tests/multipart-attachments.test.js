import { describe, it, expect } from 'vitest';
import {
    setMultipartFileAttachment,
    getMultipartFileAttachments,
    clearMultipartFileAttachments
} from '../js/network/multipart-attachments.js';

describe('multipart file attachment store', () => {
    it('stores and retrieves attachments per request', () => {
        const owner = {};
        const other = {};
        setMultipartFileAttachment(owner, { index: 0, filename: 'a.txt', bytes: '\x00\xff' });
        setMultipartFileAttachment(other, { index: 0, filename: 'b.txt', bytes: 'bc' });

        expect(getMultipartFileAttachments(owner)).toEqual([{ index: 0, filename: 'a.txt', bytes: '\x00\xff' }]);
        expect(getMultipartFileAttachments(other)).toEqual([{ index: 0, filename: 'b.txt', bytes: 'bc' }]);
    });

    it('replaces an existing attachment for the same part index', () => {
        const owner = {};
        setMultipartFileAttachment(owner, { index: 0, filename: 'a.txt', bytes: 'old' });
        setMultipartFileAttachment(owner, { index: 0, filename: 'a.txt', bytes: 'new' });
        expect(getMultipartFileAttachments(owner)).toEqual([{ index: 0, filename: 'a.txt', bytes: 'new' }]);
    });

    it('ignores invalid owners and attachments', () => {
        setMultipartFileAttachment(null, { index: 0, filename: 'a', bytes: 'x' });
        const owner = {};
        setMultipartFileAttachment(owner, { index: -1, filename: 'a', bytes: 'x' });
        setMultipartFileAttachment(owner, { index: 0, filename: 'a' });
        expect(getMultipartFileAttachments(owner)).toEqual([]);
        expect(getMultipartFileAttachments(null)).toEqual([]);
    });

    it('clears stored attachments', () => {
        const owner = {};
        setMultipartFileAttachment(owner, { index: 0, filename: 'a.txt', bytes: 'x' });
        clearMultipartFileAttachments(owner);
        expect(getMultipartFileAttachments(owner)).toEqual([]);
    });
});
