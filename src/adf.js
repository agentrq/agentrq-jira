// Copyright 2026 Contextual, Inc. https://agentrq.com
// This notice may not be modified or removed.
// SPDX-License-Identifier: AGPL-3.0-only

// adfToMarkdown turns Jira's rich text (Atlassian Document Format) into the
// markdown an agent reads. It keeps the text and its structure; what has no
// markdown form (a colour, a panel's type) is dropped. An attached file is
// what media(node) makes of it, such as a link to the issue's attachment, else
// a note that one is there; an image from the web is shown from its URL.
export function adfToMarkdown(doc, { media } = {}) {
  if (!doc || typeof doc !== 'object') return '';
  return blocks(resolveMedia(doc.content, media)).trim();
}

const MEDIA = new Set(['media', 'mediaInline']);

// mediaNames is the alt, normally the filename, of every attached file the
// document shows, in the order it shows them.
export function mediaNames(doc) {
  const names = [];
  const walk = (nodes) => {
    for (const n of nodes ?? []) {
      if (MEDIA.has(n.type) && n.attrs?.type === 'file' && n.attrs.alt) names.push(n.attrs.alt);
      walk(n.content);
    }
  };
  walk(doc?.content);
  return names;
}

// resolveMedia turns each file in the document into the text that stands for
// it, before the rest is rendered.
function resolveMedia(nodes, media) {
  return (nodes ?? []).map((n) => {
    if (MEDIA.has(n.type)) return { type: 'text', text: media?.(n) || mediaNote(n) };
    return Array.isArray(n.content) ? { ...n, content: resolveMedia(n.content, media) } : n;
  });
}

function mediaNote(node) {
  const { type, url, alt } = node.attrs ?? {};
  return type === 'external' && url ? `![${alt ?? ''}](${url})` : '_(an attached file)_';
}

function blocks(nodes, indent = '') {
  return (nodes ?? []).map((n) => block(n, indent)).filter((s) => s !== '').join('\n\n');
}

function block(node, indent) {
  switch (node.type) {
    case 'paragraph':
      return indent + inline(node.content);
    case 'heading': {
      const level = Math.min(Math.max(node.attrs?.level ?? 1, 1), 6);
      return `${indent}${'#'.repeat(level)} ${inline(node.content)}`;
    }
    case 'bulletList':
    case 'orderedList':
      return list(node, indent);
    case 'codeBlock': {
      const lang = node.attrs?.language ?? '';
      const code = (node.content ?? []).map((t) => t.text ?? '').join('');
      return `${indent}\`\`\`${lang}\n${code}\n${indent}\`\`\``;
    }
    case 'blockquote':
      return blocks(node.content)
        .split('\n')
        .map((line) => `${indent}> ${line}`.trimEnd())
        .join('\n');
    case 'rule':
      return `${indent}---`;
    case 'table':
      return table(node, indent);
    case 'expand':
    case 'nestedExpand': {
      const title = node.attrs?.title ? `${indent}**${node.attrs.title}**\n\n` : '';
      return title + blocks(node.content, indent);
    }
    case 'mediaSingle':
    case 'mediaGroup':
      return (node.content ?? []).map((c) => indent + inlineNode(c)).join('\n\n');
    default:
      if (Array.isArray(node.content)) {
        return node.content.some((c) => c.type === 'text') ? indent + inline(node.content) : blocks(node.content, indent);
      }
      return inlineNode(node);
  }
}

function list(node, indent) {
  const ordered = node.type === 'orderedList';
  let n = node.attrs?.order ?? 1;
  return (node.content ?? [])
    .map((item) => {
      const marker = ordered ? `${n++}. ` : '- ';
      const inner = blocks(item.content, indent + ' '.repeat(marker.length));
      return indent + marker + inner.slice(indent.length + marker.length);
    })
    .join('\n');
}

function table(node, indent) {
  const rows = (node.content ?? []).map((row) =>
    (row.content ?? []).map((cell) => blocks(cell.content).replace(/\n+/g, ' ').replace(/[\\|]/g, '\\$&')),
  );
  if (rows.length === 0) return '';
  const width = Math.max(...rows.map((r) => r.length));
  const line = (cells) => `${indent}| ${Array.from({ length: width }, (_, i) => cells[i] ?? '').join(' | ')} |`;
  const out = [line(rows[0]), `${indent}|${' --- |'.repeat(width)}`];
  for (const r of rows.slice(1)) out.push(line(r));
  return out.join('\n');
}

function inline(nodes) {
  return (nodes ?? []).map(inlineNode).join('');
}

function inlineNode(node) {
  switch (node.type) {
    case 'text':
      return marked(node.text ?? '', node.marks);
    case 'hardBreak':
      return '\n';
    case 'mention':
      return node.attrs?.text || '@someone';
    case 'emoji':
      return node.attrs?.text || node.attrs?.shortName || '';
    case 'inlineCard':
    case 'blockCard':
    case 'embedCard':
      return node.attrs?.url ?? '';
    case 'status':
      return `[${node.attrs?.text ?? ''}]`;
    case 'date':
      return dateText(node.attrs?.timestamp);
    default:
      return Array.isArray(node.content) ? inline(node.content) : '';
  }
}

function marked(text, marks) {
  let out = text;
  let href = '';
  for (const m of marks ?? []) {
    switch (m.type) {
      case 'code':
        out = `\`${out}\``;
        break;
      case 'strong':
        out = `**${out}**`;
        break;
      case 'em':
        out = `_${out}_`;
        break;
      case 'strike':
        out = `~~${out}~~`;
        break;
      case 'link':
        href = m.attrs?.href ?? '';
        break;
      default:
        break;
    }
  }
  return href ? `[${out}](${href})` : out;
}

function dateText(timestamp) {
  const ms = Number(timestamp);
  if (!Number.isFinite(ms)) return '';
  return new Date(ms).toISOString().slice(0, 10);
}
