// Copyright 2026 Contextual, Inc. https://agentrq.com
// This notice may not be modified or removed.
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it, vi } from 'vitest';
import { AgentRQError, MCP_PATH, createClient, filesRefused, parseRPC } from '../src/agentrq.js';

// sse is a tools/call answer as AgentRQ's stateless MCP server sends it,
// recorded from a real server.
function sse(id, result) {
  return `event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id, result })}\n\n`;
}

function textResult(value, isError = false) {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return isError ? { content: [{ type: 'text', text }], isError: true } : { content: [{ type: 'text', text }] };
}

function respond(body, { ok = true, status = 200 } = {}) {
  return { ok, status, text: async () => body };
}

describe('parseRPC', () => {
  it('reads the last data line of an SSE stream', () => {
    expect(parseRPC('event: message\ndata: {"id":1}\n\ndata: {"id":2}\n')).toEqual({ id: 2 });
  });

  it('reads plain JSON', () => {
    expect(parseRPC(' {"id":3} ')).toEqual({ id: 3 });
  });

  it('refuses what is not JSON', () => {
    expect(() => parseRPC('<html>')).toThrow(AgentRQError);
  });
});

describe('createClient', () => {
  it('lists workspaces with a tools/call to the MCP endpoint', async () => {
    const fetchFn = vi.fn(async () =>
      respond(sse(1, textResult({ workspaces: [{ id: 'w1', name: 'supervisor', agent: { state: 'offline' } }] }))),
    );
    const client = createClient(fetchFn);

    await expect(client.listWorkspaces()).resolves.toEqual([{ id: 'w1', name: 'supervisor' }]);

    const [path, init] = fetchFn.mock.calls[0];
    expect(path).toBe(MCP_PATH);
    expect(init.method).toBe('POST');
    expect(init.headers.Accept).toBe('application/json, text/event-stream');
    expect(JSON.parse(init.body)).toEqual({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'workspace', arguments: { action: 'list', payload: {} } },
    });
  });

  it('reads an account with no workspaces as an empty list', async () => {
    const client = createClient(async () => respond(sse(1, textResult({}))));
    await expect(client.listWorkspaces()).resolves.toEqual([]);
  });

  it('creates a task and numbers each call', async () => {
    const task = { id: 't1', workspaceId: 'w1', title: 'ABC-1: x', status: 'notstarted', assignee: 'agent' };
    const fetchFn = vi.fn(async () => respond(sse(2, textResult({ task }))));
    const client = createClient(fetchFn);
    await client.listWorkspaces().catch(() => {});

    await expect(
      client.createTask({ workspaceId: 'w1', title: 'ABC-1: x', body: 'b', assignee: 'agent' }),
    ).resolves.toEqual(task);
    const body = JSON.parse(fetchFn.mock.calls[1][1].body);
    expect(body.id).toBe(2);
    expect(body.params).toEqual({
      name: 'task',
      arguments: { action: 'create', payload: { workspaceId: 'w1', title: 'ABC-1: x', body: 'b', assignee: 'agent' } },
    });
  });

  it('replies to a task', async () => {
    const fetchFn = vi.fn(async () => respond(sse(1, textResult({ task: { id: 't1' }, messageId: 'm1' }))));
    await expect(createClient(fetchFn).replyToTask({ workspaceId: 'w1', taskId: 't1', text: 'hi' })).resolves.toBe('m1');
    expect(JSON.parse(fetchFn.mock.calls[0][1].body).params.arguments).toEqual({
      action: 'reply',
      payload: { workspaceId: 'w1', taskId: 't1', text: 'hi' },
    });
  });

  it('sends files with a task or a reply only when there are some', async () => {
    const files = [{ filename: 'a.png', mimeType: 'image/png', data: 'cG5nIQ==' }];
    const fetchFn = vi.fn(async () => respond(sse(1, textResult({ task: { id: 't1' }, messageId: 'm1' }))));
    const client = createClient(fetchFn);
    await client.createTask({ workspaceId: 'w1', title: 't', body: 'b', assignee: 'agent', attachments: files });
    await client.replyToTask({ workspaceId: 'w1', taskId: 't1', text: 'hi', attachments: files });
    await client.replyToTask({ workspaceId: 'w1', taskId: 't1', text: 'hi', attachments: [] });
    const payloads = fetchFn.mock.calls.map((c) => JSON.parse(c[1].body).params.arguments.payload);
    expect(payloads[0].attachments).toEqual(files);
    expect(payloads[1].attachments).toEqual(files);
    expect(payloads[2]).not.toHaveProperty('attachments');
  });

  it("knows an older server's refusal of the files", () => {
    const old = new AgentRQError('create: bad payload: unknown field "attachments"; create takes {workspaceId, title}');
    expect(filesRefused(old)).toBe(true);
    expect(filesRefused(new AgentRQError('create: title is required; create takes {attachments?}'))).toBe(false);
    expect(filesRefused(new Error('unknown field "attachments"'))).toBe(false);
  });

  it('reports an HTTP failure with its status', async () => {
    const client = createClient(async () => respond('{"error":{"code":-32000,"message":"unauthorized"}}', { ok: false, status: 401 }));
    await expect(client.listWorkspaces()).rejects.toMatchObject({ name: 'AgentRQError', status: 401 });
  });

  it('reports a JSON-RPC error', async () => {
    const client = createClient(async () => respond('{"jsonrpc":"2.0","id":1,"error":{"code":-32602,"message":"bad params"}}'));
    await expect(client.listWorkspaces()).rejects.toThrow('bad params');
  });

  it('reports a JSON-RPC error with no message', async () => {
    const client = createClient(async () => respond('{"jsonrpc":"2.0","id":1,"error":{"code":-32602}}'));
    await expect(client.listWorkspaces()).rejects.toThrow('AgentRQ refused the call.');
  });

  it('marks a missing task as not found', async () => {
    const client = createClient(async () => respond(sse(1, textResult('not found', true))));
    await expect(client.replyToTask({ workspaceId: 'w', taskId: 't', text: 'x' })).rejects.toMatchObject({
      message: 'not found',
      notFound: true,
    });
  });

  it('passes on a tool error', async () => {
    const client = createClient(async () => respond(sse(1, textResult('title is required', true))));
    await expect(client.createTask({ workspaceId: 'w', title: '' })).rejects.toMatchObject({
      message: 'title is required',
      notFound: false,
    });
  });

  it('names a tool error that has no text', async () => {
    const client = createClient(async () => respond(sse(1, { content: [], isError: true })));
    await expect(client.listWorkspaces()).rejects.toThrow('AgentRQ refused the call.');
  });

  it('refuses an answer that is not JSON', async () => {
    const client = createClient(async () => respond(sse(1, textResult('ok'))));
    await expect(client.listWorkspaces()).rejects.toThrow('AgentRQ sent an unexpected answer: ok');
  });

  it('refuses an answer with no content', async () => {
    const client = createClient(async () => respond(sse(1, {})));
    await expect(client.listWorkspaces()).rejects.toThrow('AgentRQ sent an unexpected answer: ');
  });
});
