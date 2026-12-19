// Copyright 2026 Contextual, Inc. https://agentrq.com
// This notice may not be modified or removed.
// SPDX-License-Identifier: AGPL-3.0-only

// The issue's images are copied into the task, as far as one request to
// AgentRQ holds them; every other file, and an image that does not fit, is
// linked to where it is in Jira, for an agent with Jira access to open.

// MAX_ATTACHMENT_BYTES is what one send copies. AgentRQ refuses a request
// over 4 MiB, and base64 makes a file a third larger.
export const MAX_ATTACHMENT_BYTES = 2.5 * 1024 * 1024;

const isImage = (a) => String(a.mimeType ?? '').startsWith('image/');

// usable keeps the attachments a link can be made for, in the order they were
// added: Jira numbers them as they come.
function usable(attachments) {
  return (attachments ?? []).filter((a) => a?.filename && a.content).sort((a, b) => Number(a.id) - Number(b.id));
}

// byName finds an attachment by its filename. When names repeat, the newest
// attachment is the one meant.
function byName(attachments) {
  return new Map(usable(attachments).map((a) => [a.filename, a]));
}

function link(a) {
  return `[${a.filename.replace(/[\\[\]]/g, '\\$&')}](${a.content})`;
}

// pickAttachments chooses the images to copy: those the text shows, in the
// order it shows them, then, unless named only, the issue's other images,
// while their sizes add up to no more than budget. One that does not fit is
// passed over, and a smaller one after it may still be taken.
export function pickAttachments(attachments, names, { namedOnly = false, budget = MAX_ATTACHMENT_BYTES } = {}) {
  const found = byName(attachments);
  const named = names.map((n) => found.get(n)).filter(Boolean);
  const candidates = new Set(namedOnly ? named : [...named, ...usable(attachments)]);
  const picked = [];
  let total = 0;
  for (const a of candidates) {
    const size = Number(a.size);
    if (!isImage(a) || !Number.isFinite(size) || total + size > budget) continue;
    picked.push(a);
    total += size;
  }
  return picked;
}

// mediaLinks is adfToMarkdown's media for an issue: a file in the text names
// its attachment by filename in alt, since its own id is not the
// attachment's. One copied into the task says so; any other is linked.
export function mediaLinks(attachments, copied = []) {
  const found = byName(attachments);
  return (node) => {
    const { type, alt } = node.attrs ?? {};
    const a = type === 'file' ? found.get(alt) : undefined;
    if (!a) return '';
    return copied.includes(a) ? `_(${a.filename}, attached to this task)_` : link(a);
  };
}

export function sizeText(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// attachmentList is the task's section naming every file of the issue, and
// whether it was copied, or '' when it has none. picked are the images chosen
// to copy, and copied those that were: a picked one not copied could not be
// read from Jira, or AgentRQ took no files.
export function attachmentList(attachments, { picked = [], copied = [] } = {}) {
  const files = usable(attachments);
  if (files.length === 0) return '';
  const lines = files.map((a) => {
    const size = sizeText(a.size);
    const name = copied.includes(a) ? a.filename : link(a);
    let where = 'in Jira';
    if (copied.includes(a)) where = 'attached to this task';
    else if (picked.includes(a)) where = 'could not be copied: in Jira';
    else if (isImage(a)) where = 'too large to copy: in Jira';
    return `- ${name}${size ? ` (${size})` : ''}, ${where}`;
  });
  const note = files.some((a) => !copied.includes(a)) ? '\n\nOpen the files in Jira with your Jira access.' : '';
  return `## Attachments${note}\n\n${lines.join('\n')}`;
}
