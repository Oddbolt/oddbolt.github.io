// Remote Admin's pure helpers (amiibo-companion/admin/lib.js): store links, values, modes,
// report summaries, news and banner rules. lib.js is a classic browser script, so it runs
// here in a fresh context and hands back what the tests need.
// Run: node --test _tests/   (Jekyll doesn't publish folders starting with "_")
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const code = readFileSync(new URL('../amiibo-companion/admin/lib.js', import.meta.url), 'utf8');
const names = [
  'parseStoreUrl', 'isStoreUrl', 'checkAffiliateUrl', 'RETAILER_HOSTS', 'affiliateProblem',
  'valueKey', 'valueCounts', 'otherSpellings', 'LOCKED_TYPE',
  'modeName', 'modeHolds', 'prMode', 'DATA_MODES', 'LINK_MODES',
  'EBROWSE_SOURCES', 'sourcesName', 'narrowSources', 'sourcesLost', 'titleSources', 'runKindLabel',
  'toolBrief', 'linkBrief', 'explainTool', 'explainLinks', 'doctorBrief', 'explainDoctor', 'DOCTOR_SECTIONS',
  'plural', 'joinAnd', 'someNames', 'contrastRatio', 'bannerTextColor',
];
const context = vm.createContext({ URL, URLSearchParams });
vm.runInContext(`${code}\n;globalThis.__lib = { ${names.join(', ')} };`, context);
const lib = context.__lib;
// Arrays and objects from the other context: compare as plain data.
const plain = (value) => JSON.parse(JSON.stringify(value));
const retailer = (id, domain) => ({ id, name: id, domain });

test('store product pages: clean link and product id, tracking removed, short links refused', () => {
  const amazon = lib.parseStoreUrl('https://www.amazon.com/Nintendo-amiibo-Meta-Knight/dp/B0F1234567/ref=sr_1_1?tag=x-20&th=1', retailer('amazon', 'amazon.com'));
  assert.equal(amazon.directUrl, 'https://www.amazon.com/dp/B0F1234567');
  assert.equal(amazon.productId, 'B0F1234567');
  const walmart = lib.parseStoreUrl('https://www.walmart.com/ip/amiibo-Poplin-Prince-Florian/19330762999?wmlspartner=x', retailer('walmart', 'walmart.com'));
  assert.equal(walmart.productId, '19330762999');
  assert.ok(lib.parseStoreUrl('https://amzn.to/3abc', retailer('amazon', 'amazon.com')).error);
  assert.ok(lib.parseStoreUrl('https://example.com/dp/B0F1234567', retailer('amazon', 'amazon.com')).error);
  assert.equal(lib.isStoreUrl('https://evil.com@www.amazon.com/dp/B0', retailer('amazon', 'amazon.com')), false);
  assert.equal(lib.isStoreUrl('https://goto.walmart.com/c/1', retailer('walmart', 'walmart.com')), true);
});

test('affiliate settings: Amazon tags, Impact templates, allowed hosts only', () => {
  assert.equal(lib.affiliateProblem('amazon', { enabled: true, tag: 'oddbolt-20' }), '');
  assert.match(lib.affiliateProblem('amazon', { enabled: true, tag: 'oddbolt' }), /Associates tag/);
  assert.match(lib.affiliateProblem('amazon', { enabled: true, tag: '' }), /tag first/);
  assert.equal(lib.affiliateProblem('walmart', { enabled: true, template: 'https://goto.walmart.com/c/1/2/3?u={url}' }), '');
  assert.match(lib.affiliateProblem('walmart', { enabled: false, template: 'https://goto.walmart.com/c/1' }), /\{url\}/);
  assert.match(lib.affiliateProblem('bestbuy', { enabled: true, template: 'https://bestbuy.7tiv.net/c/1?u={url}' }), /allowed host/);
});

test('values: spelled differently = same key; counts most used first', () => {
  assert.equal(lib.valueKey('Legend Of Zelda'), lib.valueKey('The Legend of Zelda'));
  assert.notEqual(lib.valueKey('Super Mario'), lib.valueKey('Super Mario Bros.'));
  const catalogue = { amiibo: [{ amiiboSeries: 'Legend Of Zelda', gameSeries: 'The Legend of Zelda' }, { amiiboSeries: 'Legend Of Zelda', gameSeries: 'The Legend of Zelda' }, { amiiboSeries: 'The Legend of Zelda', gameSeries: 'The Legend of Zelda' }] };
  assert.deepEqual(plain(lib.valueCounts(catalogue, 'amiiboSeries').map((item) => [item.value, item.count])), [['Legend Of Zelda', 2], ['The Legend of Zelda', 1]]);
  assert.deepEqual(plain(lib.otherSpellings(catalogue, 'amiiboSeries', 'Legend Of Zelda').map((item) => [item.field, item.value])), [['amiiboSeries', 'The Legend of Zelda'], ['gameSeries', 'The Legend of Zelda']]);
  assert.equal(lib.LOCKED_TYPE, 'Figure');
});

test('modes: names, what a pull request holds, the mode in a title', () => {
  const tool = { modes: lib.DATA_MODES };
  assert.equal(lib.modeName('update'), 'Refresh existing');
  assert.equal(lib.modeName('tag'), 'Tag links');
  assert.deepEqual(plain(lib.modeHolds(tool, 'full')), ['new amiibo', 'refreshed details']);
  assert.deepEqual(plain(lib.modeHolds({ modes: lib.LINK_MODES }, 'weekly')), ['status changes', 'found links', 'affiliate links']);
  assert.equal(lib.prMode({ title: 'eBrowse: Full sweep' }), 'full');
  assert.equal(lib.prMode({ title: 'Link Tool: Check links' }), 'check');
  assert.equal(lib.prMode({ title: 'Add Mario' }), null);
  assert.equal(lib.prMode({ title: 'eBrowse: Find new (AmiiboAPI only)' }), 'new');
});

test('eBrowse sources: names, titles, what a narrower run drops', () => {
  const ebrowse = { modes: lib.DATA_MODES, sources: lib.EBROWSE_SOURCES };
  const acscan = { modes: lib.DATA_MODES };
  assert.equal(lib.sourcesName(ebrowse, 'amiibo-life'), 'amiibo life only');
  assert.equal(lib.sourcesName(ebrowse, null), 'All sources');
  assert.equal(lib.sourcesName(acscan, 'amiiboapi'), '');
  assert.equal(lib.narrowSources(ebrowse, 'amiiboapi'), true);
  assert.equal(lib.narrowSources(ebrowse, 'all'), false);
  assert.equal(lib.narrowSources(acscan, 'amiiboapi'), false);
  assert.equal(lib.titleSources(ebrowse, 'eBrowse: Refresh existing (amiibo life only)'), 'amiibo-life');
  assert.equal(lib.titleSources(ebrowse, 'eBrowse: Full sweep'), 'all');
  assert.equal(lib.titleSources(ebrowse, 'eBrowse Find new dry run (AmiiboAPI only)'), 'amiiboapi');
  assert.deepEqual(plain(lib.sourcesLost(ebrowse, 'all', 'amiiboapi')), ['amiibo life']);
  assert.deepEqual(plain(lib.sourcesLost(ebrowse, 'amiiboapi', 'all')), []);
  assert.deepEqual(plain(lib.sourcesLost(ebrowse, 'amiiboapi', 'amiibo-life')), ['AmiiboAPI']);
  assert.deepEqual(plain(lib.sourcesLost(ebrowse, null, null)), []);
  assert.equal(lib.runKindLabel(ebrowse, 'new', 'amiiboapi', 'dry run'), 'Find new dry run (AmiiboAPI only)');
  assert.equal(lib.runKindLabel(ebrowse, 'full', 'all', 'pull request run'), 'Full sweep pull request run');
  assert.equal(lib.runKindLabel(ebrowse, 'update', 'amiibo-life', ''), 'Refresh existing (amiibo life only)');
  assert.equal(lib.runKindLabel(acscan, 'new', 'amiiboapi', 'run'), 'Find new run');
});

test('run summaries in words', () => {
  assert.equal(lib.toolBrief({ added: 2, promoted: 0, changes: 3 }), '2 new amiibo, 3 changes');
  assert.equal(lib.toolBrief({ added: 0, changes: 0 }), 'Nothing new or to change');
  assert.equal(lib.linkBrief({ statusChanges: 1, tagged: 4 }), '1 status change, 4 affiliate links');
  const refresh = lib.explainTool({ sections: { changes: [{ id: 'a', field: 'release.eu', why: 'was empty' }, { id: 'b', field: 'image', why: 'had no picture' }] } });
  assert.equal(refresh.found, true);
  assert.match(refresh.headline, /2 changes to 2 amiibo/);
  const links = lib.explainLinks({ sections: { statusChanges: [{ to: 'broken' }, { to: 'suspect' }], setup: [{ name: 'Amazon' }] }, sources: {} });
  assert.match(links.headline, /2 link statuses changed \(1 broken, 1 suspect\)/);
  assert.match(links.check.join(' '), /now broken/);
  assert.equal(lib.joinAnd(['a', 'b', 'c']), 'a, b and c');
  assert.equal(lib.someNames(['a', 'b', 'c', 'd'], 2), 'a, b and 2 more');
});

test('Data Doctor: to fix vs to check, in words', () => {
  assert.equal(lib.doctorBrief({}), 'All clear');
  assert.equal(lib.doctorBrief({ duplicates: 1, spellings: 2, guessed: 39, tempIds: 20 }), '3 to fix, 59 to check');
  assert.equal(lib.doctorBrief({ duplicates: 0, guessed: 1 }), 'Nothing to fix, 1 to check');
  const finding = (name) => ({ name, id: null, detail: 'x', fix: null });
  const report = { sections: { duplicates: [finding('Rudy')], spellings: [], guessed: [finding('Diana'), finding('Rudy')], tempIds: [finding('Diana')] } };
  const explained = plain(lib.explainDoctor(report));
  assert.equal(explained.headline, '1 problem to fix, 3 things worth a look.');
  assert.deepEqual(explained.check, ['Same amiibo twice: Rudy']);
  assert.deepEqual(explained.info, ['Guessed values nobody checked: 2', 'Temporary ids: 1']);
  assert.equal(lib.explainDoctor({ sections: {} }).found, false);
  assert.match(lib.explainDoctor({ sections: { tempIds: [finding('Diana')] } }).headline, /^Nothing to fix\. 1 thing worth a look\.$/);
  // Every list has a level, and the fix lists come first (the report shows them in this order).
  const levels = Object.values(lib.DOCTOR_SECTIONS).map((meta) => meta.level);
  assert.ok(levels.every((level) => level === 'fix' || level === 'check'));
  assert.equal(levels.lastIndexOf('fix') < levels.indexOf('check'), true);
});

test('banner text colour follows contrast (white, or the app’s near-black)', () => {
  assert.equal(lib.bannerTextColor('#000000'), '#FFFFFF');
  assert.equal(lib.bannerTextColor('#F5A800'), '#0E1014');
  assert.ok(lib.contrastRatio('#FFFFFF', '#000000') > 20);
});
