// Remote Admin: Catalogue (entries, values) and History.
//
// Classic scripts sharing one global scope, loaded in order by index.html: lib, core,
// tools, review, catalogue, links, news, main. Top-level code may only use what an
// earlier file (or this one, above it) defines.
'use strict';

// ─── Catalogue (view, edit, promote) ───────────────────────────────

async function showCatalogue(id, ...rest) {
  loading('Loading the catalogue…');
  const catalogue = await loadCatalogue();
  if (id === 'values') return rest[1] !== undefined ? showValue(rest[0], rest[1]) : showValues(rest[0]);
  if (id === 'move') return showValue(rest[0], null);
  if (id === 'new') return showNewEntry();
  if (id) return showEntry(decodeURIComponent(id));
  const search = h('input', { type: 'search', placeholder: 'Search name, id, series…', autocomplete: 'off' });
  const filter = h('select', {},
    h('option', { value: '' }, 'All'),
    h('option', { value: 'snm' }, 'Added by a data tool'),
    h('option', { value: 'temp' }, 'Temporary ids'),
    h('option', { value: 'missing' }, 'Missing dates'),
    h('option', { value: 'guessed' }, 'Guessed values'));
  const body = h('tbody');
  const count = h('span', { class: 'muted small' });
  const render = () => {
    const q = search.value.trim().toLowerCase();
    const matches = catalogue.amiibo.filter((entry) => {
      if (filter.value === 'snm' && entry.source !== 'snm') return false;
      if (filter.value === 'temp' && !entry.id.startsWith('ob-')) return false;
      if (filter.value === 'missing' && REGIONS.every((r) => entry.release[r])) return false;
      if (filter.value === 'guessed' && !Object.values(state.provenance[entry.id] || {}).some((record) => record.guessed)) return false;
      if (!q) return true;
      return `${entry.name} ${entry.id} ${entry.amiiboSeries} ${entry.gameSeries} ${entry.character}`.toLowerCase().includes(q);
    });
    count.textContent = `${matches.length} of ${catalogue.amiibo.length}`;
    body.replaceChildren(...matches.slice(0, 200).map((entry) =>
      h('tr', { class: 'clickable', onclick: () => showTab(`catalogue/${encodeURIComponent(entry.id)}`, entry.id) },
        h('td', {}, amiiboImage(entry)),
        h('td', {}, h('strong', {}, entry.name), h('div', { class: 'small muted' }, `${entry.amiiboSeries} · ${entry.type}`)),
        h('td', { class: 'small' }, REGIONS.map((r) => `${r.toUpperCase()} ${entry.release[r] || '—'}`).join('  ')),
        h('td', {}, h('code', {}, entry.id)),
        h('td', {}, pill(entry.source)))));
  };
  search.addEventListener('input', render);
  filter.addEventListener('change', render);
  view(
    h('div', { class: 'card stack' },
      // Title and actions on one line, then the search: the same layout as Links.
      h('div', { class: 'row spread' },
        h('h2', { class: 'flush' }, 'Catalogue'),
        h('div', { class: 'row' },
          h('button', { type: 'button', onclick: () => showTab('catalogue/new', 'new') }, 'Add amiibo'),
          h('button', { type: 'button', class: 'ghost', onclick: () => showTab('catalogue/values') }, 'Values (series, type…)'),
          h('button', { type: 'button', class: 'ghost', onclick: async () => { state.catalogue = null; showTab('catalogue'); } }, 'Reload'))),
      h('div', { class: 'row' }, h('div', { class: 'grow' }, search), h('div', {}, filter)),
      count),
    h('div', { class: 'card table-wrap' }, h('table', { class: 'list-table' },
      h('thead', {}, h('tr', {}, ...['Picture', 'amiibo', 'Release dates', 'ID', 'Source'].map((title) => h('th', {}, title)))),
      body)),
  );
  render();
  search.focus();
}

function showEntry(id) {
  const catalogue = state.catalogue;
  const entry = catalogue.amiibo.find((item) => item.id === id);
  if (!entry) throw new Error(`No amiibo with id ${id}.`);
  const prov = state.provenance[entry.id] || {};
  const inputs = {};
  // Existing values as suggestions, so a typo doesn't start a near-duplicate.
  const lists = VALUE_FIELDS.map(([key]) => h('datalist', { id: `entry-${key}` }, valueCounts(catalogue, key).map((item) => h('option', { value: item.value }))));
  const field = (key, label, value) => {
    const input = h('input', { value: value ?? '', autocomplete: 'off', spellcheck: 'false', ...(VALUE_FIELDS.some(([name]) => name === key) ? { list: `entry-${key}` } : {}) });
    inputs[key] = input;
    const source = prov[key];
    return h('label', {}, label, input,
      source ? h('span', { class: `small ${source.guessed ? 'warn' : 'muted'}` }, `${source.guessed ? 'Guessed by' : 'From'} ${source.source}, ${when(source.retrievedAt)} `, source.url ? link('page', source.url) : null) : null);
  };
  view(
    h('div', { class: 'card' },
      h('div', { class: 'row spread' },
        h('div', { class: 'row' }, amiiboImage(entry, 'big-thumb'),
          h('div', {}, h('h2', {}, entry.name), h('code', {}, entry.id),
            h('div', { class: 'small muted' }, `source: ${entry.source}${entry.aliases?.length ? ` · was ${entry.aliases.join(', ')}` : ''}`))),
        h('button', { type: 'button', class: 'ghost', onclick: () => showTab('catalogue') }, 'Back')),
      h('h3', {}, 'Details'),
      ...lists,
      h('div', { class: 'fields' },
        field('name', 'Name', entry.name),
        field('character', 'Character', entry.character),
        field('amiiboSeries', 'amiibo series', entry.amiiboSeries),
        field('gameSeries', 'Game series', entry.gameSeries),
        field('type', 'Type', entry.type),
        field('imageFallback', 'Image fallback URL', entry.imageFallback),
        ...REGIONS.map((r) => field(`release.${r}`, `Release ${r.toUpperCase()} (YYYY-MM-DD)`, entry.release[r]))),
      h('div', { class: 'row' },
        h('button', { type: 'button', onclick: () => saveEntry(entry, inputs) }, 'Propose these changes'),
        entry.id.startsWith('ob-') ? h('button', { type: 'button', class: 'ghost', onclick: () => promoteEntry(entry) }, 'Set real id') : null,
        guessedFields(entry).length ? h('button', { type: 'button', class: 'ghost', onclick: () => confirmGuessed(entry) }, 'Guessed values look right') : null,
        h('button', { type: 'button', class: 'danger', onclick: () => removeEntry(entry) }, 'Propose removal')),
      h('p', { class: 'small muted' }, 'Changes are opened as a pull request. They go live only after you merge them in Review.')),
  );
}

/** Form for an amiibo the tools couldn't add (no series on the page, not on any source…). */
function showNewEntry() {
  const catalogue = state.catalogue;
  const list = (id, values) => h('datalist', { id }, [...new Set(values)].sort().map((value) => h('option', { value })));
  const inputs = {};
  const field = (key, label, attrs = {}) => {
    inputs[key] = h('input', { autocomplete: 'off', spellcheck: 'false', ...attrs });
    return h('label', {}, label, inputs[key]);
  };
  // The catalogue's own types (yours after any rename), Figure first.
  const types = [LOCKED_TYPE, ...valueCounts(catalogue, 'type').map((item) => item.value).filter((value) => value !== LOCKED_TYPE)];
  const type = h('select', {}, ...types.map((value) => h('option', { value }, value)));
  view(
    h('div', { class: 'card' },
      h('div', { class: 'row spread' }, h('h2', {}, 'Add amiibo'), h('button', { type: 'button', class: 'ghost', onclick: () => showTab('catalogue') }, 'Back')),
      h('p', { class: 'small muted' }, 'It gets a temporary id (ob-year-number) until its real NFC id is known. Opened as a pull request.'),
      list('series-list', catalogue.amiibo.map((entry) => entry.amiiboSeries)),
      list('game-list', catalogue.amiibo.map((entry) => entry.gameSeries)),
      list('character-list', catalogue.amiibo.map((entry) => entry.character)),
      h('div', { class: 'fields' },
        field('name', 'Name'),
        field('character', 'Character', { list: 'character-list' }),
        field('amiiboSeries', 'amiibo series', { list: 'series-list' }),
        field('gameSeries', 'Game series', { list: 'game-list' }),
        h('label', {}, 'Type', type),
        field('imageFallback', 'Image URL (optional, https; otherwise the placeholder until a Refresh existing run finds one)'),
        ...REGIONS.map((r) => field(`release.${r}`, `Release ${r.toUpperCase()} (YYYY-MM-DD)`))),
      h('button', { type: 'button', onclick: () => addEntry(inputs, type.value) }, 'Propose this amiibo')),
  );
}

async function addEntry(inputs, type) {
  const value = (key) => inputs[key].value.trim();
  const problems = [];
  for (const key of ['name', 'character', 'amiiboSeries', 'gameSeries']) if (!value(key)) problems.push(`${key} is required.`);
  if (value('imageFallback') && !/^https:\/\/\S+$/.test(value('imageFallback'))) problems.push('Image URL must start with https://.');
  const release = {};
  for (const r of REGIONS) {
    const date = value(`release.${r}`);
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) problems.push(`Release ${r.toUpperCase()} must be YYYY-MM-DD.`);
    release[r] = date || null;
  }
  if (problems.length) return toast(problems.join(' '), true);
  const name = value('name');
  if (state.catalogue.amiibo.some((entry) => entry.name.toLowerCase() === name.toLowerCase() && entry.amiiboSeries.toLowerCase() === value('amiiboSeries').toLowerCase())) {
    return toast(`${name} (${value('amiiboSeries')}) is already in the catalogue.`, true);
  }
  const year = (Object.values(release).filter(Boolean).sort()[0] || new Date().toISOString()).slice(0, 4);
  if (!(await confirmDialog(`Add ${name}?`, [`${value('amiiboSeries')} · ${type} · ${REGIONS.map((r) => `${r.toUpperCase()} ${release[r] || '—'}`).join(' ')}`], 'Open pull request'))) return;
  try {
    let id = '';
    const catalogue = await freshCatalogueWith((copy) => {
      const taken = new Set(copy.amiibo.flatMap((entry) => [entry.id, ...(entry.aliases || [])]));
      for (let n = 1; !id; n++) {
        const candidate = `ob-${year}-${String(n).padStart(4, '0')}`;
        if (!taken.has(candidate)) id = candidate;
      }
      copy.amiibo.push({
        id, head: '', tail: '', name,
        character: value('character'), gameSeries: value('gameSeries'), amiiboSeries: value('amiiboSeries'), type,
        image: PLACEHOLDER_IMAGE, imageFallback: value('imageFallback') || null, release, source: 'oddbolt',
      });
      copy.amiibo.sort((a, b) => a.id.localeCompare(b.id));
    });
    const pr = await proposeChange({
      branch: `admin/add-${id}-${stamp()}`,
      title: `Add ${name}`,
      body: `Added in the dashboard by @${state.user.login} as \`${id}\`. It shows the placeholder picture until a Refresh existing run (eBrowse or AC Scan) downloads ${value('imageFallback') ? 'the image URL given' : 'one'}.`,
      files: [
        { path: 'data/catalogue.json', text: catalogueText(catalogue) },
        await manualProvenanceFile(id, ['name', 'character', 'gameSeries', 'amiiboSeries', 'type', ...REGIONS.filter((r) => release[r]).map((r) => `release.${r}`)]),
      ],
    });
    toast(`Opened #${pr.number}. Merge it in Review.`);
    showTab('review');
  } catch (error) {
    toast(`Couldn’t open the pull request: ${error.message}`, true);
  }
}

function readEdits(entry, inputs) {
  const next = structuredClone(entry);
  const problems = [];
  for (const key of EDITABLE) {
    const value = inputs[key].value.trim();
    if (key === 'imageFallback') {
      if (value && !/^https:\/\/\S+$/.test(value)) problems.push('Image fallback must be an https URL.');
      next[key] = value || null;
    } else {
      if (!value) problems.push(`${key} can’t be empty.`);
      next[key] = value;
    }
  }
  for (const r of REGIONS) {
    const value = inputs[`release.${r}`].value.trim();
    if (value && !/^\d{4}-\d{2}-\d{2}$/.test(value)) problems.push(`Release ${r.toUpperCase()} must be YYYY-MM-DD.`);
    next.release[r] = value || null;
  }
  return { next, problems };
}

function describeDiff(before, after) {
  const lines = [];
  for (const key of EDITABLE) {
    if (before[key] !== after[key]) lines.push(`${key}: ${before[key] ?? '(empty)'} → ${after[key] ?? '(empty)'}`);
  }
  for (const r of REGIONS) {
    if (before.release[r] !== after.release[r]) lines.push(`release.${r}: ${before.release[r] ?? '(empty)'} → ${after.release[r] ?? '(empty)'}`);
  }
  return lines;
}

async function freshCatalogueWith(mutate) {
  // Always edit the latest main, not the copy loaded earlier.
  const catalogue = await loadCatalogue(true);
  const copy = structuredClone(catalogue);
  mutate(copy);
  copy.count = copy.amiibo.length;
  return copy;
}

async function saveEntry(entry, inputs) {
  const { next, problems } = readEdits(entry, inputs);
  if (problems.length) return toast(problems.join(' '), true);
  const diff = describeDiff(entry, next);
  if (!diff.length) return toast('Nothing changed.');
  const changesExisting = diff.some((line) => !line.includes('(empty) →'));
  const removesValue = diff.some((line) => line.endsWith('→ (empty)'));
  const labels = [changesExisting && 'allow-changes', removesValue && 'allow-removals'].filter(Boolean);
  if (!(await confirmDialog(`Propose changes to ${entry.name}?`, [h('pre', {}, diff.join('\n')), labels.length ? `Labels so the Guard accepts it: ${labels.join(', ')}.` : 'Only fills empty fields.'], 'Open pull request'))) return;
  try {
    const catalogue = await freshCatalogueWith((copy) => {
      const index = copy.amiibo.findIndex((item) => item.id === entry.id);
      if (index < 0) throw new Error('That amiibo is no longer in the catalogue.');
      copy.amiibo[index] = { ...copy.amiibo[index], ...Object.fromEntries(EDITABLE.map((k) => [k, next[k]])), release: next.release };
    });
    const pr = await proposeChange({
      branch: `admin/edit-${entry.id}-${stamp()}`,
      title: `Edit ${entry.name}`,
      body: `Edited in the dashboard by @${state.user.login}.\n\n${diff.map((line) => `- ${line}`).join('\n')}\n\nThese fields are marked as yours, so the tools won't change them.`,
      files: [
        { path: 'data/catalogue.json', text: catalogueText(catalogue) },
        await manualProvenanceFile(entry.id, diff.map((line) => line.split(':')[0])),
      ],
      labels,
    });
    toast(`Opened #${pr.number}. Merge it in Review.`);
    showTab('review');
  } catch (error) {
    toast(`Couldn’t open the pull request: ${error.message}`, true);
  }
}

/** The fields of an amiibo a tool guessed (provenance `guessed`) and nobody has checked. */
function guessedFields(entry) {
  return Object.entries(state.provenance[entry.id] || {}).filter(([, record]) => record.guessed).map(([field]) => field);
}

/**
 * Marks an amiibo's guessed values as yours without changing them: provenance only,
 * straight to main like the skip list (meta/ isn't published, so the app sees no change).
 * The tools then leave those values alone and the Data Doctor stops listing them.
 */
async function confirmGuessed(entry) {
  const fields = guessedFields(entry);
  const value = (field) => (field.startsWith('release.') ? entry.release[field.slice(8)] : entry[field]) ?? 'empty';
  const list = h('ul', { class: 'list small' }, fields.map((field) => h('li', {}, `${fieldLabel(field)}: ${value(field)}`)));
  if (!(await confirmDialog(`Keep ${entry.name}’s guessed values?`, ['These were guessed by a tool. Keeping them marks them as yours, so the tools leave them alone and the Data Doctor stops listing them. Nothing in the app changes.', list], 'Keep them'))) return;
  try {
    const mark = { source: 'manual', url: null, retrievedAt: new Date().toISOString(), run: `dashboard:${state.user.login}` };
    await writeMetaList(PROVENANCE, (data) => {
      delete data.about;
      data[entry.id] ??= {};
      for (const field of fields) data[entry.id][field] = mark;
    }, `Checked ${entry.name}: guessed ${fields.map(fieldLabel).join(', ').toLowerCase()} kept (Remote Admin)`);
    state.provenance[entry.id] = { ...(state.provenance[entry.id] || {}), ...Object.fromEntries(fields.map((field) => [field, mark])) };
    toast('Kept. The tools now treat these as yours.');
    showEntry(entry.id);
  } catch (error) {
    toast(`Couldn’t save it: ${error.message}`, true);
  }
}

async function promoteEntry(entry) {
  const input = h('input', { placeholder: '16 hex characters, e.g. 1f02000004440f02', autocomplete: 'off', spellcheck: 'false' });
  const dialogBody = [h('p', {}, `Replace the temporary id ${entry.id} with the real amiibo id (read from the figure’s NFC chip). Saved copies in the app move over automatically.`), h('label', {}, 'Real id', input)];
  if (!(await confirmDialog(`Set the real id of ${entry.name}`, dialogBody, 'Open pull request'))) return;
  const realId = input.value.trim().toLowerCase().replace(/^0x/, '');
  if (!/^[0-9a-f]{16}$/.test(realId)) return toast('The id must be 16 hex characters.', true);
  try {
    const catalogue = await freshCatalogueWith((copy) => {
      if (copy.amiibo.some((item) => item.id === realId || (item.aliases || []).includes(realId))) {
        throw new Error(`${realId} is already in the catalogue.`);
      }
      const target = copy.amiibo.find((item) => item.id === entry.id);
      if (!target) throw new Error('That amiibo is no longer in the catalogue.');
      target.aliases = [...new Set([...(target.aliases || []), target.id])];
      target.id = realId;
      target.head = realId.slice(0, 8);
      target.tail = realId.slice(8);
      copy.amiibo.sort((a, b) => a.id.localeCompare(b.id));
    });
    const pr = await proposeChange({
      branch: `admin/promote-${entry.id}-${stamp()}`,
      title: `Real id for ${entry.name}`,
      body: `Set in the dashboard by @${state.user.login}: \`${entry.id}\` → \`${realId}\` (kept as an alias).`,
      files: [{ path: 'data/catalogue.json', text: catalogueText(catalogue) }, await manualProvenanceFile(realId, ['id'], entry.id)],
    });
    toast(`Opened #${pr.number}. Merge it in Review.`);
    showTab('review');
  } catch (error) {
    toast(`Couldn’t open the pull request: ${error.message}`, true);
  }
}

async function removeEntry(entry) {
  const links = (await fileJson('data/links.json')) || { links: [] };
  const linked = links.links.filter((item) => item.amiiboId === entry.id);
  const notes = [
    `This removes ${entry.name} (${entry.id}) from the catalogue${linked.length ? ` and its ${linked.length} store link(s)` : ''}. Anyone who owns it in the app would see it disappear.`,
    'It opens a pull request labelled allow-removals. The image file is kept.',
  ];
  if (!(await confirmDialog(`Remove ${entry.name}?`, notes, 'Open removal PR', true))) return;
  try {
    const catalogue = await freshCatalogueWith((copy) => {
      copy.amiibo = copy.amiibo.filter((item) => item.id !== entry.id);
    });
    const files = [{ path: 'data/catalogue.json', text: catalogueText(catalogue) }];
    if (linked.length) {
      links.links = links.links.filter((item) => item.amiiboId !== entry.id);
      files.push({ path: 'data/links.json', text: `${JSON.stringify(links, null, 2)}\n` });
    }
    const pr = await proposeChange({
      branch: `admin/remove-${entry.id}-${stamp()}`,
      title: `Remove ${entry.name}`,
      body: `Removal proposed in the dashboard by @${state.user.login}.`,
      files,
      labels: ['allow-removals'],
    });
    toast(`Opened #${pr.number}. Merge it in Review.`);
    showTab('review');
  } catch (error) {
    toast(`Couldn’t open the pull request: ${error.message}`, true);
  }
}

// ─── Catalogue values: rename, merge, remove, move (whole database) ─────────────────

/** The values page: one field at a time, every value with its count and any other spelling. */
function showValues(field = 'amiiboSeries') {
  const catalogue = state.catalogue;
  if (!VALUE_FIELDS.some(([key]) => key === field)) field = 'amiiboSeries';
  const counts = valueCounts(catalogue, field);
  const search = h('input', { type: 'search', placeholder: `Search ${valueFieldLabel(field).toLowerCase()} values…`, autocomplete: 'off' });
  const order = h('select', {}, h('option', { value: 'count' }, 'Most used first'), h('option', { value: 'name' }, 'A–Z'), h('option', { value: 'similar' }, 'Spelled two ways'));
  const body = h('tbody');
  const shown = h('span', { class: 'small muted' });
  const render = () => {
    const q = search.value.trim().toLowerCase();
    let rows = counts.map((item) => ({ ...item, others: otherSpellings(catalogue, field, item.value) }));
    if (q) rows = rows.filter((item) => item.value.toLowerCase().includes(q));
    if (order.value === 'name') rows.sort((a, b) => a.value.localeCompare(b.value));
    if (order.value === 'similar') rows = rows.filter((item) => item.others.length);
    shown.textContent = `${rows.length} of ${counts.length} values`;
    body.replaceChildren(...rows.slice(0, 300).map((item) =>
      h('tr', { class: 'clickable', onclick: () => showTab(`catalogue/values/${field}/${encodeURIComponent(item.value)}`) },
        h('td', {}, h('strong', {}, item.value), field === 'type' && item.value === LOCKED_TYPE ? h('div', { class: 'small muted' }, 'Can’t be renamed (the app is built on it)') : null),
        h('td', {}, plural(item.count, 'amiibo', 'amiibo')),
        h('td', { class: 'small' }, item.others.map((other) =>
          h('div', { class: 'warn' }, `Also spelled “${other.value}”${other.field !== field ? ` in ${valueFieldLabel(other.field).toLowerCase()}` : ''} (${other.count})`))))));
  };
  search.addEventListener('input', render);
  order.addEventListener('change', render);
  view(
    h('div', { class: 'card stack' },
      h('div', { class: 'row spread' }, h('h2', {}, 'Values'), h('button', { type: 'button', class: 'ghost', onclick: () => showTab('catalogue') }, 'Back')),
      h('p', { class: 'small muted' }, 'Every value a field has, with how many amiibo use it. Open one to rename it, merge it into another, remove it (its amiibo move to another value) or move some of its amiibo. Each change is one pull request.'),
      h('div', { class: 'row' }, VALUE_FIELDS.map(([key, label]) =>
        h('button', { type: 'button', class: key === field ? '' : 'ghost', onclick: () => showTab(`catalogue/values/${key}`) }, label))),
      h('div', { class: 'row' }, h('div', { class: 'grow' }, search), h('div', {}, order),
        h('button', { type: 'button', class: 'ghost', onclick: () => showTab(`catalogue/move/${field}`) }, 'New value…')),
      shown),
    h('div', { class: 'card table-wrap' }, h('table', {},
      h('thead', {}, h('tr', {}, h('th', {}, valueFieldLabel(field)), h('th', {}, 'Used by'), h('th', {}, 'Note'))),
      body)),
  );
  render();
}

/**
 * One value's page (`value`), or a new value (`value` null: pick amiibo from the whole
 * catalogue). Tick the amiibo to change, give the new value, propose. All of a value's
 * amiibo = a rename (or a merge into an existing value), saved as a rule for the tools.
 */
function showValue(field, value) {
  const catalogue = state.catalogue;
  if (!VALUE_FIELDS.some(([key]) => key === field)) return showTab('catalogue/values');
  const isNew = value === null;
  const members = isNew ? [] : catalogue.amiibo.filter((entry) => entry[field] === value);
  if (!isNew && !members.length) {
    view(h('div', { class: 'card stack' }, h('p', {}, `No amiibo has ${valueFieldLabel(field).toLowerCase()} “${value}” (any more).`),
      h('button', { type: 'button', class: 'ghost', onclick: () => showTab(`catalogue/values/${field}`) }, 'Back to values')));
    return;
  }
  const locked = field === 'type' && value === LOCKED_TYPE;
  const counts = valueCounts(catalogue, field);
  const suggestions = [...new Set([...counts.map((item) => item.value), ...(field === 'amiiboSeries' ? valueCounts(catalogue, 'gameSeries') : field === 'gameSeries' ? valueCounts(catalogue, 'amiiboSeries') : []).map((item) => item.value)])];
  const listId = `values-${field}`;
  const target = h('input', { list: listId, autocomplete: 'off', spellcheck: 'false', placeholder: isNew ? 'The new value' : 'New name, or an existing value to merge into' });
  const ticked = new Map();
  const describe = h('div', { class: 'stack' });
  const rule = h('input', { type: 'checkbox', checked: true, disabled: true });
  const ruleRow = h('label', { class: 'check' }, rule, 'The tools use the new name from now on (saved as a rule, so a source’s old spelling never comes back)');
  const propose = h('button', { type: 'button', disabled: true }, 'Propose');

  // The amiibo to change: this value's (all ticked, except for the locked type) or a search.
  const rows = h('tbody');
  const rowFor = (entry) => {
    const box = h('input', { type: 'checkbox', checked: ticked.get(entry.id) || false });
    box.addEventListener('change', () => {
      ticked.set(entry.id, box.checked);
      update();
    });
    return h('tr', {},
      h('td', {}, box),
      h('td', {}, amiiboImage(entry)),
      h('td', {}, h('strong', {}, entry.name), h('div', { class: 'small muted' }, h('code', {}, entry.id))),
      h('td', { class: 'small' }, VALUE_FIELDS.filter(([key]) => key !== field).map(([key, label]) => h('div', {}, h('span', { class: 'muted' }, `${label}: `), entry[key]))));
  };
  for (const entry of members) ticked.set(entry.id, !locked);
  const search = isNew ? h('input', { type: 'search', placeholder: 'Find amiibo to move (name, series, id)…', autocomplete: 'off' }) : null;
  const renderRows = () => {
    if (!isNew) return rows.replaceChildren(...members.map(rowFor));
    const q = search.value.trim().toLowerCase();
    const picked = catalogue.amiibo.filter((entry) => ticked.get(entry.id));
    const found = q ? catalogue.amiibo.filter((entry) => !ticked.get(entry.id) && `${entry.name} ${entry.id} ${entry.amiiboSeries} ${entry.gameSeries} ${entry.character}`.toLowerCase().includes(q)).slice(0, 60) : [];
    rows.replaceChildren(...[...picked, ...found].map(rowFor));
  };
  search?.addEventListener('input', renderRows);

  const selectAll = (on) => {
    for (const entry of members) ticked.set(entry.id, on);
    renderRows();
    update();
  };

  function plan() {
    const ids = [...ticked].filter(([, on]) => on).map(([id]) => id);
    const to = target.value.trim();
    const all = !isNew && ids.length === members.length;
    const into = counts.find((item) => item.value === to);
    return { ids, to, all, into, isRename: all && !locked };
  }

  function update() {
    const { ids, to, all, into, isRename } = plan();
    const problems = [];
    if (!ids.length) problems.push(isNew ? 'Find and tick the amiibo that get the new value.' : 'Tick at least one amiibo.');
    if (!to) problems.push(`Type the ${isNew ? 'new value' : 'value they change to'}.`);
    else if (to.length > 120) problems.push('Keep it under 120 characters.');
    else if (to === value) problems.push('That’s the value they already have.');
    if (locked && all) problems.push(`“${LOCKED_TYPE}” can’t be renamed or removed: the app’s default filter and completion are built on it. Untick the ones that stay figures.`);
    ruleRow.hidden = !isRename;
    propose.disabled = problems.length > 0;
    let what = '';
    if (!problems.length) {
      if (isRename) {
        what = into
          ? `Merge: all ${plural(ids.length, 'amiibo', 'amiibo')} move into “${to}”, which ${into.count === 1 ? 'already has 1 amiibo' : `already has ${into.count}`}. “${value}” is gone afterwards.`
          : `Rename: “${value}” becomes “${to}” on all ${plural(ids.length, 'amiibo', 'amiibo')}.`;
      } else {
        what = `Move ${plural(ids.length, 'amiibo', 'amiibo')}${isNew ? '' : ` of ${members.length}`} to ${into ? `“${to}” (${into.count} amiibo already)` : `the new value “${to}”`}. They’re marked as yours, so the tools leave them alone.`;
      }
      propose.textContent = isRename ? (into ? 'Propose the merge' : 'Propose the rename') : `Propose moving ${ids.length}`;
    } else {
      propose.textContent = 'Propose';
    }
    describe.replaceChildren(...(problems.length ? problems.map((line) => h('p', { class: 'small muted' }, line)) : [h('p', { class: 'small' }, what)]));
  }
  target.addEventListener('input', update);
  propose.addEventListener('click', () => proposeValueChange({ field, from: value, ...plan(), rule: plan().isRename && rule.checked }));

  const others = isNew ? [] : otherSpellings(catalogue, field, value);
  view(
    h('div', { class: 'card stack' },
      h('div', { class: 'row spread' },
        h('h2', {}, isNew ? `New ${valueFieldLabel(field).toLowerCase()} value` : `${valueFieldLabel(field)}: ${value}`),
        h('button', { type: 'button', class: 'ghost', onclick: () => showTab(`catalogue/values/${field}`) }, 'Back to values')),
      h('p', { class: 'small muted' }, isNew
        ? 'Give the new value and tick the amiibo that get it. Opened as a pull request.'
        : locked
          ? `${plural(members.length, 'amiibo uses', 'amiibo use')} it. Tick the ones that should have another type. Opened as a pull request.`
          : `${plural(members.length, 'amiibo uses', 'amiibo use')} it. Keep them all ticked to rename it (or merge it into an existing value), or tick only some to move those. Opened as a pull request.`),
      locked ? noticeBanner({ title: `“${LOCKED_TYPE}” is locked.`, text: 'The app’s default filter and completion count are built on it, so it can’t be renamed or removed. You can still move single amiibo to another type: tick them below.' }) : null,
      ...others.map((other) => h('div', { class: 'row small' },
        h('span', { class: 'warn' }, `Also spelled “${other.value}”${other.field !== field ? ` in ${valueFieldLabel(other.field).toLowerCase()}` : ''} (${plural(other.count, 'amiibo', 'amiibo')}).`),
        h('button', { type: 'button', class: 'ghost small', onclick: () => { target.value = other.value; update(); } }, 'Use that spelling'))),
      h('datalist', { id: listId }, suggestions.map((option) => h('option', { value: option }))),
      h('label', {}, isNew ? 'New value' : 'Change to', target),
      describe,
      ruleRow,
      h('div', { class: 'row' },
        propose,
        isNew || locked ? null : h('button', {
          type: 'button',
          class: 'danger',
          onclick: () => removeValue(field, value, members.length, counts),
        }, 'Remove this value…'))),
    h('div', { class: 'card stack' },
      h('div', { class: 'row spread' },
        h('h3', {}, isNew ? 'Amiibo that get it' : 'Its amiibo'),
        isNew ? null : h('div', { class: 'row' },
          h('button', { type: 'button', class: 'ghost small', onclick: () => selectAll(true) }, 'Tick all'),
          h('button', { type: 'button', class: 'ghost small', onclick: () => selectAll(false) }, 'Untick all'))),
      search,
      h('div', { class: 'table-wrap' }, h('table', { class: 'compact' }, rows))),
  );
  renderRows();
  update();
  target.focus();
}

/** Every amiibo needs a value, so removing one moves its amiibo to another (existing) one. */
async function removeValue(field, value, count, counts) {
  const select = h('select', {}, h('option', { value: '' }, 'Choose…'),
    counts.filter((item) => item.value !== value).map((item) => h('option', { value: item.value }, `${item.value} (${item.count})`)));
  const body = [
    `Every amiibo needs ${field === 'type' ? 'a type' : `a ${valueFieldLabel(field).toLowerCase()}`}, so removing “${value}” moves its ${plural(count, 'amiibo', 'amiibo')} to another value.`,
    h('label', {}, 'Move them to', select),
    'Saved as a rule too, so the tools use that value from now on.',
  ];
  if (!(await confirmDialog(`Remove “${value}”?`, body, 'Continue', true))) return;
  if (!select.value) return toast('Choose the value they move to.', true);
  const ids = state.catalogue.amiibo.filter((entry) => entry[field] === value).map((entry) => entry.id);
  return proposeValueChange({ field, from: value, ids, to: select.value, all: true, into: counts.find((item) => item.value === select.value), isRename: true, rule: true, removing: true });
}

/**
 * One pull request: the field set to `to` on the ticked amiibo (re-read from the latest
 * main), labelled allow-changes for the Guard. A rename or merge adds a rule to
 * meta/renames.json (the tools apply it to everything they read) and marks values a tool
 * had guessed as yours; a partial move marks the moved values as yours.
 */
async function proposeValueChange({ field, from, ids, to, into, isRename, rule, removing = false }) {
  const label = valueFieldLabel(field);
  const idSet = new Set(ids);
  const summary = isRename
    ? removing ? `Remove ${label.toLowerCase()} “${from}”: its ${plural(ids.length, 'amiibo', 'amiibo')} move to “${to}”`
      : into ? `Merge ${label.toLowerCase()} “${from}” into “${to}” (${plural(ids.length, 'amiibo', 'amiibo')})`
      : `Rename ${label.toLowerCase()} “${from}” to “${to}” (${plural(ids.length, 'amiibo', 'amiibo')})`
    : `Move ${plural(ids.length, 'amiibo', 'amiibo')} to ${label.toLowerCase()} “${to}”`;
  const names = state.catalogue.amiibo.filter((entry) => idSet.has(entry.id)).map((entry) => entry.name);
  const notes = [
    h('p', {}, `${summary}.`),
    h('p', { class: 'small muted' }, someNames(names, 8)),
    rule ? h('p', { class: 'small' }, `Rule for the tools: ${label.toLowerCase()} “${from}” is now “${to}”.`) : h('p', { class: 'small' }, 'The moved values are marked as yours, so the tools leave them alone.'),
    h('p', { class: 'small muted' }, 'Labelled allow-changes so the Guard accepts it. Nothing changes until you merge it in Review.'),
  ];
  if (!(await confirmDialog(isRename ? (removing ? 'Remove this value?' : into ? 'Merge these values?' : 'Rename this value?') : 'Move these amiibo?', notes, 'Open pull request'))) return;
  try {
    let changed = 0;
    const catalogue = await freshCatalogueWith((copy) => {
      for (const entry of copy.amiibo) {
        if (!idSet.has(entry.id)) continue;
        // Someone else may have changed it since this page loaded: only what still has the old value.
        if (from !== null && entry[field] !== from) continue;
        if (entry[field] === to) continue;
        entry[field] = to;
        changed++;
      }
    });
    if (!changed) return toast('Nothing to change: those amiibo already have that value (the catalogue changed since this page loaded?). Reload and try again.', true);
    const provenance = (await fileJson(PROVENANCE).catch(() => null)) || {};
    const mark = { source: 'manual', url: null, retrievedAt: new Date().toISOString(), run: `dashboard:${state.user.login}` };
    for (const id of ids) {
      const guessed = provenance[id]?.[field]?.guessed;
      if (!rule || guessed) {
        provenance[id] ??= {};
        provenance[id][field] = mark;
      }
    }
    const files = [
      { path: 'data/catalogue.json', text: catalogueText(catalogue) },
      { path: PROVENANCE, text: `${JSON.stringify(provenance, null, 2)}\n` },
    ];
    if (rule) {
      const renames = (await fileJson(RENAMES).catch(() => null)) || { rules: [] };
      renames.about = ABOUT[RENAMES];
      renames.rules = [...(Array.isArray(renames.rules) ? renames.rules : []), { field, from, to, at: new Date().toISOString(), by: state.user.login }];
      files.push({ path: RENAMES, text: `${JSON.stringify(renames, null, 2)}\n` });
    }
    const pr = await proposeChange({
      branch: `admin/values-${field}-${stamp()}`,
      title: summary,
      body: [
        `Proposed in the dashboard (Catalogue > Values) by @${state.user.login}.`,
        '',
        `${summary}: ${plural(changed, 'amiibo', 'amiibo')} change.`,
        '',
        ...names.slice(0, 60).map((name) => `- ${name}`),
        ...(names.length > 60 ? [`- …and ${names.length - 60} more`] : []),
        '',
        rule ? `Adds a rule to \`${RENAMES}\`: eBrowse and AC Scan turn ${label.toLowerCase()} “${from}” into “${to}” in everything they read.` : 'The moved values are marked as yours (provenance "manual"), so the tools leave them alone.',
      ].join('\n'),
      files,
      labels: ['allow-changes'],
    });
    toast(`Opened #${pr.number}. Merge it in Review.`);
    showTab('review');
  } catch (error) {
    toast(`Couldn’t open the pull request: ${error.message}`, true);
  }
}

// ─── History (roll back) ───────────────────────────────────────────

async function showHistory() {
  loading();
  const commits = await gh(repoPath('/commits?sha=main&path=data&per_page=40'));
  view(
    h('div', { class: 'card' }, h('h2', {}, 'Data history'),
      h('p', { class: 'muted small' }, 'Every change to data/ on main, newest first. “Roll back” proposes restoring the data to how it was before that change; it undoes that change and everything after it, as a pull request.')),
    h('div', { class: 'card' }, h('ul', { class: 'list' }, commits.map((commit, index) =>
      h('li', { class: 'row spread' },
        h('div', {},
          h('strong', {}, commit.commit.message.split('\n')[0]),
          h('div', { class: 'small muted' }, `${commit.commit.author?.name || ''} · ${when(commit.commit.author?.date)} · `, h('code', {}, commit.sha.slice(0, 7)))),
        h('div', { class: 'row' },
          link('Diff', commit.html_url),
          h('button', { type: 'button', class: 'ghost', onclick: () => rollBack(commit, commits.slice(0, index + 1)) }, 'Roll back')))))),
  );
}

async function rollBack(commit, undone) {
  const parent = commit.parents[0]?.sha;
  if (!parent) return toast('This is the first commit; there is nothing before it.', true);
  const notes = [
    h('p', {}, `Restores data/catalogue.json and data/links.json to how they were before ${commit.sha.slice(0, 7)}. This undoes:`),
    h('ul', {}, undone.map((c) => h('li', {}, `${c.sha.slice(0, 7)} ${c.commit.message.split('\n')[0]}`))),
    h('p', { class: 'small muted' }, 'Opened as a pull request (labels: allow-changes, allow-removals, allow-large). Images are left as they are.'),
  ];
  if (!(await confirmDialog('Roll back the data?', notes, 'Open rollback PR', true))) return;
  try {
    const files = [];
    for (const path of ['data/catalogue.json', 'data/links.json']) {
      const [before, now] = await Promise.all([fileText(path, parent), fileText(path, 'main')]);
      if (before !== null && before !== now) files.push({ path, text: before });
    }
    if (!files.length) return toast('The data already matches that version.');
    const pr = await proposeChange({
      branch: `admin/rollback-${commit.sha.slice(0, 7)}-${stamp()}`,
      title: `Roll back data to before ${commit.sha.slice(0, 7)}`,
      body: `Rollback proposed in the dashboard by @${state.user.login}. Undoes:\n\n${undone.map((c) => `- ${c.sha.slice(0, 7)} ${c.commit.message.split('\n')[0]}`).join('\n')}`,
      files,
      labels: ['allow-changes', 'allow-removals', 'allow-large'],
    });
    toast(`Opened #${pr.number}. Merge it in Review.`);
    showTab('review');
  } catch (error) {
    toast(`Couldn’t open the pull request: ${error.message}`, true);
  }
}
