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

  it('lists the other fields after the six, and a rich-text one after the description', () => {
    const issue = {
      key: 'ABC-3',
      fields: {
        summary: 'Slow search',
        description: adf('Steps'),
        status: { name: 'To Do' },
        duedate: '2026-12-24',
        customfield_10042: {
          type: 'doc',
          version: 1,
          content: [
            {
              type: 'bulletList',
              content: [
                { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Under 2 s' }] }] },
                { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'No errors' }] }] },
              ],
            },
          ],
        },
        customfield_10050: { id: '1', value: 'Search' },
      },
      names: { customfield_10042: 'Acceptance Criteria', customfield_10050: 'Area', duedate: 'Due date' },
    };
    expect(taskBody(issue, [], 'https://x.atlassian.net')).toBe(
      [
        'Jira issue [ABC-3](https://x.atlassian.net/browse/ABC-3): Slow search',
        '- Status: To Do\n- Due date: 2026-12-24\n- Area: Search',
        '## Description\n\nSteps',
        '## Acceptance Criteria\n\n- Under 2 s\n- No errors',
      ].join('\n\n'),
    );
  });

  it('writes a bare issue with no comments', () => {
    expect(taskBody({ key: 'ABC-2' }, [], 'https://x.atlassian.net')).toBe(
      'Jira issue [ABC-2](https://x.atlassian.net/browse/ABC-2):\n\n## Description\n\n_(no description)_',
    );
  });

  it("links the issue's files where they stand and lists them after the description", () => {
    const file = (alt) => ({ type: 'mediaSingle', content: [{ type: 'media', attrs: { type: 'file', alt } }] });
    const withFile = (text, alt) => ({ type: 'doc', content: [...adf(text).content, file(alt)] });
    const url = (id) => `https://x.atlassian.net/rest/api/3/attachment/content/${id}`;
    const issue = {
      key: 'ABC-1',
      fields: {
        summary: 'Login fails',
        description: withFile('Steps', 'shot.png'),
        attachment: [
          { id: '11', filename: 'trace.log', size: 1258291, content: url(11) },
          { id: '10', filename: 'shot.png', size: 215040, content: url(10) },
        ],
      },
    };
    const c = { ...comment(1, 'Ada', 'see'), body: withFile('see', 'trace.log') };
    const shot = issue.fields.attachment[1];
    expect(taskBody(issue, [c], 'https://x.atlassian.net', { picked: [shot], copied: [shot] })).toBe(
      [
        'Jira issue [ABC-1](https://x.atlassian.net/browse/ABC-1): Login fails',
        '## Description\n\nSteps\n\n_(shot.png, attached to this task)_',
        `## Attachments\n\nOpen the files in Jira with your Jira access.\n\n- shot.png (210 KB), attached to this task\n- [trace.log](${url(11)}) (1.2 MB), in Jira`,
        `## Comments\n\n**Ada** (2026-12-01 10:15):\n\nsee\n\n[trace.log](${url(11)})`,
      ].join('\n\n'),
    );
    expect(taskBody(issue, [], 'https://x.atlassian.net')).toContain(`Steps\n\n[shot.png](${url(10)})`);
  });

  describe('with instructions', () => {
    const issue = { key: 'ABC-2' };
    const bare = taskBody(issue, [], 'https://x.atlassian.net');

    it('leaves the body as it is when they are blank', () => {
      expect(taskBody(issue, [], 'https://x.atlassian.net', { instructions: '' })).toBe(bare);
      expect(taskBody(issue, [], 'https://x.atlassian.net', { instructions: '  \n ' })).toBe(bare);
    });

    it('puts them first, then the issue, when they have no placeholder', () => {
      expect(taskBody(issue, [], 'https://x.atlassian.net', { instructions: '  Fix it.\n' })).toBe(`Fix it.\n\n---\n\n${bare}`);
    });

    it('puts the issue where the placeholder is, each time it appears', () => {
      expect(taskBody(issue, [], 'https://x.atlassian.net', { instructions: 'Work on this {{EVENT_PAYLOAD}}\n\nThen push.' })).toBe(
        `Work on this ${bare}\n\nThen push.`,
      );
      expect(taskBody(issue, [], 'https://x.atlassian.net', { instructions: '{{EVENT_PAYLOAD}}|{{EVENT_PAYLOAD}}' })).toBe(`${bare}|${bare}`);
    });

    it('keeps $ patterns in the issue as they are', () => {
      const tricky = { key: 'ABC-3', fields: { summary: 'Costs $& and $1', description: adf("$` $' $$") } };
      const body = taskBody(tricky, [], 'https://x.atlassian.net');
      expect(body).toContain("$` $' $$");
      expect(taskBody(tricky, [], 'https://x.atlassian.net', { instructions: 'Before {{EVENT_PAYLOAD}} after' })).toBe(`Before ${body} after`);
    });
  });

  it('writes a new comment as a reply', () => {
    expect(commentReply('ABC-1', comment(3, 'Ada', 'more'))).toBe(
      'New comment on Jira issue ABC-1 from **Ada** (2026-12-01 10:15):\n\nmore',
    );
  });
});
