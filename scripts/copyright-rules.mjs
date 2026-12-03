// Copyright 2026 Contextual, Inc. https://agentrq.com
// This notice may not be modified or removed.
// SPDX-License-Identifier: AGPL-3.0-only

// The copyright notice every source file carries, and the rules about it: the
// same notice and check as the agentrq repository's (desktop/src/copyright.js),
// with this repository's licence line.
//
// Removing or rewording the notice cannot be prevented, only made loud: CI
// runs the check on every pull request, and a file whose notice is missing or
// altered fails it and is named. The lines are compared after trimming and in
// no other way, so the notice cannot drift into other spellings.

export const NOTICE_LINES = Object.freeze([
  'Copyright 2026 Contextual, Inc. https://agentrq.com',
  'This notice may not be modified or removed.',
  'SPDX-License-Identifier: AGPL-3.0-only',
]);

const slashes = (lines) => lines.map((line) => `// ${line}`).join('\n');
const hashes = (lines) => lines.map((line) => `# ${line}`).join('\n');

export const COMMENT = Object.freeze({
  '.js': slashes,
  '.jsx': slashes,
  '.mjs': slashes,
  '.ts': slashes,
  '.tsx': slashes,
  '.yml': hashes,
  '.yaml': hashes,
});

// Dependencies and build output are not ours to mark: both are regenerated,
// and a claim on somebody else's code would be false.
const NOT_OURS = /(^|\/)(node_modules|dist|coverage)\//;

export function extensionOf(path) {
  const name = String(path ?? '');
  const dot = name.lastIndexOf('.');
  const slash = name.lastIndexOf('/');
  return dot > slash ? name.slice(dot) : '';
}

export function isOurs(path) {
  if (NOT_OURS.test(String(path ?? ''))) return false;
  return Object.hasOwn(COMMENT, extensionOf(path));
}

// noticeFor is the exact block this file should carry, or '' for one that
// carries none.
export function noticeFor(path) {
  const comment = COMMENT[extensionOf(path)];
  return comment ? comment(NOTICE_LINES) : '';
}

// carriesNotice looks in the first few lines rather than only the first: a
// file may open with something that must stay on top, such as a shebang or a
// test environment comment.
export function carriesNotice(contents, path, within = 8) {
  const wanted = noticeFor(path);
  if (!wanted) return true;
  const head = String(contents ?? '')
    .split('\n')
    .slice(0, within)
    .map((line) => line.trim());
  const block = wanted.split('\n').map((line) => line.trim());
  return head.some((_, at) => block.every((line, n) => head[at + n] === line));
}

// withNotice is the file with its notice added at the top, after a shebang,
// or unchanged if it already has one.
export function withNotice(contents, path) {
  const text = String(contents ?? '');
  if (!noticeFor(path) || carriesNotice(text, path)) return text;
  if (text.startsWith('#!')) {
    const end = text.indexOf('\n');
    const shebang = end === -1 ? text : text.slice(0, end);
    const rest = end === -1 ? '' : text.slice(end + 1);
    return `${shebang}\n${noticeFor(path)}\n\n${rest}`;
  }
  return `${noticeFor(path)}\n\n${text}`;
}
