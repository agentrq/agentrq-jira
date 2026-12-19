// Copyright 2026 Contextual, Inc. https://agentrq.com
// This notice may not be modified or removed.
// SPDX-License-Identifier: AGPL-3.0-only

import React, { useEffect, useState } from 'react';
import {
  Button,
  ButtonGroup,
  Label,
  Link,
  LoadingButton,
  RadioGroup,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Text,
  TextArea,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { MAX_INSTRUCTIONS, PAYLOAD } from '../instructions.js';

export const ASSIGNEE_OPTIONS = [
  { name: 'assignee', value: 'agent', label: 'The agent, to start on it' },
  { name: 'assignee', value: 'human', label: 'Me' },
];

function message(err) {
  return err?.message || String(err);
}

// App is the "Send to AgentRQ" dialog. It shows one of three things: a Connect
// button, the form that sends the issue, or the task it was sent as.
export default function App() {
  const [state, setState] = useState(null);
  const [workspace, setWorkspace] = useState(null);
  const [assignee, setAssignee] = useState('agent');
  const [instructions, setInstructions] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function run(fn) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await fn();
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  function load() {
    return run(async () => setState(await invoke('state')));
  }

  useEffect(() => {
    load();
  }, []);

  const connect = () =>
    run(async () => {
      await invoke('connect');
      setState(await invoke('state'));
    });

  // pick fills the instructions with those last sent to the workspace.
  function pick(option) {
    setWorkspace(option);
    setInstructions(state.instructions?.[option.value] ?? '');
  }

  const send = () =>
    run(async () => {
      const sent = await invoke('send', { workspaceId: workspace.value, assignee, instructions });
      setState({ connected: true, sent });
    });

  const sendNewComments = () =>
    run(async () => {
      const out = await invoke('sendNewComments');
      if (out.gone) {
        setState(await invoke('state'));
        setNotice('The task was deleted in AgentRQ. Send the issue again to make a new one.');
        return;
      }
      setState({ connected: true, sent: out.sent });
      setNotice(out.posted === 0 ? 'No new comments.' : `Sent ${out.posted} new comment${out.posted === 1 ? '' : 's'}.`);
    });

  const sendAgain = () =>
    run(async () => {
      const out = await invoke('forget');
      setWorkspace(null);
      setState({ connected: true, sent: null, ...out });
    });

  const alerts = (
    <>
      {error && (
        <SectionMessage appearance="error" title="Something went wrong">
          <Text>{error}</Text>
        </SectionMessage>
      )}
      {notice && (
        <SectionMessage appearance="information">
          <Text>{notice}</Text>
        </SectionMessage>
      )}
    </>
  );

  if (!state) {
    return (
      <Stack space="space.200">
        {alerts}
        {busy ? <Spinner label="Loading" /> : <Button onClick={load}>Try again</Button>}
      </Stack>
    );
  }

  if (!state.connected) {
    return (
      <Stack space="space.200">
        {alerts}
        <Text>Connect your AgentRQ account to send Jira issues to its workspaces.</Text>
        <LoadingButton appearance="primary" isLoading={busy} onClick={connect}>
          Connect AgentRQ
        </LoadingButton>
      </Stack>
    );
  }

  if (state.sent) {
    const { sent } = state;
    return (
      <Stack space="space.200">
        {alerts}
        <Text>
          Sent to <Link href={sent.url} openNewTab>{`the task in ${sent.workspaceName}`}</Link>.
        </Text>
        <Text>Comments made on the issue since reach the agent when you send them: each becomes a reply on the task.</Text>
        <ButtonGroup>
          <LoadingButton appearance="primary" isLoading={busy} onClick={sendNewComments}>
            Send new comments
          </LoadingButton>
          <Button isDisabled={busy} onClick={sendAgain}>
            Send as a new task
          </Button>
        </ButtonGroup>
      </Stack>
    );
  }

  const options = (state.workspaces ?? []).map((w) => ({ label: w.name, value: w.id }));
  return (
    <Stack space="space.200">
      {alerts}
      <Label labelFor="workspace">Workspace</Label>
      <Select inputId="workspace" options={options} value={workspace} onChange={pick} placeholder="Pick a workspace" />
      <Label labelFor="assignee">Assign the task to</Label>
      <RadioGroup name="assignee" options={ASSIGNEE_OPTIONS} value={assignee} onChange={(e) => setAssignee(e.target.value)} />
      {workspace && (
        <>
          <Label labelFor="instructions">Instructions (optional)</Label>
          <TextArea
            id="instructions"
            value={instructions}
            maxLength={MAX_INSTRUCTIONS}
            onChange={(e) => setInstructions(e.target.value)}
            placeholder="What the agent should do with the issue"
          />
          <Text>{`They are kept for your next send to this workspace. The issue goes where they say ${PAYLOAD}, or after them.`}</Text>
        </>
      )}
      <Text>The task gets the issue's details, its description and its comments.</Text>
      <LoadingButton appearance="primary" isLoading={busy} isDisabled={!workspace} onClick={send}>
        Send to AgentRQ
      </LoadingButton>
    </Stack>
  );
}
