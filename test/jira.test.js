// Copyright 2026 Contextual, Inc. https://agentrq.com
// This notice may not be modified or removed.
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it, vi } from 'vitest';

// route is Forge's tagged template that encodes each value it is given.
vi.mock('@forge/api', () => ({
  route: (strings, ...values) => strings.reduce((out, s, i) => out + s + (i < values.length ? encodeURIComponent(values[i]) : ''), ''),
}));

const { createJira } = await import('../src/jira.js');

const ok = (body) => ({ ok: true, status: 200, json: async () => body });

describe('createJira', () => {
  it('reads an issue with the fields a task needs, as JSON', async () => {
    const requestJira = vi.fn(async () => ok({ key: 'ABC-1' }));
    await expect(createJira(requestJira).getIssue('ABC-1')).resolves.toEqual({ key: 'ABC-1' });
    expect(requestJira).toHaveBeenCalledWith(
      '/rest/api/3/issue/ABC-1?fields=summary%2Cdescription%2Cissuetype%2Cstatus%2Cpriority%2Creporter%2Cassignee%2Clabels%2Cattachment',
      { headers: { Accept: 'application/json' } },
    );
  });

  it("reads the issue's attached files", async () => {
    const requestJira = vi.fn(async () => ok({ fields: { attachment: [{ id: '1' }] } }));
    await expect(createJira(requestJira).getAttachments('ABC-1')).resolves.toEqual([{ id: '1' }]);
    expect(requestJira.mock.calls[0][0]).toBe('/rest/api/3/issue/ABC-1?fields=attachment');
    await expect(createJira(vi.fn(async () => ok({}))).getAttachments('ABC-1')).resolves.toEqual([]);
  });

  it('pages through every comment', async () => {
    const requestJira = vi
      .fn()
      .mockResolvedValueOnce(ok({ comments: [{ id: '1' }, { id: '2' }], total: 3 }))
      .mockResolvedValueOnce(ok({ comments: [{ id: '3' }], total: 3 }));
    await expect(createJira(requestJira).getComments('ABC-1')).resolves.toEqual([{ id: '1' }, { id: '2' }, { id: '3' }]);
    expect(requestJira.mock.calls.map((c) => c[0])).toEqual([
      '/rest/api/3/issue/ABC-1/comment?startAt=0&maxResults=100&orderBy=created',
      '/rest/api/3/issue/ABC-1/comment?startAt=2&maxResults=100&orderBy=created',
    ]);
  });

  it('stops on an empty page, or one with no total', async () => {
    const empty = vi.fn(async () => ok({ total: 5 }));
    await expect(createJira(empty).getComments('A-1')).resolves.toEqual([]);
    expect(empty).toHaveBeenCalledTimes(1);

    const noTotal = vi.fn(async () => ok({ comments: [{ id: '9' }] }));
    await expect(createJira(noTotal).getComments('A-1')).resolves.toEqual([{ id: '9' }]);
    expect(noTotal).toHaveBeenCalledTimes(1);
  });

  it("reads an attached file's bytes as base64", async () => {
    const requestJira = vi.fn(async () => ({ ok: true, status: 200, arrayBuffer: async () => new TextEncoder().encode('png!').buffer }));
    await expect(createJira(requestJira).getAttachmentContent('10010')).resolves.toBe('cG5nIQ==');
    expect(requestJira).toHaveBeenCalledWith('/rest/api/3/attachment/content/10010');
    const refused = vi.fn(async () => ({ ok: false, status: 403 }));
    await expect(createJira(refused).getAttachmentContent('7')).rejects.toThrow('Jira answered 403 for /rest/api/3/attachment/content/7.');
  });

  it('reports what Jira refused', async () => {
    const requestJira = vi.fn(async () => ({ ok: false, status: 404 }));
    await expect(createJira(requestJira).getIssue('ABC-9')).rejects.toThrow('Jira answered 404 for /rest/api/3/issue/ABC-9');
  });
});
