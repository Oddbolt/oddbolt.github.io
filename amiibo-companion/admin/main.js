// Remote Admin: sign-in, tabs and start. Loaded last (TABS needs every page).
//
// Classic scripts sharing one global scope, loaded in order by index.html: lib, core,
// tools, review, catalogue, links, news, main. Top-level code may only use what an
// earlier file (or this one, above it) defines.
'use strict';

// ─── Sign in ────────────────────────────────────────────────────────

// The token lives in memory only. "Remember" saves it encrypted (AES-GCM, key from your
// passphrase via PBKDF2), so other pages on this site, which share its storage, can't use it.
const VAULT_KEY = 'admin.vault';
const IDLE_LOCK_MS = 30 * 60 * 1000;

const b64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const unb64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

async function vaultKey(passphrase, salt) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

async function saveVault(token, passphrase) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await vaultKey(passphrase, salt);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(token));
  storage('local')?.setItem(VAULT_KEY, JSON.stringify({ v: 1, salt: b64(salt), iv: b64(iv), ct: b64(ct) }));
}

async function openVault(passphrase) {
  const vault = JSON.parse(storage('local')?.getItem(VAULT_KEY) || 'null');
  if (!vault) throw new Error('Nothing saved on this device.');
  const key = await vaultKey(passphrase, unb64(vault.salt));
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(vault.iv) }, key, unb64(vault.ct));
    return new TextDecoder().decode(plain);
  } catch {
    throw new Error('Wrong passphrase.');
  }
}

function forgetVault() {
  storage('local')?.removeItem(VAULT_KEY);
}

// The old token-expiry prompt saved a date here; it's no longer used.
storage('local')?.removeItem('admin.tokenExpires');

async function signIn(token, repo) {
  state.token = token;
  state.repo = repo;
  const [user, info] = await Promise.all([gh('/user'), gh(repoPath())]);
  if (!info.private) throw new Error('That repository is public. This dashboard is for the private data repository.');
  if (!info.permissions?.push) throw new Error('This token cannot write to the repository.');
  state.user = user;
  storage('local')?.setItem('admin.repo', repo);
  $('#signin').hidden = true;
  $('#unlock').hidden = true;
  $('#tabs').hidden = false;
  $('#signout').hidden = false;
  startIdleLock();
  showTab(location.hash.slice(1) || 'home');
}

/** Forgets the token in memory after 30 minutes without use; the saved, encrypted copy stays. */
function startIdleLock() {
  let timer;
  const reset = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      state.token = '';
      location.reload();
    }, IDLE_LOCK_MS);
  };
  for (const event of ['pointerdown', 'keydown', 'scroll']) window.addEventListener(event, reset, { passive: true });
  reset();
}

function signOut() {
  forgetVault();
  state.token = '';
  state.catalogue = null;
  location.hash = '';
  location.reload();
}

// ─── Tabs ───────────────────────────────────────────────────────────

const TABS = { home: showHome, tools: showTools, review: showReview, catalogue: showCatalogue, links: showLinks, news: showNews, banner: showBanner, history: showHistory };

function showTab(name, ...args) {
  const [tab, ...rest] = name.split('/');
  if (args.length === 0 && rest.length) args = rest.map((part) => decodeURIComponent(part));
  if (!TABS[tab]) return showTab('home');
  state.tab = tab;
  document.body.dataset.tab = tab;
  for (const button of document.querySelectorAll('#tabs button')) {
    button.classList.toggle('active', button.dataset.tab === tab);
  }
  currentHash = name;
  if (location.hash.slice(1) !== name) history.replaceState(null, '', `#${name}`);
  Promise.resolve(TABS[tab](...args)).catch((error) => {
    view(h('div', { class: 'card' }, h('p', { class: 'error' }, String(error.message || error))));
  });
}

// ─── Start ──────────────────────────────────────────────────────────

/** Shorter passphrases can be guessed offline from a copied vault, even with PBKDF2. */
const MIN_PASSPHRASE = 12;

function start() {
  // Refuse to run inside a frame (another site could trick clicks such as Merge) or in a
  // window another page opened: that page keeps a handle on this one and, if it's on
  // oddbolt.github.io too, could read the token after you unlock. Links opened in a new
  // tab don't count (browsers open them without that handle).
  if (window.top !== window.self || window.opener) {
    $('#framed').hidden = false;
    return;
  }
  // Older versions saved the token in plain text; remove it.
  for (const kind of ['local', 'session']) storage(kind)?.removeItem('admin.token');

  $('#repo').value = storage('local')?.getItem('admin.repo') || '';
  for (const button of document.querySelectorAll('#tabs button')) {
    button.addEventListener('click', () => showTab(button.dataset.tab));
  }
  $('#signout').addEventListener('click', signOut);
  $('#remember').addEventListener('change', () => ($('#new-passphrase-row').hidden = !$('#remember').checked));

  const submit = async () => {
    const token = $('#token').value.trim();
    const repo = $('#repo').value.trim();
    const remember = $('#remember').checked;
    const passphrase = $('#new-passphrase').value;
    $('#signin-error').textContent = '';
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) return ($('#signin-error').textContent = 'Enter the repository as owner/name.');
    if (!token) return ($('#signin-error').textContent = 'Enter a token.');
    if (remember && passphrase.length < MIN_PASSPHRASE) return ($('#signin-error').textContent = `Choose a passphrase of at least ${MIN_PASSPHRASE} characters (a few words works well).`);
    try {
      await signIn(token, repo);
      if (remember) await saveVault(token, passphrase);
      $('#token').value = '';
      $('#new-passphrase').value = '';
    } catch (error) {
      state.token = '';
      $('#signin-error').textContent = error.status === 401 ? 'GitHub rejected the token.' : error.status === 404 ? 'Repository not found, or the token can’t see it.' : String(error.message || error);
    }
  };
  $('#signin-button').addEventListener('click', submit);
  $('#token').addEventListener('keydown', (event) => event.key === 'Enter' && submit());

  const unlock = async () => {
    $('#unlock-error').textContent = '';
    $('#unlock-button').disabled = true;
    try {
      const passphrase = $('#passphrase').value;
      const token = await openVault(passphrase);
      $('#passphrase').value = '';
      await signIn(token, storage('local')?.getItem('admin.repo') || '');
      if (passphrase.length < MIN_PASSPHRASE) {
        toast(`Your passphrase is under ${MIN_PASSPHRASE} characters, which can be guessed offline. Sign out, then sign in with “Remember” and a longer one.`, true);
      }
    } catch (error) {
      state.token = '';
      $('#unlock-error').textContent = error.status === 401 ? 'GitHub rejected the saved token (expired?). Use a different token.' : String(error.message || error);
    } finally {
      $('#unlock-button').disabled = false;
    }
  };
  $('#unlock-button').addEventListener('click', unlock);
  $('#passphrase').addEventListener('keydown', (event) => event.key === 'Enter' && unlock());
  $('#forget-button').addEventListener('click', () => {
    forgetVault();
    $('#unlock').hidden = true;
    $('#signin').hidden = false;
  });

  window.addEventListener('hashchange', () => {
    if (state.token && location.hash.slice(1) !== currentHash) showTab(location.hash.slice(1) || 'home');
  });

  const hasVault = Boolean(storage('local')?.getItem(VAULT_KEY)) && Boolean(storage('local')?.getItem('admin.repo'));
  $(hasVault ? '#unlock' : '#signin').hidden = false;
  if (hasVault) $('#passphrase').focus();
}
start();
