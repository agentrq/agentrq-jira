// Copyright 2026 Contextual, Inc. https://agentrq.com
// This notice may not be modified or removed.
// SPDX-License-Identifier: AGPL-3.0-only

import api from '@forge/api';
import { kvs } from '@forge/kvs';
import Resolver from '@forge/resolver';
import { AuthProfile } from '@forge/response';
import { createClient } from './agentrq.js';
import { createApp } from './app.js';
import { createJira } from './jira.js';

// PROVIDER and REMOTE are the keys manifest.yml gives AgentRQ's OAuth
// provider and its server.
export const PROVIDER = 'agentrq';
export const REMOTE = 'agentrq-server';
export const DEFAULT_APP_URL = 'https://app.agentrq.com';

// appForRequest builds the app for one call: Forge's user-bound APIs exist
// only inside an invocation.
export function appForRequest() {
  const provider = api.asUser().withProvider(PROVIDER, REMOTE);
  return createApp({
    auth: provider,
    agentrq: createClient((path, init) => provider.fetch(path, init)),
    jira: createJira((path, init) => api.asUser().requestJira(path, init)),
    store: kvs,
    appUrl: process.env.AGENTRQ_APP_URL || DEFAULT_APP_URL,
  });
}

const resolver = new Resolver();
for (const name of ['state', 'connect', 'send', 'sendNewComments', 'forget']) {
  resolver.define(name, (req) => appForRequest()[name](req));
}

export const handler = resolver.getDefinitions();

// profile names the AgentRQ account a user connected. AgentRQ has no profile
// endpoint, so manifest.yml points this at the server's public resource
// metadata: a 200 there says the server is up, and the account is named after
// the server it lives on.
export function profile(response) {
  if (response.status !== 200) {
    throw new Error(`AgentRQ answered ${response.status}.`);
  }
  const host = resourceHost(response.body);
  return new AuthProfile({ id: host || 'agentrq', displayName: host ? `AgentRQ (${host})` : 'AgentRQ' });
}

// resourceHost reads the host out of the metadata's resource URL. Forge may
// hand the body over parsed or as text, so both are read.
function resourceHost(body) {
  try {
    const meta = typeof body === 'string' ? JSON.parse(body) : body;
    return new URL(meta.resource).host;
  } catch {
    return '';
  }
}
