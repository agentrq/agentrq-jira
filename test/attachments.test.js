// Copyright 2026 Contextual, Inc. https://agentrq.com
// This notice may not be modified or removed.
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest';
import { attachmentList, MAX_ATTACHMENT_BYTES, mediaLinks, pickAttachments, sizeText } from '../src/attachments.js';

const file = (id, filename, extra = {}) => ({ id: String(id), filename, content: `https://x/${id}`, ...extra });
const media = (attrs) => ({ type: 'media', attrs });

describe('mediaLinks', () => {
  it('links a file in the text to the attachment of its name', () => {
    const link = mediaLinks([file(1, 'shot.png')]);
    expect(link(media({ type: 'file', alt: 'shot.png' }))).toBe('[shot.png](https://x/1)');
  });

  it('takes the newest attachment when names repeat', () => {
    const link = mediaLinks([file(9, 'shot.png'), file(10, 'shot.png'), file(2, 'shot.png')]);
    expect(link(media({ type: 'file', alt: 'shot.png' }))).toBe('[shot.png](https://x/10)');
  });

  it('makes nothing of a file it cannot match', () => {
    const link = mediaLinks([file(1, 'shot.png'), { id: '2', filename: 'nolink.png' }, null]);
    expect(link(media({ type: 'file', alt: 'other.png' }))).toBe('');
    expect(link(media({ type: 'file', alt: 'nolink.png' }))).toBe('');
    expect(link(media({ type: 'file' }))).toBe('');
    expect(link(media({ type: 'external', alt: 'shot.png' }))).toBe('');
    expect(link({ type: 'media' })).toBe('');
    expect(mediaLinks(undefined)(media({ type: 'file', alt: 'shot.png' }))).toBe('');
  });

  it('says a copied file is attached to the task', () => {
    const shot = file(1, 'shot.png');
    expect(mediaLinks([shot], [shot])(media({ type: 'file', alt: 'shot.png' }))).toBe('_(shot.png, attached to this task)_');
  });

  it('escapes brackets in a name', () => {
    const link = mediaLinks([file(1, 'a[1]\\b.png')]);
    expect(link(media({ type: 'file', alt: 'a[1]\\b.png' }))).toBe('[a\\[1\\]\\\\b.png](https://x/1)');
  });
});

describe('sizeText', () => {
  it('writes a size in B, KB or MB', () => {
    expect(sizeText(0)).toBe('0 B');
    expect(sizeText(1023)).toBe('1023 B');
    expect(sizeText(1024)).toBe('1 KB');
    expect(sizeText(215040)).toBe('210 KB');
    expect(sizeText(1024 * 1024)).toBe('1.0 MB');
    expect(sizeText(6710886)).toBe('6.4 MB');
  });

  it('writes nothing for a size it does not know', () => {
    expect(sizeText(undefined)).toBe('');
    expect(sizeText(-1)).toBe('');
    expect(sizeText('12')).toBe('');
  });
});

describe('pickAttachments', () => {
  const png = (id, name, size) => file(id, name, { mimeType: 'image/png', size });

  it('takes the images the text shows first, in its order, then the rest', () => {
    const a = png(1, 'a.png', 10);
    const b = png(2, 'b.png', 10);
    const c = png(3, 'c.png', 10);
    expect(pickAttachments([a, b, c], ['c.png', 'a.png', 'missing.png', 'c.png'])).toEqual([c, a, b]);
    expect(pickAttachments([a, b, c], ['c.png'], { namedOnly: true })).toEqual([c]);
  });

  it('passes over what does not fit, and keeps taking smaller ones', () => {
    const big = png(1, 'big.png', 80);
    const mid = png(2, 'mid.png', 50);
    const small = png(3, 'small.png', 40);
    expect(pickAttachments([big, mid, small], ['mid.png'], { budget: 100 })).toEqual([mid, small]);
  });

  it('copies images only, of a known size', () => {
    const log = file(1, 'run.log', { mimeType: 'text/plain', size: 10 });
    const unsized = file(2, 'a.png', { mimeType: 'image/png' });
    const typeless = file(3, 'b.png', { size: 10 });
    expect(pickAttachments([log, unsized, typeless], ['run.log'])).toEqual([]);
  });

  it('holds what one request to AgentRQ takes', () => {
    expect(MAX_ATTACHMENT_BYTES).toBe(2621440);
    const atLimit = png(1, 'a.png', MAX_ATTACHMENT_BYTES);
    expect(pickAttachments([atLimit, png(2, 'b.png', 1)], [])).toEqual([atLimit]);
  });
});

describe('attachmentList', () => {
  it('lists every file in the order it was added, and where it is', () => {
    const shot = file(2, 'a.png', { size: 2048, mimeType: 'image/png' });
    const failed = file(4, 'c.png', { mimeType: 'image/png' });
    const big = file(5, 'd.png', { size: 6710886, mimeType: 'image/png' });
    expect(attachmentList([file(3, 'b.log'), big, failed, shot], { picked: [shot, failed], copied: [shot] })).toBe(
      [
        '## Attachments\n\nOpen the files in Jira with your Jira access.\n',
        '- a.png (2 KB), attached to this task',
        '- [b.log](https://x/3), in Jira',
        '- [c.png](https://x/4), could not be copied: in Jira',
        '- [d.png](https://x/5) (6.4 MB), too large to copy: in Jira',
      ].join('\n'),
    );
  });

  it('needs no note when every file was copied', () => {
    const shot = file(2, 'a.png');
    expect(attachmentList([shot], { copied: [shot] })).toBe('## Attachments\n\n- a.png, attached to this task');
  });

  it('is empty without files', () => {
    expect(attachmentList(undefined)).toBe('');
    expect(attachmentList([{ id: '1' }])).toBe('');
  });
});
