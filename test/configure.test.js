// Copyright 2026 Contextual, Inc. https://agentrq.com
// This notice may not be modified or removed.
// SPDX-License-Identifier: AGPL-3.0-only

import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { REDIRECT_URI, configure, instructions, main } from '../scripts/configure.mjs';

// meta is a server's OAuth metadata, as a server with no mcp. host serves it.
const meta = {
  issuer: 'https://agentrq.example.com',
  authorization_endpoint: 'https://agentrq.example.com/mcp/oauth2/authorize',
  token_endpoint: 'https://agentrq.example.com/mcp/oauth2/token',
  registration_endpoint: 'https://agentrq.example.com/mcp/oauth2/register',
};
const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });

function server(metadata = meta, registration = json({ client_id: 'cid' })) {
  return vi.fn(async (url) => (url.endsWith('/.well-known/oauth-authorization-server') ? json(metadata) : registration));
}

describe('configure', () => {
  it('reads the metadata, registers the app, and returns the variables', async () => {
    const fetchFn = server();
    await expect(configure('https://agentrq.example.com/mcp', undefined, fetchFn)).resolves.toEqual({
      AGENTRQ_MCP_ORIGIN: 'https://agentrq.example.com',
      AGENTRQ_AUTHORIZE_PATH: '/mcp/oauth2/authorize',
      AGENTRQ_TOKEN_PATH: '/mcp/oauth2/token',
      AGENTRQ_CLIENT_ID: 'cid',
      AGENTRQ_APP_URL: 'https://agentrq.example.com',
    });
    expect(fetchFn.mock.calls[0][0]).toBe('https://agentrq.example.com/.well-known/oauth-authorization-server');
    const [url, init] = fetchFn.mock.calls[1];
    expect(url).toBe('https://agentrq.example.com/mcp/oauth2/register');
    expect(JSON.parse(init.body)).toEqual({ client_name: 'AgentRQ for Jira', redirect_uris: [REDIRECT_URI] });
  });

  it('takes the web app address when it is elsewhere', async () => {
    const out = await configure('https://agentrq.example.com', 'https://app.example.com/x', server());
    expect(out.AGENTRQ_APP_URL).toBe('https://app.example.com');
  });

  it('refuses a server with no metadata', async () => {
    const fetchFn = vi.fn(async () => json({}, 404));
    await expect(configure('https://e.com', undefined, fetchFn)).rejects.toThrow('https://e.com has no OAuth metadata (404)');
  });

  it('refuses metadata missing an endpoint', async () => {
    await expect(configure('https://agentrq.example.com', undefined, server({ ...meta, token_endpoint: '' }))).rejects.toThrow(
      'has no token_endpoint',
    );
  });

  it('refuses an endpoint on another host', async () => {
    const other = { ...meta, authorization_endpoint: 'https://login.example.com/authorize' };
    await expect(configure('https://agentrq.example.com', undefined, server(other))).rejects.toThrow(
      "The server's authorization_endpoint is on https://login.example.com, not https://agentrq.example.com",
    );
  });

  it('reports a refused registration', async () => {
    await expect(configure('https://agentrq.example.com', undefined, server(meta, json({}, 400)))).rejects.toThrow(
      'Registering the app failed (400).',
    );
    await expect(configure('https://agentrq.example.com', undefined, server(meta, json({})))).rejects.toThrow(
      'sent no client_id',
    );
  });
});

describe('instructions', () => {
  it('sets the web app address, then deploys with the rest', () => {
    expect(
      instructions({ AGENTRQ_MCP_ORIGIN: 'https://e.com', AGENTRQ_CLIENT_ID: 'cid', AGENTRQ_APP_URL: 'https://app.e.com' }),
    ).toBe(
      [
        '# Links to tasks open here:',
        "forge variables set AGENTRQ_APP_URL 'https://app.e.com'",
        '',
        '# Deploy with these set (the manifest reads them at deploy time):',
        "export AGENTRQ_MCP_ORIGIN='https://e.com'",
        "export AGENTRQ_CLIENT_ID='cid'",
        'forge deploy',
      ].join('\n'),
    );
  });
});

describe('main', () => {
  it('prints the instructions', async () => {
    const log = vi.fn();
    await expect(main(['https://agentrq.example.com'], { fetchFn: server(), log })).resolves.toBe(0);
    expect(log.mock.calls[0][0]).toContain("export AGENTRQ_CLIENT_ID='cid'");
  });

  it('shows its usage with no server', async () => {
    const error = vi.fn();
    await expect(main([], { error })).resolves.toBe(2);
    expect(error).toHaveBeenCalledWith('Usage: npm run configure -- <server> [web app URL]');
  });

  it('prints what went wrong', async () => {
    const error = vi.fn();
    await expect(main(['not a url'], { error })).resolves.toBe(1);
    expect(error.mock.calls[0][0]).toMatch(/Invalid URL/);
  });

  it('uses the real fetch and console by default', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(main([])).resolves.toBe(2);
    spy.mockRestore();
  });
});

describe('run as a script', () => {
  it('runs main with its arguments and sets the exit code', async () => {
    const argv = process.argv;
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      process.argv = [argv[0], resolve('scripts/configure.mjs')];
      vi.resetModules();
      await import('../scripts/configure.mjs');
      expect(process.exitCode).toBe(2);

      process.argv = [argv[0]];
      process.exitCode = undefined;
      vi.resetModules();
      await import('../scripts/configure.mjs');
      expect(process.exitCode).toBeUndefined();
    } finally {
      process.argv = argv;
      process.exitCode = undefined;
      spy.mockRestore();
    }
  });
});
