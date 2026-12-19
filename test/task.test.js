// Copyright 2026 Contextual, Inc. https://agentrq.com
// This notice may not be modified or removed.
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest';
import { commentID, commentReply, commentText, issueURL, taskBody, taskTitle } from '../src/task.js';

const adf = (text) => ({ type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });

const comment = (id, name, text) => ({
  id: String(id),
  author: { displayName: name },
  created: '2026-12-01T10:15:30.000+0000',
  body: adf(text),
});

describe('task', () => {
  it('links to the issue', () => {
    expect(issueURL('https://x.atlassian.net/', 'ABC-1')).toBe('https://x.atlassian.net/browse/ABC-1');
  });

  it('titles a task with the key and summary, cut to 255 characters', () => {
    expect(taskTitle({ key: 'ABC-1', fields: { summary: 'Login fails' } })).toBe('ABC-1: Login fails');
    expect(taskTitle({ key: 'ABC-1' })).toBe('ABC-1:');
    const long = taskTitle({ key: 'ABC-1', fields: { summary: 'x'.repeat(300) } });
    expect(long).toHaveLength(255);
    expect(long.endsWith('…')).toBe(true);
  });

  it('orders comments by id', () => {
    expect(commentID({ id: '10010' })).toBe(10010);
  });

  it('writes a comment with its author and time', () => {
    expect(commentText(comment(1, 'Ada', 'hi'))).toBe('**Ada** (2026-12-01 10:15):\n\nhi');
    expect(commentText({ body: null })).toBe('**Someone**:\n\n_(no text)_');
  });

  it('writes the body: details, description and comments', () => {
    const issue = {
      key: 'ABC-1',
      fields: {
        summary: 'Login fails',
        description: adf('Steps'),
        issuetype: { name: 'Bug' },
        status: { name: 'To Do' },
        priority: { name: 'High' },
        reporter: { displayName: 'Ada' },
        assignee: { displayName: 'Bob' },
        labels: ['auth', 'agentrq'],
      },
    };
    expect(taskBody(issue, [comment(1, 'Ada', 'one'), comment(2, 'Bob', 'two')], 'https://x.atlassian.net')).toBe(
      [
        'Jira issue [ABC-1](https://x.atlassian.net/browse/ABC-1): Login fails',
        '- Type: Bug\n- Status: To Do\n- Priority: High\n- Reporter: Ada\n- Assignee: Bob\n- Labels: auth, agentrq',
        '## Description\n\nSteps',
        '## Comments\n\n**Ada** (2026-12-01 10:15):\n\none\n\n---\n\n**Bob** (2026-12-01 10:15):\n\ntwo',
      ].join('\n\n'),
    );
  });

  it('writes a bare issue with no comments', () => {
    expect(taskBody({ key: 'ABC-2' }, [], 'https://x.atlassian.net')).toBe(
      'Jira issue [ABC-2](https://x.atlassian.net/browse/ABC-2):\n\n## Description\n\n_(no description)_',
    );
  });

  describe('with instructions', () => {
    const issue = { key: 'ABC-2' };
    const bare = taskBody(issue, [], 'https://x.atlassian.net');

    it('leaves the body as it is when they are blank', () => {
      expect(taskBody(issue, [], 'https://x.atlassian.net', '')).toBe(bare);
      expect(taskBody(issue, [], 'https://x.atlassian.net', '  \n ')).toBe(bare);
    });

    it('puts them first, then the issue, when they have no placeholder', () => {
      expect(taskBody(issue, [], 'https://x.atlassian.net', '  Fix it.\n')).toBe(`Fix it.\n\n---\n\n${bare}`);
    });

    it('puts the issue where the placeholder is, each time it appears', () => {
      expect(taskBody(issue, [], 'https://x.atlassian.net', 'Work on this {{EVENT_PAYLOAD}}\n\nThen push.')).toBe(
        `Work on this ${bare}\n\nThen push.`,
      );
      expect(taskBody(issue, [], 'https://x.atlassian.net', '{{EVENT_PAYLOAD}}|{{EVENT_PAYLOAD}}')).toBe(`${bare}|${bare}`);
    });

    it('keeps $ patterns in the issue as they are', () => {
      const tricky = { key: 'ABC-3', fields: { summary: 'Costs $& and $1', description: adf("$` $' $$") } };
      const body = taskBody(tricky, [], 'https://x.atlassian.net');
      expect(body).toContain("$` $' $$");
      expect(taskBody(tricky, [], 'https://x.atlassian.net', 'Before {{EVENT_PAYLOAD}} after')).toBe(`Before ${body} after`);
    });
  });

  it('writes a new comment as a reply', () => {
    expect(commentReply('ABC-1', comment(3, 'Ada', 'more'))).toBe(
      'New comment on Jira issue ABC-1 from **Ada** (2026-12-01 10:15):\n\nmore',
    );
  });
});
