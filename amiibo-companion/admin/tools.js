// Remote Admin: the tool registry (TOOLS), Home, Tools pages, run reports. Tools are listed
// in TOOLS; a new tool (a GitHub workflow that saves its report on the tool-reports branch)
// only needs an entry there.
//
// Classic scripts sharing one global scope, loaded in order by index.html: lib, core,
// tools, review, catalogue, links, news, main. Top-level code may only use what an
// earlier file (or this one, above it) defines.
'use strict';

/** The lists both data tools' reports can have (Find new, then Refresh). */
const TOOL_SECTIONS = {
  added: { title: 'New amiibo', help: 'Not in the catalogue yet. Merging the pull request adds them.', key: (item) => `${item.name}|${item.amiiboSeries}` },
  promoted: { title: 'Real ids found', help: 'AmiiboAPI now has the real id of an amiibo we added with a temporary one. Merging switches to the real id; the app moves copies and wishlist entries over by itself.' },
  changes: { title: 'Changes', help: 'What merging changes on amiibo we have. Each one fills an empty field or picture, replaces a value a tool guessed, or corrects a release date.', key: (item) => `${item.id}|${item.field}|${item.to}` },
  pending: { title: 'Already in the other tool’s pull request', help: 'The other data tool’s open pull request already adds these, so they weren’t added twice. Merge or close that one; the next run here sees the result.', fold: true },
  ambiguous: { title: 'Same name as more than one (not added)', help: 'The name matches several amiibo we have, so the tool can’t tell whether it’s new. If one is really missing, add it in Catalogue.', fold: true },
  unmatched: { title: 'Not added', help: 'A source lists these, but they weren’t added. Almost all are older amiibo we already have under a slightly different name: nothing to do. Act only on lines that say “add by hand”, or if one is really missing.', fold: true },
  disagreements: { title: 'A source disagrees (not changed)', help: 'Ours stays as it is. Usually ours is right (sources mix up re-releases and bundles). If the source is right, fix it with Edit; the tools never overwrite your edits.', fold: true },
  kept: { title: 'Your edits kept', help: 'You set these by hand, so the tool left them alone even though a source says otherwise.', fold: true },
  notMatched: { title: 'Same name, different amiibo (not used)', help: 'A source has an amiibo with the same name as one of ours, but in another series and with no release date in common, so it was ignored (Monster Hunter’s Rudy isn’t the Animal Crossing card).', fold: true },
  filled: { title: 'Filled', help: 'Empty fields on amiibo we already have, filled from a source.' },
  conflicts: { title: 'Sources disagree (not applied)', help: 'The sources gave different values, so nothing was changed.', fold: true },
  skipped: { title: 'Skipped by you', help: 'You dropped these from an earlier pull request (of either tool), so they were left out. Allow one again on the tool’s page where you dropped it.', fold: true },
};

/** The lists in a Link Tool report. */
const LINK_SECTIONS = {
  statusChanges: { title: 'Status changes', help: 'A store page answered differently than last time. One broken check makes a link suspect (still shown); a second one in a row makes it broken (hidden in the app until you fix it in Links). Pages the store blocked change nothing.', key: (item) => `${item.amiiboId}|${item.retailer}|${item.which}|${item.to}` },
  found: { title: 'New links found', help: 'Found through the store’s official API. Open each one to check it’s the official Nintendo product.', key: (item) => `${item.amiiboId}|${item.retailer}|${item.url}` },
  replaced: { title: 'Broken links replaced', help: 'The old link was broken (two failed checks); the store’s API had the listing at a new address.' },
  tagged: { title: 'Affiliate links added', help: 'Made from your affiliate settings for links that had none.', key: (item) => `${item.amiiboId}|${item.retailer}` },
  tagDifferent: { title: 'Your affiliate link differs (kept)', help: 'These already have an affiliate link that isn’t the one your settings make. Yours stays; change it in Links if it’s old.', fold: true },
  findNotes: { title: 'Other listings (not used)', help: 'The store lists something else for these, but ours works (or several listings fit), so nothing changed.', fold: true },
  setup: { title: 'Stores that can’t be searched yet', help: 'Find links uses each store’s official API (stores block and forbid page scraping). Each store here says what it needs first.', fold: true },
};

/**
 * The tools this dashboard runs. `reports: true` tools save a report per run under
 * <id>/ on the tool-reports branch; `branch` is the pull request branch they open;
 * `modes`: the modes they take (DATA_MODES, LINK_MODES). `sections`: the lists in their report, in
 * display order, each with a title, a plain explanation (`help`), `fold: true` for lists
 * that are only for information, and `key` to compare a run with the one before it
 * (`compare` lists which). `brief(counts)` is the one-line result for run lists;
 * `explain(report)` gives the headline and what to check. `image`: a picture of its own
 * (tools/<id>.webp|svg), else `icon`: toolIcon(). `source` (who made it) and `version` are
 * shown with its name, so tools from others are easy to tell apart.
 */
const TOOLS = [
  {
    id: 'ebrowse',
    name: 'eBrowse',
    title: 'eBrowse Tool (3rd-party source amiibo data)',
    source: 'Unknown',
    version: '1.0.0',
    // Your picture for it (the owner's choice, Nov 29, 2026).
    image: 'tools/ebrowse.webp',
    description: 'Reads AmiiboAPI and amiibo life (both, or the one you pick), never Nintendo’s sites. Find new adds amiibo we don’t have yet (and real ids); Refresh existing fills empty fields and pictures, replaces guesses and fixes release dates both sources agree on. Never touches your edits.',
    workflow: 'ebrowse.yml',
    reports: true,
    modes: DATA_MODES,
    // The workflow's `sources` input: both, or one of them (the weekly run reads both).
    sources: EBROWSE_SOURCES,
    branch: 'ebrowse/update',
    schedule: 'Find new runs Tuesdays',
    main: 'added',
    compare: ['added', 'changes'],
    sections: TOOL_SECTIONS,
    brief: toolBrief,
    explain: explainTool,
  },
  {
    id: 'acscan',
    name: 'AC Scan',
    title: 'AC Scan Tool',
    source: 'Oddbolt',
    version: '1.0.0',
    icon: 'scan',
    description: 'Our own reader of Nintendo’s sites (US and Europe), with pictures cut out of their white background. Find new adds amiibo Nintendo lists that we don’t have (temporary ids); Refresh existing fills empty fields and pictures and replaces guesses. Dates we have stay (Nintendo’s pages are often a day early or show a re-release); differences are listed. Never touches your edits.',
    workflow: 'acscan.yml',
    reports: true,
    modes: DATA_MODES,
    branch: 'acscan/update',
    schedule: 'Runs only when you start it (Nintendo’s terms don’t allow automated reading)',
    main: 'added',
    compare: ['added', 'changes'],
    sections: TOOL_SECTIONS,
    brief: toolBrief,
    explain: explainTool,
  },
  {
    id: 'linktool',
    name: 'Link Tool',
    title: 'Link Tool',
    source: 'Oddbolt',
    version: '1.0.0',
    // A green cap with a chain-link badge (the owner's idea, Nov 29, 2026).
    image: 'tools/linktool.svg',
    description: 'Keeps the store links in shape. Check links loads every store page once (affiliate links are checked without opening them); Find links looks amiibo up through each store’s official API; Tag links fills empty affiliate links from your settings. Never replaces a working link or one you set.',
    workflow: 'link-tool.yml',
    reports: true,
    modes: LINK_MODES,
    branch: 'linktool/update',
    schedule: 'Runs Mondays: Check links, then Find and Tag for amiibo with no link at a store',
    main: 'statusChanges',
    compare: ['statusChanges', 'found', 'tagged'],
    // Review shows these from the pull request's own link changes.
    reviewCovered: ['found', 'replaced', 'tagged'],
    sections: LINK_SECTIONS,
    brief: linkBrief,
    explain: explainLinks,
    // A function, not the card: links.js (where it lives) loads after this file.
    settings: (tool) => affiliateSettingsCard(tool),
  },
  {
    id: 'doctor',
    name: 'Data Doctor',
    title: 'Data Doctor',
    source: 'Oddbolt',
    version: '1.0.0',
    // Your picture for it (the owner's choice, Dec 3, 2026).
    image: 'tools/doctor.webp',
    description: 'Checks our own data for what the other tools can’t see: the same amiibo twice, one value spelled two ways, impossible dates, missing pictures, store links under old ids, guessed values nobody checked. Reads nothing outside the data and changes nothing: each finding has a Fix button that opens the page that fixes it.',
    workflow: 'data-doctor.yml',
    reports: true,
    // Only a report: no dry run, no pull request, no Guard.
    reportOnly: true,
    schedule: 'Runs Wednesdays and after every data change',
    main: 'duplicates',
    compare: ['duplicates', 'spellings', 'impossibleDates', 'linkIssues'],
    sections: DOCTOR_SECTIONS,
    brief: doctorBrief,
    explain: explainDoctor,
  },
  {
    id: 'publish',
    name: 'Publish',
    title: 'Publish',
    source: 'Built in',
    description: 'Checks the data and puts it online for the app. Runs by itself after every merge.',
    workflow: 'publish.yml',
    schedule: 'Runs after every change',
  },
];
for (const meta of Object.values(DOCTOR_SECTIONS)) meta.key ??= (item) => `${item.id || ''}|${item.name}`;
const toolById = (id) => TOOLS.find((tool) => tool.id === id);
/** Report-only tools (the Data Doctor): a check, never a dry run or a pull request. */
const isReportOnly = (report) => Boolean(toolById(report?.tool)?.reportOnly);
const toolForBranch = (ref) => TOOLS.find((tool) => tool.branch && ref === tool.branch);
const EDITABLE = ['name', 'character', 'gameSeries', 'amiiboSeries', 'type', 'imageFallback'];
const REGIONS = ['na', 'eu', 'jp', 'au'];

/** The app mark's six rays (docs/brand/mark-rays.svg), in the app's ray colours. */
const RAYS = [[218, 'red'], [180, 'lime'], [142, 'blue'], [-38, 'green'], [0, 'yellow'], [38, 'grey']];

/**
 * A ray icon for a tool without a picture of its own: the app mark's rays around a glyph of
 * what the tool does, instead of the figure: "scan" (a magnifier: AC Scan); "pulse" (a
 * heartbeat), "globe" and "link" (a chain link) are free for other tools.
 */
function toolIcon(kind, size = 28) {
  const rays = RAYS.map(([angle, color]) => svg('polygon', {
    class: `ray ray-${color}`,
    points: '196,-17 292,-42 292,42 196,17',
    'stroke-width': 20,
    'stroke-linejoin': 'round',
    transform: `translate(512 512) rotate(${angle})`,
  }));
  const centre = kind === 'link'
    ? svg('g', { class: 'glyph', fill: 'none', 'stroke-width': 26, transform: 'rotate(-45 512 512)' },
        svg('rect', { x: 400, y: 470, width: 130, height: 84, rx: 42 }),
        svg('rect', { x: 494, y: 470, width: 130, height: 84, rx: 42 }))
    : kind === 'pulse'
    ? svg('path', { class: 'glyph', fill: 'none', 'stroke-width': 28, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', d: 'M372 520h66l34-78 52 160 40-118 22 36h76' })
    : kind === 'globe'
    ? svg('g', { class: 'glyph', fill: 'none', 'stroke-width': 26, 'stroke-linecap': 'round' },
        svg('circle', { cx: 512, cy: 512, r: 128 }),
        svg('ellipse', { cx: 512, cy: 512, rx: 56, ry: 128 }),
        svg('path', { d: 'M384 512h256M404 448h216M404 576h216' }))
    : svg('g', { class: 'glyph', fill: 'none', 'stroke-width': 30, 'stroke-linecap': 'round' },
        svg('circle', { cx: 486, cy: 486, r: 96 }),
        svg('path', { d: 'M556 556l92 92' }));
  return svg('svg', { class: 'tool-icon', viewBox: '202 202 620 620', width: size, height: size, 'aria-hidden': 'true' }, ...rays, centre);
}

/** A store's logo (stores/<id>.png, the app's own); nothing for a store without one. */
const STORE_LOGOS = new Set(['amazon', 'bestbuy', 'walmart']);
function storeLogo(retailer, size = 22) {
  if (!STORE_LOGOS.has(retailer.id)) return null;
  return h('img', { class: 'store-logo', src: `stores/${retailer.id}.png`, alt: '', width: size, height: size });
}

/** A tool's own picture (`image`, e.g. your eBrowse bag) or its ray icon (`icon`), or null. */
function toolMark(tool, size = 28) {
  if (tool?.image) return h('img', { class: 'tool-icon', src: tool.image, alt: '', width: size, height: size });
  return tool?.icon ? toolIcon(tool.icon, size) : null;
}

/** "By Oddbolt · v1.0.0": who made a tool and which version. */
function toolMeta(tool) {
  const parts = [tool.source ? `By ${tool.source}` : '', tool.version ? `v${tool.version}` : ''].filter(Boolean);
  return parts.length ? h('span', { class: 'tool-meta' }, parts.join(' · ')) : null;
}

function toolHeading(tool, tag = 'h2') {
  const meta = toolMeta(tool);
  return h(tag, { class: toolMark(tool) ? 'tool-heading' : '' }, toolMark(tool), meta ? h('span', { class: 'tool-title' }, tool.title, meta) : tool.title);
}

const stat = (label, value, note) =>
  h('div', { class: 'card stat' }, h('div', { class: 'muted small' }, label), h('div', { class: 'value' }, value), note ? h('div', { class: 'small muted' }, note) : null);

function runPill(run) {
  if (!run) return pill('never run');
  if (run.status !== 'completed') return pill(['queued', 'waiting', 'pending', 'requested'].includes(run.status) ? 'waiting' : 'running', 'warn');
  const words = { success: 'succeeded', failure: 'failed', cancelled: 'cancelled', skipped: 'skipped', timed_out: 'timed out', action_required: 'needs approval' };
  return pill(words[run.conclusion] || run.conclusion, run.conclusion === 'success' ? 'ok' : ['failure', 'timed_out'].includes(run.conclusion) ? 'error' : 'warn');
}

/** "dry run" or "pull request run": from the report, else from the run's title (see run-name in the workflows). */
function runKind(run, report) {
  if (isReportOnly(report) || TOOLS.find((tool) => tool.workflow === run?.path?.split('/').pop())?.reportOnly) return 'check';
  if (report) return report.dryRun ? 'dry run' : 'pull request run';
  const title = run?.display_title || '';
  if (/dry run/i.test(title)) return 'dry run';
  if (/pull request run|weekly/i.test(title)) return 'pull request run';
  return 'run';
}

/** A run's name for lists: tool runs say which kind ("eBrowse Find new dry run"); others use the workflow name. */
function runLabel(run) {
  const title = run.display_title || '';
  return title.startsWith(run.name) && title.length < 60 ? title : run.name;
}

function reportCounts(report) {
  return Object.fromEntries(Object.entries(report.sections || {}).map(([key, list]) => [key, list.length]));
}

function guardPill(outcome) {
  if (!outcome) return pill('Guard: no result', 'warn');
  if (outcome === 'success') return pill('Guard passed', 'ok');
  if (outcome === 'failure') return pill('Guard blocked', 'error');
  return pill(`Guard ${outcome === 'skipped' ? 'didn’t run' : outcome}`, 'warn');
}

/** Latest GitHub run of each tool's workflow. */
function lastRuns(runs) {
  const byFile = new Map();
  for (const run of runs) {
    const file = run.path?.split('/').pop();
    if (file && !byFile.has(file)) byFile.set(file, run);
  }
  return byFile;
}

// ─── Home ───────────────────────────────────────────────────────────

async function showHome() {
  loading();
  const reportTools = TOOLS.filter((tool) => tool.reports);
  const [pulls, runs, issues, published, ...latest] = await Promise.all([
    gh(repoPath('/pulls?state=open&per_page=30')),
    gh(repoPath('/actions/runs?per_page=40')),
    gh(repoPath('/issues?state=open&per_page=30')),
    fetch(`${CDN}/data/catalogue.json`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ...reportTools.map((tool) => fileJson(`${tool.id}/latest.json`, REPORTS_BRANCH).catch(() => null)),
  ]);
  const latestById = Object.fromEntries(reportTools.map((tool, index) => [tool.id, latest[index]]));
  const openIssues = issues.filter((issue) => !issue.pull_request);
  const byFile = lastRuns(runs.workflow_runs);

  const toolCard = (tool) => {
    const run = tool.workflow ? byFile.get(tool.workflow) : null;
    const report = latestById[tool.id];
    const waiting = tool.branch ? pulls.find((pr) => pr.head.ref === tool.branch) : null;
    const running = run && run.status !== 'completed';
    const lastLine = running
      ? `Running now (${runKind(run, null)}, started ${when(run.run_started_at || run.created_at)})`
      : report
        ? `Last run, ${reportKind(report, tool)} (${when(report.startedAt)}): ${tool.brief(reportCounts(report))}${report.guard?.outcome === 'failure' ? ' · Guard blocked it' : ''}`
        : run ? `Last run ${when(run.created_at)}` : 'Not run yet';
    return h('div', { class: `card tool${tool.planned ? ' planned' : ''}` },
      h('div', { class: 'row spread' }, toolHeading(tool), tool.planned ? pill('planned') : runPill(run)),
      h('p', { class: 'small muted' }, tool.description),
      tool.planned ? null : h('p', { class: 'small' }, lastLine, tool.schedule ? ` · ${tool.schedule}` : ''),
      waiting ? h('p', { class: 'small warn' }, `Pull request #${waiting.number} is waiting for review`) : null,
      tool.planned ? null : h('div', { class: 'row' },
        tool.reports
          ? [h('button', { type: 'button', onclick: () => showTab(`tools/${tool.id}`) }, 'Open'),
             h('button', { type: 'button', class: 'ghost', onclick: () => runTool(tool, true) }, tool.reportOnly ? 'Run check' : 'Dry run')]
          : h('button', { type: 'button', class: 'ghost', onclick: () => runTool(tool, false) }, `Run ${tool.name.toLowerCase()}`),
        run ? link('Last log', run.html_url) : null));
  };

  view(
    h('div', { class: 'grid' },
      stat('Published amiibo', published ? String(published.amiibo.length) : '?', published ? `Data from ${when(published.generatedAt)}` : 'Couldn’t read the public data'),
      stat('Waiting for review', String(pulls.length), pulls.length ? 'See Review' : 'Nothing to merge'),
      stat('Open issues', String(openIssues.length), openIssues.length ? 'Listed below' : 'All clear'),
    ),
    h('h3', {}, 'Tools'),
    h('div', { class: 'tool-grid' }, TOOLS.map(toolCard)),
    openIssues.length
      ? h('div', { class: 'card' }, h('h2', {}, 'Open issues'),
          h('ul', { class: 'list' }, openIssues.map((issue) =>
            h('li', { class: 'row spread' }, h('span', {}, `#${issue.number} ${issue.title}`), link('Open', issue.html_url)))))
      : null,
    h('div', { class: 'card' }, h('h2', {}, 'Recent workflow runs'), runsTable(runs.workflow_runs.slice(0, 12))),
  );
}

function runsTable(runs) {
  return h('div', { class: 'table-wrap' }, h('table', {},
    h('thead', {}, h('tr', {}, h('th', {}, 'Workflow'), h('th', {}, 'Result'), h('th', {}, 'Started'), h('th', {}, ''))),
    h('tbody', {}, runs.map((run) =>
      h('tr', {}, h('td', {}, runLabel(run)), h('td', {}, runPill(run)), h('td', { class: 'small muted' }, when(run.created_at)), h('td', {}, link('Log', run.html_url)))))));
}

/** The three modes as radio cards. `value()` is the chosen one. */
function modePicker(name, modes, initial = modes[0].value) {
  const inputs = modes.map((mode) => h('input', { type: 'radio', name, value: mode.value, checked: mode.value === initial }));
  const node = h('div', { class: 'modes', role: 'radiogroup', 'aria-label': 'Mode' }, modes.map((mode, index) =>
    h('label', { class: 'mode' }, inputs[index], h('span', {}, mode.label, h('span', { class: 'mode-help' }, mode.help)))));
  return { node, value: () => inputs.find((input) => input.checked)?.value || initial, inputs };
}

/** The sources as a dropdown, with a line on what the chosen one means. `value()` is the chosen one. */
function sourcePicker(sources, initial = 'all') {
  const select = h('select', {}, sources.map((source) => h('option', { value: source.value, selected: source.value === initial }, source.label)));
  const help = h('span', { class: 'source-help' });
  const explain = () => (help.textContent = sources.find((source) => source.value === select.value)?.help || '');
  select.addEventListener('change', explain);
  explain();
  return { node: h('label', { class: 'sources' }, 'Sources', select, help), value: () => select.value || initial, inputs: [select] };
}

/** "Full sweep dry run (AmiiboAPI only)": a report's mode, kind and sources. */
function reportKind(report, tool) {
  if (isReportOnly(report)) return 'check';
  return runKindLabel(tool, report.options?.mode, report.options?.sources, report.dryRun ? 'dry run' : 'pull request run');
}

/**
 * Starts a tool's workflow. Report tools ask dry run vs pull request (and, with modes, which
 * mode: the dialog has the picker when none was chosen yet); options as chosen.
 */
async function runTool(tool, dryRun, options = {}) {
  const body = [tool.reportOnly
    ? 'It checks the catalogue, store links and pictures and saves a report. It reads nothing outside the data and changes nothing.'
    : tool.reports
    ? dryRun
      ? 'It reads the sources and saves a report of what it would do. Nothing in the data changes and no pull request is opened.'
      : 'If it finds anything, it opens (or updates) its pull request for you to review. Nothing changes until you merge it.'
    : 'It runs on GitHub with its usual checks.'];
  const picker = tool.modes && !options.mode ? modePicker(`dialog-mode-${tool.id}`, tool.modes) : null;
  // Sources: chosen on the tool's page or repeated from a report; picked here only when the
  // mode is too (an older report without sources means all of them).
  const sourceChooser = tool.sources && !options.mode && !options.sources ? sourcePicker(tool.sources) : null;
  const sources = () => (sourceChooser ? sourceChooser.value() : options.sources || 'all');
  if (sourceChooser) body.unshift(sourceChooser.node);
  if (picker) body.unshift(picker.node);
  // A pull request run rebuilds the tool's pull request: say what an open one would lose.
  const warning = h('div');
  let open = null;
  if (tool.modes && !dryRun) {
    open = (await gh(repoPath(`/pulls?state=open&head=${encodeURIComponent(`${state.repo.split('/')[0]}:${tool.branch}`)}`)).catch(() => []))[0] || null;
    const update = () => {
      const mode = picker ? picker.value() : options.mode;
      const was = prMode(open);
      const lost = was ? modeHolds(tool, was).filter((what) => !modeHolds(tool, mode).includes(what)) : [];
      // A run that reads fewer sources than the open pull request's drops what the others found.
      const wasSources = open && tool.sources ? titleSources(tool, open.title) : null;
      const lostSources = wasSources ? sourcesLost(tool, wasSources, sources()) : [];
      const dropped = [lost.length ? `its ${joinAnd(lost)}` : '', lostSources.length ? `what ${joinAnd(lostSources)} found` : ''].filter(Boolean);
      const fix = lost.length && lostSources.length ? 'Run a Full sweep with All sources to keep everything.' : lost.length ? 'Run a Full sweep to keep both.' : 'Choose All sources to keep it.';
      warning.replaceChildren(dropped.length
        ? noticeBanner({
            title: `Replaces pull request #${open.number} (${runKindLabel(tool, was, wasSources, '')}).`,
            text: `A ${runKindLabel(tool, mode, sources(), 'run')} rebuilds it, so ${joinAnd(dropped)} would be dropped. ${fix}`,
          })
        : open ? h('p', { class: 'small muted' }, `Updates pull request #${open.number}.`) : '');
    };
    update();
    for (const input of [...(picker?.inputs || []), ...(sourceChooser?.inputs || [])]) input.addEventListener('change', update);
    body.push(warning);
  }
  const mode = () => (picker ? picker.value() : options.mode);
  const title = tool.reportOnly
    ? `Run ${tool.name}?`
    : tool.reports
    ? `${tool.name}: ${dryRun ? 'dry run' : 'run and open a pull request'}${tool.modes && options.mode ? ` (${modeName(options.mode)}${narrowSources(tool, options.sources) ? `, ${sourcesName(tool, options.sources)}` : ''})` : ''}?`
    : `Run ${tool.name}?`;
  if (!(await confirmDialog(title, body, 'Run'))) return;
  // Only the inputs the workflow has (an old report's options, like SNM's "nintendo", would be refused).
  const inputs = tool.reports && !tool.reportOnly ? { dry_run: dryRun ? 'true' : 'false', ...(tool.modes ? { mode: mode() } : options), ...(tool.sources ? { sources: sources() } : {}) } : {};
  try {
    // The newest run before this one: run ids only go up, so a higher one is the new run.
    const before = tool.reports ? await gh(repoPath(`/actions/workflows/${tool.workflow}/runs?per_page=1`)).catch(() => null) : null;
    await dispatch(tool.workflow, inputs);
    if (tool.reports) {
      // Its page shows the run as it starts, follows it and shows the result when it's done.
      state.started = { toolId: tool.id, at: Date.now(), afterId: before?.workflow_runs?.[0]?.id ?? 0, kind: tool.reportOnly ? 'check' : dryRun ? 'dry run' : 'pull request run', mode: inputs.mode || null, sources: inputs.sources || null };
      toast(`${tool.name} started. This page follows it and shows the result when it’s done.`);
      showTab(`tools/${tool.id}`);
    } else {
      toast(`${tool.name} started.`);
    }
  } catch (error) {
    toast(`Couldn’t start ${tool.name}: ${error.message}`, true);
  }
}

// ─── Tools ──────────────────────────────────────────────────────────

async function showTools(toolId, kind, runId) {
  if (!toolId) {
    view(h('div', { class: 'tool-grid' }, TOOLS.map((tool) =>
      h('div', { class: `card tool${tool.planned ? ' planned' : ''}` },
        h('div', { class: 'row spread' }, toolHeading(tool), tool.planned ? pill('planned') : null),
        h('p', { class: 'small muted' }, tool.description),
        tool.planned ? null : h('button', { type: 'button', onclick: () => (tool.reports ? showTab(`tools/${tool.id}`) : runTool(tool, false)) }, tool.reports ? 'Open' : `Run ${tool.name.toLowerCase()}`)))));
    return;
  }
  const tool = toolById(toolId);
  if (!tool || !tool.reports) return showTab('tools');
  if (kind === 'run' && runId) return showRun(tool, runId);
  const picker = tool.modes ? modePicker(`mode-${tool.id}`, tool.modes) : null;
  const sourceChooser = tool.sources ? sourcePicker(tool.sources) : null;
  const chosen = () => ({ ...(picker ? { mode: picker.value() } : {}), ...(sourceChooser ? { sources: sourceChooser.value() } : {}) });
  const live = h('div', {}, h('p', { class: 'muted' }, 'Loading…'));
  view(
    h('div', { class: 'card stack' },
      h('div', { class: 'row spread' }, toolHeading(tool), h('button', { type: 'button', class: 'ghost', onclick: () => showTab('tools') }, 'All tools')),
      h('p', { class: 'small muted' }, tool.description, tool.schedule ? ` ${tool.schedule}.` : ''),
      picker ? picker.node : null,
      sourceChooser ? sourceChooser.node : null,
      tool.reportOnly
        ? h('div', { class: 'row' }, h('button', { type: 'button', onclick: () => runTool(tool, true) }, 'Run check'))
        : h('div', { class: 'row' },
            h('button', { type: 'button', onclick: () => runTool(tool, true, chosen()) }, 'Dry run'),
            h('button', { type: 'button', class: 'ghost', onclick: () => runTool(tool, false, chosen()) }, 'Run and open PR')),
      h('p', { class: 'small muted' }, tool.reportOnly
        ? 'It only reports. Each Fix button opens the page that fixes it (most fixes are pull requests); after you merge one, it checks again by itself.'
        : 'Dry run: shows what it would do; nothing changes. Run and open PR: the same run, then a pull request you look over and merge in Review.')),
    tool.settings ? tool.settings(tool) : null,
    live,
  );
  await refreshToolLive(tool, live, currentHash);
}

/**
 * The changing part of a tool's page: its pull request, latest result and runs. While a
 * run is starting or running it refreshes itself every few seconds (only this part, so
 * the options above keep their values) and says when the run is done.
 */
async function refreshToolLive(tool, live, hash) {
  clearTimeout(state.pollTimer);
  const [index, runs, latest, pulls, skipList, editList] = await Promise.all([
    fileJson(`${tool.id}/index.json`, REPORTS_BRANCH).catch(() => null),
    gh(repoPath(`/actions/workflows/${tool.workflow}/runs?per_page=15`)).catch(() => ({ workflow_runs: [] })),
    fileJson(`${tool.id}/latest.json`, REPORTS_BRANCH).catch(() => null),
    gh(repoPath('/pulls?state=open&per_page=30')).catch(() => []),
    readSkipList().catch(() => ({ data: {} })),
    readMetaList(EDITS).catch(() => ({ data: {} })),
  ]);
  if (currentHash !== hash || !live.isConnected) return;
  const list = index || [];
  const rows = mergeRuns(list, runs.workflow_runs, tool);
  const started = state.started?.toolId === tool.id && Date.now() - state.started.at < 120000 ? state.started : null;
  if (started && rows.some((row) => row.run && row.run.id > started.afterId)) state.started = null;
  else if (started) rows.unshift({ id: 'starting', startedAt: new Date(started.at).toISOString(), kind: started.kind, mode: started.mode, sources: started.sources, active: true, starting: true });

  // Say so when a run this page was following has finished.
  const watched = state.watching?.toolId === tool.id ? state.watching.ids : new Set();
  for (const row of rows) {
    if (!watched.has(row.id) || row.active) continue;
    const failed = row.run && row.run.conclusion !== 'success';
    toast(`${tool.name} ${runKindLabel(tool, row.mode, row.sources, row.kind)} finished: ${row.report ? tool.brief(row.report.counts || {}) : failed ? 'it failed, see the log' : 'done'}.`, failed);
  }
  state.watching = { toolId: tool.id, ids: new Set(rows.filter((row) => row.active).map((row) => row.id)) };

  const waiting = pulls.find((pr) => pr.head.ref === tool.branch);
  const latestRun = latest ? runs.workflow_runs.find((run) => String(run.id) === String(latest.runId)) : null;
  live.replaceChildren(...[
    waiting
      ? h('div', { class: 'banner is-warn row spread' },
          h('span', {}, h('strong', {}, `Pull request #${waiting.number} is waiting for your review.`), ' Look it over, then merge or close it.'),
          h('button', { type: 'button', onclick: () => showTab('review') }, 'Review it'))
      : null,
    latest
      ? h('div', { class: 'card stack' },
          h('div', { class: 'row spread' },
            h('h2', {}, 'Latest result'),
            h('button', { type: 'button', class: 'ghost', onclick: () => showTab(`tools/${tool.id}/run/${latest.runId}`) }, 'Full report')),
          runSummary(tool, latest, { run: latestRun, pr: !latest.dryRun ? waiting : null, compact: true }))
      : null,
    h('div', { class: 'card stack' },
      h('div', { class: 'row spread' },
        h('h2', {}, 'Runs'),
        list.length ? h('button', { type: 'button', class: 'ghost', onclick: () => exportRuns(tool, list) }, 'Export recent runs') : null),
      h('p', { class: 'small muted' }, 'Tap a run for its full report.'),
      runList(tool, rows)),
    skippedCard(tool, Array.isArray(skipList.data[tool.id]) ? skipList.data[tool.id] : []),
    editsCard(tool, Array.isArray(editList.data[tool.id]) ? editList.data[tool.id] : []),
  ].filter(Boolean));

  if (rows.some((row) => row.active)) {
    const poll = () => {
      if (currentHash !== hash || !live.isConnected || !state.token) return;
      if (document.hidden) {
        state.pollTimer = setTimeout(poll, 10000);
        return;
      }
      refreshToolLive(tool, live, hash).catch(() => (state.pollTimer = setTimeout(poll, 20000)));
    };
    state.pollTimer = setTimeout(poll, started ? 5000 : 10000);
  }
}

/** GitHub runs and saved reports, joined by run id, newest first. */
function mergeRuns(index, runs, tool) {
  const rows = new Map();
  for (const entry of index) {
    rows.set(String(entry.runId), { id: String(entry.runId), startedAt: entry.startedAt, report: entry, kind: tool?.reportOnly ? 'check' : entry.dryRun ? 'dry run' : 'pull request run', mode: entry.mode || null, sources: entry.sources || null, active: false });
  }
  for (const run of runs) {
    const id = String(run.id);
    const row = rows.get(id) || { id, startedAt: run.run_started_at || run.created_at, report: null };
    row.run = run;
    row.kind = row.report ? row.kind : runKind(run, null);
    row.mode ??= ALL_MODES.find((mode) => (run.display_title || '').includes(mode.label))?.value || null;
    row.sources ??= tool?.sources ? titleSources(tool, run.display_title) : null;
    row.active = run.status !== 'completed';
    rows.set(id, row);
  }
  return [...rows.values()].sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt)).slice(0, 20);
}

function minutesSince(iso) {
  const minutes = Math.round((Date.now() - Date.parse(iso)) / 60000);
  return minutes < 1 ? 'under a minute' : plural(minutes, 'minute');
}

/** A link that doesn't also trigger the clickable row it sits in. */
function rowLink(text, href) {
  return h('a', { href, target: '_blank', rel: 'noopener noreferrer', onclick: (event) => event.stopPropagation() }, text);
}

function runList(tool, rows) {
  if (!rows.length) return h('p', { class: 'muted' }, 'No runs yet. Start with a dry run.');
  const result = (row) => {
    const report = row.report;
    if (row.starting) return [pill('starting', 'warn'), ' Waiting for GitHub to start it…'];
    if (row.active && !report) {
      return ['queued', 'waiting', 'pending', 'requested'].includes(row.run.status)
        ? [pill('waiting', 'warn'), ' Starts when the other tool run is done']
        : [pill('running', 'warn'), ` for ${minutesSince(row.run.run_started_at || row.run.created_at)}`];
    }
    if (report) {
      return [tool.brief(report.counts || {}),
        report.errors ? [' ', pill(plural(report.errors, 'error'), 'warn')] : null,
        row.active ? [' ', pill('finishing', 'warn')] : row.run && row.run.conclusion !== 'success' ? [' ', pill('run failed', 'error')] : null];
    }
    if (row.run?.conclusion === 'cancelled') return pill('cancelled', 'warn');
    if (row.run && row.run.conclusion !== 'success') return [pill('failed', 'error'), ' No report: it stopped before finishing. The log says why.'];
    return h('span', { class: 'muted' }, 'No report');
  };
  return h('div', { class: 'table-wrap' }, h('table', {},
    h('thead', {}, h('tr', {}, ...['Started', 'Kind', 'Result', tool.reportOnly ? '' : 'Guard', ''].map((title) => h('th', {}, title)))),
    h('tbody', {}, rows.map((row) =>
      h('tr', { class: row.report ? 'clickable' : '', onclick: row.report ? () => showTab(`tools/${tool.id}/run/${row.id}`) : null },
        h('td', { class: 'small' }, when(row.startedAt)),
        h('td', {}, row.kind === 'dry run' ? pill('dry run') : row.kind === 'pull request run' ? pill('PR', 'ok') : pill(row.kind), row.mode ? h('div', { class: 'small muted' }, runKindLabel(tool, row.mode, row.sources, '')) : null),
        h('td', {}, result(row)),
        h('td', {}, row.report && !tool.reportOnly ? guardPill(row.report.guard) : ''),
        h('td', {}, row.run ? rowLink('Log', row.run.html_url) : row.report?.runUrl ? rowLink('Log', row.report.runUrl) : ''))))));
}

// ─── Reports ────────────────────────────────────────────────────────

async function showRun(tool, runId) {
  loading();
  const [report, index, run] = await Promise.all([
    fileJson(`${tool.id}/reports/${runId}.json`, REPORTS_BRANCH),
    fileJson(`${tool.id}/index.json`, REPORTS_BRANCH).catch(() => null),
    /^\d+$/.test(runId) ? gh(repoPath(`/actions/runs/${runId}`)).catch(() => null) : null,
  ]);
  if (!report) throw new Error('Report not found.');
  // The index is newest first: the run before this one is the next entry.
  const list = index || [];
  const position = list.findIndex((entry) => String(entry.runId) === String(runId));
  const previousEntry = position >= 0 ? list[position + 1] : list.find((entry) => Date.parse(entry.startedAt) < Date.parse(report.startedAt));
  const [previous, pr] = await Promise.all([
    previousEntry ? fileJson(`${tool.id}/reports/${previousEntry.runId}.json`, REPORTS_BRANCH).catch(() => null) : null,
    !report.dryRun && tool.branch ? findRunPr(tool, report).catch(() => null) : null,
  ]);
  view(
    h('div', { class: 'card stack' },
      h('div', { class: 'row spread' },
        h('h2', { class: toolMark(tool) ? 'tool-heading' : '' }, toolMark(tool), `${tool.name} · ${reportKind(report, tool)}`),
        h('div', { class: 'row' },
          h('button', { type: 'button', class: 'ghost', onclick: () => showTab(`tools/${tool.id}`) }, `All ${tool.name} runs`),
          report.runUrl ? link('Log on GitHub', report.runUrl) : null)),
      runSummary(tool, report, { run, pr, previous })),
    h('div', { class: 'card stack' }, h('h2', {}, 'Details'), reportSections(tool, report, null)),
    h('div', { class: 'card stack' },
      h('h2', {}, 'Share this report'),
      h('p', { class: 'small muted' }, 'To ask about a run, copy it as text and paste it into the chat.'),
      h('div', { class: 'row' },
        h('button', { type: 'button', onclick: () => copyText(reportToText(tool, report)) }, 'Copy as text'),
        h('button', { type: 'button', class: 'ghost', onclick: () => download(`${tool.id}-run-${report.runId}.txt`, reportToText(tool, report), 'text/plain') }, 'Download .txt'),
        h('button', { type: 'button', class: 'ghost', onclick: () => download(`${tool.id}-run-${report.runId}.json`, JSON.stringify(report, null, 2), 'application/json') }, 'Download .json'))),
  );
}

/** The pull request a run opened or updated: its body names the run, else the one open at the time. */
async function findRunPr(tool, report) {
  const owner = state.repo.split('/')[0];
  const pulls = await gh(repoPath(`/pulls?state=all&head=${encodeURIComponent(`${owner}:${tool.branch}`)}&per_page=10`));
  const start = Date.parse(report.startedAt);
  const end = Date.parse(report.finishedAt || report.startedAt) + 15 * 60000;
  return pulls.find((pr) => (pr.body || '').includes(`run ${report.runId}`))
    || pulls.find((pr) => Date.parse(pr.created_at) <= end && (pr.closed_at ? Date.parse(pr.closed_at) : Date.now()) >= start)
    || null;
}

/**
 * A run in plain words: what it found, what happened to it, what to check and what to do
 * next. ctx: run (its GitHub run), pr (the pull request it opened), previous (the report
 * before it), review (on a pull request card: no outcome or next step), compact (tool page).
 */
function runSummary(tool, report, ctx = {}) {
  const explained = (tool.explain || explainGeneric)(report, tool);
  const guard = report.guard?.outcome || null;
  const errors = report.errors || [];
  const runFailed = ctx.run?.status === 'completed' && ctx.run.conclusion !== 'success';
  const box = h('div', { class: 'summary stack' },
    h('div', { class: 'row small' },
      ctx.review ? null : isReportOnly(report) ? pill('Check') : pill(`${report.options?.mode ? `${modeName(report.options.mode)} · ` : ''}${narrowSources(tool, report.options?.sources) ? `${sourcesName(tool, report.options.sources)} · ` : ''}${report.dryRun ? 'Dry run' : 'Pull request run'}`, report.dryRun ? '' : 'ok'),
      isReportOnly(report) ? null : guardPill(guard),
      errors.length ? pill(plural(errors.length, 'error'), 'warn') : pill('no errors', 'ok'),
      h('span', { class: 'muted' }, `${ctx.review ? 'Run ' : ''}${when(report.startedAt)}${duration(report) ? ` · took ${duration(report)}` : ''}`)),
    h('p', { class: 'headline' }, explained.headline));

  if (!ctx.review) {
    const outcome = outcomeLine(report, explained, ctx, runFailed);
    box.append(h('p', { class: outcome.kind }, outcome.text));
  }
  const check = [
    ...(errors.length ? [`${plural(errors.length, 'error')} while ${isReportOnly(report) ? 'checking' : 'reading the sources'}, so this run may have missed some. See Errors in the full report.`] : []),
    ...explained.check,
  ];
  if (check.length) {
    box.append(h('div', { class: 'to-check' },
      h('strong', {}, ctx.review ? 'Check before merging' : tool.reportOnly ? 'To fix' : 'Worth checking'),
      h('ul', {}, check.map((line) => h('li', {}, line)))));
  }
  if (explained.info?.length) box.append(h('ul', { class: 'info small muted' }, explained.info.map((line) => h('li', {}, line))));
  const sources = sourcesLine(report);
  if (sources) box.append(sources);
  // A run that read one source: what that leaves out.
  if (narrowSources(tool, report.options?.sources)) {
    box.append(h('p', { class: 'small muted' }, `${sourcesName(tool, report.options.sources)}: ${findSources(tool, report.options.sources)?.help || ''}`));
  }
  const compared = ctx.previous ? compareLine(tool, report, ctx.previous) : null;
  if (compared) box.append(h('p', { class: 'small' }, compared));
  if (!ctx.review) {
    const next = nextStep(tool, report, explained, ctx, runFailed);
    if (next) box.append(next);
  }
  return box;
}

/** What became of the run's results: dry run, pull request (and its state), or blocked. */
function outcomeLine(report, explained, ctx, runFailed) {
  if (isReportOnly(report)) {
    return runFailed ? { kind: 'error', text: 'The run failed; the log says why.' } : { kind: 'muted', text: 'Report only: nothing was changed.' };
  }
  const guard = report.guard?.outcome;
  const where = ctx.compact ? 'in the full report' : 'below';
  if (guard === 'failure') {
    return {
      kind: 'error',
      text: report.dryRun
        ? `The Guard would block these results (they change or remove something), so a pull request run wouldn’t open a pull request. See Guard ${where}.`
        : `The Guard blocked these results (they change or remove something), so no pull request was opened. See Guard ${where}.`,
    };
  }
  if (runFailed || (guard && guard !== 'success')) return { kind: 'error', text: 'The run failed after the search, so nothing was proposed. The log says why.' };
  if (report.dryRun) return { kind: 'muted', text: 'Dry run: nothing was changed and no pull request was opened.' };
  if (!explained.found) return { kind: 'muted', text: 'Nothing to propose, so no pull request was opened.' };
  const pr = ctx.pr;
  if (!pr) return { kind: 'muted', text: 'Proposed as a pull request.' };
  if (pr.merged_at) return { kind: 'ok', text: `Proposed in pull request #${pr.number}, merged ${when(pr.merged_at)}.` };
  if (pr.state === 'closed') return { kind: 'muted', text: `Proposed in pull request #${pr.number}, closed without merging.` };
  return { kind: 'warn', text: `Proposed in pull request #${pr.number}, waiting for your review.` };
}

function nextStep(tool, report, explained, ctx, runFailed) {
  const logUrl = ctx.run?.html_url || report.runUrl;
  if (tool.reportOnly && !runFailed) {
    if (!explained.found) return h('p', { class: 'small muted' }, 'Nothing to do.');
    return h('p', { class: 'small' }, explained.check.length
      ? `Next: start with what’s to fix${ctx.compact ? ' (Full report)' : ' (below)'}. Each Fix opens the page that fixes it; after you merge a fix, the Data Doctor checks again by itself.`
      : `Next: nothing is wrong. Look through the lists worth a look${ctx.compact ? ' in the Full report' : ' below'} when you have time.`);
  }
  if (report.guard?.outcome === 'failure' || runFailed) {
    return logUrl ? h('div', { class: 'row next' }, h('span', { class: 'small' }, 'Next: open the log to see why.'), link('Open the log', logUrl)) : null;
  }
  if (report.dryRun && explained.found) {
    return h('div', { class: 'next stack' },
      h('p', { class: 'small' }, 'Next: if these look right, Run and open PR proposes them as a pull request. It searches again, so the result can differ slightly. Nothing changes until you merge.'),
      h('div', {}, h('button', { type: 'button', onclick: () => runTool(tool, false, report.options || {}) }, 'Run and open PR')));
  }
  if (!report.dryRun && explained.found && ctx.pr?.state === 'open') {
    return h('div', { class: 'next stack' },
      h('p', { class: 'small' }, 'Next: look it over in Review (it has a preview of how it looks in the app), then merge.'),
      h('div', {}, h('button', { type: 'button', onclick: () => showTab('review') }, `Review #${ctx.pr.number}`)));
  }
  if (!explained.found) return h('p', { class: 'small muted' }, 'Nothing to do.');
  return null;
}

/** "Read: AmiiboAPI 932 · amiibo life 964 · …", with failures called out. */
function sourcesLine(report) {
  const entries = Object.entries(report.sources || {});
  if (!entries.length) return null;
  const failed = entries.filter(([, source]) => source.failed > 0);
  const parts = entries.map(([name, source]) =>
    !source.read && !source.failed ? `${name}: ${source.note || 'not read'}` : `${name} ${source.read}${source.failed ? ` (${source.failed} failed)` : ''}${source.note ? ` (${source.note})` : ''}`);
  return h('p', { class: `small ${failed.length ? 'warn' : 'muted'}` },
    `Read: ${parts.join(' · ')}. ${failed.length ? `Some pages from ${joinAnd(failed.map(([name]) => name))} couldn’t be read, so the results may be incomplete.` : 'Nothing failed.'}`);
}

/** How this run's main lists differ from the run before it (only lists both runs have). */
function compareLine(tool, report, previous) {
  const since = `the previous run (${when(previous.startedAt)})`;
  const lines = [];
  for (const key of tool.compare || [tool.main]) {
    const meta = tool.sections?.[key];
    if (!meta?.key || !(key in (report.sections || {})) || !(key in (previous.sections || {}))) continue;
    const now = report.sections[key];
    const before = previous.sections[key];
    const beforeKeys = new Set(before.map(meta.key));
    const nowKeys = new Set(now.map(meta.key));
    const fresh = now.filter((item) => !beforeKeys.has(meta.key(item)));
    const gone = before.filter((item) => !nowKeys.has(meta.key(item)));
    const what = meta.title.toLowerCase();
    if (!fresh.length && !gone.length) {
      if (now.length) lines.push(`Same ${what} as ${since}.`);
      continue;
    }
    const parts = [];
    if (fresh.length) parts.push(`${fresh.length} not in ${since}: ${someNames(fresh.map((item) => item.name))}`);
    if (gone.length) parts.push(`${gone.length} from ${fresh.length ? 'it' : since} ${gone.length === 1 ? 'is' : 'are'} gone (merged since, or a source changed)`);
    lines.push(`${meta.title}, compared with before: ${parts.join('; ')}.`);
  }
  return lines.length ? lines.join(' ') : null;
}

// ─── Report lists ───────────────────────────────────────────────────

const FIELD_LABELS = {
  'release.na': 'Release date, North America',
  'release.eu': 'Release date, Europe',
  'release.jp': 'Release date, Japan',
  'release.au': 'Release date, Australia',
  image: 'Picture',
  imageFallback: 'Backup picture',
  character: 'Character',
  gameSeries: 'Game series',
  amiiboSeries: 'amiibo series',
  series: 'amiibo series',
  type: 'Type',
  name: 'Name',
  source: 'Data source',
};
const fieldLabel = (field) => FIELD_LABELS[field] || field;

function fieldValue(field, value) {
  if (value === null || value === undefined || value === '') return h('span', { class: 'muted' }, 'empty');
  if (field === 'image') {
    if (value === 'placeholder') return 'our icon (no picture)';
    if (value === 'missing') return h('span', { class: 'muted' }, 'none');
    return /^https:/.test(value) ? link('new picture', value) : 'picture';
  }
  if (/^release\./.test(field) && /^\d{4}-\d\d-\d\d$/.test(value)) return appDate(value);
  return String(value);
}

function amiiboCell(item) {
  return h('div', {}, h('strong', {}, item.name), h('div', { class: 'small muted' }, h('code', {}, item.id)));
}

function sourceNote(item) {
  return h('div', { class: 'small muted' }, item.source || '', item.url ? [item.source ? ' · ' : '', link('page', item.url)] : null);
}

function details(summary, ...children) {
  return h('details', {}, h('summary', {}, summary), ...children);
}

/** Readable reasons for Find new's "Not added" lines; anything else is shown as written. */
function reasonText(reason) {
  const older = reason.match(/^not in the catalogue under this name \(released before (\d{4}-\d\d-\d\d)\)/);
  if (older) return `Older than our newest amiibo (${appDate(older[1])}), so not treated as new. Probably one we have under another name.`;
  if (/add by hand/.test(reason)) return h('span', { class: 'warn' }, 'Looks new, but no source gave its series. Add it in Catalogue if it’s real.');
  if (/same name as more than one/.test(reason)) return 'Same name as more than one amiibo we have.';
  return reason.charAt(0).toUpperCase() + reason.slice(1);
}

/**
 * A table that stays short: the first 30 rows, "Show all", and a filter box once it's
 * long. rows: { cells: [...], text: what the filter searches }.
 */
function bigTable(headers, rows) {
  const LIMIT = 30;
  const tbody = h('tbody');
  let showAll = rows.length <= LIMIT;
  let query = '';
  const more = h('button', { type: 'button', class: 'ghost small', onclick: () => { showAll = true; render(); } }, `Show all ${rows.length}`);
  const empty = h('p', { class: 'small muted', hidden: true }, 'Nothing matches.');
  const render = () => {
    const matching = query ? rows.filter((row) => row.text.includes(query)) : rows;
    const shown = showAll || query ? matching : matching.slice(0, LIMIT);
    tbody.replaceChildren(...shown.map((row) => h('tr', {}, row.cells.map((cell) => h('td', {}, cell)))));
    more.hidden = showAll || Boolean(query) || matching.length <= LIMIT;
    empty.hidden = matching.length > 0;
  };
  const filter = rows.length > LIMIT
    ? h('input', { type: 'search', class: 'filter', placeholder: 'Filter this list', autocomplete: 'off', oninput: (event) => { query = event.target.value.trim().toLowerCase(); render(); } })
    : null;
  render();
  return h('div', { class: 'stack' },
    filter,
    h('div', { class: 'table-wrap' }, h('table', { class: 'compact' }, h('thead', {}, h('tr', {}, headers.map((title) => h('th', {}, title)))), tbody)),
    empty,
    more);
}

/** Path of a new amiibo's picture in the repo (the placeholder icon when it has none). */
function addedImagePath(item) {
  if (item.image === 'placeholder') return PLACEHOLDER_IMAGE;
  return item.id.startsWith('ob-') ? `images/amiibo/${item.id}.webp` : `images/amiibo/${item.id.slice(0, 8)}-${item.id.slice(8)}.webp`;
}

function addedList(items, prBranch) {
  const today = new Date().toISOString().slice(0, 10);
  return h('ul', { class: 'list' }, items.map((item) => {
    const facts = [
      item.releaseDate ? `${item.releaseDate > today ? 'Releases' : 'Released'} ${appDate(item.releaseDate)}` : 'No release date yet',
      item.image === 'placeholder' ? 'no picture yet (our icon)' : 'has a picture',
      item.sources?.length ? `from ${joinAnd(item.sources)}` : null,
      item.id.startsWith('ob-') ? `temporary id ${item.id}` : `id ${item.id}`,
      item.yours?.length ? `your values: ${item.yours.map(fieldLabel).join(', ')}` : null,
    ].filter(Boolean);
    return h('li', { class: 'row top' },
      prBranch ? repoImage(addedImagePath(item), prBranch, item.name) : null,
      h('div', { class: 'grow' },
        h('div', {}, h('strong', {}, item.name), h('span', { class: 'muted' }, ` · ${item.amiiboSeries}`)),
        h('div', { class: 'small muted' }, facts.join(' · '), item.url ? [' · ', link('page', item.url)] : null),
        importantGuesses(item).length ? h('div', { class: 'small warn' }, `Check: ${importantGuesses(item).join('; ')}`) : null));
  }));
}

/** A report list drawn to fit what's in it: new amiibo, changes, disagreements, ids or listings. */
function sectionBody(key, items) {
  const first = items[0];
  const text = (...parts) => parts.filter(Boolean).join(' ').toLowerCase();
  // Data Doctor findings: what's wrong, and a button to the page that fixes it.
  if (first && 'detail' in first && 'fix' in first) {
    return bigTable(['amiibo', 'Problem', ''], items.map((item) => ({
      text: text(item.name, item.id, item.detail),
      cells: [item.id ? amiiboCell(item) : h('strong', {}, item.name), h('span', { class: 'small' }, item.detail),
        item.fix ? h('button', { type: 'button', class: 'ghost small', onclick: () => showTab(item.fix) }, 'Fix') : ''],
    })));
  }
  // Link Tool lists.
  const linkCell = (url) => (url ? link(url.length > 70 ? `${url.slice(0, 67)}…` : url, url) : h('span', { class: 'muted' }, 'none'));
  if (key === 'statusChanges') {
    return bigTable(['amiibo', 'Store', 'Link', 'Was', 'Now'], items.map((item) => ({
      text: text(item.name, item.retailer, item.amiiboId),
      cells: [amiiboCell({ name: item.name, id: item.amiiboId }), item.retailer, [item.which === 'affiliate' ? 'Affiliate · ' : '', linkCell(item.url)],
        linkStatusPill({ directStatus: item.from }), linkStatusPill({ directStatus: item.to })],
    })));
  }
  if (key === 'found' || key === 'replaced' || key === 'tagged') {
    return bigTable(['amiibo', 'Store', ...(key === 'replaced' ? ['Was'] : []), key === 'tagged' ? 'Affiliate link' : 'Link'], items.map((item) => ({
      text: text(item.name, item.retailer, item.amiiboId),
      cells: [amiiboCell({ name: item.name, id: item.amiiboId }), item.retailer, ...(key === 'replaced' ? [linkCell(item.was)] : []),
        [linkCell(item.url), item.title ? h('div', { class: 'small muted' }, item.title) : null]],
    })));
  }
  if (key === 'tagDifferent' || key === 'findNotes') {
    return bigTable(['amiibo', 'Store', 'Ours', key === 'tagDifferent' ? 'Your settings make' : 'The store lists', ''], items.map((item) => ({
      text: text(item.name, item.retailer, item.amiiboId),
      cells: [amiiboCell({ name: item.name, id: item.amiiboId }), item.retailer, linkCell(item.ours),
        h('div', {}, ...String(item.theirs).split(' | ').map((url) => h('div', {}, linkCell(url)))), item.why ? h('span', { class: 'small muted' }, item.why) : ''],
    })));
  }
  if (key === 'setup') {
    return h('ul', { class: 'list small' }, items.map((item) => h('li', {}, h('strong', {}, item.name), ` · ${item.reason}`)));
  }
  if (key === 'skipped') {
    return bigTable(['amiibo', 'Left out'], items.map((item) => ({
      text: text(item.name, item.amiiboSeries, item.id),
      cells: [item.id ? amiiboCell(item) : [h('strong', {}, item.name), item.amiiboSeries ? h('div', { class: 'small muted' }, item.amiiboSeries) : null],
        item.what || (item.value ? [fieldLabel(item.field), ': ', fieldValue(item.field, item.value)] : `${fieldLabel(item.field)} (any value)`)],
    })));
  }
  if (first.field && 'from' in first && 'to' in first) {
    return bigTable(['amiibo', 'What', 'Was', 'Now', 'Why'], items.map((item) => ({
      text: text(item.name, item.id, fieldLabel(item.field)),
      cells: [amiiboCell(item), fieldLabel(item.field), fieldValue(item.field, item.from), fieldValue(item.field, item.to),
        [WHY_TEXT[item.why] ? WHY_TEXT[item.why].replace(/^./, (c) => c.toUpperCase()) : item.why, sourceNote(item)]],
    })));
  }
  if (first.field && 'ours' in first) {
    return bigTable(['amiibo', 'What', 'Ours', 'Source says', ''], items.map((item) => ({
      text: text(item.name, item.id, fieldLabel(item.field)),
      cells: [amiiboCell(item), fieldLabel(item.field), fieldValue(item.field, item.ours), [fieldValue(item.field, item.theirs), sourceNote(item)],
        h('button', { type: 'button', class: 'ghost small', onclick: () => showTab(`catalogue/${encodeURIComponent(item.id)}`) }, 'Edit')],
    })));
  }
  if (first.field && 'value' in first) {
    return bigTable(['amiibo', 'What', 'Now', 'From'], items.map((item) => ({
      text: text(item.name, item.id, fieldLabel(item.field)),
      cells: [amiiboCell(item), fieldLabel(item.field), fieldValue(item.field, item.value), sourceNote(item)],
    })));
  }
  if (first.from && first.to && !first.field) {
    return bigTable(['amiibo', 'Temporary id', 'Real id'], items.map((item) => ({
      text: text(item.name, item.from, item.to),
      cells: [h('strong', {}, item.name), h('code', {}, item.from), h('code', {}, item.to)],
    })));
  }
  if ('reason' in first) {
    // Lines that need a person first.
    const sorted = [...items].sort((a, b) => Number(/add by hand/.test(b.reason)) - Number(/add by hand/.test(a.reason)));
    return bigTable(['Name', 'Series', 'Released', 'Why'], sorted.map((item) => {
      const [source, ...rest] = item.reason.split(': ');
      const reason = rest.length ? rest.join(': ') : item.reason;
      return {
        text: text(item.name, item.series),
        cells: [item.url ? link(item.name, item.url) : item.name, item.series || '—', item.releaseDate ? appDate(item.releaseDate) : '—',
          [reasonText(reason), rest.length ? h('div', { class: 'small muted' }, `from ${source}`) : null]],
      };
    }));
  }
  return h('ul', { class: 'list small' }, items.slice(0, 400).map((item) =>
    h('li', {}, itemText(item).replace(/ \| https:\S+$/, ''), item.url ? [' ', link('page', item.url)] : null)));
}

/** The Guard's verdict in a sentence, its reasons when it blocked, the rest folded away. */
function guardBlock(report) {
  const text = report.guard?.report;
  if (!text) return null;
  const clean = (value) => value.replace(/\*\*/g, '').replace(/`/g, '').replace(/^#+\s*/gm, '');
  const blocks = text.trim().split(/\n\n+/);
  const blocked = report.guard.outcome === 'failure';
  return h('div', { class: 'stack' },
    h('h3', {}, 'Guard'),
    h('p', { class: blocked ? 'error' : '' }, clean(blocks[0])),
    h('p', { class: 'small muted' }, 'The Guard makes sure a pull request only adds amiibo and fills empty fields. Changed values, removals and very large changes are blocked unless the pull request has a label that allows them.'),
    blocked && blocks[1] ? h('ul', { class: 'small error' }, blocks[1].split('\n').map((line) => h('li', {}, clean(line.replace(/^- /, ''))))) : null,
    blocks.length > 1 ? details('Full Guard report', h('pre', {}, clean(blocks.slice(1).join('\n\n')))) : null);
}

/** Each list in the report with what it means, then errors, the Guard and the run log. */
function reportSections(tool, report, prBranch, { omit = [] } = {}) {
  const wrap = h('div', { class: 'stack' });
  const sections = report.sections || {};
  const order = [...Object.keys(tool.sections), ...Object.keys(sections).filter((key) => !(key in tool.sections))]
    .filter((key) => !omit.includes(key));
  for (const key of order) {
    const items = sections[key] || [];
    if (!items.length) continue;
    const meta = tool.sections[key] || { title: key };
    const help = meta.help ? h('p', { class: 'small muted' }, meta.help) : null;
    const body = key === tool.main && items[0].amiiboSeries !== undefined && items[0].id ? addedList(items, prBranch) : sectionBody(key, items);
    if (meta.fold) wrap.append(details(`${meta.title} (${items.length})`, help, body));
    else wrap.append(h('h3', {}, `${meta.title} (${items.length})`), ...[help, body].filter(Boolean));
  }
  if (!wrap.childNodes.length) wrap.append(h('p', { class: 'muted' }, 'Nothing listed in this run.'));
  if (report.errors?.length) {
    wrap.append(h('h3', {}, `Errors (${report.errors.length})`), h('ul', { class: 'list small' }, report.errors.map((error) => h('li', { class: 'error' }, error))));
  }
  const guard = guardBlock(report);
  if (guard) wrap.append(guard);
  if (report.log?.length) {
    wrap.append(details('Run log (technical)', h('pre', {}, report.log.map((line) => (line.length > 300 ? `${line.slice(0, 300)}…` : line)).join('\n'))));
  }
  return wrap;
}

/** One line of text for any report item (new amiibo, change, disagreement, …). */
function itemText(item) {
  if (typeof item === 'string') return item;
  if ('detail' in item && 'fix' in item) return `${item.name}${item.id ? ` | ${item.id}` : ''} | ${item.detail}`;
  if (item.from !== undefined && item.to !== undefined && item.field) return `${item.name} | ${item.id} | ${item.field}: ${item.from ?? '(empty)'} → ${item.to} | ${item.source}${item.why ? `; ${item.why}` : ''}`;
  if (item.from && item.to) return `${item.name}: ${item.from} → ${item.to}`;
  if (item.ours !== undefined) return `${item.name} | ${item.id} | ${item.field}: ours ${item.ours}, ${item.source} says ${item.theirs}${item.url ? ` | ${item.url}` : ''}`;
  if (item.value !== undefined && item.field) return `${item.name} | ${item.id} | ${item.field} = ${item.value} | ${item.source}`;
  if (item.amiiboSeries && item.id) return `${item.name} | ${item.amiiboSeries} | ${item.id} | ${item.releaseDate || 'no date'} | ${item.image === 'placeholder' ? 'placeholder picture' : 'picture'}${item.sources ? ` | from ${item.sources.join(', ')}` : ''}${item.url ? ` | ${item.url}` : ''}${item.guessed?.length ? ` | check: ${item.guessed.join('; ')}` : ''}`;
  return `${item.name}${item.series ? ` | ${item.series}` : ''}${item.releaseDate ? ` | ${item.releaseDate}` : ''} | ${item.reason || ''}${item.url ? ` | ${item.url}` : ''}`;
}

/** The whole report as plain text: the summary, every item, the guard result and the run log. */
function reportToText(tool, report) {
  const explained = (tool.explain || explainGeneric)(report, tool);
  const lines = [
    `${tool.title} run ${report.runId}`,
    `Started: ${report.startedAt}  Finished: ${report.finishedAt || '?'}`,
    `Kind: ${reportKind(report, tool)}  Guard: ${report.guard?.outcome || '?'}${report.options ? `  Options: ${Object.entries(report.options).map(([key, value]) => `${key}=${value}`).join(', ')}` : ''}`,
    report.runUrl ? `Log: ${report.runUrl}` : '',
    '',
    `RESULT: ${explained.headline}`,
    ...explained.check.map((line) => `CHECK: ${line}`),
    ...(explained.info || []).map((line) => `NOTE: ${line}`),
    '',
    'SOURCES',
    ...Object.entries(report.sources || {}).map(([name, s]) => `  ${name}: ${s.read} read, ${s.failed} failed${s.note ? ` (${s.note})` : ''}`),
  ];
  for (const [key, items] of Object.entries(report.sections || {})) {
    lines.push('', `${(tool.sections[key]?.title || key).toUpperCase()} (${items.length})`);
    for (const item of items) lines.push(`  - ${itemText(item)}`);
  }
  lines.push('', `ERRORS (${(report.errors || []).length})`, ...(report.errors || []).map((e) => `  - ${e}`));
  if (report.guard?.report) lines.push('', 'GUARD', report.guard.report);
  if (report.log?.length) lines.push('', 'RUN LOG', ...report.log);
  return `${lines.join('\n')}\n`;
}

function download(filename, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  const a = h('a', { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Copied. Paste it into the chat.');
  } catch {
    toast('Couldn’t copy here. Use Download .txt instead.', true);
  }
}

async function exportRuns(tool, index) {
  const recent = index.slice(0, 10);
  toast(`Collecting ${recent.length} reports…`);
  try {
    const reports = await Promise.all(recent.map((run) => fileJson(`${tool.id}/reports/${run.runId}.json`, REPORTS_BRANCH).catch(() => null)));
    const text = reports.filter(Boolean).map((report) => reportToText(tool, report)).join(`\n${'='.repeat(72)}\n\n`);
    download(`${tool.id}-runs-${new Date().toISOString().slice(0, 10)}.txt`, text, 'text/plain');
  } catch (error) {
    toast(`Couldn’t export: ${error.message}`, true);
  }
}
