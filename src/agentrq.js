// Copyright 2026 Contextual, Inc. https://agentrq.com
// This notice may not be modified or removed.
// SPDX-License-Identifier: AGPL-3.0-only

// A client for AgentRQ's account-wide MCP server. It speaks just enough of
// MCP's Streamable HTTP to call a tool: the server is stateless, so a
// tools/call needs no initialize first, and it answers with one SSE event.

// MCP_PATH is the MCP endpoint on the server's origin. A server with an mcp.
// host answers every path there, and one without serves it at /mcp, so this
// path works on both.
export const MCP_PATH = '/mcp';

export class AgentRQError extends Error {
  constructor(message, { status, notFound = false } = {}) {
    super(message);
    this.name = 'AgentRQError';
    this.status = status;
    this.notFound = notFound;
  }
}

// parseRPC reads the JSON-RPC message out of a response body, which is either
// an SSE stream ("data: {...}" lines) or plain JSON.
export function parseRPC(text) {
  const data = text
    .split('\n')
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).trim());
  const json = data.length > 0 ? data[data.length - 1] : text.trim();
  try {
    return JSON.parse(json);
  } catch {
    throw new AgentRQError('AgentRQ sent a response that is not JSON-RPC.');
  }
}

function withFiles(payload, attachments) {
  return attachments.length > 0 ? { ...payload, attachments } : payload;
}

// filesRefused says whether err is a server, older than the attachments
// field, refusing it: its "bad payload: unknown field" error names it.
export function filesRefused(err) {
  return err instanceof AgentRQError && err.message.includes('unknown field "attachments"');
}

// createClient wraps fetchFn, the Forge provider's fetch (it adds the user's
// token), in the three calls the app makes.
export function createClient(fetchFn) {
  let nextID = 1;

  async function callTool(name, action, payload) {
    const id = nextID++;
    const res = await fetchFn(MCP_PATH, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id,
        method: 'tools/call',
        params: { name, arguments: { action, payload } },
      }),
    });
    const text = await res.text();
    if (!res.ok) {
      throw new AgentRQError(`AgentRQ answered ${res.status}.`, { status: res.status });
    }
    const msg = parseRPC(text);
    if (msg.error) {
      throw new AgentRQError(msg.error.message || 'AgentRQ refused the call.');
    }
    const content = msg.result?.content?.[0]?.text ?? '';
    if (msg.result?.isError) {
      throw new AgentRQError(content || 'AgentRQ refused the call.', { notFound: content === 'not found' });
    }
    try {
      return JSON.parse(content);
    } catch {
      throw new AgentRQError(`AgentRQ sent an unexpected answer: ${content}`);
    }
  }

  return {
    async listWorkspaces() {
      const out = await callTool('workspace', 'list', {});
      return (out.workspaces ?? []).map((w) => ({ id: w.id, name: w.name }));
    },
    // attachments, [{ filename, mimeType, data (base64) }], are sent only when
    // there are any: a server older than them refuses the field.
    async createTask({ workspaceId, title, body, assignee, attachments = [] }) {
      const out = await callTool('task', 'create', withFiles({ workspaceId, title, body, assignee }, attachments));
      return out.task;
    },
    async replyToTask({ workspaceId, taskId, text, attachments = [] }) {
      const out = await callTool('task', 'reply', withFiles({ workspaceId, taskId, text }, attachments));
      return out.messageId;
    },
  };
}
