// Remote Admin: Review (open pull requests): changes view, drop, edit, merge, app preview.
//
// Classic scripts sharing one global scope, loaded in order by index.html: lib, core,
// tools, review, catalogue, links, news, main. Top-level code may only use what an
// earlier file (or this one, above it) defines.
'use strict';

// ─── Review (open pull requests) ───────────────────────────────────

async function showReview() {
  loading();
  const pulls = await gh(repoPath('/pulls?state=open&per_page=30'));
  if (pulls.length === 0) {
    view(h('div', { class: 'card' }, h('h2', {}, 'Nothing to review'), h('p', { class: 'muted' }, 'The tools and your own catalogue edits open pull requests here.')));
    return;
  }
  const cards = await Promise.all(pulls.map(reviewCard));
  view(...cards);
}

async function reviewCard(pr) {
  const card = h('div', { class: 'card stack' });
  const tool = toolForBranch(pr.head.ref);
  const runId = tool?.reports ? (pr.body || '').match(/\brun (\d+|local-\d+)/)?.[1] : null;
  const [checks, guardRun, files, report, headCommit] = await Promise.all([
    gh(repoPath(`/commits/${pr.head.sha}/check-runs`)).catch(() => ({ check_runs: [] })),
    latestGuardRun(pr.head.sha).catch(() => null),
    gh(repoPath(`/pulls/${pr.number}/files?per_page=100`)),
    runId ? fileJson(`${tool.id}/reports/${runId}.json`, REPORTS_BRANCH).catch(() => null) : null,
    gh(repoPath(`/git/commits/${pr.head.sha}`)).catch(() => null),
  ]);
  const data = files.some((file) => file.filename === 'data/catalogue.json') ? await prChanges(pr).catch((error) => ({ error })) : null;
  // Still exactly what the tool made? Once you've dropped something it's an ordinary pull
  // request again: its new commit needs its own Guard run.
  const toolCommit = !tool?.reports || headCommit?.author?.name === 'github-actions[bot]';
  const guardOutcome = report?.guard?.outcome ?? null;
  const guard = guardState({ tool, toolOutcome: guardOutcome, toolCommit, guardRun, files });
  const blocked = guard === 'failed' || guard === 'no report';
  const failing = checks.check_runs.filter((run) => run.conclusion === 'failure' && !/guard/i.test(run.name));
  const status = mergeStatus(guard, failing);
  const checkPills = checks.check_runs.map((run) =>
    pill(`${run.name}: ${run.conclusion || run.status}`, run.conclusion === 'success' ? 'ok' : run.conclusion === 'failure' ? 'error' : 'warn'));

  card.append(
    h('div', { class: 'row spread' },
      h('h2', { class: toolMark(tool) ? 'tool-heading' : '' }, toolMark(tool), `#${pr.number} ${pr.title}`),
      link('Open on GitHub', pr.html_url)),
    h('div', { class: 'row small muted' },
      `${tool ? `Opened by ${tool.name}${prMode(pr) ? ` (${runKindLabel(tool, prMode(pr), titleSources(tool, pr.title), '')})` : ''}` : 'Your change'} · updated ${when(pr.updated_at)}`,
      ...pr.labels.map((label) => pill(label.name)),
      ...checkPills),
    h('div', { class: `banner is-${status.kind}` }, h('strong', {}, status.title), ' ', status.text),
  );
  if (tool?.reports && report) {
    card.append(h('h3', {}, 'What the run found'), runSummary(tool, report, { review: true }));
    if (!toolCommit) card.append(h('p', { class: 'small warn' }, 'You’ve dropped some of this since the run, so “Changes” below (what’s in it now) differs from the run’s numbers.'));
  } else if (tool?.reports) {
    card.append(h('p', { class: 'warn' }, 'Couldn’t find the report for this run. Its description from GitHub:'), h('pre', {}, pr.body || ''));
  } else {
    card.append(h('h3', {}, 'Description'), h('pre', {}, pr.body || '(no description)'));
  }

  const mergeButton = h('button', { type: 'button', disabled: blocked, onclick: () => mergePr(pr, files, guardOutcome) }, 'Merge');
  const mergeHint = h('span', { class: 'small warn', hidden: true }, 'Drop the unticked changes first, or tick them again.');
  if (data && !data.error && data.items.length) {
    const dropInfo = h('span', { class: 'small' });
    const remember = tool?.reports ? h('input', { type: 'checkbox', checked: true }) : null;
    const dropButton = h('button', { type: 'button', class: 'danger', disabled: true }, 'Drop unticked');
    const onlyCatalogue = data.files.every((file) => /^(data\/catalogue\.json|meta\/provenance\.json|images\/)/.test(file.filename))
      && !data.items.some((item) => item.kind === 'removed');
    let changes;
    const update = () => {
      const dropped = changes.dropped();
      const count = droppedCount(dropped);
      const everything = count > 0 && count === changes.total && onlyCatalogue;
      card.dataset.dirty = count ? 'yes' : '';
      mergeButton.disabled = blocked || count > 0;
      mergeHint.hidden = count === 0;
      dropButton.disabled = count === 0;
      dropButton.textContent = everything ? 'Drop all and close' : count ? `Drop ${count}` : 'Drop unticked';
      dropInfo.textContent = count
        ? `Dropping ${count} of ${changes.total}: ${someNames(dropped.map(describeDropped), 3)}.`
        : `Keeping all ${plural(changes.total, 'change')}. Untick anything you don’t want, then Drop.`;
      dropButton.onclick = () => dropFromPr({ pr, tool, data, dropped: changes.dropped(), remember: Boolean(remember?.checked), closeInstead: everything });
    };
    changes = changesView({
      data,
      report,
      ref: pr.head.sha,
      onChange: update,
      onEdit: (item, fields) => (card.dataset.dirty
        ? toast('Tick everything again (or Drop the unticked ones) before editing.', true)
        : editInPr({ pr, tool, data, item, fields, card })),
    });
    const counts = ['added', 'promoted', 'changed', 'removed'].map((kind) => [kind, data.items.filter((item) => item.kind === kind).length]).filter(([, n]) => n);
    const words = { added: 'new', promoted: 'real ids', changed: 'changed', removed: 'removed' };
    card.append(
      h('h3', {}, `Changes: ${counts.map(([kind, n]) => `${n} ${words[kind]}`).join(', ')}`),
      h('p', { class: 'small muted' }, 'Each amiibo as it is now next to how it will be after merging (only what changes; “All details” shows the rest). Everything ticked gets merged. Edit sets your own value instead.'),
      changes.node,
      h('div', { class: 'dropbar stack' },
        dropInfo,
        h('div', { class: 'row' },
          dropButton,
          remember ? h('label', { class: 'check' }, remember, 'Don’t let eBrowse or AC Scan propose dropped ones again') : null)));
    update();
  } else if (data?.error) {
    card.append(h('p', { class: 'warn' }, `Couldn’t compare the changes: ${data.error.message}`));
  }
  if (files.some((file) => file.filename === LINKS_FILE)) {
    try {
      const rows = await prLinkChanges(pr);
      const n = (kind) => rows.filter((row) => row.kind === kind).length;
      const parts = [['added', 'new'], ['changed', 'changed'], ['removed', 'removed']].filter(([kind]) => n(kind)).map(([kind, word]) => `${n(kind)} ${word}`);
      card.append(h('h3', {}, `Store links: ${parts.join(', ') || 'no link changes'}`));
      if (rows.length) {
        card.append(
          h('p', { class: 'small muted' }, 'Open each link to check it’s the official Nintendo product at that store, then merge.'),
          linkChangesView(rows));
      }
    } catch (error) {
      card.append(h('p', { class: 'warn' }, `Couldn’t compare the store links: ${error.message}`));
    }
  }
  if (tool?.reports && report) {
    const linkView = files.some((file) => file.filename === LINKS_FILE);
    const omit = [...(data && !data.error ? ['added', 'promoted', 'changes', 'filled'] : []), ...(linkView ? tool.reviewCovered || [] : [])];
    card.append(h('h3', {}, 'More from the run'), reportSections(tool, report, pr.head.ref, { omit }));
  }
  if (files.some((file) => file.filename === 'data/catalogue.json')) {
    const holder = h('div');
    const button = h('button', {
      type: 'button',
      class: 'ghost',
      onclick: async () => {
        button.disabled = true;
        button.textContent = 'Loading preview…';
        try {
          holder.replaceChildren(await appPreview(pr.head.ref));
          button.remove();
        } catch (error) {
          button.disabled = false;
          button.textContent = 'Preview in the app';
          toast(`Couldn’t build the preview: ${error.message}`, true);
        }
      },
    }, 'Preview in the app');
    card.append(h('h3', {}, 'Preview'), h('p', { class: 'small muted' }, 'See the new and changed amiibo the way the app shows them.'), button, holder);
  }
  card.append(
    details(`Files changed (${files.length})`,
      h('ul', { class: 'list small' }, files.slice(0, 30).map((file) =>
        h('li', {}, `${file.status} ${file.filename} (+${file.additions} −${file.deletions})`)))),
    h('div', { class: 'row' },
      mergeButton,
      h('button', { type: 'button', class: 'ghost', onclick: () => closePr(pr) }, 'Close without merging'),
      mergeHint),
  );
  // While the Guard runs, check again every 15 s (not while you're ticking boxes).
  if (guard === 'running' || guard === 'not started') {
    const again = async () => {
      if (!card.isConnected || card.dataset.dirty) return;
      if (document.hidden) {
        setTimeout(again, 15000);
        return;
      }
      try {
        const fresh = await gh(repoPath(`/pulls/${pr.number}`));
        if (fresh.state !== 'open') return;
        const next = await reviewCard(fresh);
        if (card.isConnected && !card.dataset.dirty) swapCard(card, next);
      } catch {
        setTimeout(again, 30000);
      }
    };
    setTimeout(again, 15000);
  }
  return card;
}

/**
 * Replaces a review card with a newer one without moving the page: the amiibo you were at
 * (`itemId`, else the first one on screen) stays where it was on screen.
 */
function swapCard(card, next, itemId) {
  const items = [...card.querySelectorAll('.change[data-item]')];
  const anchor = (itemId && items.find((el) => el.dataset.item === itemId))
    || items.find((el) => el.getBoundingClientRect().bottom > 0)
    || card;
  const top = anchor.getBoundingClientRect().top;
  const id = anchor.dataset.item;
  // Swapped in place: no rise-in animation (it would jump and throw off the scroll position).
  next.classList.add('no-rise');
  card.replaceWith(next);
  const again = (id && [...next.querySelectorAll('.change[data-item]')].find((el) => el.dataset.item === id)) || next;
  window.scrollBy(0, again.getBoundingClientRect().top - top);
}

/** Reloads one pull request's card in place after a change (falls back to reloading Review). */
async function refreshReviewCard(card, number, itemId, sha) {
  if (!card?.isConnected) return showTab('review');
  try {
    let fresh = await gh(repoPath(`/pulls/${number}`));
    // GitHub can take a moment to show the commit just made on the pull request.
    for (let tries = 0; sha && fresh.head.sha !== sha && tries < 8; tries++) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      fresh = await gh(repoPath(`/pulls/${number}`));
    }
    if (fresh.state !== 'open') return showTab('review');
    swapCard(card, await reviewCard(fresh), itemId);
  } catch {
    showTab('review');
  }
}

/** Files the Guard protects: a pull request touching any of them must pass it to be merged here. */
const GUARDED_PATH = /^(data|images|meta)\//;

/**
 * Newest Guard workflow run for a commit, or null if none has started. Read through the
 * Actions API, which the dashboard token can use (the checks API needs a Checks permission).
 * Adding a label re-runs the Guard, so the newest run is the one that counts.
 */
/**
 * Guard runs that never checked anything: GitHub held them for approval (it does this for
 * pull requests opened by github-actions[bot]), or they were cancelled or skipped. They are
 * neither a pass nor a fail.
 */
const GUARD_NEVER_RAN = new Set(['action_required', 'waiting', 'requested', 'cancelled', 'skipped', 'stale', 'neutral']);

/** The newest Guard run on a commit that actually ran (or is running). */
async function latestGuardRun(sha) {
  const data = await gh(repoPath(`/actions/workflows/guard.yml/runs?head_sha=${encodeURIComponent(sha)}&per_page=20`));
  return data.workflow_runs
    .filter((run) => !GUARD_NEVER_RAN.has(run.status) && !GUARD_NEVER_RAN.has(run.conclusion))
    .sort((a, b) => b.id - a.id)[0] || null;
}

/**
 * The Guard's verdict on a pull request: passed, failed, running, not started, no report
 * (a tool's report is missing) or not needed (no data files). Fails closed: a data pull
 * request counts as passed only with a passing result.
 */
function guardState({ tool, toolOutcome, toolCommit = true, guardRun, files }) {
  // 100 = the most the files list returns, so there may be data files beyond it.
  const touchesData = files.length >= 100 || files.some((file) => GUARDED_PATH.test(file.filename));
  // The tools open their pull requests as GitHub Actions, which doesn't start the Guard
  // workflow, so they run the Guard themselves and their report has the result.
  const results = [];
  if (tool?.reports && toolCommit) results.push(toolOutcome || 'no report');
  if (guardRun) results.push(guardRun.status === 'completed' ? guardRun.conclusion : 'running');
  if (touchesData && results.length === 0) results.push('not started');
  if (results.includes('no report')) return 'no report';
  if (results.some((result) => !['success', 'running', 'not started'].includes(result))) return 'failed';
  if (results.includes('running')) return 'running';
  if (results.includes('not started')) return 'not started';
  return results.length ? 'passed' : 'not needed';
}

const AFTER_MERGE = 'Merging puts it on main; Publish checks it and puts it online, and phones get it within about a day (the app checks daily and applies it on the next launch).';

function mergeStatus(guard, failing) {
  if (guard === 'failed') return { kind: 'error', title: 'Can’t merge here.', text: 'The Guard blocked it: it changes or removes something it isn’t allowed to. See Guard below, or review it on GitHub.' };
  if (guard === 'no report') return { kind: 'error', title: 'Can’t merge here.', text: 'The report for this run is missing, so the Guard result is unknown. Run the tool again, or review it on GitHub.' };
  if (guard === 'running' || guard === 'not started') {
    return { kind: 'warn', title: 'Not ready yet.', text: `The Guard check ${guard === 'running' ? 'is still running' : 'hasn’t started yet'}. Open Review again in a minute.` };
  }
  if (failing.length) return { kind: 'warn', title: 'Ready, with a warning.', text: `Failing checks: ${failing.map((run) => run.name).join(', ')}. GitHub may refuse the merge.` };
  return { kind: 'ok', title: 'Ready to merge.', text: `${guard === 'not needed' ? 'No data files change, so the Guard isn’t needed.' : 'The Guard passed.'} ${AFTER_MERGE}` };
}

/**
 * Merges only when the Guard has passed. Fails closed: a data pull request with no Guard
 * result yet (the check hasn't started, or a tool's report is missing) isn't merged.
 */
async function mergePr(pr, files, toolGuardOutcome) {
  // Read now, not when the card was drawn: the Guard may have finished (or re-run) since.
  let guardRun;
  try {
    guardRun = await latestGuardRun(pr.head.sha);
  } catch (error) {
    return toast(`Couldn’t read the Guard check: ${error.message}`, true);
  }
  const checkRuns = (await gh(repoPath(`/commits/${pr.head.sha}/check-runs?per_page=100`)).catch(() => null))?.check_runs || [];
  const tool = toolForBranch(pr.head.ref);
  const headCommit = await gh(repoPath(`/git/commits/${pr.head.sha}`)).catch(() => null);
  const toolCommit = !tool?.reports || headCommit?.author?.name === 'github-actions[bot]';
  const guard = guardState({ tool, toolOutcome: toolGuardOutcome, toolCommit, guardRun, files });
  if (guard === 'no report') {
    return toast('Couldn’t find the report for this run, so the Guard result is unknown. Review it on GitHub.', true);
  }
  if (guard === 'failed') {
    return toast('The Guard check failed for this pull request, so the dashboard won’t merge it. Review it on GitHub.', true);
  }
  if (guard === 'running' || guard === 'not started') {
    return toast(`The Guard check ${guard === 'running' ? 'is still running' : 'hasn’t started yet'}. Try again in a minute.`, true);
  }
  const failing = checkRuns.filter((run) => run.conclusion === 'failure');
  const pending = checkRuns.filter((run) => !run.conclusion);
  const notes = [AFTER_MERGE];
  if (failing.length) notes.push(h('p', { class: 'error' }, `Failing checks: ${failing.map((run) => run.name).join(', ')}. GitHub may refuse the merge.`));
  if (pending.length) notes.push(h('p', { class: 'warn' }, `Still running: ${pending.map((run) => run.name).join(', ')}.`));
  if (!(await confirmDialog(`Merge #${pr.number}?`, notes, 'Merge'))) return;
  try {
    await gh(repoPath(`/pulls/${pr.number}/merge`), { method: 'PUT', body: { merge_method: 'squash', sha: pr.head.sha } });
    await deletePrBranch(pr);
    state.catalogue = null;
    toast(`Merged #${pr.number}. Publish is running.`);
    showTab('review');
  } catch (error) {
    // Both tools changed the same amiibo and the other pull request was merged first.
    if (error.status === 405 || /conflict|not mergeable/i.test(error.message)) {
      return toast(`Couldn’t merge #${pr.number}: it conflicts with main (another pull request changed the same lines). ${tool?.reports ? `Run ${tool.name} again to rebuild it from main.` : 'Close it and make the change again.'}`, true);
    }
    toast(`Couldn’t merge: ${error.message}`, true);
  }
}

/**
 * Deletes a merged or closed pull request's branch, so branches don't pile up (tools make
 * theirs again on their next run). Only branches in this repository, never main or the
 * reports branch; a failure changes nothing else.
 */
async function deletePrBranch(pr) {
  const ref = pr.head?.ref;
  if (!ref || ref === 'main' || ref === REPORTS_BRANCH || pr.head.repo?.full_name !== state.repo) return;
  await gh(repoPath(`/git/refs/heads/${ref.split('/').map(encodeURIComponent).join('/')}`), { method: 'DELETE' }).catch(() => {});
}

async function closePr(pr) {
  if (!(await confirmDialog(`Close #${pr.number}?`, 'The proposal is dropped. Nothing in the data changes.', 'Close PR'))) return;
  try {
    await gh(repoPath(`/pulls/${pr.number}`), { method: 'PATCH', body: { state: 'closed' } });
    await deletePrBranch(pr);
    toast(`Closed #${pr.number}.`);
    showTab('review');
  } catch (error) {
    toast(`Couldn’t close: ${error.message}`, true);
  }
}

// ─── Changes in a pull request: compare, keep or drop ──────────────

/** Fields in the order people read them; anything else follows. Never shown: ids, aliases. */
const FIELD_ORDER = ['name', 'character', 'amiiboSeries', 'gameSeries', 'type', 'release.na', 'release.eu', 'release.jp', 'release.au', 'image', 'imageFallback', 'source'];
const HIDDEN_FIELDS = new Set(['id', 'head', 'tail', 'aliases', 'release']);
const SKIPPED = 'meta/skipped.json';
const EDITS = 'meta/edits.json';
const RENAMES = 'meta/renames.json';
const AFFILIATES = 'meta/affiliates.json';
/** Fields you can set on a pull request before merging (pictures are the tools' job). */
const PR_EDITABLE = ['name', 'character', 'amiiboSeries', 'gameSeries', 'type', 'release.na', 'release.eu', 'release.jp', 'release.au'];
const ANNOUNCEMENTS = 'meta/announcements.json';

const ABOUT = {
  [ANNOUNCEMENTS]: 'Official announcements shown in the app’s News tab, written in Remote Admin. The News workflow folds the active ones into data/news.json.',
  [SKIPPED]: 'What you dropped in Remote Admin. The tools don’t propose these again. To undo one, use Allow again on the tool’s page in Remote Admin.',
  [EDITS]: 'Values you set in Remote Admin on a tool’s pull request before merging. The tools apply them each time they rebuild it. Forget them on the tool’s page in Remote Admin.',
  [AFFILIATES]: 'Your affiliate programs for the Link Tool’s Tag links (Remote Admin > Tools > Link Tool > Affiliate settings). Amazon: your Associates tag. Walmart/Target (Impact): the deep link template with {url}. A store is used only when enabled. Not published.',
  [RENAMES]: 'Your renames from Remote Admin (Catalogue > Values). eBrowse and AC Scan apply them to everything they read, so an old spelling never comes back. Changed together with the catalogue, in the same pull request.',
};

const fieldGet = (entry, path) => (path.startsWith('release.') ? entry.release?.[path.slice(8)] : entry[path]) ?? null;
const orderOf = (path) => (FIELD_ORDER.includes(path) ? FIELD_ORDER.indexOf(path) : FIELD_ORDER.length);

function entryFields(entry) {
  return [...Object.keys(entry).filter((key) => !HIDDEN_FIELDS.has(key)), ...Object.keys(entry.release || {}).map((region) => `release.${region}`)];
}

/** Puts a field back the way it was in `old` (removing it if `old` didn't have it). */
function restoreField(entry, old, path) {
  if (path.startsWith('release.')) {
    entry.release[path.slice(8)] = old.release?.[path.slice(8)] ?? null;
  } else if (Object.hasOwn(old, path)) {
    entry[path] = structuredClone(old[path]);
  } else {
    delete entry[path];
  }
}

function restoreProvenance(provenance, baseProvenance, id, path) {
  const before = baseProvenance?.[id]?.[path];
  if (before) {
    provenance[id] ??= {};
    provenance[id][path] = structuredClone(before);
  } else if (provenance[id]) {
    delete provenance[id][path];
    if (!Object.keys(provenance[id]).length) delete provenance[id];
  }
}

/** Every file a pull request touches (the list comes 100 at a time). */
async function allPrFiles(number) {
  const files = [];
  for (let page = 1; page <= 30; page++) {
    const batch = await gh(repoPath(`/pulls/${number}/files?per_page=100&page=${page}`));
    files.push(...batch);
    if (batch.length < 100) break;
  }
  return files;
}

/**
 * What a pull request does to the catalogue, per amiibo, against the commit it started
 * from: added, removed, a real id for a temporary one (promoted), or changed fields. A
 * picture is one row even when its backup URL changes with it, or when only its file is new.
 */
async function prChanges(pr) {
  const compare = await gh(repoPath(`/compare/main...${pr.head.sha}?per_page=1`));
  const baseSha = compare.merge_base_commit.sha;
  const [base, head, files, headProvenance] = await Promise.all([
    fileJson('data/catalogue.json', baseSha),
    fileJson('data/catalogue.json', pr.head.sha),
    allPrFiles(pr.number),
    fileJson(PROVENANCE, pr.head.sha).catch(() => null),
  ]);
  const newFiles = new Set(files.filter((file) => file.status === 'added').map((file) => file.filename));
  return { baseSha, base, head, files, newFiles, headProvenance, items: diffCatalogues(base, head, newFiles) };
}

function diffCatalogues(base, head, newFiles) {
  const baseById = new Map(base.amiibo.map((entry) => [entry.id, entry]));
  const headIds = new Set(head.amiibo.map((entry) => entry.id));
  const items = [];
  for (const entry of head.amiibo) {
    let old = baseById.get(entry.id);
    const from = old ? null : (entry.aliases || []).find((alias) => baseById.has(alias) && !headIds.has(alias)) || null;
    if (from) old = baseById.get(from);
    if (!old) {
      items.push({ kind: 'added', key: `amiibo:${entry.id}`, id: entry.id, entry });
      continue;
    }
    const paths = [...new Set([...entryFields(old), ...entryFields(entry)])]
      .filter((path) => JSON.stringify(fieldGet(old, path)) !== JSON.stringify(fieldGet(entry, path)))
      .sort((a, b) => orderOf(a) - orderOf(b));
    const pictureFileOnly = !paths.includes('image') && entry.image && entry.image !== PLACEHOLDER_IMAGE && newFiles.has(entry.image);
    if (!from && !paths.length && !pictureFileOnly) continue;
    const rows = [];
    const picture = paths.includes('image') || pictureFileOnly;
    for (const path of paths) {
      if (path === 'imageFallback' && picture) continue;
      if (path === 'image') continue;
      rows.push({ key: `field:${entry.id}:${path}`, label: fieldLabel(path), paths: [path], before: fieldGet(old, path), after: fieldGet(entry, path), skipField: path, skipValue: fieldGet(entry, path) });
    }
    if (picture) {
      rows.push({
        key: `field:${entry.id}:image`,
        label: 'Picture',
        paths: ['image', ...(paths.includes('imageFallback') ? ['imageFallback'] : [])],
        before: pictureFileOnly ? null : fieldGet(old, 'image'),
        after: entry.image,
        file: newFiles.has(entry.image) ? entry.image : null,
        picture: true,
        skipField: 'image',
        skipValue: null,
      });
      rows.sort((a, b) => orderOf(a.paths[0]) - orderOf(b.paths[0]));
    }
    items.push(from
      ? { kind: 'promoted', key: `amiibo:${entry.id}`, id: entry.id, from, old, entry, rows }
      : { kind: 'changed', key: `amiibo:${entry.id}`, id: entry.id, old, entry, rows });
  }
  const promotedFrom = new Set(items.filter((item) => item.kind === 'promoted').map((item) => item.from));
  for (const entry of base.amiibo) {
    if (!headIds.has(entry.id) && !promotedFrom.has(entry.id)) items.push({ kind: 'removed', key: `amiibo:${entry.id}`, id: entry.id, old: entry, entry });
  }
  const rank = { added: 0, promoted: 1, changed: 2, removed: 3 };
  return items.sort((a, b) => rank[a.kind] - rank[b.kind] || a.entry.name.localeCompare(b.entry.name));
}

/** What the tool's report says about each change: why, from where, what was guessed. */
function reportInfo(report) {
  const sections = report?.sections || {};
  return {
    added: new Map((sections.added || []).map((item) => [item.id, item])),
    changes: new Map([...(sections.changes || []), ...(sections.filled || [])].map((item) => [`${item.id}|${item.field}`, item])),
    promoted: new Map((sections.promoted || []).map((item) => [item.to, item])),
  };
}

/** A tool's note for one field of a new amiibo ("guessed", "series' launch date"…). */
function guessNote(guessed, path) {
  const find = (pattern) => guessed.find((text) => pattern.test(text));
  if (path === 'amiiboSeries') return find(/amiibo series/);
  if (path === 'gameSeries') return find(/^game series/);
  if (path === 'character') return find(/^character/) ? 'taken from the name' : null;
  if (path === 'type') return find(/^type assumed/) ? 'assumed' : null;
  if (path.startsWith('release.')) {
    const text = find(/launch date/);
    return text && text.split(' ')[0].split('/').includes(path.slice(8).toUpperCase()) ? 'series’ launch date' : null;
  }
  return null;
}

/** A picture cell: the published one for "now", the pull request's own file for "after". */
function pictureCell(path, ref) {
  if (!path) return h('span', { class: 'muted' }, 'none');
  if (path === PLACEHOLDER_IMAGE) return h('span', { class: 'muted' }, 'our icon (no picture)');
  if (/^https:/.test(path)) return link('picture', path);
  if (!ref) return amiiboImage({ name: '', image: path, imageFallback: null });
  return repoImage(path, ref, '');
}

const KIND_PILL = { added: ['New', 'ok'], promoted: ['Real id', 'ok'], changed: ['Changed', 'warn'], removed: ['Removed', 'error'] };

/**
 * The changes, one card per amiibo, "Now" next to "After merge", with a tick box on every
 * change (a whole new amiibo, a real id, or one field). onChange runs when a box changes.
 * Returns { node, dropped(), total, describe(dropped) }.
 */
function changesView({ data, report, ref, onChange, onEdit }) {
  const info = reportInfo(report);
  const keep = new Map();
  const boxes = [];
  const cards = [];
  const LIMIT = 20;

  const box = (key, label, onToggle) => {
    keep.set(key, true);
    const input = h('input', { type: 'checkbox', checked: true });
    input.addEventListener('change', () => {
      keep.set(key, input.checked);
      onToggle?.();
      onChange();
    });
    boxes.push(input);
    return h('label', { class: 'keep' }, input, label);
  };

  for (const item of data.items) {
    const { entry } = item;
    const [kindText, kindClass] = KIND_PILL[item.kind];
    const card = h('div', { class: 'change', 'data-item': item.id });
    const loaders = [];
    const later = (make) => {
      const slot = h('span');
      loaders.push(() => slot.replaceWith(make()));
      return slot;
    };
    // Set by you in Remote Admin (marked "manual" in the pull request's provenance).
    const yours = (path) => data.headProvenance?.[item.id]?.[path]?.source === 'manual';
    const editable = item.kind === 'added' ? PR_EDITABLE : item.kind === 'changed' ? item.rows.filter((row) => !row.picture && PR_EDITABLE.includes(row.paths[0])).map((row) => row.paths[0]) : [];
    const editButton = onEdit && editable.length ? h('button', { type: 'button', class: 'ghost small edit', onclick: () => onEdit(item, editable) }, 'Edit') : null;
    const head = h('div', { class: 'change-head' },
      later(() => (item.kind === 'added' || item.kind === 'promoted' ? pictureCell(entry.image, ref) : amiiboImage(entry))),
      h('div', { class: 'grow' },
        h('div', {}, h('strong', {}, entry.name), h('span', { class: 'muted' }, ` · ${entry.amiiboSeries}`)),
        h('div', { class: 'small muted row' }, pill(kindText, kindClass), h('code', {}, item.kind === 'promoted' ? `${item.from} → ${item.id}` : item.id))));

    if (item.kind === 'added') {
      const about = info.added.get(item.id);
      const guessed = about?.guessed || [];
      const update = () => card.classList.toggle('dropped', !keep.get(item.key));
      head.append(...[editButton, box(item.key, 'Keep', update)].filter(Boolean));
      const rows = ['amiiboSeries', 'gameSeries', 'character', 'type'].map((path) => {
        const note = yours(path) ? null : guessNote(guessed, path);
        return [fieldLabel(path), String(fieldGet(entry, path) ?? ''),
          yours(path) ? h('span', { class: 'ok' }, 'your value') : note ? h('span', { class: path === 'character' ? 'muted' : 'warn' }, note) : ''];
      });
      if (yours('name')) rows.unshift([fieldLabel('name'), entry.name, h('span', { class: 'ok' }, 'your value')]);
      const dates = REGIONS.map((region) => {
        const value = entry.release?.[region];
        const note = yours(`release.${region}`) ? 'your value' : guessNote(guessed, `release.${region}`);
        return `${region.toUpperCase()} ${value ? appDate(value) : '—'}${note ? ` (${note})` : ''}`;
      }).join(' · ');
      card.append(head,
        h('div', { class: 'change-grid new' },
          rows.flatMap(([label, value, note]) => [h('span', { class: 'muted' }, label), h('span', {}, value), h('span', { class: 'small' }, note)]),
          h('span', { class: 'muted' }, 'Released'), h('span', { class: 'span' }, dates)),
        ...wholeNotes(guessed).map((text) => h('div', { class: 'small warn' }, text.replace(/^./, (c) => c.toUpperCase()))),
        about && (about.sources?.length || about.url)
          ? h('div', { class: 'small muted' }, about.sources?.length ? `From ${joinAnd(about.sources)}` : 'Source', about.url ? [about.sources?.length ? ' · ' : ': ', link('page', about.url)] : null)
          : null);
    } else if (item.kind === 'promoted') {
      const update = () => card.classList.toggle('dropped', !keep.get(item.key));
      head.append(box(item.key, 'Keep', update));
      card.append(head,
        h('p', { class: 'small muted' }, 'AmiiboAPI now lists this amiibo with its real id. Merging switches to it; the app moves copies and wishlist entries over by itself.'),
        item.rows.length ? h('div', { class: 'change-grid' }, gridHeader(), item.rows.flatMap((row) => changeRow(row, null, ref))) : null);
    } else if (item.kind === 'changed') {
      const all = item.rows.length > 1 ? h('input', { type: 'checkbox', checked: true }) : null;
      const rowNodes = [];
      const update = () => {
        const kept = item.rows.filter((row) => keep.get(row.key)).length;
        card.classList.toggle('dropped', kept === 0);
        item.rows.forEach((row, index) => rowNodes[index].forEach((node) => node.classList.toggle('off', !keep.get(row.key))));
        if (all) {
          all.checked = kept === item.rows.length;
          all.indeterminate = kept > 0 && kept < item.rows.length;
        }
      };
      if (all) {
        all.addEventListener('change', () => {
          for (const row of item.rows) keep.set(row.key, all.checked);
          for (const input of card.querySelectorAll('.change-grid input')) input.checked = all.checked;
          update();
          onChange();
        });
        head.append(h('label', { class: 'keep' }, all, 'Keep all'));
      }
      if (editButton) head.insertBefore(editButton, head.querySelector('label.keep'));
      const grid = h('div', { class: 'change-grid' }, gridHeader());
      for (const row of item.rows) {
        const about = info.changes.get(`${item.id}|${row.paths[0]}`);
        const nodes = changeRow(row, box(row.key, row.label, update), ref, about, yours(row.paths[0]));
        rowNodes.push(nodes);
        grid.append(...nodes);
      }
      card.append(head, grid,
        details('All details',
          h('div', { class: 'change-grid all' }, gridHeader(true),
            [...new Set([...entryFields(item.old), ...entryFields(entry)])].sort((a, b) => orderOf(a) - orderOf(b)).flatMap((path) => {
              const same = JSON.stringify(fieldGet(item.old, path)) === JSON.stringify(fieldGet(entry, path));
              return [h('span', { class: 'muted' }, fieldLabel(path)), h('span', { class: same ? 'muted' : '' }, fieldValue(path, fieldGet(item.old, path))), h('span', { class: same ? 'muted' : '' }, fieldValue(path, fieldGet(entry, path)))];
            }))));
    } else {
      card.classList.add('removed');
      card.append(head, h('p', { class: 'small' }, 'This pull request removes it. To keep it, close the pull request instead of merging.'));
    }
    card.load = () => {
      for (const load of loaders.splice(0)) load();
    };
    cards.push({ card, text: `${entry.name} ${entry.amiiboSeries} ${item.id} ${item.from || ''}`.toLowerCase() });
  }

  // Long lists: the first 20, "Show all", and a filter.
  let showAll = cards.length <= LIMIT;
  let query = '';
  const list = h('div', { class: 'changes' }, cards.map(({ card }) => card));
  const more = h('button', { type: 'button', class: 'ghost small', onclick: () => { showAll = true; render(); } }, `Show all ${cards.length}`);
  const render = () => {
    let shown = 0;
    for (const { card, text } of cards) {
      const visible = query ? text.includes(query) : showAll || shown < LIMIT;
      card.hidden = !visible;
      if (visible) {
        shown++;
        card.load();
      }
    }
    more.hidden = showAll || Boolean(query);
  };
  const setAll = (value) => {
    for (const input of boxes) {
      if (input.checked !== value) {
        input.checked = value;
        input.dispatchEvent(new Event('change'));
      }
    }
  };
  render();

  const units = () => data.items.flatMap((item) => (item.kind === 'changed' ? item.rows.map((row) => ({ item, row })) : item.kind === 'removed' ? [] : [{ item }]));
  return {
    node: h('div', { class: 'stack' },
      h('div', { class: 'row' },
        cards.length > LIMIT ? h('input', { type: 'search', class: 'filter', placeholder: 'Filter by name, series or id', autocomplete: 'off', oninput: (event) => { query = event.target.value.trim().toLowerCase(); render(); } }) : null,
        h('button', { type: 'button', class: 'ghost small', onclick: () => setAll(true) }, 'Tick all'),
        h('button', { type: 'button', class: 'ghost small', onclick: () => setAll(false) }, 'Untick all')),
      list,
      more),
    total: units().length,
    /** Unticked changes: { item } for a whole amiibo, { item, rows } for fields. */
    dropped: () => {
      const out = [];
      for (const item of data.items) {
        if (item.kind === 'changed') {
          const rows = item.rows.filter((row) => !keep.get(row.key));
          if (rows.length) out.push({ item, rows });
        } else if (item.kind !== 'removed' && !keep.get(item.key)) {
          out.push({ item });
        }
      }
      return out;
    },
  };
}

function gridHeader(compact = false) {
  return [h('span', { class: 'head' }, compact ? '' : 'Change'), h('span', { class: 'head' }, 'Now'), h('span', { class: 'head' }, 'After merge'), ...(compact ? [] : [h('span', { class: 'head' }, '')])];
}

/** One changed field: [label or tick box, now, after merge, why]. */
function changeRow(row, label, ref, about, isYours = false) {
  const before = row.picture ? pictureCell(row.before, null) : fieldValue(row.paths[0], row.before);
  const after = row.picture ? pictureCell(row.after, ref) : fieldValue(row.paths[0], row.after);
  const why = isYours
    ? h('span', { class: 'small ok' }, 'Your value')
    : about
    ? h('span', { class: 'small muted' }, WHY_TEXT[about.why] ? WHY_TEXT[about.why].replace(/^./, (c) => c.toUpperCase()) : about.why || '', about.source ? ` · ${about.source}` : '', about.url ? [' · ', link('page', about.url)] : null)
    : h('span');
  return [label || h('span', { class: 'muted' }, row.label), h('span', {}, before), h('span', {}, after), why];
}

/** "Big Man (new amiibo)", "Rudy: Release date, Europe". */
function describeDropped({ item, rows }) {
  if (item.kind === 'added') return `${item.entry.name} (new amiibo)`;
  if (item.kind === 'promoted') return `${item.entry.name} (real id ${item.id})`;
  return `${item.entry.name}: ${rows.map((row) => row.label).join(', ')}`;
}

function droppedCount(dropped) {
  return dropped.reduce((sum, { rows }) => sum + (rows ? rows.length : 1), 0);
}

/**
 * The name and amiibo series a tool itself gives a new amiibo, which your values may have
 * changed since: what the skip list and your values match it by.
 */
function toolIdentity(entry, edits) {
  const norm = (text) => String(text || '').trim().toLowerCase();
  const groups = new Map();
  for (const item of Array.isArray(edits) ? edits : []) {
    if (!item.match) continue;
    const key = JSON.stringify(item.match);
    groups.set(key, [...(groups.get(key) || []), item]);
  }
  for (const items of groups.values()) {
    const { match } = items[0];
    const latest = (field) => [...items].reverse().find((item) => item.field === field)?.value;
    if (norm(latest('name') ?? match.name) === norm(entry.name) && norm(latest('amiiboSeries') ?? match.amiiboSeries) === norm(entry.amiiboSeries)) return match;
  }
  return { name: entry.name, amiiboSeries: entry.amiiboSeries };
}

/** What goes on the skip list for each dropped change. */
function skipEntries({ item, rows }, edits = []) {
  const stamp = { at: new Date().toISOString(), by: state.user.login };
  if (item.kind === 'added') {
    const { name, amiiboSeries } = toolIdentity(item.entry, edits);
    return [{ name, amiiboSeries, ...stamp }];
  }
  if (item.kind === 'promoted') return [{ name: item.entry.name, from: item.from, to: item.id, ...stamp }];
  return rows.map((row) => ({ name: `${item.entry.name}: ${row.label}`, id: item.id, field: row.skipField, value: row.skipValue, ...stamp }));
}

function base64ToUtf8(base64) {
  const binary = atob(base64.replace(/\s/g, ''));
  return new TextDecoder().decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)));
}

/** A list file on main (skip list, your values), with its sha (null if it doesn't exist yet). */
async function readMetaList(path) {
  try {
    const meta = await gh(repoPath(`/contents/${path}?ref=main`));
    return { sha: meta.sha, data: JSON.parse(base64ToUtf8(meta.content)) };
  } catch (error) {
    if (error.status === 404) return { sha: null, data: {} };
    throw error;
  }
}

const readSkipList = () => readMetaList(SKIPPED);

/**
 * Changes a list file straight on main: it isn't published data, and a tool run must see
 * it before the pull request is merged. Retries once if it changed meanwhile.
 */
async function writeMetaList(path, mutate, message) {
  for (let attempt = 0; ; attempt++) {
    const { sha, data } = await readMetaList(path);
    data.about = ABOUT[path];
    mutate(data);
    try {
      await gh(repoPath(`/contents/${path}`), {
        method: 'PUT',
        body: { message, content: utf8ToBase64(`${JSON.stringify(data, null, 2)}\n`), branch: 'main', ...(sha ? { sha } : {}) },
      });
      return;
    } catch (error) {
      if (attempt >= 1 || ![409, 422].includes(error.status)) throw error;
    }
  }
}

/** One commit on a branch: these files written, these deleted. Fails if the branch moved. */
async function commitToBranch(branch, parentSha, { files, deletions = [], message }) {
  const parent = await gh(repoPath(`/git/commits/${parentSha}`));
  const tree = [];
  for (const file of files) {
    const blob = await gh(repoPath('/git/blobs'), { method: 'POST', body: { content: utf8ToBase64(file.text), encoding: 'base64' } });
    tree.push({ path: file.path, mode: '100644', type: 'blob', sha: blob.sha });
  }
  for (const path of deletions) tree.push({ path, mode: '100644', type: 'blob', sha: null });
  const newTree = await gh(repoPath('/git/trees'), { method: 'POST', body: { base_tree: parent.tree.sha, tree } });
  const commit = await gh(repoPath('/git/commits'), { method: 'POST', body: { message, tree: newTree.sha, parents: [parentSha] } });
  await gh(repoPath(`/git/refs/heads/${branch}`), { method: 'PATCH', body: { sha: commit.sha, force: false } });
  return commit;
}

/**
 * Takes the unticked changes out of a pull request with one commit on its branch (or
 * closes it when nothing would be left), notes it on the pull request, and for a tool's
 * pull request puts them on the skip list so the tool doesn't propose them again.
 */
async function dropFromPr({ pr, tool, data, dropped, remember, closeInstead }) {
  const lines = dropped.map(describeDropped);
  const count = droppedCount(dropped);
  const body = [
    h('ul', {}, lines.slice(0, 15).map((line) => h('li', {}, line)), lines.length > 15 ? h('li', {}, `…and ${lines.length - 15} more`) : null),
    closeInstead
      ? 'Nothing would be left, so this closes the pull request without merging. The data doesn’t change.'
      : 'They come out of this pull request as one new commit. The Guard then checks it again (about a minute) before you can merge the rest.',
    tool?.reports
      ? remember
        ? `${tool.name} won’t propose ${count === 1 ? 'it' : 'them'} again. To undo: Tools > ${tool.name} > Skipped by you > Allow again.`
        : `The next ${tool.name} run may propose ${count === 1 ? 'it' : 'them'} again.`
      : null,
  ].filter(Boolean);
  const title = closeInstead ? `Drop everything and close #${pr.number}?` : `Drop ${plural(count, 'change')} from #${pr.number}?`;
  if (!(await confirmDialog(title, body, closeInstead ? 'Close pull request' : 'Drop', true))) return;
  const note = `Dropped in Remote Admin by ${state.user.login}:\n\n${lines.map((line) => `- ${line}`).join('\n')}${remember ? `\n\nSaved to ${SKIPPED}, so ${tool.name} won't propose ${count === 1 ? 'it' : 'them'} again.` : ''}`;
  try {
    if (closeInstead) {
      await gh(repoPath(`/pulls/${pr.number}`), { method: 'PATCH', body: { state: 'closed' } });
    } else {
      const ref = await gh(repoPath(`/git/ref/heads/${pr.head.ref}`));
      if (ref.object.sha !== pr.head.sha) {
        return toast('This pull request changed since the page loaded (a new run?). Open Review again and redo your ticks.', true);
      }
      const [headProvenance, baseProvenance] = await Promise.all([
        fileJson(PROVENANCE, pr.head.sha).catch(() => null),
        fileJson(PROVENANCE, data.baseSha).catch(() => null),
      ]);
      const catalogue = structuredClone(data.head);
      const provenance = headProvenance ? structuredClone(headProvenance) : null;
      const position = new Map(catalogue.amiibo.map((entry, index) => [entry.id, index]));
      const freedImages = new Set();
      for (const { item, rows } of dropped) {
        const index = position.get(item.id);
        if (item.kind === 'added') {
          catalogue.amiibo[index] = null;
          freedImages.add(item.entry.image);
          if (provenance) delete provenance[item.id];
        } else if (item.kind === 'promoted') {
          catalogue.amiibo[index] = structuredClone(item.old);
          freedImages.add(item.entry.image);
          if (provenance) {
            delete provenance[item.id];
            if (baseProvenance?.[item.from]) provenance[item.from] = structuredClone(baseProvenance[item.from]);
          }
        } else {
          const entry = catalogue.amiibo[index];
          for (const row of rows) {
            if (row.file) freedImages.add(row.file);
            for (const path of row.paths) {
              restoreField(entry, item.old, path);
              if (provenance) restoreProvenance(provenance, baseProvenance, item.id, path);
            }
          }
        }
      }
      catalogue.amiibo = catalogue.amiibo.filter(Boolean).sort((a, b) => a.id.localeCompare(b.id));
      catalogue.count = catalogue.amiibo.length;
      // A picture file this pull request added goes too, unless an amiibo still uses it (a
      // picture row whose file was all that changed keeps its path, so it's deleted anyway).
      const fileOnly = new Set(dropped.flatMap(({ rows }) => (rows || []).filter((row) => row.file && row.before === null).map((row) => row.file)));
      const inUse = new Set(catalogue.amiibo.map((entry) => entry.image));
      const deletions = [...freedImages].filter((path) => path && data.newFiles.has(path) && (!inUse.has(path) || fileOnly.has(path)));
      const files = [{ path: 'data/catalogue.json', text: catalogueText(catalogue) }];
      if (provenance) files.push({ path: PROVENANCE, text: `${JSON.stringify(provenance, null, 2)}\n` });
      await commitToBranch(pr.head.ref, pr.head.sha, {
        files,
        deletions,
        message: `Drop ${plural(count, 'change')} (Remote Admin)\n\n${lines.map((line) => `- ${line}`).join('\n')}`,
      });
    }
    await gh(repoPath(`/issues/${pr.number}/comments`), { method: 'POST', body: { body: note } }).catch(() => null);
  } catch (error) {
    return toast(`Couldn’t drop them: ${error.message}`, true);
  }
  if (remember) {
    try {
      const edits = (await readMetaList(EDITS).catch(() => ({ data: {} }))).data[tool.id];
      await writeMetaList(SKIPPED, (list) => {
        list[tool.id] = [...(Array.isArray(list[tool.id]) ? list[tool.id] : []), ...dropped.flatMap((drop) => skipEntries(drop, edits))];
      }, `Skip list: ${count} from ${tool.name} (Remote Admin)`);
    } catch (error) {
      toast(`Dropped, but couldn’t save the skip list (${error.message}), so ${tool.name} may propose ${count === 1 ? 'it' : 'them'} again.`, true);
      return showTab('review');
    }
  }
  toast(closeInstead ? `Closed #${pr.number}.` : `Dropped ${plural(count, 'change')}. The Guard is checking #${pr.number} again; merge when it says Ready.`);
  showTab('review');
}

/**
 * Sets values on one amiibo in a pull request before it's merged: one commit on its
 * branch, the fields marked yours ("manual", so the tools never change them), a note on
 * the pull request, and for a tool's pull request the values saved to meta/edits.json, so
 * the tool keeps them when it rebuilds the pull request.
 */
async function editInPr({ pr, tool, data, item, fields, card }) {
  const { entry } = item;
  const suggestions = new Map(['amiiboSeries', 'gameSeries', 'character', 'type'].map((key) =>
    [key, [...new Set(data.head.amiibo.map((other) => other[key]).filter(Boolean))].sort()]));
  const inputs = {};
  const body = [h('p', { class: 'small muted' }, item.kind === 'added'
    ? 'Change anything that’s wrong. Your values are marked as yours, so the tools never change them.'
    : 'Set the value you want instead of the proposed one. It’s marked as yours, so the tools never change it.')];
  for (const path of fields) {
    const isDate = path.startsWith('release.');
    const listId = suggestions.has(path) ? `values-${path}` : null;
    const input = h('input', { value: fieldGet(entry, path) ?? '', placeholder: isDate ? 'YYYY-MM-DD, or empty' : '', autocomplete: 'off', spellcheck: 'false', ...(listId ? { list: listId } : {}) });
    inputs[path] = input;
    const now = item.kind === 'changed' ? fieldGet(item.old, path) : undefined;
    body.push(h('label', {},
      fieldLabel(path),
      item.kind === 'changed' ? h('span', { class: 'muted' }, ` (now: ${now === null ? 'empty' : isDate ? appDate(now) : now})`) : null,
      input));
    if (listId) body.push(h('datalist', { id: listId }, suggestions.get(path).map((value) => h('option', { value }))));
  }
  if (tool?.reports) body.push(h('p', { class: 'small muted' }, `Saved so ${tool.name} keeps them when it rebuilds this pull request. The Guard then checks it again (about a minute).`));
  if (!(await confirmDialog(`Edit ${entry.name}`, body, 'Save'))) return;

  const changes = [];
  const problems = [];
  for (const path of fields) {
    const raw = inputs[path].value.trim();
    const isDate = path.startsWith('release.');
    if (isDate && raw && !/^\d{4}-\d{2}-\d{2}$/.test(raw)) problems.push(`${fieldLabel(path)} must be YYYY-MM-DD.`);
    if (!isDate && !raw) problems.push(`${fieldLabel(path)} can’t be empty.`);
    const value = raw || null;
    if (value !== fieldGet(entry, path)) changes.push([path, value]);
  }
  if (problems.length) return toast(problems.join(' '), true);
  if (!changes.length) return toast('Nothing changed.');
  let newSha = null;
  const lines = changes.map(([path, value]) => `${fieldLabel(path)}: ${value ?? '(empty)'}`);
  try {
    const ref = await gh(repoPath(`/git/ref/heads/${pr.head.ref}`));
    if (ref.object.sha !== pr.head.sha) {
      return toast('This pull request changed since the page loaded (a new run?). Open Review again and redo your edit.', true);
    }
    const catalogue = structuredClone(data.head);
    const target = catalogue.amiibo.find((other) => other.id === item.id);
    for (const [path, value] of changes) {
      if (path.startsWith('release.')) target.release[path.slice(8)] = value;
      else target[path] = value;
    }
    const provenance = structuredClone(data.headProvenance || {});
    provenance[item.id] ??= {};
    for (const [path] of changes) {
      provenance[item.id][path] = { source: 'manual', url: null, retrievedAt: new Date().toISOString(), run: `dashboard:${state.user.login}` };
    }
    newSha = (await commitToBranch(pr.head.ref, pr.head.sha, {
      files: [
        { path: 'data/catalogue.json', text: catalogueText(catalogue) },
        { path: PROVENANCE, text: `${JSON.stringify(provenance, null, 2)}\n` },
      ],
      message: `Your values for ${entry.name} (Remote Admin)\n\n${lines.map((line) => `- ${line}`).join('\n')}`,
    })).sha;
    const note = `Edited in Remote Admin by ${state.user.login}: ${entry.name}\n\n${lines.map((line) => `- ${line}`).join('\n')}${tool?.reports ? `\n\nSaved to ${EDITS}, so ${tool.name} keeps these when it rebuilds this pull request.` : ''}`;
    await gh(repoPath(`/issues/${pr.number}/comments`), { method: 'POST', body: { body: note } }).catch(() => null);
  } catch (error) {
    return toast(`Couldn’t save: ${error.message}`, true);
  }
  if (tool?.reports) {
    try {
      await writeMetaList(EDITS, (list) => {
        const current = Array.isArray(list[tool.id]) ? list[tool.id] : [];
        // A new amiibo by the name and series the tool gives it; an existing one by id.
        const target = item.kind === 'added' ? { match: toolIdentity(entry, current) } : { id: item.id };
        const same = (other) => (target.match ? JSON.stringify(other.match) === JSON.stringify(target.match) : other.id === target.id);
        const name = changes.find(([path]) => path === 'name')?.[1] ?? entry.name;
        const stamp = { at: new Date().toISOString(), by: state.user.login };
        list[tool.id] = [
          ...current.filter((other) => !(same(other) && changes.some(([path]) => path === other.field))),
          ...changes.map(([field, value]) => ({ name, ...target, field, value, ...stamp })),
        ];
      }, `Your values: ${entry.name} (Remote Admin)`);
    } catch (error) {
      toast(`Saved in the pull request, but couldn’t save your values for ${tool.name} (${error.message}), so its next run may undo them.`, true);
      return refreshReviewCard(card, pr.number, item.id, newSha);
    }
  }
  toast(`Saved. The Guard is checking #${pr.number} again; merge when it says Ready.`);
  await refreshReviewCard(card, pr.number, item.id, newSha);
}

/** A tool's saved values on its page, with Forget. */
function editsCard(tool, list) {
  if (!list.length) return null;
  const valueText = (item) => (item.value === null ? 'empty' : /^release\./.test(item.field) ? appDate(item.value) : item.value);
  return h('div', { class: 'card stack' },
    details(`Your values (${list.length})`,
      h('p', { class: 'small muted' }, `Values you set on ${tool.name}’s pull requests before merging. ${tool.name} applies them whenever it rebuilds its pull request. Once merged they’re in the data, marked as yours, so forgetting them then changes nothing.`),
      h('ul', { class: 'list' }, list.map((item) =>
        h('li', { class: 'row spread' },
          h('div', {}, h('div', {}, `${item.name}: ${fieldLabel(item.field)} = ${valueText(item)}`), h('div', { class: 'small muted' }, `Set ${when(item.at)}${item.by ? ` by ${item.by}` : ''}`)),
          h('button', {
            type: 'button',
            class: 'ghost small',
            onclick: async () => {
              try {
                await writeMetaList(EDITS, (data) => {
                  const same = JSON.stringify(item);
                  data[tool.id] = (Array.isArray(data[tool.id]) ? data[tool.id] : []).filter((other) => JSON.stringify(other) !== same);
                }, `Your values: forget ${item.name} ${item.field} (Remote Admin)`);
                toast(`Forgotten. If it isn’t merged yet, ${tool.name}’s next run uses its own value again.`);
                showTab(`tools/${tool.id}`);
              } catch (error) {
                toast(`Couldn’t change your values: ${error.message}`, true);
              }
            },
          }, 'Forget'))))));
}

/** A tool's skip list on its page: what it leaves out, with Allow again. */
function skippedCard(tool, list) {
  if (!list.length) return null;
  const describe = (item) => {
    if (item.from) return `${item.name}: real id ${item.to}`;
    if (!item.field) return `${item.name} (new amiibo, ${item.amiiboSeries})`;
    if (item.value === null || item.value === undefined) return `${item.name} (any value)`;
    return `${item.name} = ${/^release\./.test(item.field) ? appDate(item.value) : item.value}`;
  };
  return h('div', { class: 'card stack' },
    details(`Skipped by you (${list.length})`,
      h('p', { class: 'small muted' }, `You dropped these from ${tool.name}’s pull requests, so neither eBrowse nor AC Scan proposes them again. Allow one again and the next run can propose it.`),
      h('ul', { class: 'list' }, list.map((item) =>
        h('li', { class: 'row spread' },
          h('div', {}, h('div', {}, describe(item)), h('div', { class: 'small muted' }, `Dropped ${when(item.at)}${item.by ? ` by ${item.by}` : ''}`)),
          h('button', {
            type: 'button',
            class: 'ghost small',
            onclick: async () => {
              try {
                await writeMetaList(SKIPPED, (data) => {
                  const same = JSON.stringify(item);
                  data[tool.id] = (Array.isArray(data[tool.id]) ? data[tool.id] : []).filter((entry) => JSON.stringify(entry) !== same);
                }, `Skip list: allow ${item.name} again (Remote Admin)`);
                toast(`${tool.name} can propose ${item.name} again.`);
                showTab(`tools/${tool.id}`);
              } catch (error) {
                toast(`Couldn’t change the skip list: ${error.message}`, true);
              }
            },
          }, 'Allow again'))))));
}

// ─── App preview ────────────────────────────────────────────────────

const APP_REGIONS = [['na', 'North America'], ['eu', 'Europe'], ['jp', 'Japan'], ['au', 'Australia']];

/** Formats YYYY-MM-DD like the app does ("Dec 4, 2025"), or "Not released". */
function appDate(date) {
  if (!date) return 'Not released';
  return new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
}

/**
 * How the amiibo a pull request adds or changes will look in the app: Discover-style
 * tiles, and the detail page when one is tapped. Uses the PR's own data and images.
 */
async function appPreview(ref) {
  const [proposed, current] = await Promise.all([fileJson('data/catalogue.json', ref), loadCatalogue(true)]);
  const before = new Map(current.amiibo.map((entry) => [entry.id, entry]));
  const aliasOf = new Map();
  for (const entry of current.amiibo) for (const alias of entry.aliases || []) aliasOf.set(alias, entry.id);
  const items = [];
  for (const entry of proposed.amiibo) {
    const old = before.get(entry.id) || (entry.aliases || []).map((alias) => before.get(alias)).find(Boolean);
    if (!old) items.push({ entry, kind: 'New', changes: [] });
    else {
      const changes = describeDiff(old, entry);
      if (old.id !== entry.id) changes.unshift(`id: ${old.id} → ${entry.id}`);
      if (changes.length) items.push({ entry, kind: 'Changed', changes });
    }
  }
  const removed = current.amiibo.filter((entry) => !proposed.amiibo.some((p) => p.id === entry.id || (p.aliases || []).includes(entry.id)));
  if (!items.length && !removed.length) return h('p', { class: 'muted small' }, 'No amiibo are added or changed by this pull request.');

  // Images: the PR's own file first (not published yet), then its fallback URL.
  const imageFor = async (entry) => {
    const img = h('img', { class: 'app-image', alt: entry.name });
    try {
      const blob = await gh(repoPath(`/contents/${entry.image}?ref=${encodeURIComponent(ref)}`), { accept: 'application/vnd.github.raw+json', as: 'blob' });
      img.src = URL.createObjectURL(blob);
    } catch {
      if (entry.imageFallback) img.src = entry.imageFallback;
      else img.alt = 'No image';
    }
    return img;
  };
  const images = new Map(await Promise.all(items.map(async (item) => [item.entry.id, await imageFor(item.entry)])));

  const phone = h('div', { class: 'phone' });
  const showGrid = () => {
    phone.replaceChildren(
      h('div', { class: 'app-title' }, 'Discover'),
      h('div', { class: 'app-sub' }, `${items.length} amiibo in this pull request${removed.length ? ` · ${removed.length} removed` : ''}`),
      h('div', { class: 'app-grid' }, items.map((item) =>
        h('button', { type: 'button', class: 'app-tile', onclick: () => showDetail(item) },
          h('div', { class: 'app-tile-image' }, images.get(item.entry.id).cloneNode(), h('span', { class: `app-badge ${item.kind === 'New' ? 'new' : 'changed'}` }, item.kind), h('span', { class: 'app-add' }, '+')),
          h('div', { class: 'app-tile-name' }, item.entry.name),
          h('div', { class: 'app-tile-series' }, item.entry.amiiboSeries)))),
      ...(removed.length ? [h('div', { class: 'app-removed' }, `Removed: ${removed.map((entry) => entry.name).join(', ')}`)] : []),
    );
  };
  const row = (label, value) => h('div', { class: 'app-row' }, h('span', {}, label), h('span', {}, value));
  const showDetail = (item) => {
    const { entry } = item;
    phone.replaceChildren(
      h('button', { type: 'button', class: 'app-back', onclick: showGrid }, '‹ Discover'),
      h('div', { class: 'app-hero' }, images.get(entry.id).cloneNode()),
      h('div', { class: 'app-name' }, entry.name),
      h('div', { class: 'app-sub' }, `${entry.amiiboSeries} · ${entry.type}`),
      h('div', { class: 'app-actions' }, h('span', { class: 'app-primary' }, 'Add to collection'), h('span', { class: 'app-heart' }, '♡')),
      h('div', { class: 'app-section' }, 'DETAILS'),
      h('div', { class: 'app-card' },
        row('Character', entry.character), row('amiibo series', entry.amiiboSeries), row('Game series', entry.gameSeries), row('Type', entry.type)),
      h('div', { class: 'app-section' }, 'RELEASE DATES'),
      h('div', { class: 'app-card' }, APP_REGIONS.map(([key, label]) => row(label, appDate(entry.release[key])))),
      h('div', { class: 'app-note' },
        entry.id.startsWith('ob-') ? `Temporary id ${entry.id} (real id not known yet)` : `id ${entry.id}`,
        item.changes.length ? h('div', {}, `Changes: ${item.changes.join('; ')}`) : null),
    );
  };
  showGrid();
  return h('div', { class: 'stack' },
    h('p', { class: 'small muted' }, 'Roughly how these look in the app (dark theme). Tap a tile for its page. Nothing is live until you merge.'),
    phone);
}
