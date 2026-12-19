// Copyright 2026 Contextual, Inc. https://agentrq.com
// This notice may not be modified or removed.
// SPDX-License-Identifier: AGPL-3.0-only

import { adfToMarkdown } from './adf.js';

// The system fields a task lists after its first six, in this order, each
// with the label used when Jira sends no name for it. Any other system field
// (lastViewed, progress, creator, the raw time* seconds, …) stays out.
const SYSTEM = {
  project: 'Project',
  parent: 'Parent',
  resolution: 'Resolution',
  components: 'Components',
  fixVersions: 'Fix versions',
  versions: 'Affects versions',
  duedate: 'Due date',
  created: 'Created',
  updated: 'Updated',
  resolutiondate: 'Resolved',
  timetracking: 'Time tracking',
  security: 'Security level',
  issuelinks: 'Linked issues',
  subtasks: 'Sub-tasks',
  environment: 'Environment',
};

// Custom fields whose value is noise to an agent, matched by their type
// (schema.custom): the rank's sort key, the development summary, and a
// service-management SLA, whose name is the SLA's and not its state.
const HIDDEN_CUSTOM = ['com.pyxis.greenhopper.jira:gh-lexo-rank', 'devsummary', 'com.atlassian.servicedesk:sd-sla-field'];

const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

const TIME_TRACKING = [
  ['originalEstimate', 'estimate'],
  ['remainingEstimate', 'remaining'],
  ['timeSpent', 'spent'],
];

// fieldValue turns any field's value into the text an agent reads. An object
// it does not know becomes '' and is left out, rather than dumped as JSON.
export function fieldValue(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return DATE_TIME.test(value) ? value.slice(0, 16).replace('T', ' ') : value;
  if (typeof value !== 'object') return String(value);
  if (Array.isArray(value)) return value.map(fieldValue).filter((s) => s !== '').join(', ');
  if (value.type === 'doc') return adfToMarkdown(value);
  if (value.inwardIssue || value.outwardIssue) return linkText(value);
  if (typeof value.key === 'string') return value.name ? `${value.name} (${value.key})` : issueText(value);
  const time = TIME_TRACKING.filter(([k]) => value[k]).map(([k, word]) => `${word} ${value[k]}`);
  if (time.length > 0) return time.join(', ');
  if (value.child) return [value.value, fieldValue(value.child)].filter(Boolean).join(' › ');
  return fieldValue(value.displayName ?? value.name ?? value.value);
}

// issueText names a parent or sub-task: its key and summary.
function issueText(issue) {
  const summary = issue.fields?.summary;
  return summary ? `${issue.key} (${summary})` : issue.key;
}

// linkText reads a link from this issue's side: "blocks ABC-12 (…)", or
// "is blocked by ABC-13 (…)" when the other issue is the one that blocks.
function linkText(link) {
  const other = link.inwardIssue ?? link.outwardIssue;
  const how = link.type?.[link.inwardIssue ? 'inward' : 'outward'];
  return [how, issueText(other)].filter(Boolean).join(' ');
}

function hidden(schema) {
  const type = schema?.custom ?? '';
  return HIDDEN_CUSTOM.some((s) => type.includes(s));
}

// issueFields lists every field of the issue but the ones taskBody writes
// itself: the system ones above in their order, then each custom field by
// name. A one-line value is a fact; one that spans lines is a section of its
// own. Each pair is [label, text]; an empty value is left out.
export function issueFields(issue) {
  const fields = issue.fields ?? {};
  const names = issue.names ?? {};
  const schema = issue.schema ?? {};
  const label = (id) => names[id] ?? SYSTEM[id] ?? id;

  const system = Object.keys(SYSTEM).filter((id) => id in fields);
  const custom = Object.keys(fields)
    .filter((id) => id.startsWith('customfield_') && !hidden(schema[id]))
    .sort((a, b) => label(a).localeCompare(label(b)));

  const facts = [];
  const sections = [];
  for (const id of [...system, ...custom]) {
    const text = fieldValue(fields[id]).trim();
    if (text === '') continue;
    (text.includes('\n') ? sections : facts).push([label(id), text]);
  }
  return { facts, sections };
}
