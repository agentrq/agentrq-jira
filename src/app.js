// Copyright 2026 Contextual, Inc. https://agentrq.com
// This notice may not be modified or removed.
// SPDX-License-Identifier: AGPL-3.0-only

import { mediaNames } from './adf.js';
import { filesRefused } from './agentrq.js';
import { pickAttachments } from './attachments.js';
import { MAX_INSTRUCTIONS } from './instructions.js';
import { commentID, commentReply, taskBody, taskTitle } from './task.js';

export const ASSIGNEES = ['agent', 'human'];

// sentKey names what this user sent this issue as. It is per user: two people
// can send one issue to their own AgentRQ accounts, and neither sees the
// other's task.
export function sentKey(accountId, issueId) {
  return `sent:${accountId}:${issueId}`;
}

// instructionsKey names this user's instructions, one record of
// { [workspaceId]: text } for all their workspaces, so the dialog reads them
// in one call.
export function instructionsKey(accountId) {
  return `instructions:${accountId}`;
}

export function taskURL(appUrl, workspaceId, taskId) {
  return `${appUrl.replace(/\/+$/, '')}/workspaces/${workspaceId}/tasks/${taskId}`;
}

function siteURL(context, issue) {
  if (context.siteUrl) return context.siteUrl;
  return new URL(issue.self).origin;
}

function issueOf(context) {
  const issue = context.extension?.issue;
  if (!issue?.key || !issue?.id) throw new Error('Open this from a Jira issue.');
  return issue;
}

// createApp holds what the dialog asks for. Its dependencies are passed in, so
// each part is tested without Forge:
//   auth:    { hasCredentials(), requestCredentials() } for the AgentRQ provider
//   agentrq: the client from agentrq.js
//   jira:    the reader from jira.js
//   store:   { get, set, delete }, Forge's key-value store
//   appUrl:  the AgentRQ web app, for links to tasks
export function createApp({ auth, agentrq, jira, store, appUrl }) {
  // download reads the picked files from Jira. One that cannot be read is
  // left out, and the task's list says so; it does not stop the send.
  async function download(picked) {
    const read = await Promise.allSettled(picked.map((a) => jira.getAttachmentContent(a.id)));
    const copied = picked.filter((_, i) => read[i].status === 'fulfilled');
    const files = copied.map((a) => ({ filename: a.filename, mimeType: a.mimeType, data: read[picked.indexOf(a)].value }));
    return { copied, files };
  }

  // withFiles makes a call that carries files, and makes it once more without
  // them when the server is older than the field. build(copied) is the call's
  // text for what is copied.
  async function withFiles(call, build, { copied, files }) {
    try {
      return await call(build(copied), files);
    } catch (err) {
      if (files.length === 0 || !filesRefused(err)) throw err;
      return call(build([]), []);
    }
  }

  async function sentRecord(context) {
    const issue = issueOf(context);
    const record = await store.get(sentKey(context.accountId, issue.id));
    return record ? { ...record, url: taskURL(appUrl, record.workspaceId, record.taskId) } : null;
  }

  async function instructionsOf(context) {
    return (await store.get(instructionsKey(context.accountId))) ?? {};
  }

  // form is what the dialog needs to send the issue: the workspaces, and the
  // instructions last sent to each.
  async function form(context) {
    const [workspaces, instructions] = await Promise.all([agentrq.listWorkspaces(), instructionsOf(context)]);
    return { workspaces, instructions };
  }

  // keepInstructions saves the instructions sent to a workspace, for the next
  // send there. Empty ones are forgotten, and unchanged ones are not written.
  async function keepInstructions(context, workspaceId, text) {
    const all = await instructionsOf(context);
    if ((all[workspaceId] ?? '') === text) return;
    if (text) all[workspaceId] = text;
    else delete all[workspaceId];
    const key = instructionsKey(context.accountId);
    if (Object.keys(all).length > 0) await store.set(key, all);
    else await store.delete(key);
  }

  return {
    // state is what the dialog opens with.
    async state({ context }) {
      if (!(await auth.hasCredentials())) {
        return { connected: false };
      }
      const sent = await sentRecord(context);
      if (sent) {
        return { connected: true, sent };
      }
      return { connected: true, sent: null, ...(await form(context)) };
    },

    // connect asks Forge for the user's consent. requestCredentials always
    // throws the error Forge turns into its sign-in prompt, so it is never
    // caught here, and it is called only while the user has no credentials:
    // after consent Forge calls connect again, and a second throw there reads
    // "User consent was required again after consenting".
    async connect() {
      if (!(await auth.hasCredentials())) {
        await auth.requestCredentials();
      }
      return { connected: true };
    },

    async send({ payload, context }) {
      const { workspaceId, assignee, instructions: given } = payload ?? {};
      if (!workspaceId) throw new Error('Pick a workspace.');
      if (!ASSIGNEES.includes(assignee)) throw new Error('Pick who the task is for.');
      const instructions = String(given ?? '').trim();
      if (instructions.length > MAX_INSTRUCTIONS) {
        throw new Error(`Shorten the instructions to ${MAX_INSTRUCTIONS.toLocaleString('en-US')} characters or fewer.`);
      }
      const ref = issueOf(context);
      const workspaces = await agentrq.listWorkspaces();
      const workspace = workspaces.find((w) => w.id === workspaceId);
      if (!workspace) throw new Error('That workspace is not in your AgentRQ account.');

      const issue = await jira.getIssue(ref.key);
      const comments = (await jira.getComments(ref.key)).sort((a, b) => commentID(a) - commentID(b));
      const attachments = issue.fields?.attachment;
      const names = [issue.fields?.description, ...comments.map((c) => c.body)].flatMap(mediaNames);
      const picked = pickAttachments(attachments, names);
      const task = await withFiles(
        (body, files) => agentrq.createTask({ workspaceId, title: taskTitle(issue), body, assignee, attachments: files }),
        (copied) => taskBody(issue, comments, siteURL(context, issue), { instructions, picked, copied }),
        await download(picked),
      );
      const record = {
        workspaceId,
        workspaceName: workspace.name,
        taskId: task.id,
        lastCommentId: comments.length > 0 ? commentID(comments[comments.length - 1]) : 0,
        sentAt: new Date().toISOString(),
      };
      await store.set(sentKey(context.accountId, ref.id), record);
      await keepInstructions(context, workspaceId, instructions);
      return { ...record, url: taskURL(appUrl, workspaceId, task.id) };
    },

    // sendNewComments posts each comment made since the last send as a reply
    // to the task, oldest first. It records each one as it goes, so a failure
    // part way never sends a comment twice.
    async sendNewComments({ context }) {
      const ref = issueOf(context);
      const key = sentKey(context.accountId, ref.id);
      const record = await store.get(key);
      if (!record) throw new Error('Send this issue to AgentRQ first.');

      const fresh = (await jira.getComments(ref.key))
        .filter((c) => commentID(c) > record.lastCommentId)
        .sort((a, b) => commentID(a) - commentID(b));
      // A file added with a comment is attached to the issue, so the list is
      // read after the comments.
      const attachments = fresh.length > 0 ? await jira.getAttachments(ref.key) : [];
      let posted = 0;
      for (const comment of fresh) {
        try {
          const picked = pickAttachments(attachments, mediaNames(comment.body), { namedOnly: true });
          await withFiles(
            (text, files) => agentrq.replyToTask({ workspaceId: record.workspaceId, taskId: record.taskId, text, attachments: files }),
            (copied) => commentReply(ref.key, comment, attachments, copied),
            await download(picked),
          );
        } catch (err) {
          if (err.notFound) {
            // The task was deleted in AgentRQ: forget it, so the issue can be
            // sent again.
            await store.delete(key);
            return { posted, gone: true };
          }
          throw err;
        }
        record.lastCommentId = commentID(comment);
        await store.set(key, record);
        posted++;
      }
      return { posted, gone: false, sent: { ...record, url: taskURL(appUrl, record.workspaceId, record.taskId) } };
    },

    // forget drops the record, so the issue can be sent as a new task.
    async forget({ context }) {
      const ref = issueOf(context);
      await store.delete(sentKey(context.accountId, ref.id));
      return form(context);
    },
  };
}
