// Copyright 2026 Contextual, Inc. https://agentrq.com
// This notice may not be modified or removed.
// SPDX-License-Identifier: AGPL-3.0-only

import { route } from '@forge/api';

// Every field but the heavy ones read elsewhere or never shown. expand adds
// each field's display name and type, a custom field's included.
const ISSUE_FIELDS = '*all,-comment,-worklog,-watches,-votes';
const PAGE = 100;

// createJira reads an issue and its comments as the user who opened it, so a
// comment they may not see is never sent to AgentRQ. requestJira is
// api.asUser().requestJira.
export function createJira(requestJira) {
  async function get(path) {
    const res = await requestJira(path, { headers: { Accept: 'application/json' } });
    if (!res.ok) {
      throw new Error(`Jira answered ${res.status} for ${path}.`);
    }
    return res.json();
  }

  return {
    getIssue(issueKey) {
      return get(route`/rest/api/3/issue/${issueKey}?fields=${ISSUE_FIELDS}&expand=names,schema`);
    },
    // getAttachments returns the issue's attached files.
    async getAttachments(issueKey) {
      const issue = await get(route`/rest/api/3/issue/${issueKey}?fields=attachment`);
      return issue.fields?.attachment ?? [];
    },
    // getAttachmentContent returns an attached file's bytes as base64.
    async getAttachmentContent(id) {
      const path = route`/rest/api/3/attachment/content/${id}`;
      const res = await requestJira(path);
      if (!res.ok) {
        throw new Error(`Jira answered ${res.status} for ${path}.`);
      }
      return Buffer.from(await res.arrayBuffer()).toString('base64');
    },
    // getComments returns every comment, oldest first.
    async getComments(issueKey) {
      const comments = [];
      for (let startAt = 0; ; ) {
        const page = await get(
          route`/rest/api/3/issue/${issueKey}/comment?startAt=${startAt}&maxResults=${PAGE}&orderBy=created`,
        );
        const got = page.comments ?? [];
        comments.push(...got);
        startAt += got.length;
        if (got.length === 0 || startAt >= (page.total ?? 0)) break;
      }
      return comments;
    },
  };
}
