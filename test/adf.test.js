// Copyright 2026 Contextual, Inc. https://agentrq.com
// This notice may not be modified or removed.
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest';
import { adfToMarkdown } from '../src/adf.js';

const doc = (...content) => ({ type: 'doc', version: 1, content });
const p = (...content) => ({ type: 'paragraph', content });
const t = (text, ...marks) => ({ type: 'text', text, marks });
const li = (...content) => ({ type: 'listItem', content });

describe('adfToMarkdown', () => {
  it('reads nothing as empty', () => {
    expect(adfToMarkdown(null)).toBe('');
    expect(adfToMarkdown('text')).toBe('');
    expect(adfToMarkdown({ type: 'doc' })).toBe('');
  });

  it('keeps paragraphs and marks', () => {
    const out = adfToMarkdown(
      doc(
        p(
          t('bold', { type: 'strong' }),
          t(' '),
          t('it', { type: 'em' }),
          t(' '),
          t('x()', { type: 'code' }),
          t(' '),
          t('gone', { type: 'strike' }),
          t(' '),
          t('site', { type: 'link', attrs: { href: 'https://e.com' } }),
          t(' '),
          t('bare', { type: 'link' }),
          t(' '),
          t('red', { type: 'textColor', attrs: { color: '#f00' } }),
          { type: 'hardBreak' },
          { type: 'text' },
        ),
        p(t('second')),
      ),
    );
    expect(out).toBe('**bold** _it_ `x()` ~~gone~~ [site](https://e.com) bare red\n\n\nsecond');
  });

  it('writes headings, clamped to six levels', () => {
    const h = (level, text) => ({ type: 'heading', attrs: { level }, content: [t(text)] });
    expect(adfToMarkdown(doc(h(2, 'Two'), h(9, 'Nine'), h(0, 'Zero'), { type: 'heading', content: [t('None')] }))).toBe(
      '## Two\n\n###### Nine\n\n# Zero\n\n# None',
    );
  });

  it('writes lists, nested and numbered', () => {
    const out = adfToMarkdown(
      doc(
        {
          type: 'bulletList',
          content: [li(p(t('one')), { type: 'orderedList', attrs: { order: 3 }, content: [li(p(t('three')))] }), li(p(t('two')))],
        },
        { type: 'orderedList', content: [li(p(t('a'))), li(p(t('b')))] },
        { type: 'bulletList' },
      ),
    );
    expect(out).toBe('- one\n\n  3. three\n- two\n\n1. a\n2. b');
  });

  it('writes code blocks, quotes and rules', () => {
    const out = adfToMarkdown(
      doc(
        { type: 'codeBlock', attrs: { language: 'go' }, content: [t('fmt.Println(1)')] },
        { type: 'codeBlock', content: [{ type: 'text' }] },
        { type: 'codeBlock' },
        { type: 'blockquote', content: [p(t('said')), p(t('more'))] },
        { type: 'rule' },
      ),
    );
    expect(out).toBe('```go\nfmt.Println(1)\n```\n\n```\n\n```\n\n```\n\n```\n\n> said\n>\n> more\n\n---');
  });

  it('writes tables, padding short rows and escaping pipes and backslashes', () => {
    const cell = (text) => ({ type: 'tableCell', content: [p(t(text))] });
    const row = (...cells) => ({ type: 'tableRow', content: cells });
    const out = adfToMarkdown(doc({ type: 'table', content: [row(cell('a'), cell('b|c')), row(cell('1')), { type: 'tableRow' }] }));
    expect(out).toBe('| a | b\\|c |\n| --- | --- |\n| 1 |  |\n|  |  |');
    expect(adfToMarkdown(doc({ type: 'table' }))).toBe('');
    // A backslash before a pipe would otherwise escape our escape and split the cell.
    expect(adfToMarkdown(doc({ type: 'table', content: [row(cell('a\\|b'), cell('C:\\dir'))] }))).toBe(
      '| a\\\\\\|b | C:\\\\dir |\n| --- | --- |',
    );
  });

  it('opens expands and panels, and notes attached files', () => {
    const out = adfToMarkdown(
      doc(
        { type: 'expand', attrs: { title: 'Logs' }, content: [p(t('inside'))] },
        { type: 'nestedExpand', content: [p(t('plain'))] },
        { type: 'panel', attrs: { panelType: 'info' }, content: [p(t('note'))] },
        { type: 'mediaSingle', content: [{ type: 'media' }] },
        { type: 'mediaGroup', content: [] },
        { type: 'unknownBlock' },
        { type: 'taskList', content: [{ type: 'taskItem', content: [t('do it')] }] },
      ),
    );
    expect(out).toBe(
      '**Logs**\n\ninside\n\nplain\n\nnote\n\n_(an attached file)_\n\n_(an attached file)_\n\ndo it',
    );
  });

  it('writes inline nodes', () => {
    const out = adfToMarkdown(
      doc(
        p(
          { type: 'mention', attrs: { text: '@Ada' } },
          { type: 'mention', attrs: {} },
          t(' '),
          { type: 'emoji', attrs: { text: '😀' } },
          { type: 'emoji', attrs: { shortName: ':x:' } },
          { type: 'emoji' },
          t(' '),
          { type: 'inlineCard', attrs: { url: 'https://a' } },
          { type: 'blockCard', attrs: {} },
          { type: 'embedCard' },
          t(' '),
          { type: 'status', attrs: { text: 'DONE' } },
          { type: 'status' },
          t(' '),
          { type: 'date', attrs: { timestamp: '1764720000000' } },
          { type: 'date', attrs: { timestamp: 'soon' } },
          { type: 'date' },
          t(' '),
          { type: 'mediaInline' },
          { type: 'media' },
          { type: 'placeholder' },
          { type: 'annotation', content: [t('inner')] },
        ),
      ),
    );
    expect(out).toBe(
      '@Ada@someone 😀:x: https://a [DONE][] 2025-12-03 _(an attached file)__(an attached file)_inner',
    );
  });

  it('reads a paragraph with no content', () => {
    expect(adfToMarkdown(doc({ type: 'paragraph' }, p(t('x'))))).toBe('x');
  });
});
