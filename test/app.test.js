// Copyright 2026 Contextual, Inc. https://agentrq.com
// This notice may not be modified or removed.
// SPDX-License-Identifier: AGPL-3.0-only

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AgentRQError } from '../src/agentrq.js';
import { createApp, sentKey, taskURL } from '../src/app.js';

const APP_URL = 'https://app.agentrq.com/';
const context = {
  accountId: 'u1',
  siteUrl: 'https://x.atlassian.net',
  extension: { issue: { id: '10001', key: 'ABC-1' } },
};
const comment = (id, text) => ({
  id: String(id),
  author: { displayName: 'Ada' },
  created: '2026-12-01T10:15:30.000+0000',
  body: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] },
});

function memoryStore() {
  const data = new Map();
  return {
    data,
    get: vi.fn(async (k) => data.get(k)),
    set: vi.fn(async (k, v) => void data.set(k, structuredClone(v))),
    delete: vi.fn(async (k) => void data.delete(k)),
  };
}

let auth, agentrq, jira, store, app;

beforeEach(() => {
  auth = { hasCredentials: vi.fn(async () => true), requestCredentials: vi.fn(async () => true) };
  agentrq = {
    listWorkspaces: vi.fn(async () => [{ id: 'w1', name: 'backend' }]),
    createTask: vi.fn(async () => ({ id: 't1' })),
    replyToTask: vi.fn(async () => 'm1'),
  };
  jira = {
    getIssue: vi.fn(async () => ({ key: 'ABC-1', self: 'https://y.atlassian.net/rest/api/3/issue/10001', fields: { summary: 'Login fails' } })),
    getComments: vi.fn(async () => [comment(20, 'second'), comment(10, 'first')]),
  };
  store = memoryStore();
  app = createApp({ auth, agentrq, jira, store, appUrl: APP_URL });
});

describe('helpers', () => {
  it('keys a send by user and issue', () => {
    expect(sentKey('u1', '10001')).toBe('sent:u1:10001');
  });

  it('links to a task in the web app', () => {
    expect(taskURL('https://app.agentrq.com//', 'w1', 't1')).toBe('https://app.agentrq.com/workspaces/w1/tasks/t1');
  });
});

describe('state', () => {
  it('asks to connect when the user has not', async () => {
    auth.hasCredentials.mockResolvedValue(false);
    await expect(app.state({ context })).resolves.toEqual({ connected: false });
    expect(agentrq.listWorkspaces).not.toHaveBeenCalled();
  });

  it('lists workspaces for an issue not yet sent', async () => {
    await expect(app.state({ context })).resolves.toEqual({
      connected: true,
      sent: null,
      workspaces: [{ id: 'w1', name: 'backend' }],
    });
  });

  it('shows the task an issue was sent as', async () => {
    store.data.set('sent:u1:10001', { workspaceId: 'w1', workspaceName: 'backend', taskId: 't1', lastCommentId: 0 });
    const out = await app.state({ context });
    expect(out.sent).toMatchObject({ taskId: 't1', url: 'https://app.agentrq.com/workspaces/w1/tasks/t1' });
    expect(agentrq.listWorkspaces).not.toHaveBeenCalled();
  });

  it('needs an issue', async () => {
    await expect(app.state({ context: { accountId: 'u1' } })).rejects.toThrow('Open this from a Jira issue.');
    await expect(app.state({ context: { accountId: 'u1', extension: { issue: { key: 'A-1' } } } })).rejects.toThrow(
      'Open this from a Jira issue.',
    );
  });
});

describe('connect', () => {
  it('asks Forge for credentials, letting its sign-in error through', async () => {
    auth.hasCredentials.mockResolvedValue(false);
    const needsAuth = new Error('Authentication Required');
    auth.requestCredentials.mockRejectedValue(needsAuth);
    await expect(app.connect()).rejects.toBe(needsAuth);
  });

  it('succeeds without asking again once the user has consented', async () => {
    // Forge calls connect a second time after the consent flow, and
    // requestCredentials throws whether or not the user has a token.
    auth.requestCredentials.mockRejectedValue(new Error('Authentication Required'));
    await expect(app.connect()).resolves.toEqual({ connected: true });
    expect(auth.requestCredentials).not.toHaveBeenCalled();
  });
});

describe('send', () => {
  it('creates the task with the comments, oldest first, and remembers it', async () => {
    const out = await app.send({ payload: { workspaceId: 'w1', assignee: 'agent' }, context });

    const created = agentrq.createTask.mock.calls[0][0];
    expect(created).toMatchObject({ workspaceId: 'w1', title: 'ABC-1: Login fails', assignee: 'agent' });
    expect(created.body).toContain('[ABC-1](https://x.atlassian.net/browse/ABC-1)');
    expect(created.body.indexOf('first')).toBeLessThan(created.body.indexOf('second'));
    expect(out).toMatchObject({
      workspaceId: 'w1',
      workspaceName: 'backend',
      taskId: 't1',
      lastCommentId: 20,
      url: 'https://app.agentrq.com/workspaces/w1/tasks/t1',
    });
    expect(store.data.get('sent:u1:10001')).toMatchObject({ taskId: 't1', lastCommentId: 20 });
  });

  it('links to the issue from its own address when the context has no site', async () => {
    jira.getComments.mockResolvedValue([]);
    const out = await app.send({
      payload: { workspaceId: 'w1', assignee: 'human' },
      context: { ...context, siteUrl: undefined },
    });
    expect(agentrq.createTask.mock.calls[0][0].body).toContain('(https://y.atlassian.net/browse/ABC-1)');
    expect(out.lastCommentId).toBe(0);
  });

  it('needs a workspace and an assignee', async () => {
    await expect(app.send({ context })).rejects.toThrow('Pick a workspace.');
    await expect(app.send({ payload: { workspaceId: 'w1', assignee: 'bot' }, context })).rejects.toThrow(
      'Pick who the task is for.',
    );
  });

  it('refuses a workspace that is not the account’s', async () => {
    await expect(app.send({ payload: { workspaceId: 'w9', assignee: 'agent' }, context })).rejects.toThrow(
      'That workspace is not in your AgentRQ account.',
    );
    expect(agentrq.createTask).not.toHaveBeenCalled();
  });
});

describe('sendNewComments', () => {
  beforeEach(() => {
    store.data.set('sent:u1:10001', { workspaceId: 'w1', workspaceName: 'backend', taskId: 't1', lastCommentId: 10 });
  });

  it('posts each newer comment as a reply, oldest first', async () => {
    jira.getComments.mockResolvedValue([comment(30, 'third'), comment(10, 'first'), comment(20, 'second')]);
    const out = await app.sendNewComments({ context });

    expect(agentrq.replyToTask.mock.calls.map((c) => c[0].text)).toEqual([
      'New comment on Jira issue ABC-1 from **Ada** (2026-12-01 10:15):\n\nsecond',
      'New comment on Jira issue ABC-1 from **Ada** (2026-12-01 10:15):\n\nthird',
    ]);
    expect(agentrq.replyToTask.mock.calls[0][0]).toMatchObject({ workspaceId: 'w1', taskId: 't1' });
    expect(out).toMatchObject({ posted: 2, gone: false, sent: { lastCommentId: 30, url: 'https://app.agentrq.com/workspaces/w1/tasks/t1' } });
    expect(store.data.get('sent:u1:10001').lastCommentId).toBe(30);
  });

  it('posts nothing when there is nothing new', async () => {
    jira.getComments.mockResolvedValue([comment(10, 'first')]);
    await expect(app.sendNewComments({ context })).resolves.toMatchObject({ posted: 0, gone: false });
    expect(agentrq.replyToTask).not.toHaveBeenCalled();
  });

  it('keeps what it posted before a failure, so nothing is sent twice', async () => {
    jira.getComments.mockResolvedValue([comment(20, 'second'), comment(30, 'third')]);
    agentrq.replyToTask.mockResolvedValueOnce('m1').mockRejectedValueOnce(new AgentRQError('AgentRQ answered 500.'));
    await expect(app.sendNewComments({ context })).rejects.toThrow('AgentRQ answered 500.');
    expect(store.data.get('sent:u1:10001').lastCommentId).toBe(20);
  });

  it('forgets a task deleted in AgentRQ', async () => {
    jira.getComments.mockResolvedValue([comment(20, 'second')]);
    agentrq.replyToTask.mockRejectedValue(new AgentRQError('not found', { notFound: true }));
    await expect(app.sendNewComments({ context })).resolves.toEqual({ posted: 0, gone: true });
    expect(store.data.has('sent:u1:10001')).toBe(false);
  });

  it('needs the issue sent first', async () => {
    store.data.clear();
    await expect(app.sendNewComments({ context })).rejects.toThrow('Send this issue to AgentRQ first.');
  });
});

describe('forget', () => {
  it('drops the record and lists workspaces for a new send', async () => {
    store.data.set('sent:u1:10001', { taskId: 't1' });
    await expect(app.forget({ context })).resolves.toEqual({ workspaces: [{ id: 'w1', name: 'backend' }] });
    expect(store.data.has('sent:u1:10001')).toBe(false);
  });
});
