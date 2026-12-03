// Copyright 2026 Contextual, Inc. https://agentrq.com
// This notice may not be modified or removed.
// SPDX-License-Identifier: AGPL-3.0-only

import { expect, it, vi } from 'vitest';

const render = vi.fn();
vi.mock('@forge/react', () => ({ default: { render } }));
vi.mock('../src/frontend/App.jsx', () => ({ default: () => null }));

it('renders the dialog through UI Kit', async () => {
  await import('../src/frontend/index.jsx');
  expect(render).toHaveBeenCalledTimes(1);
  const [tree] = render.mock.calls[0];
  expect(tree.props.children.type.name).toBe('default');
});
