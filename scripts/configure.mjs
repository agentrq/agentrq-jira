#!/usr/bin/env node
// Copyright 2026 Contextual, Inc. https://agentrq.com
// This notice may not be modified or removed.
// SPDX-License-Identifier: AGPL-3.0-only

// configure points the app at an AgentRQ server: it reads the server's OAuth
// metadata, registers the app as a client, and prints the variables to deploy
// with. Usage:
//
//   npm run configure -- <server> [web app URL]
//
// <server> is the address of the server's MCP endpoint, such as
// https://mcp.your-domain.com, or https://your-domain.com when it has no mcp.
// host. The web app URL, for links to tasks, defaults to the server's origin.

import { pathToFileURL } from 'node:url';

// Forge's sign-in finishes here, so it is the one redirect the client needs.
export const REDIRECT_URI = 'https://id.atlassian.com/outboundAuth/finish';

export async function configure(server, appUrl, fetchFn = fetch) {
  const origin = new URL(server).origin;
  const res = await fetchFn(`${origin}/.well-known/oauth-authorization-server`);
  if (!res.ok) throw new Error(`${origin} has no OAuth metadata (${res.status}). Is it an AgentRQ server?`);
  const meta = await res.json();

  const authorize = sameOrigin(origin, meta.authorization_endpoint, 'authorization_endpoint');
  const token = sameOrigin(origin, meta.token_endpoint, 'token_endpoint');
  const register = sameOrigin(origin, meta.registration_endpoint, 'registration_endpoint');

  const reg = await fetchFn(register.href, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_name: 'AgentRQ for Jira', redirect_uris: [REDIRECT_URI] }),
  });
  if (!reg.ok) throw new Error(`Registering the app failed (${reg.status}).`);
  const { client_id: clientId } = await reg.json();
  if (!clientId) throw new Error('The server registered the app but sent no client_id.');

  return {
    AGENTRQ_MCP_ORIGIN: origin,
    AGENTRQ_AUTHORIZE_PATH: authorize.pathname,
    AGENTRQ_TOKEN_PATH: token.pathname,
    AGENTRQ_CLIENT_ID: clientId,
    AGENTRQ_APP_URL: (appUrl ? new URL(appUrl).origin : origin),
  };
}

// sameOrigin refuses an endpoint on another host: Forge sends the sign-in to
// one remote, the server's origin.
function sameOrigin(origin, endpoint, name) {
  if (!endpoint) throw new Error(`The server's OAuth metadata has no ${name}.`);
  const url = new URL(endpoint);
  if (url.origin !== origin) {
    throw new Error(`The server's ${name} is on ${url.origin}, not ${origin}: run this with that address instead.`);
  }
  return url;
}

export function instructions(vars) {
  const { AGENTRQ_APP_URL: appUrl, ...deploy } = vars;
  return [
    '# Links to tasks open here:',
    `forge variables set AGENTRQ_APP_URL '${appUrl}'`,
    '',
    '# Deploy with these set (the manifest reads them at deploy time):',
    ...Object.entries(deploy).map(([k, v]) => `export ${k}='${v}'`),
    'forge deploy',
  ].join('\n');
}

export async function main(argv, { fetchFn = fetch, log = console.log, error = console.error } = {}) {
  const [server, appUrl] = argv;
  if (!server) {
    error('Usage: npm run configure -- <server> [web app URL]');
    return 2;
  }
  try {
    log(instructions(await configure(server, appUrl, fetchFn)));
    return 0;
  } catch (err) {
    error(err.message);
    return 1;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  process.exitCode = await main(process.argv.slice(2));
}
