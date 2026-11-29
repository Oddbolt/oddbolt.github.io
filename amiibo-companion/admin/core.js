// Remote Admin (Amiibo Companion), served at /amiibo-companion/admin/: runs and monitors
// the data tools, reviews their pull requests, and edits the catalogue, always through pull
// requests (merging stays a separate, deliberate step). Talks to api.github.com with the
// token you enter; it holds no data or secrets of its own.
//
// This file: settings, page helpers (h(), dialogs, toasts) and the GitHub API.
//
// Classic scripts sharing one global scope, loaded in order by index.html: lib, core,
// tools, review, catalogue, links, news, main. Top-level code may only use what an
// earlier file (or this one, above it) defines.
'use strict';

const API = 'https://api.github.com';
const CDN = 'https://oddbolt.github.io/amiibo-cdn';
const REPORTS_BRANCH = 'tool-reports';
const PROVENANCE = 'meta/provenance.json';
const PLACEHOLDER_IMAGE = 'images/placeholder.webp';

const state = { token: '', repo: '', user: null, catalogue: null, provenance: null, tab: 'home' };
let currentHash = '';

// ─── Small helpers ──────────────────────────────────────────────────

const $ = (selector) => document.querySelector(selector);

/** Creates an element. Text children are always set as text, never parsed as HTML. */
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key === 'href' || key === 'src') {
      // Links and pictures from outside, or this dashboard's own image files ("stores/amazon.png").
      if (/^(https:|blob:|data:image\/)/.test(String(value)) || /^[a-z0-9-]+(\/[a-z0-9.-]+)*\.(png|webp|svg)$/i.test(String(value))) el.setAttribute(key, value);
    } else el.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
function svg(tag, attrs = {}, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, String(value));
  el.append(...children);
  return el;
}

function toast(message, isError = false) {
  const el = $('#toast');
  el.textContent = message;
  el.style.background = isError ? 'var(--danger)' : '';
  el.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (el.hidden = true), isError ? 7000 : 3500);
}

function when(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  return isNaN(date) ? iso : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

function storage(kind) {
  try {
    return kind === 'local' ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

function pill(text, kind) {
  return h('span', { class: `pill ${kind || ''}` }, text);
}

function link(text, href) {
  return h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, text);
}

function view(...children) {
  const el = $('#view');
  el.replaceChildren(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
  return el;
}

function loading(text = 'Loading…') {
  view(h('div', { class: 'loader' }, h('div', { class: 'ray-bar' }), h('p', { class: 'muted small' }, text)));
}

/** Asks for confirmation in a dialog. Resolves true only on the confirm button. */
function confirmDialog(title, body, confirmLabel = 'Confirm', danger = false) {
  return new Promise((resolve) => {
    const dialog = h('dialog', {},
      h('h2', {}, title),
      ...[].concat(body).map((line) => (line instanceof Node ? line : h('p', {}, line))),
      h('div', { class: 'row end' }),
    );
    const done = (value) => {
      dialog.close();
      dialog.remove();
      resolve(value);
    };
    dialog.lastChild.append(
      h('button', { type: 'button', class: 'ghost', onclick: () => done(false) }, 'Cancel'),
      h('button', { type: 'button', class: danger ? 'danger' : '', onclick: () => done(true) }, confirmLabel),
    );
    dialog.addEventListener('cancel', () => done(false));
    document.body.append(dialog);
    dialog.showModal();
  });
}

// ─── GitHub API ─────────────────────────────────────────────────────

async function gh(path, options = {}) {
  const response = await fetch(path.startsWith('https://') ? path : `${API}${path}`, {
    method: options.method || 'GET',
    headers: {
      authorization: `Bearer ${state.token}`,
      accept: options.accept || 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
      ...(options.body ? { 'content-type': 'application/json' } : {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
    cache: 'no-store',
  });
  if (response.status === 204) return null;
  if (!response.ok) {
    let message = `${response.status} ${response.statusText}`;
    try {
      const data = await response.json();
      if (data.message) message = `${data.message} (${response.status})`;
    } catch {
      // Keep the status text.
    }
    if (response.status === 401) message = 'GitHub rejected the token: it has expired or was deleted. Sign out and sign in with a new one.';
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }
  if (options.as === 'blob') return response.blob();
  if (options.as === 'text') return response.text();
  return response.json();
}

const repoPath = (suffix = '') => `/repos/${state.repo}${suffix}`;

/** A file's text at a ref, or null if it doesn't exist. */
async function fileText(path, ref = 'main') {
  try {
    return await gh(repoPath(`/contents/${path}?ref=${encodeURIComponent(ref)}`), {
      accept: 'application/vnd.github.raw+json',
      as: 'text',
    });
  } catch (error) {
    if (error.status === 404) return null;
    throw error;
  }
}

async function fileJson(path, ref = 'main') {
  const text = await fileText(path, ref);
  return text === null ? null : JSON.parse(text);
}

function utf8ToBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

async function ensureLabel(name, color, description) {
  try {
    await gh(repoPath(`/labels/${encodeURIComponent(name)}`));
  } catch (error) {
    if (error.status !== 404) throw error;
    await gh(repoPath('/labels'), { method: 'POST', body: { name, color, description } });
  }
}

/**
 * Proposes file changes as a pull request: new branch from main, one commit per file,
 * then the PR. Nothing reaches main until it's merged (after the Guard check).
 */
async function proposeChange({ branch, title, body, files, labels = [] }) {
  const main = await gh(repoPath('/git/ref/heads/main'));
  await gh(repoPath('/git/refs'), {
    method: 'POST',
    body: { ref: `refs/heads/${branch}`, sha: main.object.sha },
  });
  for (const file of files) {
    let sha;
    try {
      sha = (await gh(repoPath(`/contents/${file.path}?ref=${encodeURIComponent(branch)}`))).sha;
    } catch (error) {
      if (error.status !== 404) throw error; // a new file
    }
    await gh(repoPath(`/contents/${file.path}`), {
      method: 'PUT',
      body: { message: title, content: utf8ToBase64(file.text), branch, ...(sha ? { sha } : {}) },
    });
  }
  const pr = await gh(repoPath('/pulls'), {
    method: 'POST',
    body: { title, head: branch, base: 'main', body },
  });
  for (const label of labels) {
    await ensureLabel(label, 'b7791f', 'Lets the Guard check accept this kind of change');
  }
  if (labels.length) {
    await gh(repoPath(`/issues/${pr.number}/labels`), { method: 'POST', body: { labels } });
  }
  return pr;
}

function stamp() {
  return new Date().toISOString().replace(/[-:]/g, '').slice(0, 15);
}

/** The catalogue as the data files store it: 2-space JSON with a trailing newline. */
function catalogueText(catalogue) {
  return `${JSON.stringify(catalogue, null, 2)}\n`;
}

async function loadCatalogue(force = false) {
  if (state.catalogue && !force) return state.catalogue;
  const [catalogue, provenance] = await Promise.all([
    fileJson('data/catalogue.json'),
    fileJson(PROVENANCE).catch(() => null),
  ]);
  state.catalogue = catalogue;
  state.provenance = provenance || {};
  return catalogue;
}

/**
 * Provenance with these fields marked as set by hand, so the tools leave them alone.
 * Returns the file to add to a pull request.
 */
async function manualProvenanceFile(id, fields, previousId = null) {
  const provenance = (await fileJson(PROVENANCE).catch(() => null)) || {};
  if (previousId && provenance[previousId]) {
    provenance[id] = { ...provenance[previousId], ...(provenance[id] || {}) };
    delete provenance[previousId];
  }
  provenance[id] ??= {};
  for (const field of fields) {
    provenance[id][field] = { source: 'manual', url: null, retrievedAt: new Date().toISOString(), run: `dashboard:${state.user.login}` };
  }
  return { path: PROVENANCE, text: `${JSON.stringify(provenance, null, 2)}\n` };
}

function imageUrl(entry) {
  if (!entry.image) return entry.imageFallback || '';
  return /^https:/.test(entry.image) ? entry.image : `${CDN}/${entry.image}`;
}

function amiiboImage(entry, className = 'thumb') {
  const img = h('img', { class: className, alt: entry.name, loading: 'lazy', src: imageUrl(entry) });
  img.addEventListener('error', () => {
    if (entry.imageFallback && img.src !== entry.imageFallback) img.src = entry.imageFallback;
  }, { once: true });
  return img;
}

/** An image straight from the repo at a ref (for amiibo not published yet); loads in the background. */
function repoImage(path, ref, alt) {
  const img = h('img', { class: 'thumb', alt });
  gh(repoPath(`/contents/${path}?ref=${encodeURIComponent(ref)}`), { accept: 'application/vnd.github.raw+json', as: 'blob' })
    .then((blob) => { img.src = URL.createObjectURL(blob); })
    .catch(() => { img.alt = ''; img.title = 'No picture yet'; });
  return img;
}

async function dispatch(workflow, inputs = {}) {
  await gh(repoPath(`/actions/workflows/${workflow}/dispatches`), {
    method: 'POST',
    body: { ref: 'main', inputs },
  });
}

/**
 * A highlighted notice card (the style first used for the token-expiry prompt): a bold title,
 * a sentence, optional controls in a row and an optional muted help line. kind: 'warn' (amber)
 * or 'error' (red). Use it for anything that needs attention, e.g. on Home.
 */
function noticeBanner({ kind = 'warn', title, text = '', actions = [], help = null }) {
  return h('div', { class: `banner is-${kind}` },
    h('strong', {}, title), text ? ` ${text}` : '',
    actions.length ? h('div', { class: 'row' }, actions) : null,
    help ? h('span', { class: 'small muted' }, help) : null);
}
