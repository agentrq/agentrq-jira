// @vitest-environment jsdom
// Copyright 2026 Contextual, Inc. https://agentrq.com
// This notice may not be modified or removed.
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

// UI Kit renders through Atlassian's host, so each component stands in as
// the plain element it shows.
vi.mock('@forge/react', () => ({
  Stack: ({ children }) => <div>{children}</div>,
  ButtonGroup: ({ children }) => <div>{children}</div>,
  Text: ({ children }) => <p>{children}</p>,
  Label: ({ children, labelFor }) => <label htmlFor={labelFor}>{children}</label>,
  Link: ({ children, href }) => <a href={href}>{children}</a>,
  Spinner: ({ label }) => <span role="progressbar">{label}</span>,
  SectionMessage: ({ children, title, appearance }) => (
    <section data-appearance={appearance}>
      {title && <h2>{title}</h2>}
      {children}
    </section>
  ),
  Button: ({ children, onClick, isDisabled }) => (
    <button onClick={onClick} disabled={isDisabled}>
      {children}
    </button>
  ),
  LoadingButton: ({ children, onClick, isDisabled, isLoading }) => (
    <button onClick={onClick} disabled={isDisabled || isLoading} data-loading={String(Boolean(isLoading))}>
      {children}
    </button>
  ),
  Select: ({ inputId, options, value, onChange, placeholder }) => (
    <select
      id={inputId}
      value={value?.value ?? ''}
      onChange={(e) => onChange(options.find((o) => o.value === e.target.value))}
    >
      <option value="">{placeholder}</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  ),
  TextArea: ({ id, value, onChange, maxLength, placeholder }) => (
    <textarea id={id} value={value} onChange={onChange} maxLength={maxLength} placeholder={placeholder} />
  ),
  RadioGroup: ({ options, value, onChange }) => (
    <div role="radiogroup">
      {options.map((o) => (
        <label key={o.value}>
          <input type="radio" name={o.name} value={o.value} checked={value === o.value} onChange={onChange} />
          {o.label}
        </label>
      ))}
    </div>
  ),
}));

const invoke = vi.fn();
vi.mock('@forge/bridge', () => ({ invoke: (...args) => invoke(...args) }));

const { default: App } = await import('../src/frontend/App.jsx');

const sent = { workspaceId: 'w1', workspaceName: 'backend', taskId: 't1', url: 'https://app.agentrq.com/workspaces/w1/tasks/t1' };
const form = {
  connected: true,
  sent: null,
  workspaces: [{ id: 'w1', name: 'backend' }, { id: 'w2', name: 'docs' }],
  instructions: { w2: 'Write the docs for {{EVENT_PAYLOAD}}' },
};

// answers makes invoke answer each call by name, in order.
function answers(map) {
  invoke.mockImplementation(async (name, payload) => {
    const next = map[name];
    if (!next) throw new Error(`unexpected ${name}`);
    const value = Array.isArray(next) ? next.shift() : next;
    if (value instanceof Error) throw value;
    return typeof value === 'function' ? value(payload) : value;
  });
}

beforeEach(() => {
  invoke.mockReset();
});
afterEach(cleanup);

describe('App', () => {
  it('shows a spinner, then the Connect button', async () => {
    answers({ state: { connected: false }, connect: { connected: true } });
    render(<App />);
    expect(screen.getByRole('progressbar')).toBeTruthy();

    fireEvent.click(await screen.findByText('Connect AgentRQ'));
    answers({ state: form, connect: { connected: true } });
    await screen.findByText('Workspace');
    expect(invoke).toHaveBeenCalledWith('connect');
  });

  it('sends the issue to the picked workspace and assignee', async () => {
    answers({ state: form, send: (payload) => ({ ...sent, payload }) });
    render(<App />);
    const send = await screen.findByText('Send to AgentRQ');
    expect(send.disabled).toBe(true);

    fireEvent.change(screen.getByLabelText('Workspace'), { target: { value: 'w2' } });
    fireEvent.click(screen.getByLabelText('Me'));
    fireEvent.click(screen.getByText('Send to AgentRQ'));

    await screen.findByText('the task in backend');
    expect(invoke).toHaveBeenCalledWith('send', {
      workspaceId: 'w2',
      assignee: 'human',
      instructions: 'Write the docs for {{EVENT_PAYLOAD}}',
    });
    expect(screen.getByText('the task in backend').getAttribute('href')).toBe(sent.url);
  });

  it('assigns to the agent unless told otherwise', async () => {
    answers({ state: form, send: sent });
    render(<App />);
    fireEvent.change(await screen.findByLabelText('Workspace'), { target: { value: 'w1' } });
    fireEvent.click(screen.getByText('Send to AgentRQ'));
    await screen.findByText('Send new comments');
    expect(invoke).toHaveBeenCalledWith('send', { workspaceId: 'w1', assignee: 'agent', instructions: '' });
  });

  it('shows the instructions once a workspace is picked, filled with those kept for it', async () => {
    answers({ state: form });
    render(<App />);
    await screen.findByLabelText('Workspace');
    expect(screen.queryByLabelText('Instructions (optional)')).toBeNull();

    fireEvent.change(screen.getByLabelText('Workspace'), { target: { value: 'w2' } });
    const box = screen.getByLabelText('Instructions (optional)');
    expect(box.value).toBe('Write the docs for {{EVENT_PAYLOAD}}');
    expect(box.maxLength).toBe(10000);
    expect(screen.getByText(/The issue goes where they say \{\{EVENT_PAYLOAD\}\}, or after them\./)).toBeTruthy();

    fireEvent.change(box, { target: { value: 'Draft' } });
    fireEvent.change(screen.getByLabelText('Workspace'), { target: { value: 'w1' } });
    expect(screen.getByLabelText('Instructions (optional)').value).toBe('');
    fireEvent.change(screen.getByLabelText('Workspace'), { target: { value: 'w2' } });
    expect(screen.getByLabelText('Instructions (optional)').value).toBe('Write the docs for {{EVENT_PAYLOAD}}');
  });

  it('sends the instructions as typed', async () => {
    answers({ state: form, send: sent });
    render(<App />);
    fireEvent.change(await screen.findByLabelText('Workspace'), { target: { value: 'w1' } });
    fireEvent.change(screen.getByLabelText('Instructions (optional)'), { target: { value: 'Fix it.' } });
    fireEvent.click(screen.getByText('Send to AgentRQ'));
    await screen.findByText('Send new comments');
    expect(invoke).toHaveBeenCalledWith('send', { workspaceId: 'w1', assignee: 'agent', instructions: 'Fix it.' });
  });

  it('leaves the instructions empty when none are kept', async () => {
    answers({ state: { connected: true, sent: null, workspaces: form.workspaces } });
    render(<App />);
    fireEvent.change(await screen.findByLabelText('Workspace'), { target: { value: 'w2' } });
    expect(screen.getByLabelText('Instructions (optional)').value).toBe('');
  });

  it('lists no workspaces when there are none', async () => {
    answers({ state: { connected: true, sent: null } });
    render(<App />);
    expect((await screen.findByLabelText('Workspace')).options).toHaveLength(1);
  });

  it('sends new comments and says how many', async () => {
    answers({
      state: { connected: true, sent },
      sendNewComments: [
        { posted: 2, gone: false, sent },
        { posted: 1, gone: false, sent },
        { posted: 0, gone: false, sent },
      ],
    });
    render(<App />);
    fireEvent.click(await screen.findByText('Send new comments'));
    await screen.findByText('Sent 2 new comments.');
    fireEvent.click(screen.getByText('Send new comments'));
    await screen.findByText('Sent 1 new comment.');
    fireEvent.click(screen.getByText('Send new comments'));
    await screen.findByText('No new comments.');
  });

  it('offers a new send when the task was deleted', async () => {
    answers({ state: [{ connected: true, sent }, form], sendNewComments: { posted: 0, gone: true } });
    render(<App />);
    fireEvent.click(await screen.findByText('Send new comments'));
    await screen.findByText('The task was deleted in AgentRQ. Send the issue again to make a new one.');
    expect(screen.getByLabelText('Workspace')).toBeTruthy();
  });

  it('sends the issue again as a new task', async () => {
    answers({ state: { connected: true, sent }, forget: { workspaces: form.workspaces, instructions: form.instructions } });
    render(<App />);
    fireEvent.click(await screen.findByText('Send as a new task'));
    expect((await screen.findByLabelText('Workspace')).value).toBe('');
    expect(invoke).toHaveBeenCalledWith('forget');
    fireEvent.change(screen.getByLabelText('Workspace'), { target: { value: 'w2' } });
    expect(screen.getByLabelText('Instructions (optional)').value).toBe('Write the docs for {{EVENT_PAYLOAD}}');
  });

  it('shows an error, and loads again on Try again', async () => {
    answers({ state: [new Error('Jira answered 403.'), form] });
    render(<App />);
    await screen.findByText('Jira answered 403.');
    expect(screen.getByText('Something went wrong')).toBeTruthy();
    fireEvent.click(screen.getByText('Try again'));
    await screen.findByText('Workspace');
  });

  it('shows an error that is not an Error', async () => {
    invoke.mockRejectedValue('offline');
    render(<App />);
    await screen.findByText('offline');
  });

  it('keeps the form when a send fails', async () => {
    answers({ state: form, send: new Error('AgentRQ answered 401.') });
    render(<App />);
    fireEvent.change(await screen.findByLabelText('Workspace'), { target: { value: 'w1' } });
    fireEvent.click(screen.getByText('Send to AgentRQ'));
    await screen.findByText('AgentRQ answered 401.');
    expect(screen.getByLabelText('Workspace').value).toBe('w1');
  });
});
