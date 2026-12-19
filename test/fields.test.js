// Copyright 2026 Contextual, Inc. https://agentrq.com
// This notice may not be modified or removed.
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest';
import { fieldValue, issueFields } from '../src/fields.js';

const doc = (...content) => ({ type: 'doc', version: 1, content });
const p = (text) => ({ type: 'paragraph', content: [{ type: 'text', text }] });

describe('fieldValue', () => {
  it('writes plain values as they are', () => {
    expect(fieldValue('text')).toBe('text');
    expect(fieldValue('2026-12-24')).toBe('2026-12-24');
    expect(fieldValue(5)).toBe('5');
    expect(fieldValue(0)).toBe('0');
    expect(fieldValue(true)).toBe('true');
  });

  it('reads nothing as empty', () => {
    expect(fieldValue(null)).toBe('');
    expect(fieldValue(undefined)).toBe('');
    expect(fieldValue([])).toBe('');
  });

  it('shortens a date-time like a comment', () => {
    expect(fieldValue('2026-12-01T10:15:30.000+0000')).toBe('2026-12-01 10:15');
  });

  it('names users, options, versions, sprints and the like', () => {
    expect(fieldValue({ accountId: 'a1', displayName: 'Ada' })).toBe('Ada');
    expect(fieldValue({ id: '1', name: '1.2.0' })).toBe('1.2.0');
    expect(fieldValue({ id: '2', value: 'Red' })).toBe('Red');
    expect(fieldValue({ id: '3', name: 'Sprint 7', state: 'active' })).toBe('Sprint 7');
  });

  it('writes a project with its key', () => {
    expect(fieldValue({ key: 'ABC', name: 'Alphabet' })).toBe('Alphabet (ABC)');
  });

  it('writes an issue with its summary', () => {
    expect(fieldValue({ key: 'ABC-12', fields: { summary: 'Login fails' } })).toBe('ABC-12 (Login fails)');
    expect(fieldValue({ key: 'ABC-12' })).toBe('ABC-12');
  });

  it('writes a cascading select as parent › child', () => {
    expect(fieldValue({ value: 'Europe', child: { value: 'Berlin' } })).toBe('Europe › Berlin');
    expect(fieldValue({ child: { value: 'Berlin' } })).toBe('Berlin');
  });

  it('writes a link from this issue’s side', () => {
    const type = { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' };
    expect(fieldValue({ type, outwardIssue: { key: 'ABC-12', fields: { summary: 'One' } } })).toBe('blocks ABC-12 (One)');
    expect(fieldValue({ type, inwardIssue: { key: 'ABC-13', fields: { summary: 'Two' } } })).toBe(
      'is blocked by ABC-13 (Two)',
    );
    expect(fieldValue({ outwardIssue: { key: 'ABC-14' } })).toBe('ABC-14');
  });

  it('writes time tracking', () => {
    expect(fieldValue({ originalEstimate: '2d', remainingEstimate: '1d', timeSpent: '4h', timeSpentSeconds: 14400 })).toBe(
      'estimate 2d, remaining 1d, spent 4h',
    );
    expect(fieldValue({ timeSpent: '4h' })).toBe('spent 4h');
    expect(fieldValue({})).toBe('');
  });

  it('turns rich text into markdown', () => {
    expect(fieldValue(doc(p('one'), p('two')))).toBe('one\n\ntwo');
  });

  it('joins an array’s items, leaving out the empty ones', () => {
    expect(fieldValue([{ name: 'api' }, { self: 'x' }, { name: 'web' }])).toBe('api, web');
  });

  it('leaves out an object it does not know', () => {
    expect(fieldValue({ self: 'https://x', id: '1' })).toBe('');
    expect(fieldValue({ value: { nested: true } })).toBe('');
  });
});

describe('issueFields', () => {
  it('lists the system fields in their order, then custom fields by name', () => {
    const issue = {
      fields: {
        summary: 'Login fails',
        status: { name: 'To Do' },
        lastViewed: '2026-12-01T10:15:30.000+0000',
        creator: { displayName: 'Ada' },
        customfield_2: 'zebra',
        customfield_1: 'apple',
        subtasks: [{ key: 'ABC-3', fields: { summary: 'Part' } }],
        project: { key: 'ABC', name: 'Alphabet' },
        duedate: '2026-12-24',
        components: [],
        resolution: null,
      },
      names: { customfield_1: 'Zone', customfield_2: 'Area', duedate: 'Due date' },
    };
    expect(issueFields(issue)).toEqual({
      facts: [
        ['Project', 'Alphabet (ABC)'],
        ['Due date', '2026-12-24'],
        ['Sub-tasks', 'ABC-3 (Part)'],
        ['Area', 'zebra'],
        ['Zone', 'apple'],
      ],
      sections: [],
    });
  });

  it('labels a field by its name, else a fixed one, else its id', () => {
    const issue = {
      fields: { fixVersions: [{ name: '1.0' }], versions: [{ name: '0.9' }], customfield_7: 'x' },
      names: { fixVersions: 'Versions corrigées' },
    };
    expect(issueFields(issue).facts).toEqual([
      ['Versions corrigées', '1.0'],
      ['Affects versions', '0.9'],
      ['customfield_7', 'x'],
    ]);
  });

  it('leaves out rank, development and SLA fields by their type', () => {
    const issue = {
      fields: {
        customfield_1: '0|i0001:',
        customfield_2: '{pullrequest={dataType=pullrequest, state=MERGED}}',
        customfield_3: { id: '1', name: 'Time to resolution' },
        customfield_4: 'kept',
        customfield_5: 'kept too',
      },
      names: { customfield_4: 'Kept', customfield_5: 'Kept too' },
      schema: {
        customfield_1: { custom: 'com.pyxis.greenhopper.jira:gh-lexo-rank' },
        customfield_2: { custom: 'com.atlassian.jira.plugins.jira-development-integration-plugin:devsummarycf' },
        customfield_3: { custom: 'com.atlassian.servicedesk:sd-sla-field' },
        customfield_4: { type: 'string' },
      },
    };
    expect(issueFields(issue).facts).toEqual([
      ['Kept', 'kept'],
      ['Kept too', 'kept too'],
    ]);
  });

  it('makes a value that spans lines a section, and a one-line one a fact', () => {
    const issue = {
      fields: {
        environment: doc(p('Chrome'), p('macOS')),
        customfield_1: doc(p('One line')),
        customfield_2: '  ',
      },
      names: { customfield_1: 'Note', customfield_2: 'Blank' },
    };
    expect(issueFields(issue)).toEqual({
      facts: [['Note', 'One line']],
      sections: [['Environment', 'Chrome\n\nmacOS']],
    });
  });

  it('reads an issue with no fields', () => {
    expect(issueFields({})).toEqual({ facts: [], sections: [] });
  });
});
