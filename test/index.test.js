// Copyright 2026 Contextual, Inc. https://agentrq.com
// This notice may not be modified or removed.
// SPDX-License-Identifier: AGPL-3.0-only

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const provider = {
  hasCredentials: vi.fn(async () => true),
  requestCredentials: vi.fn(),
  fetch: vi.fn(),
};
const requestJira = vi.fn();
const withProvider = vi.fn(() => provider);
const defined = {};

vi.mock('@forge/api', () => ({
  default: { asUser: () => ({ withProvider, requestJira }) },
  route: String.raw,
}));
vi.mock('@forge/kvs', () => ({
  kvs: { get: vi.fn(async () => undefined), set: vi.fn(), delete: vi.fn() },
}));
vi.mock('@forge/resolver', () => ({
  default: class {
    define(name, fn) {
      defined[name] = fn;
    }
    getDefinitions() {
      return defined;
    }
  },
}));
vi.mock('@forge/response', () => ({
  AuthProfile: class {
    constructor(p) {
      Object.assign(this, p);
    }
  },
}));

const mod = await import('../src/index.js');

const sse = (result) => ({
  ok: true,
  status: 200,
  text: async () => `event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: 1, result })}\n\n`,
});

describe('handler', () => {
  beforeEach(() => {
    delete process.env.AGENTRQ_APP_URL;
  });
  afterEach(() => {
    delete process.env.AGENTRQ_APP_URL;
  });

  it('defines one resolver function per dialog call', () => {
    expect(Object.keys(mod.handler).sort()).toEqual(['connect', 'forget', 'send', 'sendNewComments', 'state']);
  });

  it('wires the AgentRQ provider, Jira and the store into each call', async () => {
    provider.fetch.mockResolvedValue(sse({ content: [{ type: 'text', text: '{"workspaces":[{"id":"w1","name":"a"}]}' }] }));
    const context = { accountId: 'u1', extension: { issue: { id: '1', key: 'A-1' } } };

    await expect(mod.handler.state({ context })).resolves.toEqual({
      connected: true,
      sent: null,
      workspaces: [{ id: 'w1', name: 'a' }],
      instructions: {},
    });
    expect(withProvider).toHaveBeenCalledWith('agentrq', 'agentrq-server');
    expect(provider.fetch.mock.calls[0][0]).toBe('/mcp');
  });

  it('reads Jira as the user, and the web app address from the environment', async () => {
    process.env.AGENTRQ_APP_URL = 'https://agentrq.example.com';
    provider.fetch
      .mockResolvedValueOnce(sse({ content: [{ type: 'text', text: '{"workspaces":[{"id":"w1","name":"a"}]}' }] }))
      .mockResolvedValueOnce(sse({ content: [{ type: 'text', text: '{"task":{"id":"t1"}}' }] }));
    requestJira
      .mockResolvedValueOnce({ ok: true, json: async () => ({ key: 'A-1', fields: { summary: 's' } }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ comments: [], total: 0 }) });
    const context = { accountId: 'u1', siteUrl: 'https://x.atlassian.net', extension: { issue: { id: '1', key: 'A-1' } } };

    const out = await mod.handler.send({ payload: { workspaceId: 'w1', assignee: 'agent' }, context });
    expect(out.url).toBe('https://agentrq.example.com/workspaces/w1/tasks/t1');
    expect(requestJira.mock.calls[0][0]).toContain('/rest/api/3/issue/A-1');
  });

  it('links to agentrq.com by default', () => {
    expect(mod.DEFAULT_APP_URL).toBe('https://app.agentrq.com');
  });
});

describe('profile', () => {
  it('names the account after the server', () => {
    const body = { resource: 'https://mcp.agentrq.com/mcp', authorization_servers: ['https://mcp.agentrq.com'] };
    expect({ ...mod.profile({ status: 200, body }) }).toEqual({ id: 'mcp.agentrq.com', displayName: 'AgentRQ (mcp.agentrq.com)' });
    expect({ ...mod.profile({ status: 200, body: JSON.stringify(body) }) }).toEqual({
      id: 'mcp.agentrq.com',
      displayName: 'AgentRQ (mcp.agentrq.com)',
    });
  });

  it('falls back to a plain name when the metadata is unreadable', () => {
    expect({ ...mod.profile({ status: 200, body: 'not json' }) }).toEqual({ id: 'agentrq', displayName: 'AgentRQ' });
    expect({ ...mod.profile({ status: 200 }) }).toEqual({ id: 'agentrq', displayName: 'AgentRQ' });
  });

  it('refuses a failed check', () => {
    expect(() => mod.profile({ status: 503 })).toThrow('AgentRQ answered 503.');
  });
});
