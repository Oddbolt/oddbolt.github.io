// Made-up data for the Remote Admin browser test (_tests/ui.test.mjs): a few amiibo, links,
// meta files, one report per tool and an open tool pull request. Small on purpose; nothing
// here is real data.

const release = (na, more = {}) => ({ na, eu: null, jp: null, au: null, ...more });
const entry = (id, name, more = {}) => ({
  id,
  head: id.startsWith('ob-') ? '' : id.slice(0, 8),
  tail: id.startsWith('ob-') ? '' : id.slice(8),
  name,
  character: name,
  gameSeries: 'Super Mario',
  amiiboSeries: 'Super Mario Bros.',
  type: 'Figure',
  image: id.startsWith('ob-') ? 'images/placeholder.webp' : `images/amiibo/${id.slice(0, 8)}-${id.slice(8)}.webp`,
  imageFallback: null,
  release: release('2015-03-20'),
  source: 'amiiboapi',
  ...more,
});

export const catalogue = {
  schemaVersion: 1,
  generatedAt: '2026-12-01T10:00:00Z',
  count: 5,
  credits: [{ name: 'Example source', role: 'Catalogue data', license: 'MIT', url: 'https://example.com' }],
  amiibo: [
    entry('0000000000340102', 'Mario'),
    entry('0100000000040002', 'Link', { gameSeries: 'The Legend of Zelda', amiiboSeries: 'Legend Of Zelda', release: release('2014-11-21') }),
    entry('0100000000050002', 'Zelda', { gameSeries: 'The Legend of Zelda', amiiboSeries: 'The Legend of Zelda', release: release('2014-12-14') }),
    entry('0181000100440502', 'Isabelle', { gameSeries: 'Animal Crossing', amiiboSeries: 'Animal Crossing', type: 'Card', release: release('2015-07-30') }),
    entry('ob-2026-0001', 'Star Kirby', { gameSeries: 'Kirby', amiiboSeries: 'Kirby Air Riders', release: release('2026-03-05'), source: 'snm' }),
  ],
};

/** The pull request's version: one new amiibo and one filled date. */
export const prCatalogue = structuredClone(catalogue);
prCatalogue.amiibo.push(entry('ob-2026-0002', 'Bandana Waddle Dee', { gameSeries: 'Kirby', amiiboSeries: 'Kirby Air Riders', release: release('2026-07-02'), source: 'snm' }));
prCatalogue.amiibo[4].release.eu = '2026-03-06';
prCatalogue.count = prCatalogue.amiibo.length;

const mark = (source, more = {}) => ({ source, url: null, retrievedAt: '2026-11-26T08:00:00.000Z', run: '1', ...more });
export const provenance = {
  'ob-2026-0001': { name: mark('amiibo-life'), character: mark('ebrowse', { guessed: true }), amiiboSeries: mark('manual') },
};

export const links = {
  schemaVersion: 1,
  generatedAt: '2026-12-01T10:00:00Z',
  retailers: [
    { id: 'bestbuy', name: 'Best Buy', domain: 'bestbuy.com', region: 'US', currency: 'USD' },
    { id: 'walmart', name: 'Walmart', domain: 'walmart.com', region: 'US', currency: 'USD' },
    { id: 'amazon', name: 'Amazon', domain: 'amazon.com', region: 'US', currency: 'USD' },
  ],
  links: [
    { amiiboId: 'ob-2026-0001', retailerId: 'amazon', productId: 'B0F1234567', directUrl: 'https://www.amazon.com/dp/B0F1234567', affiliateUrl: null, directStatus: 'ok', affiliateStatus: 'unverified', verifiedAt: '2026-11-30T09:00:00Z', method: 'manual' },
    { amiiboId: 'ob-2026-0001', retailerId: 'walmart', productId: '123456789', directUrl: 'https://www.walmart.com/ip/123456789', affiliateUrl: null, directStatus: 'suspect', affiliateStatus: 'unverified', verifiedAt: '2026-11-30T09:00:00Z', method: 'manual' },
  ],
};

export const meta = {
  'meta/skipped.json': { about: 'x', ebrowse: [{ name: 'Old Pack', amiiboSeries: 'Kirby', what: 'new amiibo', at: '2026-11-28T00:00:00Z', by: 'owner' }] },
  'meta/edits.json': { about: 'x', ebrowse: [] },
  'meta/renames.json': { about: 'x', rules: [{ field: 'amiiboSeries', from: 'Kirby Air Ride', to: 'Kirby Air Riders', at: '2026-11-29T00:00:00Z', by: 'owner' }] },
  'meta/affiliates.json': { about: 'x', stores: { amazon: { enabled: false, tag: '' }, walmart: { enabled: false, template: '' }, bestbuy: { enabled: false, template: '' } } },
  'meta/announcements.json': { about: 'x', items: [{ id: 'a1', title: 'Welcome', body: 'Hello collectors.', url: null, publishedAt: '2026-11-28T08:00:00Z', expiresAt: null, pinned: true }] },
};

export const news = {
  schemaVersion: 1,
  generatedAt: '2026-12-01T10:00:00Z',
  items: [{ id: 'n1', kind: 'article', title: 'New amiibo announced', source: 'Example News', url: 'https://example.com/news', publishedAt: '2026-12-01T09:00:00Z' }],
};

export const banner = { banner: null };

const sources = { Example: { pages: 10, read: 10, failed: 0, note: '' } };
const report = (tool, runId, sections, more = {}) => ({
  tool,
  runId,
  startedAt: '2026-12-02T10:00:00.000Z',
  finishedAt: '2026-12-02T10:03:00.000Z',
  sources,
  sections,
  errors: [],
  log: ['started', 'done'],
  dryRun: true,
  runUrl: 'https://github.com/example/run',
  guard: { outcome: 'success', report: '**Guard passed.**\n\n- nothing changed' },
  ...more,
});

export const reports = {
  ebrowse: report('ebrowse', '900001', {
    added: [{ name: 'Bandana Waddle Dee', amiiboSeries: 'Kirby Air Riders', id: 'ob-2026-0002', releaseDate: '2026-07-02', image: 'placeholder', sources: ['amiibo life'], url: 'https://example.com/a', guessed: ['character "Bandana Waddle Dee" taken from the name'] }],
    promoted: [],
    changes: [{ name: 'Star Kirby', id: 'ob-2026-0001', field: 'release.eu', from: null, to: '2026-03-06', source: 'amiibo life', url: 'https://example.com/b', why: 'empty' }],
    disagreements: [{ name: 'Mario', id: '0000000000340102', field: 'release.na', ours: '2015-03-20', theirs: '2015-03-19', source: 'amiibo life', url: 'https://example.com/c' }],
    unmatched: [{ name: 'Some Pack', series: 'Kirby', releaseDate: null, reason: 'amiibo life: add by hand (no series)', url: 'https://example.com/d' }],
    skipped: [],
  }, { dryRun: false, options: { mode: 'full', sources: 'all' } }),
  linktool: report('linktool', '900002', {
    statusChanges: [{ amiiboId: 'ob-2026-0001', name: 'Star Kirby', retailer: 'Walmart', which: 'direct', url: 'https://www.walmart.com/ip/123456789', from: 'ok', to: 'suspect' }],
    found: [],
    replaced: [],
    tagged: [],
    setup: [{ name: 'Amazon', reason: 'Needs an approved Associates account first.' }],
  }, { options: { mode: 'check' }, sources: { 'Store pages': { pages: 2, read: 2, failed: 0, note: '1 ok, 0 broken, 1 blocked or unclear' } } }),
  doctor: report('doctor', '900003', {
    duplicates: [],
    spellings: [{ name: 'amiibo series: “Legend Of Zelda” (1), “The Legend of Zelda” (1)', id: null, detail: 'One amiibo series spelled 2 ways. Merge them in Catalogue > Values.', fix: 'catalogue/values/amiiboSeries/The%20Legend%20of%20Zelda' }],
    guessed: [{ name: 'Star Kirby', id: 'ob-2026-0001', detail: 'character “Star Kirby” was guessed by eBrowse (2026-11-26).', fix: 'catalogue/ob-2026-0001' }],
    tempIds: [{ name: 'Star Kirby', id: 'ob-2026-0001', detail: 'Temporary id, out for 272 days (since 2026-03-05).', fix: 'catalogue/ob-2026-0001' }],
    linkIssues: [],
  }, { guard: { outcome: 'skipped', report: '' } }),
};

export const indexFor = (r) => [{ runId: r.runId, startedAt: r.startedAt, dryRun: r.dryRun, mode: r.options?.mode ?? null, sources: r.options?.sources ?? null, counts: Object.fromEntries(Object.entries(r.sections).map(([k, v]) => [k, v.length])), errors: 0, guard: r.guard.outcome }];

const run = (id, name, file, title) => ({ id: Number(id), name, display_title: title, status: 'completed', conclusion: 'success', created_at: '2026-12-02T10:00:00Z', run_started_at: '2026-12-02T10:00:00Z', html_url: 'https://github.com/example/run', path: `.github/workflows/${file}` });
export const runs = [
  run('900003', 'Data Doctor', 'data-doctor.yml', 'Data Doctor'),
  run('900002', 'Link Tool', 'link-tool.yml', 'Link Tool Check links dry run'),
  run('900001', 'eBrowse', 'ebrowse.yml', 'eBrowse Full sweep pull request run'),
  // A run that read one source and saved no report yet: its title says which source.
  run('899999', 'eBrowse', 'ebrowse.yml', 'eBrowse Find new dry run (amiibo life only)'),
];

export const pr = {
  number: 12,
  title: 'eBrowse: Full sweep',
  state: 'open',
  body: 'eBrowse Full sweep run 900001',
  head: { ref: 'ebrowse/update', sha: 'headsha', repo: { full_name: 'Oddbolt/amiibo-data' } },
  base: { ref: 'main', sha: 'basesha' },
  labels: [{ name: 'ebrowse' }, { name: 'allow-changes' }],
  updated_at: '2026-12-02T10:05:00Z',
  created_at: '2026-12-02T10:04:00Z',
  html_url: 'https://github.com/example/pull/12',
  mergeable: true,
  mergeable_state: 'clean',
};
export const prFiles = [
  { filename: 'data/catalogue.json', status: 'modified', additions: 12, deletions: 1 },
  { filename: 'meta/provenance.json', status: 'modified', additions: 8, deletions: 0 },
];

export const commits = [
  { sha: 'c0ffee1234567890', commit: { message: 'Merge pull request #11', author: { name: 'owner', date: '2026-12-01T09:00:00Z' } }, html_url: 'https://github.com/example/commit/1', parents: [{ sha: 'beef000000000000' }] },
];
