// Remote Admin: Links (store links) and the Link Tool's affiliate settings.
//
// Classic scripts sharing one global scope, loaded in order by index.html: lib, core,
// tools, review, catalogue, links, news, main. Top-level code may only use what an
// earlier file (or this one, above it) defines.
'use strict';

// ─── Link Tool: affiliate settings ──────────────────────────────────────────────────

/**
 * The Link Tool page's settings: your affiliate programs (meta/affiliates.json, written
 * straight to main like the skip list; not published). Tag links uses a store only once
 * it's switched on.
 */
function affiliateSettingsCard() {
  const body = h('div', { class: 'stack' }, h('p', { class: 'muted small' }, 'Loading…'));
  const card = h('div', { class: 'card stack' },
    h('h2', {}, 'Affiliate settings'),
    h('p', { class: 'small muted' }, 'Switch a store on only once its program approves you. Tag links then fills empty affiliate links with yours, and Check links checks them without opening them (bot clicks break the programs’ rules). Before the first affiliate link reaches phones, the privacy policy needs its affiliate line.'),
    body);
  Promise.all([readMetaList(AFFILIATES), loadLinks()]).then(([{ data }, links]) => {
    const stores = data.stores || {};
    const rows = links.retailers.map((retailer) => {
      const current = stores[retailer.id] || { enabled: false };
      const enabled = h('input', { type: 'checkbox', checked: Boolean(current.enabled) });
      const isAmazon = retailer.id === 'amazon';
      const value = h('input', {
        value: (isAmazon ? current.tag : current.template) || '',
        placeholder: isAmazon ? 'Your Associates tag, e.g. oddbolt-20' : 'Impact deep link template, e.g. https://goto.walmart.com/c/…?u={url}',
        autocomplete: 'off',
        spellcheck: 'false',
      });
      const note = h('div', { class: 'small error' });
      const read = () => ({ enabled: enabled.checked, ...(isAmazon ? { tag: value.value.trim() } : { template: value.value.trim() }) });
      const check = () => (note.textContent = affiliateProblem(retailer.id, read()));
      enabled.addEventListener('change', check);
      value.addEventListener('input', check);
      return {
        retailer, read, check,
        node: h('div', { class: 'stack' },
          h('div', { class: 'row spread' }, h('span', { class: 'store-title' }, storeLogo(retailer, 24), h('strong', {}, retailer.name)), h('label', { class: 'check' }, enabled, 'On')),
          h('label', {}, isAmazon ? 'Associates tag' : 'Link template', value),
          note),
      };
    });
    const save = h('button', { type: 'button' }, 'Save settings');
    save.addEventListener('click', async () => {
      const problems = rows.map((row) => row.check()).filter(Boolean);
      if (problems.length) return toast('Fix the settings marked in red first.', true);
      const next = Object.fromEntries(rows.map((row) => [row.retailer.id, row.read()]));
      const on = rows.filter((row) => row.read().enabled).map((row) => row.retailer.name);
      const notes = [on.length ? `Switched on: ${joinAnd(on)}. The next Tag links (or the Monday run) adds your affiliate links to their links as a pull request.` : 'Every store switched off: Tag links adds nothing.'];
      if (on.length) notes.push(noticeBanner({ title: 'Before the links reach phones:', text: 'the privacy policy needs its line about affiliate links, and Amazon needs “As an Amazon Associate I earn from qualifying purchases” in Settings (CLAUDE.md M5).' }));
      if (!(await confirmDialog('Save affiliate settings?', notes, 'Save'))) return;
      try {
        await writeMetaList(AFFILIATES, (file) => {
          file.stores = { ...(file.stores || {}), ...next };
        }, 'Affiliate settings (Remote Admin)');
        toast('Saved. The Link Tool uses them from its next run.');
      } catch (error) {
        toast(`Couldn’t save: ${error.message}`, true);
      }
    });
    body.replaceChildren(...rows.map((row) => row.node), h('div', { class: 'row' }, save));
    rows.forEach((row) => row.check());
  }).catch((error) => body.replaceChildren(h('p', { class: 'error' }, `Couldn’t load the settings: ${error.message}`)));
  return card;
}

// ─── Links (store links: data/links.json) ───────────────────────────

function aliasOwners(catalogue) {
  const map = new Map();
  for (const entry of catalogue.amiibo) for (const alias of entry.aliases || []) map.set(alias, entry.id);
  return map;
}

/** Links grouped by the amiibo's current id (a link added under a temporary id follows its alias). */
function linksByAmiibo(file, catalogue) {
  const aliases = aliasOwners(catalogue);
  const map = new Map();
  for (const item of file.links) {
    const id = aliases.get(item.amiiboId) ?? item.amiiboId;
    if (!map.has(id)) map.set(id, new Map());
    map.get(id).set(item.retailerId, item);
  }
  return map;
}

async function loadLinks() {
  const file = await fileJson(LINKS_FILE);
  if (!file || !Array.isArray(file.links) || !Array.isArray(file.retailers)) throw new Error(`${LINKS_FILE} is missing or unreadable.`);
  return file;
}

function linkStatusPill(item) {
  if (!item) return pill('—');
  const [text, kind] = LINK_STATUS[item.directStatus] || [item.directStatus, ''];
  return pill(text, kind);
}

function linksText(file) {
  return `${JSON.stringify(file, null, 2)}\n`;
}

async function showLinks(id) {
  loading('Loading store links…');
  const [catalogue, file] = await Promise.all([loadCatalogue(), loadLinks()]);
  if (id) return showLinkEntry(decodeURIComponent(id), catalogue, file);
  const byAmiibo = linksByAmiibo(file, catalogue);
  const retailers = file.retailers;
  const search = h('input', { type: 'search', placeholder: 'Search name, id, series…', autocomplete: 'off' });
  const filter = h('select', {},
    h('option', { value: 'recent' }, 'Figures from the last 2 years'),
    h('option', { value: 'linked' }, 'With links'),
    h('option', { value: 'gaps' }, 'With links, missing a store'),
    h('option', { value: 'none' }, 'No links'),
    h('option', { value: 'trouble' }, 'Suspect or broken'),
    h('option', { value: 'all' }, 'All amiibo'));
  const body = h('tbody');
  const count = h('span', { class: 'muted small' });
  const since = new Date(Date.now() - 2 * 365 * 86400000).toISOString().slice(0, 10);
  const newest = (entry) => REGIONS.map((r) => entry.release[r]).filter(Boolean).sort()[0] || '';
  const render = () => {
    const q = search.value.trim().toLowerCase();
    const matches = catalogue.amiibo.filter((entry) => {
      const links = byAmiibo.get(entry.id);
      const n = links ? links.size : 0;
      if (filter.value === 'recent' && !(entry.type === 'Figure' && (entry.id.startsWith('ob-') || newest(entry) >= since))) return false;
      if (filter.value === 'linked' && !n) return false;
      if (filter.value === 'gaps' && !(n && n < retailers.length)) return false;
      if (filter.value === 'none' && n) return false;
      if (filter.value === 'trouble' && ![...(links?.values() || [])].some((item) => item.directStatus === 'suspect' || item.directStatus === 'broken')) return false;
      if (!q) return true;
      return `${entry.name} ${entry.id} ${entry.amiiboSeries} ${entry.gameSeries}`.toLowerCase().includes(q);
    }).sort((a, b) => newest(b).localeCompare(newest(a)) || a.name.localeCompare(b.name));
    const total = [...byAmiibo.values()].reduce((sum, links) => sum + links.size, 0);
    count.textContent = `${matches.length} amiibo shown · ${total} links for ${byAmiibo.size} amiibo in all`;
    body.replaceChildren(...matches.slice(0, 200).map((entry) => {
      const links = byAmiibo.get(entry.id) || new Map();
      return h('tr', { class: 'clickable', onclick: () => showTab(`links/${encodeURIComponent(entry.id)}`, entry.id) },
        h('td', {}, amiiboImage(entry)),
        h('td', {}, h('strong', {}, entry.name), h('div', { class: 'small muted' }, `${entry.amiiboSeries} · ${newest(entry) || 'no date'}`)),
        h('td', {}, h('code', { class: 'small' }, entry.id)),
        ...retailers.map((retailer) => h('td', {}, linkStatusPill(links.get(retailer.id)))));
    }));
  };
  search.addEventListener('input', render);
  filter.addEventListener('change', render);
  view(
    h('div', { class: 'card stack' },
      h('h2', {}, 'Store links'),
      h('p', { class: 'small muted' }, 'The “Where to buy” buttons in the app. Pick an amiibo to add, change or remove its links; every change opens a pull request you merge in Review. The weekly check marks a link suspect after one failed check and broken (hidden in the app) after two; stores often block the check, which changes nothing.'),
      h('div', { class: 'row' }, h('div', { class: 'grow' }, search), h('div', {}, filter)),
      h('div', { class: 'row spread' }, count,
        h('div', { class: 'row' },
          h('button', { type: 'button', class: 'ghost', onclick: () => showTab('tools/linktool') }, 'Link Tool'),
          h('button', { type: 'button', class: 'ghost', onclick: () => { state.catalogue = null; showTab('links'); } }, 'Reload')))),
    h('div', { class: 'card table-wrap' }, h('table', { class: 'list-table' },
      h('thead', {}, h('tr', {},
        h('th', {}, 'Picture'), h('th', {}, 'amiibo'), h('th', {}, 'ID'),
        ...retailers.map((retailer) => h('th', {}, h('span', { class: 'store-head' }, storeLogo(retailer, 20), retailer.name))))),
      body)),
  );
  render();
  search.focus();
}

function showLinkEntry(id, catalogue, file) {
  const entry = catalogue.amiibo.find((item) => item.id === id);
  if (!entry) throw new Error(`No amiibo with id ${id}.`);
  const current = linksByAmiibo(file, catalogue).get(entry.id) || new Map();
  const forms = file.retailers.map((retailer) => {
    const item = current.get(retailer.id) || null;
    const direct = h('input', { value: item?.directUrl || '', placeholder: `Paste the ${retailer.name} product page`, autocomplete: 'off', spellcheck: 'false' });
    const affiliate = h('input', { value: item?.affiliateUrl || '', placeholder: 'Affiliate link (optional, once the program approves)', autocomplete: 'off', spellcheck: 'false' });
    const remove = item ? h('input', { type: 'checkbox' }) : null;
    const parsed = h('div', { class: 'small muted' });
    const showParsed = () => {
      if (!direct.value.trim()) return (parsed.textContent = item ? 'Empty: tick “Remove” to delete this link.' : '');
      const result = parseStoreUrl(direct.value, retailer);
      parsed.replaceChildren(result.error ? h('span', { class: 'error' }, result.error) : h('span', {}, 'Saves as ', link(result.directUrl, result.directUrl), ` · product id ${result.productId}`));
    };
    direct.addEventListener('input', showParsed);
    showParsed();
    const node = h('div', { class: 'card stack' },
      h('div', { class: 'row spread' },
        h('h3', { class: 'store-title' }, storeLogo(retailer, 28), retailer.name),
        item ? h('div', { class: 'row small' }, linkStatusPill(item), item.verifiedAt ? h('span', { class: 'muted' }, `last ok ${item.verifiedAt}`) : null) : pill('no link')),
      item ? h('div', { class: 'small' }, 'Now: ', link(item.directUrl, item.directUrl), item.affiliateUrl ? h('div', {}, 'Affiliate: ', link(item.affiliateUrl, item.affiliateUrl), ' ', linkStatusPill({ directStatus: item.affiliateStatus })) : null) : null,
      h('label', {}, 'Product page', direct), parsed,
      h('label', {}, 'Affiliate link', affiliate),
      remove ? h('label', { class: 'check' }, remove, `Remove the ${retailer.name} link`) : null);
    return { retailer, item, direct, affiliate, remove, node };
  });

  const propose = async () => {
    const problems = [];
    const changes = [];
    for (const form of forms) {
      const { retailer, item } = form;
      if (form.remove?.checked) {
        changes.push({ retailer, kind: 'removed', before: item, after: null });
        continue;
      }
      const directText = form.direct.value.trim();
      const affiliateText = form.affiliate.value.trim();
      if (!directText) {
        if (affiliateText) problems.push(`${retailer.name}: add the product page too.`);
        continue;
      }
      const parsed = parseStoreUrl(directText, retailer);
      if (parsed.error) { problems.push(`${retailer.name}: ${parsed.error}`); continue; }
      const aff = checkAffiliateUrl(affiliateText, retailer);
      if (aff.error) { problems.push(`${retailer.name}: ${aff.error}`); continue; }
      if (item && item.directUrl === parsed.directUrl && (item.affiliateUrl || null) === aff.url) continue;
      const after = {
        amiiboId: item?.amiiboId || entry.id,
        retailerId: retailer.id,
        productId: parsed.productId,
        directUrl: parsed.directUrl,
        affiliateUrl: aff.url,
        directStatus: item && item.directUrl === parsed.directUrl ? item.directStatus : 'unverified',
        affiliateStatus: item && item.affiliateUrl === aff.url ? item.affiliateStatus : 'unverified',
        verifiedAt: item && item.directUrl === parsed.directUrl ? item.verifiedAt : null,
        method: 'manual',
      };
      changes.push({ retailer, kind: item ? 'changed' : 'added', before: item, after });
    }
    if (problems.length) return toast(problems.join(' '), true);
    if (!changes.length) return toast('Nothing changed.');
    const lines = changes.map(({ retailer, kind, before, after }) => (kind === 'added'
      ? `${retailer.name}: new ${after.directUrl}${after.affiliateUrl ? ` (affiliate ${after.affiliateUrl})` : ''}`
      : kind === 'removed'
        ? `${retailer.name}: remove ${before.directUrl}`
        : `${retailer.name}: ${before.directUrl === after.directUrl ? '' : `${before.directUrl} → ${after.directUrl}`}${(before.affiliateUrl || null) !== after.affiliateUrl ? `${before.directUrl === after.directUrl ? '' : '; '}affiliate ${before.affiliateUrl || '(none)'} → ${after.affiliateUrl || '(none)'}` : ''}`));
    const changesExisting = changes.some((change) => change.kind === 'changed'
      && (change.before.directUrl !== change.after.directUrl || (change.before.affiliateUrl && change.before.affiliateUrl !== change.after.affiliateUrl)));
    const removes = changes.some((change) => change.kind === 'removed');
    const labels = [changesExisting && 'allow-changes', removes && 'allow-removals'].filter(Boolean);
    if (!(await confirmDialog(`Propose store links for ${entry.name}?`, [h('pre', {}, lines.join('\n')), labels.length ? `Labels so the Guard accepts it: ${labels.join(', ')}.` : 'Only adds links.'], 'Open pull request'))) return;
    try {
      const fresh = await loadLinks(); // edit the latest main, not the copy loaded earlier
      const freshById = linksByAmiibo(fresh, catalogue).get(entry.id) || new Map();
      for (const change of changes) {
        const existing = freshById.get(change.retailer.id);
        if (change.kind === 'added' && existing) throw new Error(`${change.retailer.name} already has a link now. Reload and try again.`);
        if (change.kind !== 'added' && (!existing || existing.directUrl !== change.before.directUrl)) throw new Error(`The ${change.retailer.name} link changed since you opened this page. Reload and try again.`);
        if (change.kind === 'removed') fresh.links.splice(fresh.links.indexOf(existing), 1);
        else if (change.kind === 'changed') fresh.links[fresh.links.indexOf(existing)] = change.after;
        else fresh.links.push(change.after);
      }
      const pr = await proposeChange({
        branch: `admin/links-${entry.id}-${stamp()}`,
        title: `Store links for ${entry.name}`,
        body: `Edited in the dashboard by @${state.user.login}.\n\n${lines.map((line) => `- ${line}`).join('\n')}`,
        files: [{ path: LINKS_FILE, text: linksText(fresh) }],
        labels,
      });
      toast(`Opened #${pr.number}. Merge it in Review.`);
      showTab('review');
    } catch (error) {
      toast(`Couldn’t open the pull request: ${error.message}`, true);
    }
  };

  view(
    h('div', { class: 'card' },
      h('div', { class: 'row spread' },
        h('div', { class: 'row' }, amiiboImage(entry, 'big-thumb'),
          h('div', {}, h('h2', {}, entry.name), h('code', {}, entry.id),
            h('div', { class: 'small muted' }, `${entry.amiiboSeries} · ${entry.type}`))),
        h('button', { type: 'button', class: 'ghost', onclick: () => showTab('links') }, 'Back')),
      h('p', { class: 'small muted' }, 'Paste the store’s own product page for the official Nintendo product (not a reseller or import listing). Tracking and review tails are removed; the product id is read from the address.')),
    ...forms.map((form) => form.node),
    h('div', { class: 'card row' },
      h('button', { type: 'button', onclick: propose }, 'Propose these changes'),
      h('span', { class: 'small muted' }, 'Opens a pull request. Nothing goes live until you merge it in Review.')),
  );
}

/** What a pull request does to the store links: added, changed and removed, per amiibo and store. */
async function prLinkChanges(pr) {
  const compare = await gh(repoPath(`/compare/main...${pr.head.sha}?per_page=1`));
  const baseSha = compare.merge_base_commit.sha;
  const [base, head, catalogue] = await Promise.all([
    fileJson(LINKS_FILE, baseSha),
    fileJson(LINKS_FILE, pr.head.sha),
    fileJson('data/catalogue.json', pr.head.sha),
  ]);
  return diffLinks(base || { links: [] }, head || { links: [] }, catalogue || { amiibo: [] });
}

function diffLinks(base, head, catalogue) {
  const key = (item) => `${item.amiiboId}/${item.retailerId}`;
  const before = new Map(base.links.map((item) => [key(item), item]));
  const after = new Map(head.links.map((item) => [key(item), item]));
  const aliases = aliasOwners(catalogue);
  const byId = new Map(catalogue.amiibo.map((entry) => [entry.id, entry]));
  const stores = new Map([...(base.retailers || []), ...(head.retailers || [])].map((retailer) => [retailer.id, retailer.name]));
  const rows = [];
  for (const [k, item] of after) {
    const old = before.get(k);
    if (!old) rows.push({ kind: 'added', item, old: null });
    else if (old.directUrl !== item.directUrl || (old.affiliateUrl || null) !== (item.affiliateUrl || null)) rows.push({ kind: 'changed', item, old });
  }
  for (const [k, old] of before) if (!after.has(k)) rows.push({ kind: 'removed', item: null, old });
  for (const row of rows) {
    const id = (row.item || row.old).amiiboId;
    row.entry = byId.get(aliases.get(id) ?? id) || null;
    row.store = stores.get((row.item || row.old).retailerId) || (row.item || row.old).retailerId;
  }
  rows.sort((a, b) => (a.entry?.name || '').localeCompare(b.entry?.name || '') || a.store.localeCompare(b.store));
  return rows;
}

function linkChangesView(rows) {
  const kinds = { added: ['New', 'ok'], changed: ['Changed', 'warn'], removed: ['Removed', 'error'] };
  const urls = (item) => (item
    ? h('div', { class: 'small' }, link(item.directUrl, item.directUrl), item.affiliateUrl ? h('div', {}, 'affiliate: ', link(item.affiliateUrl, item.affiliateUrl)) : null)
    : h('span', { class: 'muted small' }, '—'));
  return h('div', { class: 'table-wrap' }, h('table', {},
    h('thead', {}, h('tr', {}, h('th', {}, ''), h('th', {}, 'Amiibo'), h('th', {}, 'Store'), h('th', {}, 'Now'), h('th', {}, 'After merge'))),
    h('tbody', {}, rows.map((row) => h('tr', {},
      h('td', {}, pill(...kinds[row.kind])),
      h('td', {}, row.entry ? h('div', { class: 'row' }, amiiboImage(row.entry), h('div', {}, h('strong', {}, row.entry.name), h('div', { class: 'small muted' }, row.entry.amiiboSeries))) : h('code', {}, (row.item || row.old).amiiboId)),
      h('td', {}, row.store),
      h('td', {}, urls(row.old)),
      h('td', {}, urls(row.item)))))));
}
