// Remote Admin in a real browser: every tab, every tool page and report, and the actions
// that write something, against a fake GitHub (_tests/ui/fixtures.mjs). Fails on any
// script error, a page that shows an error instead of its content, or a request with the
// wrong body. Run: cd _tests && npm ci && npm test
// Uses the Chrome installed on the machine (GitHub's runners have one); CHROME_PATH
// overrides it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { chromium } from 'playwright-core';

import * as fx from './ui/fixtures.mjs';

const site = fileURLToPath(new URL('../amiibo-companion/admin/', import.meta.url));
const REPO = '/repos/Oddbolt/amiibo-data';

// ─── The dashboard's own files ─────────────────────────────────────────────────────

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp' };
const server = createServer((req, res) => {
  const path = decodeURIComponent(req.url.split('?')[0]).replace(/^\/$/, '/index.html');
  if (path.includes('..')) return res.writeHead(400).end();
  try {
    let body = readFileSync(join(site, path));
    // Jekyll's front matter isn't part of the page.
    if (path === '/index.html') body = body.toString().replace(/^---[\s\S]*?---\n/, '');
    res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
});

// ─── A fake GitHub ─────────────────────────────────────────────────────────────────

const text = (value) => `${JSON.stringify(value, null, 2)}\n`;
const FILES = {
  main: {
    'data/catalogue.json': text(fx.catalogue),
    'data/links.json': text(fx.links),
    'data/news.json': text(fx.news),
    'data/banner.json': text(fx.banner),
    'meta/provenance.json': text(fx.provenance),
    ...Object.fromEntries(Object.entries(fx.meta).map(([path, value]) => [path, text(value)])),
  },
  'tool-reports': Object.fromEntries(Object.values(fx.reports).flatMap((r) => [
    [`${r.tool}/latest.json`, text(r)],
    [`${r.tool}/index.json`, text(fx.indexFor(r))],
    [`${r.tool}/reports/${r.runId}.json`, text(r)],
  ])),
  basesha: { 'data/catalogue.json': text(fx.catalogue), 'meta/provenance.json': text(fx.provenance) },
  headsha: { 'data/catalogue.json': text(fx.prCatalogue), 'meta/provenance.json': text(fx.provenance) },
};

/** Requests that change something, for the tests to check. */
const writes = [];

function github(method, url, accept, body) {
  const p = url.pathname.replace(REPO, '');
  const q = url.searchParams;
  if (method !== 'GET') {
    writes.push({ method, path: p, body });
    if (p.endsWith('/dispatches')) return [204, null];
    if (p === '/pulls') return [201, { number: 99, html_url: 'https://github.com/example/pull/99', head: { ref: body?.head } }];
    if (p.startsWith('/contents/')) return [200, { content: { sha: 'newsha' }, commit: { sha: 'c1' } }];
    return [200, {}];
  }
  if (url.pathname === '/user') return [200, { login: 'owner' }];
  if (p === '') return [200, { private: true, permissions: { push: true } }];
  const file = p.match(/^\/contents\/(.+)$/);
  if (file) {
    const path = decodeURIComponent(file[1]);
    const content = FILES[q.get('ref') || 'main']?.[path];
    if (content === undefined) return [404, { message: 'Not Found' }];
    if (accept.includes('raw')) return [200, content, 'text'];
    return [200, { sha: 'sha-' + path, content: Buffer.from(content).toString('base64') }];
  }
  if (p === '/pulls') {
    const head = q.get('head');
    return [200, head && !head.endsWith(`:${fx.pr.head.ref}`) ? [] : [fx.pr]];
  }
  if (p === `/pulls/${fx.pr.number}`) return [200, fx.pr];
  if (p === `/pulls/${fx.pr.number}/files`) return [200, Number(q.get('page') || 1) > 1 ? [] : fx.prFiles];
  if (p.startsWith('/compare/')) return [200, { merge_base_commit: { sha: 'basesha' } }];
  if (/^\/commits\/[^/]+\/check-runs$/.test(p)) return [200, { check_runs: [] }];
  if (p.startsWith('/git/commits/')) return [200, { sha: 'headsha', author: { name: 'github-actions[bot]' }, tree: { sha: 't' } }];
  if (p.startsWith('/git/ref/')) return [200, { object: { sha: 'headsha' } }];
  if (p === '/actions/workflows/guard.yml/runs') return [200, { workflow_runs: [] }];
  const workflow = p.match(/^\/actions\/workflows\/([^/]+)\/runs$/);
  if (workflow) return [200, { workflow_runs: fx.runs.filter((run) => run.path.endsWith(`/${workflow[1]}`)) }];
  if (p === '/actions/runs') return [200, { workflow_runs: fx.runs }];
  const run = p.match(/^\/actions\/runs\/(\d+)$/);
  if (run) return [200, fx.runs.find((item) => String(item.id) === run[1]) || fx.runs[0]];
  if (p === '/issues') return [200, []];
  if (p === '/commits') return [200, fx.commits];
  if (p.startsWith('/labels')) return [200, { name: 'x' }];
  return [404, { message: `Not Found (no fake for ${method} ${p})` }];
}

// ─── The browser ───────────────────────────────────────────────────────────────────

let browser;
let page;
let base;
const errors = [];

before(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}/`;
  const executablePath = process.env.CHROME_PATH;
  browser = await chromium.launch(executablePath ? { executablePath } : { channel: 'chrome' });
  page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) errors.push(message.text());
  });
  await page.route('https://api.github.com/**', async (route) => {
    const request = route.request();
    const [status, body, kind] = github(request.method(), new URL(request.url()), request.headers().accept || '', request.postDataJSON());
    await route.fulfill({
      status,
      contentType: kind === 'text' ? 'text/plain' : 'application/json',
      body: body === null ? '' : kind === 'text' ? body : JSON.stringify(body),
    });
  });
  // The published data (amiibo-cdn) and its pictures.
  await page.route('https://oddbolt.github.io/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/data/catalogue.json')) return route.fulfill({ contentType: 'application/json', body: FILES.main['data/catalogue.json'] });
    if (path.endsWith('/data/banner.json')) return route.fulfill({ contentType: 'application/json', body: FILES.main['data/banner.json'] });
    return route.fulfill({ status: 404, body: '' });
  });
  await page.route(/^https:\/\/(?!api\.github\.com|oddbolt\.github\.io)/, (route) => route.fulfill({ status: 404, body: '' }));

  await page.goto(base);
  await page.fill('#repo', 'Oddbolt/amiibo-data');
  await page.fill('#token', 'github_pat_test');
  await page.click('#signin-button');
  await page.waitForSelector('#tabs:not([hidden])');
});

after(async () => {
  await browser?.close();
  server.close();
});

/** Opens a page of the dashboard and waits until it has drawn (no loader left). */
async function open(hash) {
  errors.length = 0;
  await page.evaluate((value) => { location.hash = value; }, hash);
  await page.waitForFunction(() => {
    const view = document.querySelector('#view');
    return view && view.children.length > 0 && !view.querySelector('.loader');
  }, null, { timeout: 10000 });
  await page.waitForTimeout(150);
  const shown = await page.locator('#view').innerText();
  // showTab's catch: one card with only the error message in it.
  const failed = await page.locator('#view > .card:only-child > p.error:only-child').count();
  assert.equal(failed, 0, `${hash} shows an error: ${shown.slice(0, 300)}`);
  assert.deepEqual(errors, [], `${hash}: script errors`);
  return shown;
}

/** Clicks a button in the open dialog. */
async function confirm(label) {
  await page.locator('dialog button', { hasText: label }).click();
  await page.waitForTimeout(300);
}

test('every tab opens', async () => {
  assert.match(await open('home'), /Data Doctor[\s\S]*Link Tool/);
  assert.match(await open('tools'), /AC Scan/);
  assert.match(await open('review'), /#12 eBrowse: Full sweep/);
  assert.match(await open('catalogue'), /5 of 5|Star Kirby/);
  assert.match(await open('links'), /amazon/i);
  assert.match(await open('news'), /Welcome[\s\S]*New amiibo announced/);
  assert.match(await open('banner'), /Banner|banner/);
  assert.match(await open('history'), /Merge pull request #11/);
});

test('every tool page and its latest report', async () => {
  for (const id of ['ebrowse', 'acscan', 'linktool', 'doctor']) {
    const shown = await open(`tools/${id}`);
    assert.ok(shown.length > 100, `${id} page is empty`);
  }
  assert.match(await open('tools/ebrowse/run/900001'), /new amiibo[\s\S]*Bandana Waddle Dee/i);
  assert.match(await open('tools/linktool/run/900002'), /status changes/i);
  const doctor = await open('tools/doctor/run/900003');
  assert.match(doctor, /1 problem to fix/);
  assert.match(doctor, /one value, several spellings/i);
});

test('catalogue pages: one amiibo, values, moving values, a new amiibo, one amiibo’s links', async () => {
  assert.match(await open('catalogue/ob-2026-0001'), /Guessed by ebrowse/);
  assert.match(await open('catalogue/values'), /Legend Of Zelda/);
  assert.match(await open(`catalogue/values/amiiboSeries/${encodeURIComponent('Legend Of Zelda')}`), /Legend Of Zelda/);
  await open('catalogue/move/character');
  assert.match(await open('catalogue/new'), /Add amiibo/);
  assert.match(await open('links/ob-2026-0001'), /Star Kirby/);
});

test('review shows the pull request’s real changes', async () => {
  const shown = await open('review');
  assert.match(shown, /Bandana Waddle Dee/);
  assert.match(shown, /Star Kirby/);
});

test('Data Doctor: Run check starts its workflow with no inputs', async () => {
  await open('tools/doctor');
  writes.length = 0;
  await page.click('#view button:has-text("Run check")');
  await confirm('Run');
  const dispatch = writes.find((write) => write.path.endsWith('/dispatches'));
  assert.equal(dispatch?.path, '/actions/workflows/data-doctor.yml/dispatches');
  assert.deepEqual(dispatch.body, { ref: 'main', inputs: {} });
});

test('eBrowse: a dry run sends the chosen mode and sources', async () => {
  const shown = await open('tools/ebrowse');
  // A run that read one source says so in the run list.
  assert.match(shown, /Find new \(amiibo life only\)/);
  await page.locator('#view input[type=radio][value=update]').check();
  writes.length = 0;
  await page.click('#view button:has-text("Dry run")');
  await confirm('Run');
  const dispatch = writes.find((write) => write.path.endsWith('/dispatches'));
  assert.deepEqual(dispatch?.body, { ref: 'main', inputs: { dry_run: 'true', mode: 'update', sources: 'all' } });
});

test('eBrowse: one source only; a pull request run warns what the open pull request would lose', async () => {
  await open('tools/ebrowse');
  await page.locator('#view input[type=radio][value=full]').check();
  await page.selectOption('#view label.sources select', 'amiiboapi');
  assert.match(await page.locator('#view label.sources').innerText(), /Release dates aren’t corrected/);
  writes.length = 0;
  await page.click('#view button:has-text("Run and open PR")');
  const warning = await page.locator('dialog').innerText();
  assert.match(warning, /Replaces pull request #12 \(Full sweep\)/);
  assert.match(warning, /A Full sweep run \(AmiiboAPI only\) rebuilds it, so what amiibo life found would be dropped\. Choose All sources to keep it\./);
  await confirm('Run');
  const dispatch = writes.find((write) => write.path.endsWith('/dispatches'));
  assert.deepEqual(dispatch?.body, { ref: 'main', inputs: { dry_run: 'false', mode: 'full', sources: 'amiiboapi' } });
});

test('eBrowse from Home: the dialog has both pickers, sources default to all', async () => {
  await open('home');
  await page.locator('#view .card.tool', { hasText: 'eBrowse' }).locator('button', { hasText: 'Dry run' }).click();
  assert.equal(await page.locator('dialog label.sources select').inputValue(), 'all');
  await page.locator('dialog select').selectOption('amiibo-life');
  writes.length = 0;
  await confirm('Run');
  const dispatch = writes.find((write) => write.path.endsWith('/dispatches'));
  assert.deepEqual(dispatch?.body, { ref: 'main', inputs: { dry_run: 'true', mode: 'new', sources: 'amiibo-life' } });
});

test('Guessed values look right writes only provenance, straight to main', async () => {
  await open('catalogue/ob-2026-0001');
  writes.length = 0;
  await page.click('#view button:has-text("Guessed values look right")');
  await confirm('Keep them');
  assert.equal(writes.length, 1);
  assert.equal(writes[0].path, '/contents/meta/provenance.json');
  assert.equal(writes[0].body.branch, 'main');
  const saved = JSON.parse(Buffer.from(writes[0].body.content, 'base64').toString());
  assert.equal(saved['ob-2026-0001'].character.source, 'manual');
  assert.equal(saved['ob-2026-0001'].name.source, 'amiibo-life');
  assert.equal('about' in saved, false);
});

test('a catalogue edit is proposed as a pull request, never written to main', async () => {
  await open('catalogue/0000000000340102');
  await page.locator('#view label', { hasText: 'Release EU' }).locator('input').fill('2015-03-20');
  writes.length = 0;
  await page.click('#view button:has-text("Propose these changes")');
  await confirm('Open pull request');
  await page.waitForTimeout(500);
  const toMain = writes.filter((write) => write.body?.branch === 'main');
  assert.deepEqual(toMain, []);
  assert.ok(writes.some((write) => write.method === 'POST' && write.path === '/pulls'));
});

test('merging in Review merges, then deletes the pull request’s branch', async () => {
  await open('review');
  writes.length = 0;
  await page.click('#view button:text-is("Merge")');
  await confirm('Merge');
  await page.waitForTimeout(500);
  assert.deepEqual(writes.map((write) => `${write.method} ${write.path}`).slice(0, 2), ['PUT /pulls/12/merge', 'DELETE /git/refs/heads/ebrowse/update']);
  assert.equal(writes[0].body.sha, 'headsha');
});
