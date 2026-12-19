// Remote Admin: the pure parts (no page, no GitHub): modes, report summaries, store link
// and value rules, news and banner helpers. Loaded first; tested in Node by
// _tests/admin-lib.test.mjs (keep it free of DOM and network code).
//
// Classic scripts sharing one global scope, loaded in order by index.html: lib, core,
// tools, review, catalogue, links, news, main. Top-level code may only use what an
// earlier file (or this one, above it) defines.
'use strict';

/**
 * The tools this dashboard runs. `reports: true` tools save a report per run under
 * <id>/ on the tool-reports branch; `branch` is the pull request branch they open.
 * `sections`: the lists in their report, in display order, each with a title, a plain
 * explanation (`help`), `fold: true` for lists that are only for information, and `key`
 * (for the `main` list) to compare a run with the one before it. `brief(counts)` is the
 * one-line result for run lists; `explain(report)` gives the headline and what to check.
 */
/**
 * How a tool can run (its workflow's `mode` input). `holds`: what that mode's pull request
 * holds; a run in another mode rebuilds it, so the dashboard says what would be lost.
 */
const DATA_MODES = [
  { value: 'new', label: 'Find new', help: 'Amiibo we don’t have yet (and real ids for temporary ones).', holds: ['new amiibo'] },
  { value: 'update', label: 'Refresh existing', help: 'Better details for amiibo we have: empty fields, pictures, guesses, release dates.', holds: ['refreshed details'] },
  { value: 'full', label: 'Full sweep', help: 'Both, in one pull request.', holds: ['new amiibo', 'refreshed details'] },
];
const LINK_MODES = [
  { value: 'check', label: 'Check links', help: 'Loads every store page once; affiliate links are checked without opening them.', holds: ['status changes'] },
  { value: 'find', label: 'Find links', help: 'Looks every amiibo up through each store’s official API.', holds: ['found links'] },
  { value: 'tag', label: 'Tag links', help: 'Fills empty affiliate links from your settings below.', holds: ['affiliate links'] },
  { value: 'full', label: 'Full sweep', help: 'All three, in one pull request.', holds: ['status changes', 'found links', 'affiliate links'] },
];
/** Modes only a schedule uses (not offered in the dashboard). */
const SCHEDULED_MODES = [{ value: 'weekly', label: 'Weekly run', holds: ['status changes', 'found links', 'affiliate links'] }];
const ALL_MODES = [...DATA_MODES, ...LINK_MODES, ...SCHEDULED_MODES];
const modeName = (value) => ALL_MODES.find((mode) => mode.value === value)?.label || value;
const modeHolds = (tool, value) => [...(tool.modes || []), ...SCHEDULED_MODES].find((mode) => mode.value === value)?.holds || [];

/**
 * Which sources a data tool can read (its workflow's `sources` input; eBrowse only). `holds`:
 * what a run reads. A pull request run rebuilds the tool's pull request, so a narrower run
 * would drop what the other source found; the dashboard says so. Pull request and run titles
 * end with the label in brackets unless the run read every source.
 */
const EBROWSE_SOURCES = [
  { value: 'all', label: 'All sources', help: 'AmiiboAPI and amiibo life.', holds: ['AmiiboAPI', 'amiibo life'] },
  { value: 'amiiboapi', label: 'AmiiboAPI only', help: 'Real ids, dates and pictures from AmiiboAPI. Release dates aren’t corrected (that needs both sources to agree).', holds: ['AmiiboAPI'] },
  { value: 'amiibo-life', label: 'amiibo life only', help: 'Newer figures and pictures from amiibo life. New amiibo get temporary ids (only AmiiboAPI has real ones) and release dates aren’t corrected.', holds: ['amiibo life'] },
];
const findSources = (tool, value) => tool?.sources?.find((source) => source.value === (value || 'all')) || null;
/** "AmiiboAPI only"; '' for a tool without the choice. */
const sourcesName = (tool, value) => findSources(tool, value)?.label || '';
/** True when a run read fewer than every source (worth showing next to its mode). */
const narrowSources = (tool, value) => Boolean(tool?.sources && value && value !== 'all');
/** The sources a run with `was` read that a run with `now` wouldn't: [] when nothing is lost. */
function sourcesLost(tool, was, now) {
  const holds = (value) => findSources(tool, value)?.holds || [];
  return holds(was).filter((name) => !holds(now).includes(name));
}
/** "Find new dry run (AmiiboAPI only)": a run's mode, kind and, when it read only one, its sources. */
function runKindLabel(tool, mode, sources, kind) {
  const words = [mode ? modeName(mode) : '', kind || ''].filter(Boolean).join(' ');
  return narrowSources(tool, sources) ? `${words} (${sourcesName(tool, sources)})` : words;
}
/** The sources a pull request or run title names ("eBrowse: Find new (AmiiboAPI only)"); 'all' when it names none. */
function titleSources(tool, title) {
  return tool?.sources?.find((source) => source.value !== 'all' && (title || '').includes(`(${source.label})`))?.value || 'all';
}

/** "2 status changes, 3 new links": the one-line result of a Link Tool run. */
function linkBrief(counts) {
  const parts = [
    counts.statusChanges ? plural(counts.statusChanges, 'status change') : '',
    counts.found ? plural(counts.found, 'new link') : '',
    counts.replaced ? plural(counts.replaced, 'link replaced', 'links replaced') : '',
    counts.tagged ? plural(counts.tagged, 'affiliate link') : '',
  ].filter(Boolean);
  return parts.length ? parts.join(', ') : 'Nothing to change';
}

/** A Link Tool run in plain words. */
function explainLinks(report) {
  const sections = report.sections || {};
  const changes = sections.statusChanges || [];
  const count = (to) => changes.filter((item) => item.to === to).length;
  const found = [];
  if (changes.length) {
    const parts = [['broken', 'broken'], ['suspect', 'suspect'], ['ok', 'working again']].filter(([to]) => count(to)).map(([to, word]) => `${count(to)} ${word}`);
    found.push(`${plural(changes.length, 'link status', 'link statuses')} changed (${parts.join(', ')})`);
  }
  if (sections.found?.length) found.push(plural(sections.found.length, 'new link'));
  if (sections.replaced?.length) found.push(`${plural(sections.replaced.length, 'broken link')} replaced`);
  if (sections.tagged?.length) found.push(plural(sections.tagged.length, 'affiliate link') + ' added');
  const check = [];
  if (count('broken')) check.push(`${plural(count('broken'), 'link is', 'links are')} now broken: after merging, the app hides ${count('broken') === 1 ? 'it' : 'them'}. Open the page; fix or remove the link in Links.`);
  if (sections.found?.length || sections.replaced?.length) check.push('Open each new or replaced link and check it’s the official Nintendo product, not a reseller.');
  const info = [];
  const pages = report.sources?.['Store pages'];
  if (pages) info.push(`Store pages: ${pages.note}. Stores block GitHub’s servers a lot; a blocked check changes nothing.`);
  if (sections.setup?.length) info.push(`Find links can’t search ${joinAnd(sections.setup.map((item) => item.name))} yet (see “Stores that can’t be searched yet”).`);
  if ('tagged' in sections && !sections.tagged.length && !sections.tagDifferent?.length) info.push('Tag links: no affiliate program switched on yet (Affiliate settings on this page).');
  if (sections.tagDifferent?.length) info.push(`${plural(sections.tagDifferent.length, 'affiliate link')} you set differently kept.`);
  return { found: found.length > 0, headline: found.length ? `${joinAnd(found).replace(/^./, (c) => c.toUpperCase())}.` : 'Nothing to change.', check, info };
}

/**
 * The Data Doctor's lists, in report order. `level`: fix = something wrong in the data;
 * check = worth a look, often fine. Check lists are folded on the report page.
 */
const DOCTOR_SECTIONS = {
  duplicates: { level: 'fix', title: 'Same amiibo twice', help: 'A temporary id released together with an amiibo of the same name, series and type: probably one amiibo added twice (a tool missed the match). Remove the extra one; keep the one with the real id.' },
  spellings: { level: 'fix', title: 'One value, several spellings', help: 'The same series, character or type written two ways, so the app lists it twice. Fix opens the rarer spelling in Values: merge it into the other.' },
  renamesLeft: { level: 'fix', title: 'Renames not applied yet', help: 'You renamed a value, but some amiibo still have the old spelling. Usually the rename’s pull request isn’t merged yet (see Review).' },
  impossibleDates: { level: 'fix', title: 'Impossible dates', help: 'Before the first amiibo (November 2014) or more than two years away: almost always a typo.' },
  text: { level: 'fix', title: 'Stray spaces and characters', help: 'Spaces at the ends, double or invisible spaces, long dashes: they make one value look like two.' },
  missingPictures: { level: 'fix', title: 'Missing or unreadable pictures', help: 'The amiibo points at a picture file that isn’t there or isn’t a working WebP. The app falls back to the backup URL, if any.' },
  linkIssues: { level: 'fix', title: 'Store link problems', help: 'Links for amiibo that aren’t in the catalogue, links still filed under an old temporary id, and broken links the app hides.' },
  guessed: { level: 'check', fold: true, title: 'Guessed values nobody checked', help: 'A tool guessed these (no source said). Most are right. Open each one: edit it, or press “Guessed values look right” so the tools treat them as yours.' },
  sameName: { level: 'check', fold: true, title: 'Different amiibo, same name', help: 'Two real amiibo (different chips) with the same name, series and type, released together, like the two M. Bison cards in Street Fighter 6 Series 2. Collectors can’t tell them apart in the app; a name that says which one helps.' },
  crossSpellings: { level: 'check', fold: true, title: 'Series spelled differently in the two series fields', help: 'The amiibo series and the game series use different spellings for the same thing. Fine if it’s on purpose (AmiiboAPI does this a lot).' },
  tempIds: { level: 'check', fold: true, title: 'Temporary ids', help: 'Released amiibo with a temporary id, longest waiting first. eBrowse swaps in the real id once AmiiboAPI has it; you can also set it from the figure’s NFC chip.' },
  placeholders: { level: 'check', fold: true, title: 'No picture yet', help: 'They show our icon. A Refresh existing run (eBrowse or AC Scan) fills pictures; or add an image URL in Catalogue.' },
  pictureQuality: { level: 'check', fold: true, title: 'Pictures worth a look', help: 'Figures whose picture has no transparency (probably still on a white background) or is very small.' },
  noDates: { level: 'check', fold: true, title: 'No release date', help: 'No date in any region. Announced amiibo usually get one within weeks.' },
  orphanPictures: { level: 'check', fold: true, title: 'Picture files nothing uses', help: 'Published with the others but no amiibo points at them. Delete them from images/amiibo in the data repository.' },
};

/** How many Data Doctor findings are to fix and how many to check. */
function doctorCounts(counts) {
  let fix = 0;
  let check = 0;
  for (const [key, count] of Object.entries(counts || {})) {
    if (DOCTOR_SECTIONS[key]?.level === 'fix') fix += count;
    else if (DOCTOR_SECTIONS[key]?.level === 'check') check += count;
  }
  return { fix, check };
}

/** "2 to fix, 70 to check": the one-line result of a Data Doctor run. */
function doctorBrief(counts) {
  const { fix, check } = doctorCounts(counts);
  if (!fix && !check) return 'All clear';
  return `${fix ? `${fix} to fix` : 'Nothing to fix'}, ${check} to check`;
}

/** A Data Doctor run in plain words: what's wrong (to check before anything else), then the rest. */
function explainDoctor(report) {
  const sections = report.sections || {};
  const counts = Object.fromEntries(Object.entries(sections).map(([key, list]) => [key, list.length]));
  const { fix, check } = doctorCounts(counts);
  const lines = (level) => Object.entries(DOCTOR_SECTIONS)
    .filter(([key, meta]) => meta.level === level && sections[key]?.length)
    .map(([key, meta]) => `${meta.title}: ${someNames(sections[key].map((item) => item.name), 3)}`);
  const headline = !fix && !check
    ? 'All clear: nothing wrong in the data.'
    : fix
      ? `${plural(fix, 'problem')} to fix${check ? `, ${check} ${check === 1 ? 'thing' : 'things'} worth a look` : ''}.`
      : `Nothing to fix. ${check} ${check === 1 ? 'thing' : 'things'} worth a look.`;
  const info = Object.entries(DOCTOR_SECTIONS)
    .filter(([key, meta]) => meta.level === 'check' && sections[key]?.length)
    .map(([key, meta]) => `${meta.title}: ${sections[key].length}`);
  return { found: fix + check > 0, headline, check: lines('fix'), info };
}

/** "3 new amiibo, 12 changes": the one-line result of a data tool run. */
function toolBrief(counts) {
  const parts = [
    counts.added ? `${counts.added} new amiibo` : '',
    counts.promoted ? plural(counts.promoted, 'real id') : '',
    counts.changes ? plural(counts.changes, 'change') : '',
  ].filter(Boolean);
  if (parts.length) return parts.join(', ');
  if ('added' in counts && 'changes' in counts) return 'Nothing new or to change';
  return 'changes' in counts ? 'Nothing to change' : 'No new amiibo';
}

const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;

/** "a, b and c". */
function joinAnd(parts) {
  return parts.length <= 1 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/** Up to `max` names, then "and N more". */
function someNames(names, max = 5) {
  const unique = [...new Set(names)];
  return unique.length <= max ? joinAnd(unique) : `${unique.slice(0, max).join(', ')} and ${unique.length - max} more`;
}

/** The mode a tool's pull request was made in, from its title ("eBrowse: Full sweep"). */
function prMode(pr) {
  // A run that read one source adds it in brackets: "eBrowse: Find new (AmiiboAPI only)".
  const title = (pr?.title || '').replace(/ \([^()]*\)$/, '');
  return ALL_MODES.find((mode) => title.endsWith(mode.label))?.value || null;
}

// What each kind of guess in a Find new report is about, most important first.
const GUESS_KINDS = [
  [/is new to the catalogue/, 'new amiibo series'],
  [/^amiibo series taken from/, 'amiibo series'],
  [/^game series/, 'game series'],
  [/^type assumed/, 'type'],
  [/^character/, 'character'],
];

/** A new amiibo's guesses worth a look: a character taken from the name hardly ever is. */
function importantGuesses(item) {
  return (item.guessed || []).filter((text) => !/^character /.test(text));
}

/** Notes about the whole amiibo rather than one field ("released before our newest amiibo…"). */
function wholeNotes(guessed) {
  return (guessed || []).filter((text) => /before our newest amiibo|placeholder icon/.test(text));
}

/** Find new: new amiibo, real ids, and what a person should look at. */
function explainNew(report) {
  const sections = report.sections || {};
  const added = sections.added || [];
  const promoted = sections.promoted || [];
  const found = [];
  if (added.length) found.push(`${added.length} new amiibo`);
  if (promoted.length) found.push(`the real id of ${plural(promoted.length, 'amiibo', 'amiibo')} we added with a temporary one`);

  const check = [];
  const info = [];
  const counts = new Map();
  let guessed = 0;
  let characters = 0;
  const missed = added.filter((item) => (item.guessed || []).some((text) => /before our newest amiibo/.test(text)));
  if (missed.length) check.push(`${someNames(missed.map((item) => item.name))} came out before our newest amiibo but ${missed.length === 1 ? 'isn’t' : 'aren’t'} in the catalogue (AmiiboAPI missed ${missed.length === 1 ? 'it' : 'them'}). Check ${missed.length === 1 ? 'it’s' : 'they’re'} really missing.`);
  for (const item of added) {
    const important = importantGuesses(item).filter((text) => !/before our newest amiibo/.test(text));
    if (important.length) guessed++;
    if (important.length < (item.guessed?.length || 0)) characters++;
    for (const text of important) {
      const kind = GUESS_KINDS.find(([pattern]) => pattern.test(text))?.[1] || 'other';
      counts.set(kind, (counts.get(kind) || 0) + 1);
    }
  }
  if (guessed) {
    const order = [...GUESS_KINDS.map(([, kind]) => kind), 'other'];
    const kinds = [...counts].sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0])).map(([kind, n]) => `${kind} ${n}`);
    check.push(`${guessed === added.length ? 'All of them have' : `${guessed} of them have`} guessed details (${kinds.join(', ')}). They’re marked in orange in the list; untick any you don’t want, or fix them in Catalogue after merging.`);
  }
  if (characters) info.push(`Characters were taken from the names (${characters === added.length ? 'all' : characters}); fine for most, fix any odd one in Catalogue.`);
  const placeholder = added.filter((item) => item.image === 'placeholder').length;
  if (placeholder) check.push(`${plural(placeholder, 'has', 'have')} no picture yet: the app shows our icon until a Refresh existing run finds one.`);
  const byHand = (sections.unmatched || []).filter((item) => /add by hand/.test(item.reason || '')).length;
  if (byHand) check.push(`${plural(byHand, 'amiibo looks', 'amiibo look')} new, but no source gave a series, so ${byHand === 1 ? 'it wasn’t' : 'they weren’t'} added. Add ${byHand === 1 ? 'it' : 'them'} in Catalogue if real (see “Not added”).`);
  if (sections.ambiguous?.length) check.push(`${plural(sections.ambiguous.length, 'name matches', 'names match')} more than one amiibo we have, so the tool couldn’t tell if ${sections.ambiguous.length === 1 ? 'it’s' : 'they’re'} new (see “Same name as more than one”).`);

  if (sections.pending?.length) info.push(`${plural(sections.pending.length, 'amiibo', 'amiibo')} already in the other tool’s open pull request, so not added twice (see “Already in the other tool’s pull request”).`);
  if (sections.unmatched?.length) info.push(`${plural(sections.unmatched.length, 'listing')} from the sources weren’t added; almost all are amiibo we already have (see “Not added”).`);
  return { found: found.length > 0, headline: found.length ? `Found ${joinAnd(found)}.` : 'No new amiibo found.', check, info };
}

const WHY_TEXT = {
  'was empty': 'fill an empty field',
  'replaces a guess': 'replace a value a tool guessed',
  'had no picture': 'add a missing picture',
  'AmiiboAPI and amiibo life agree': 'correct a release date both sources agree on',
  'your value': 'set to your value',
};

/** Refresh existing: how many fields on how many amiibo, and why. */
function explainRefresh(report) {
  const sections = report.sections || {};
  const changes = sections.changes || [];
  const amiibo = new Set(changes.map((change) => change.id)).size;
  const tally = (list, keyOf) => list.reduce((map, item) => map.set(keyOf(item), (map.get(keyOf(item)) || 0) + 1), new Map());
  const what = [...tally(changes, (change) => (change.field === 'image' ? 'picture' : /^release\./.test(change.field) ? 'release date' : 'detail'))]
    .map(([kind, n]) => plural(n, kind));
  const why = [...tally(changes, (change) => change.why)].map(([reason, n]) => `${n} ${WHY_TEXT[reason] || reason}`);

  const info = [];
  if (why.length === 1 && changes.length > 1) info.push(`All of them ${WHY_TEXT[changes[0].why] || changes[0].why}.`);
  else if (why.length) info.push(`${joinAnd(why)}.`);
  if (sections.disagreements?.length) info.push(`${plural(sections.disagreements.length, 'value')} where a source disagrees with ours: left as they are (see “A source disagrees”).`);
  if (sections.kept?.length) info.push(`${plural(sections.kept.length, 'edit')} you made by hand kept.`);
  if (sections.notMatched?.length) info.push(`${plural(sections.notMatched.length, 'same-name amiibo', 'same-name amiibo')} from another series ignored.`);

  const check = [];
  const corrected = changes.filter((change) => change.why === 'AmiiboAPI and amiibo life agree').length;
  if (corrected) check.push(`${plural(corrected, 'release date')} that we already had ${corrected === 1 ? 'is' : 'are'} corrected because both sources agree. Worth a quick look in Changes.`);
  return {
    found: changes.length > 0,
    headline: changes.length ? `${plural(changes.length, 'change')} to ${plural(amiibo, 'amiibo', 'amiibo')}: ${joinAnd(what)}.` : 'Nothing to change.',
    check,
    info,
  };
}

/**
 * A data tool run: the Find new part, the Refresh part, or both (the report has the lists of
 * the parts it ran; old SNM and Update Database reports have one each).
 */
function explainTool(report) {
  const sections = report.sections || {};
  const parts = [
    'added' in sections || 'promoted' in sections ? explainNew(report) : null,
    'changes' in sections ? explainRefresh(report) : null,
  ].filter(Boolean);
  if (!parts.length) return explainNew(report);
  const found = parts.filter((part) => part.found);
  const info = parts.flatMap((part) => part.info);
  if (sections.skipped?.length) info.push(`${plural(sections.skipped.length, 'item')} you dropped before left out (see “Skipped by you”).`);
  return {
    found: found.length > 0,
    headline: (found.length ? found : parts).map((part) => part.headline).join(' '),
    check: parts.flatMap((part) => part.check),
    info,
  };
}

/** For tools without their own explain(): the size of each list. */
function explainGeneric(report, tool) {
  const parts = Object.entries(report.sections || {}).filter(([, items]) => items.length)
    .map(([key, items]) => `${tool.sections?.[key]?.title || key}: ${items.length}`);
  return { found: parts.length > 0, headline: parts.length ? `${parts.join(' · ')}.` : 'Nothing found.', check: [], info: [] };
}

function duration(report) {
  const ms = Date.parse(report.finishedAt) - Date.parse(report.startedAt);
  if (!(ms > 0)) return '';
  return ms < 60000 ? `${Math.round(ms / 1000)} s` : `${Math.round(ms / 60000)} min`;
}

/** The fields whose values can be edited across the whole catalogue (meta/renames.json fields). */
const VALUE_FIELDS = [
  ['amiiboSeries', 'amiibo series'],
  ['gameSeries', 'Game series'],
  ['character', 'Character'],
  ['type', 'Type'],
];
const valueFieldLabel = (field) => VALUE_FIELDS.find(([key]) => key === field)?.[1] || field;
/** The type the app's default filter and completion count are built on. */
const LOCKED_TYPE = 'Figure';

/** Like the tools' matching: case, accents, punctuation, a leading "The" and "series" ignored. */
function valueKey(text) {
  return String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ').trim().replace(/^the /, '').replace(/ series$/, '');
}

/** Each value of a field with how many amiibo use it, most used first. */
function valueCounts(catalogue, field) {
  const counts = new Map();
  for (const entry of catalogue.amiibo) counts.set(entry[field], (counts.get(entry[field]) || 0) + 1);
  return [...counts].map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
}

/** Other spellings of a value: in the same field, and for series the other series field. */
function otherSpellings(catalogue, field, value) {
  const key = valueKey(value);
  const fields = field === 'amiiboSeries' ? ['amiiboSeries', 'gameSeries'] : field === 'gameSeries' ? ['gameSeries', 'amiiboSeries'] : [field];
  return fields.flatMap((other) => valueCounts(catalogue, other)
    .filter((item) => item.value !== value && valueKey(item.value) === key)
    .map((item) => ({ ...item, field: other })));
}

/** Same rules as the Link Tool (amiibo-data lib/links.mts). */
const AMAZON_TAG = /^[a-z0-9][a-z0-9-]{1,40}-\d{2}$/i;
const LINK_TEMPLATE = /^https:\/\/\S+\{(url|productId)\}\S*$/;

/** What's wrong with one store's affiliate settings, or ''. */
function affiliateProblem(retailerId, store) {
  if (retailerId === 'amazon') {
    if (store.tag && !AMAZON_TAG.test(store.tag)) return 'That doesn’t look like an Associates tag (yourname-20).';
    if (store.enabled && !store.tag) return 'Add your Associates tag first.';
  } else {
    if (store.template && !LINK_TEMPLATE.test(store.template)) return 'The template must be an https link with {url} where the product page goes.';
    if (store.enabled && !store.template) return 'Add the program’s link template first.';
  }
  if (store.enabled) {
    const sample = retailerId === 'amazon' ? 'https://www.amazon.com/dp/B000000000' : store.template.replaceAll('{url}', 'x').replaceAll('{productId}', 'x');
    let host = '';
    try {
      host = new URL(sample).hostname;
    } catch {
      return 'The template isn’t a valid link.';
    }
    const allowed = RETAILER_HOSTS[retailerId] || [];
    if (!allowed.some((domain) => host === domain || host.endsWith(`.${domain}`))) {
      return `${host} isn’t an allowed host for this store yet: add it to RETAILER_HOSTS in amiibo-data and the app first, or the app hides these links.`;
    }
  }
  return '';
}

const NEWS_TITLE_MAX = 200;
const NEWS_BODY_MAX = 2000;

/**
 * When the News workflow next runs at or after `time` (it runs every 3 hours at :41 UTC, and
 * when you save here). A scheduled announcement appears, and one with an end date leaves, then.
 */
function nextNewsUpdate(time) {
  const at = new Date(time);
  const next = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate(), Math.floor(at.getUTCHours() / 3) * 3, 41));
  while (next.getTime() < at.getTime()) next.setUTCHours(next.getUTCHours() + 3);
  return next.toISOString();
}

function announcementState(item, now = Date.now()) {
  if (item.expiresAt && Date.parse(item.expiresAt) <= now) return ['ended', ''];
  if (Date.parse(item.publishedAt) > now) return ['scheduled', 'warn'];
  return ['showing', 'ok'];
}

const BANNER_FILE = 'data/banner.json';
const LIVE_BANNER_URL = 'https://oddbolt.github.io/amiibo-cdn/data/banner.json';
const BANNER_LIMITS = { title: 60, message: 280, linkLabel: 24 };
/** The icon's ray colours, plus your own with Custom. */
const BANNER_COLORS = [
  ['Blue', '#009FE3'],
  ['Green', '#00965E'],
  ['Lime', '#8CC63F'],
  ['Yellow', '#F5A800'],
  ['Red', '#E4002B'],
  ['Grey', '#3A3F4B'],
];
const HEX = /^#[0-9a-fA-F]{6}$/;

/** WCAG contrast between two #RRGGBB colours, same maths as the app (src/banner/color.ts). */
function contrastRatio(a, b) {
  const lum = (hex) => {
    const c = (i) => {
      const v = parseInt(hex.slice(i, i + 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * c(1) + 0.7152 * c(3) + 0.0722 * c(5);
  };
  const [light, dark] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** Black or white text, whichever the app will use on this colour. */
const bannerTextColor = (hex) => (contrastRatio(hex, '#0E1014') >= contrastRatio(hex, '#FFFFFF') ? '#0E1014' : '#FFFFFF');

function bannerState(banner, now = Date.now()) {
  if (banner.endsAt && Date.parse(banner.endsAt) <= now) return ['ended', ''];
  if (banner.startsAt && Date.parse(banner.startsAt) > now) return ['scheduled', 'warn'];
  return ['showing', 'ok'];
}

const LINKS_FILE = 'data/links.json';
/** Same lists as RETAILER_HOSTS in amiibo-data's data-schema.mts and the app's links.ts. */
const RETAILER_HOSTS = { amazon: ['amazon.com', 'amzn.to'], bestbuy: ['bestbuy.com'], walmart: ['walmart.com'] };
const LINK_STATUS = {
  ok: ['checked ok', 'ok'],
  unverified: ['not checked', ''],
  suspect: ['suspect', 'warn'],
  broken: ['broken (hidden)', 'error'],
};
const TRACKING_PARAM = /^(utm_|ref$|ref_$|tag$|linkCode$|linkId$|psc$|th$|pd_rd|pf_rd|content-id$|irclickid$|irgwc$|wmlspartner$|affiliates_ad_id$|campaign_id$|clickid$|sourceid$|veh$|sharedid$|acampid$|afsrc$|loc$|mpid$)/i;

function isStoreUrl(url, retailer) {
  if (typeof url !== 'string' || !/^https:\/\/[a-z0-9.-]+(:\d+)?([/?#]|$)/i.test(url)) return false;
  let host;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return false;
  }
  const allowed = RETAILER_HOSTS[retailer.id] ?? [String(retailer.domain).toLowerCase()];
  return allowed.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

/**
 * A pasted store address → the product id and a clean direct link (no tracking, no
 * reviews/sku tails). Returns { error } when it isn't a product page of that store.
 */
function parseStoreUrl(raw, retailer) {
  const text = String(raw || '').trim();
  if (!text) return { error: 'Paste the product page address.' };
  let url;
  try {
    url = new URL(text);
  } catch {
    return { error: 'That isn’t a web address.' };
  }
  if (url.protocol !== 'https:') return { error: 'The address must start with https://.' };
  if (!isStoreUrl(url.href, retailer)) return { error: `That address isn’t on ${retailer.name}’s site.` };
  const path = url.pathname;
  if (retailer.id === 'amazon') {
    if (/(^|\.)amzn\.to$/i.test(url.hostname)) return { error: 'Short amzn.to links can’t be read: open it and paste the full amazon.com address.' };
    const asin = path.match(/\/(?:dp|gp\/product|gp\/aw\/d|clp|product)\/([A-Z0-9]{10})(?:[/?]|$)/i)?.[1];
    if (!asin) return { error: 'Couldn’t find the product id (ASIN) in that Amazon address.' };
    return { productId: asin.toUpperCase(), directUrl: `https://www.amazon.com/dp/${asin.toUpperCase()}` };
  }
  if (retailer.id === 'walmart') {
    const id = path.match(/\/ip\/(?:[^/]+\/)?(\d{5,})(?:[/?]|$)/)?.[1];
    if (!id) return { error: 'Couldn’t find the item number in that Walmart address (…/ip/…/123456789).' };
    return { productId: id, directUrl: `https://www.walmart.com/ip/${id}` };
  }
  if (retailer.id === 'bestbuy') {
    const modern = path.match(/^\/product\/([^/]+)\/([A-Z0-9]{8,})(?:\/|$)/i);
    if (modern) return { productId: modern[2].toUpperCase(), directUrl: `https://www.bestbuy.com/product/${modern[1]}/${modern[2].toUpperCase()}` };
    const sku = url.searchParams.get('skuId') || path.match(/\/(\d{7,})\.p$/)?.[1];
    if (sku && /^\d{6,}$/.test(sku)) return { productId: sku, directUrl: `https://www.bestbuy.com/site/${sku}.p?skuId=${sku}` };
    return { error: 'Couldn’t find the product id in that Best Buy address.' };
  }
  // Another store: keep the page, drop tracking parameters.
  for (const key of [...url.searchParams.keys()]) if (TRACKING_PARAM.test(key)) url.searchParams.delete(key);
  url.hash = '';
  const last = path.split('/').filter(Boolean).pop();
  if (!last) return { error: 'Paste a product page, not the store’s home page.' };
  return { productId: last, directUrl: url.href };
}

/** An affiliate address: kept exactly as pasted (it carries the tracking), but it must be https and on the store's hosts. */
function checkAffiliateUrl(raw, retailer) {
  const text = String(raw || '').trim();
  if (!text) return { url: null };
  if (!isStoreUrl(text, retailer)) {
    return { error: `The affiliate link for ${retailer.name} must be https and on ${(RETAILER_HOSTS[retailer.id] || [retailer.domain]).join(' or ')}. Add a new tracking host to RETAILER_HOSTS (app and data) first.` };
  }
  return { url: text };
}
