// Copyright 2026 Contextual, Inc. https://agentrq.com
// This notice may not be modified or removed.
// SPDX-License-Identifier: AGPL-3.0-only

import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  NOTICE_LINES,
  carriesNotice,
  extensionOf,
  isOurs,
  noticeFor,
  withNotice,
} from '../scripts/copyright-rules.mjs';
import { main, trackedFiles } from '../scripts/copyright.mjs';

const JS = NOTICE_LINES.map((l) => `// ${l}`).join('\n');
const YML = NOTICE_LINES.map((l) => `# ${l}`).join('\n');

describe('rules', () => {
  it('reads an extension from the last segment only', () => {
    expect(extensionOf('src/a.test.js')).toBe('.js');
    expect(extensionOf('.github/workflows')).toBe('');
    expect(extensionOf('Makefile')).toBe('');
    expect(extensionOf(undefined)).toBe('');
  });

  it('marks our source files, not dependencies or output', () => {
    expect(isOurs('src/frontend/App.jsx')).toBe(true);
    expect(isOurs('.github/workflows/test.yml')).toBe(true);
    expect(isOurs('README.md')).toBe(false);
    expect(isOurs('node_modules/x/index.js')).toBe(false);
    expect(isOurs('coverage/lcov.js')).toBe(false);
    expect(isOurs('dist/index.js')).toBe(false);
    expect(isOurs(null)).toBe(false);
  });

  it('writes the notice in each file’s comment syntax', () => {
    expect(noticeFor('a.js')).toBe(JS);
    expect(noticeFor('manifest.yml')).toBe(YML);
    expect(noticeFor('README.md')).toBe('');
  });

  it('finds the whole notice near the top, and only the whole notice', () => {
    expect(carriesNotice(`${JS}\n\ncode`, 'a.js')).toBe(true);
    expect(carriesNotice(`// @vitest-environment jsdom\n${JS}\n`, 'a.jsx')).toBe(true);
    expect(carriesNotice(`  ${YML.replace(/\n/g, '  \n')}`, 'a.yml')).toBe(true);
    expect(carriesNotice(JS.replace('AGPL-3.0-only', 'MIT'), 'a.js')).toBe(false);
    expect(carriesNotice(`${'\n'.repeat(10)}${JS}`, 'a.js')).toBe(false);
    expect(carriesNotice(undefined, 'a.js')).toBe(false);
    expect(carriesNotice('anything', 'README.md')).toBe(true);
  });

  it('adds the notice on top, after a shebang, and only once', () => {
    expect(withNotice('code\n', 'a.js')).toBe(`${JS}\n\ncode\n`);
    expect(withNotice('#!/usr/bin/env node\ncode\n', 'a.mjs')).toBe(`#!/usr/bin/env node\n${JS}\n\ncode\n`);
    expect(withNotice('#!/usr/bin/env node', 'a.mjs')).toBe(`#!/usr/bin/env node\n${JS}\n\n`);
    expect(withNotice(`${JS}\n`, 'a.js')).toBe(`${JS}\n`);
    expect(withNotice('text', 'README.md')).toBe('text');
    expect(withNotice(undefined, 'a.js')).toBe(`${JS}\n\n`);
  });
});

describe('main', () => {
  let root;
  const write = (path, text) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  };
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'copyright-'));
    git('init', '-q');
    write('src/good.js', `${JS}\n\nok\n`);
    write('src/bad.js', 'bad\n');
    write('.github/workflows/ci.yml', 'name: CI\n');
    write('README.md', '# readme\n');
    write('src/untracked.js', 'not tracked\n');
    git('add', 'src/good.js', 'src/bad.js', '.github/workflows/ci.yml', 'README.md');
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('lists only tracked source files', () => {
    expect(trackedFiles(root).sort()).toEqual(['.github/workflows/ci.yml', 'src/bad.js', 'src/good.js']);
  });

  it('names each file without the notice, and fails', () => {
    const log = vi.fn();
    const error = vi.fn();
    expect(main([], { root, log, error })).toBe(1);
    const out = error.mock.calls.map((c) => c[0]).join('\n');
    expect(out).toContain('✗ 2 files without the copyright notice');
    expect(out).toContain('    src/bad.js');
    expect(out).toContain('    .github/workflows/ci.yml');
    expect(out).toContain('npm run copyright -- --fix');
    expect(log).not.toHaveBeenCalled();
  });

  it('says "file" for one', () => {
    write('.github/workflows/ci.yml', `${YML}\n\nname: CI\n`);
    const error = vi.fn();
    expect(main([], { root, error })).toBe(1);
    expect(error.mock.calls[0][0]).toContain('✗ 1 file without');
  });

  it('adds the notice with --fix, after which the check passes', () => {
    const log = vi.fn();
    expect(main(['--fix'], { root, log })).toBe(0);
    expect(readFileSync(join(root, 'src/bad.js'), 'utf8')).toBe(`${JS}\n\nbad\n`);
    expect(readFileSync(join(root, '.github/workflows/ci.yml'), 'utf8')).toBe(`${YML}\n\nname: CI\n`);
    expect(readFileSync(join(root, 'src/untracked.js'), 'utf8')).toBe('not tracked\n');
    expect(main([], { root, log })).toBe(0);
    expect(log).toHaveBeenLastCalledWith('✓ 3 source files carry the copyright notice');
  });

  it('checks this repository by default', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      expect(main([])).toBe(0);
    } finally {
      log.mockRestore();
    }
  });

  it('runs as a script', async () => {
    const argv = process.argv;
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      process.argv = [argv[0], resolve('scripts/copyright.mjs')];
      vi.resetModules();
      await import('../scripts/copyright.mjs');
      expect(log).toHaveBeenCalledTimes(1);
      expect(log.mock.calls[0][0]).toMatch(/^✓ \d+ source files carry the copyright notice$/);

      process.argv = [argv[0]];
      vi.resetModules();
      await import('../scripts/copyright.mjs');
      expect(log).toHaveBeenCalledTimes(1);
    } finally {
      process.argv = argv;
      process.exitCode = undefined;
      log.mockRestore();
    }
  });
});
