// Copyright 2026 Contextual, Inc. https://agentrq.com
// This notice may not be modified or removed.
// SPDX-License-Identifier: AGPL-3.0-only

import { adfToMarkdown } from './adf.js';
import { attachmentList, mediaLinks } from './attachments.js';
import { issueFields } from './fields.js';

// A task's title is at most 255 characters, the size of its column.
const MAX_TITLE = 255;

export function issueURL(siteUrl, issueKey) {
  return `${siteUrl.replace(/\/+$/, '')}/browse/${issueKey}`;
}

export function taskTitle(issue) {
  const title = `${issue.key}: ${issue.fields?.summary ?? ''}`.trim();
  return title.length > MAX_TITLE ? `${title.slice(0, MAX_TITLE - 1)}…` : title;
}

// commentID orders comments: Jira numbers them in the order they are made.
export function commentID(comment) {
  return Number(comment.id);
}

// media stands for a file in the comment; see mediaLinks.
export function commentText(comment, media) {
  const who = comment.author?.displayName ?? 'Someone';
  const when = (comment.created ?? '').slice(0, 16).replace('T', ' ');
  const text = adfToMarkdown(comment.body, { media }) || '_(no text)_';
  return `**${who}**${when ? ` (${when})` : ''}:\n\n${text}`;
}

// taskBody is the task's instructions: the issue's details, its description,
// its other fields, its attached files and every comment made so far. files
// are the images picked to copy into the task and those copied; see
// attachmentList.
export function taskBody(issue, comments, siteUrl, files = {}) {
  const f = issue.fields ?? {};
  const media = mediaLinks(f.attachment, files.copied);
  const url = issueURL(siteUrl, issue.key);
  const more = issueFields(issue);
  const facts = [
    ['Type', f.issuetype?.name],
    ['Status', f.status?.name],
    ['Priority', f.priority?.name],
    ['Reporter', f.reporter?.displayName],
    ['Assignee', f.assignee?.displayName],
    ['Labels', (f.labels ?? []).join(', ')],
    ...more.facts,
  ]
    .filter(([, v]) => v)
    .map(([k, v]) => `- ${k}: ${v}`);

  const out = [`Jira issue [${issue.key}](${url}): ${f.summary ?? ''}`.trim()];
  if (facts.length > 0) out.push(facts.join('\n'));
  out.push(`## Description\n\n${adfToMarkdown(f.description, { media }) || '_(no description)_'}`);
  out.push(...more.sections.map(([k, v]) => `## ${k}\n\n${v}`));
  const list = attachmentList(f.attachment, files);
  if (list) out.push(list);
  if (comments.length > 0) {
    out.push(`## Comments\n\n${comments.map((c) => commentText(c, media)).join('\n\n---\n\n')}`);
  }
  return out.join('\n\n');
}

// commentReply is one comment made after the issue was sent, posted to its
// task as a reply. attachments are the issue's, read after the comment was
// made, so a file added with it is among them; copied are those sent with
// the reply.
export function commentReply(issueKey, comment, attachments, copied) {
  return `New comment on Jira issue ${issueKey} from ${commentText(comment, mediaLinks(attachments, copied))}`;
}
