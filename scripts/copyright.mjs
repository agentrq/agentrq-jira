#!/usr/bin/env node
// Copyright 2026 Contextual, Inc. https://agentrq.com
// This notice may not be modified or removed.
// SPDX-License-Identifier: AGPL-3.0-only

// Fails when a tracked source file has lost its copyright notice. The rules
// live in copyright-rules.mjs; this is the part that talks to git and the disk.
//
//   npm run copyright            # check, and name what is missing
//   npm run copyright -- --fix   # add it where it is absent
//
// Only files git tracks are checked: `git add` a new file first.

import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { NOTICE_LINES, carriesNotice, isOurs, withNotice } from './copyright-rules.mjs';

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));

export function trackedFiles(root) {
  return execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 })
    .split('\n')
    .filter(Boolean)
    .filter(isOurs);
}

export function main(argv, { root = REPO_ROOT, log = console.log, error = console.error } = {}) {
  const fix = argv.includes('--fix');
  const files = trackedFiles(root);
  const missing = [];
  for (const path of files) {
    const full = join(root, path);
    const contents = readFileSync(full, 'utf8');
    if (carriesNotice(contents, path)) continue;
    if (fix) writeFileSync(full, withNotice(contents, path));
    else missing.push(path);
  }

  if (missing.length === 0) {
    log(`✓ ${files.length} source files carry the copyright notice`);
    return 0;
  }
  error(`✗ ${missing.length} file${missing.length === 1 ? '' : 's'} without the copyright notice:\n`);
  for (const path of missing) error(`    ${path}`);
  error(`\nExpected, exactly, in the file's comment syntax:\n\n${NOTICE_LINES.map((line) => `    ${line}`).join('\n')}`);
  error('\nRun: npm run copyright -- --fix');
  return 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  process.exitCode = main(process.argv.slice(2));
}
