/* =========================================================
   KIOSK DATA LAYER
   Two places the kiosk can keep its data:

   1. SERVER mode — when the kiosk is served by the Ubuntu server
      (Apache + PHP + MariaDB, see deploy/). Staff log in, and every
      sale is saved in the MariaDB database through server/*.php.

   2. LOCAL mode — when no server is found (e.g. the Vercel preview).
      Data is kept in the browser's IndexedDB. No login.

   The rest of the app calls the same functions either way.
   ========================================================= */
(function () {
  'use strict';

  const API = 'server/';
  let mode = 'local';

  /* ---------- Server (PHP + MariaDB) ---------- */

  class AuthError extends Error {}

  async function api(path, body) {
    const opts = { credentials: 'same-origin', headers: { Accept: 'application/json' } };
    if (body) {
      opts.method = 'POST';
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    let res;
    try { res = await fetch(API + path, opts); } catch (e) { throw new Error('Cannot reach the server. Check the network.'); }
    let data = null;
    if ((res.headers.get('Content-Type') || '').includes('application/json')) data = await res.json().catch(() => null);
    if (res.status === 401 && path !== 'auth.php') throw new AuthError('Your session ended. Please log in again.');
    if (!res.ok || !data || !data.ok) throw new Error((data && data.error) || 'Server error (' + res.status + ').');
    return data;
  }

  // Detects the server and returns the logged-in user, if any.
  async function init() {
    try {
      const res = await fetch(API + 'auth.php', { credentials: 'same-origin', headers: { Accept: 'application/json' } });
      const data = (res.headers.get('Content-Type') || '').includes('application/json') ? await res.json() : null;
      if (data && data.server) {
        mode = 'server';
        return { mode, user: data.ok ? data.user : null };
      }
    } catch (e) { /* no server: local mode */ }
    mode = 'local';
    return { mode, user: null };
  }

  async function login(username, password) {
    return (await api('auth.php', { action: 'login', username, password })).user;
  }
  async function logout() {
    try { await api('auth.php', { action: 'logout' }); } catch (e) { /* already logged out */ }
  }

  const fromServer = (t) => ({ ...t, date: new Date(t.date) });

  /* ---------- Local (IndexedDB) ---------- */

  const DB_NAME = 'campus-pos-kiosk';
  const LEGACY_TXN_KEY = 'campus-store-pos:txn-seq';   // old localStorage counter, migrated once
  const memory = { products: null, transactions: [], seq: 0 };
  let dbPromise = null;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) { reject(new Error('IndexedDB not supported')); return; }
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('products')) db.createObjectStore('products', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('transactions')) db.createObjectStore('transactions', { keyPath: 'number' }).createIndex('date', 'date');
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('Database blocked'));
    });
    dbPromise.catch(() => {});
    return dbPromise;
  }
  const done = (req) => new Promise((resolve, reject) => { req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });
  const committed = (tx) => new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
  });

  async function localProducts(defaults) {
    try {
      const db = await open();
      const all = await done(db.transaction('products').objectStore('products').getAll());
      if (all.length > 0) {
        const order = defaults.map((p) => p.id);
        return all.sort((a, b) => (order.indexOf(a.id) + 1 || 999) - (order.indexOf(b.id) + 1 || 999));
      }
      const tx = db.transaction('products', 'readwrite');
      defaults.forEach((p) => tx.objectStore('products').put(p));
      await committed(tx);
      return defaults.slice();
    } catch (e) {
      memory.products = memory.products || defaults.slice();
      return memory.products;
    }
  }

  async function localNextSeq() {
    let legacy = 0;
    try { legacy = parseInt(localStorage.getItem(LEGACY_TXN_KEY), 10) || 0; } catch (e) { /* ignore */ }
    try {
      const db = await open();
      const tx = db.transaction('meta', 'readwrite');
      const store = tx.objectStore('meta');
      const row = await done(store.get('txnSeq'));
      const seq = Math.max(row ? row.value : 0, legacy, memory.seq) + 1;
      store.put({ key: 'txnSeq', value: seq });
      await committed(tx);
      return (memory.seq = seq);
    } catch (e) {
      return (memory.seq = Math.max(memory.seq, legacy) + 1);
    }
  }

  async function localSave(t) {
    const record = { ...t, date: t.date.toISOString() };
    try {
      const db = await open();
      const tx = db.transaction('transactions', 'readwrite');
      tx.objectStore('transactions').put(record);
      await committed(tx);
      return true;
    } catch (e) {
      memory.transactions.push(record);
      return false;
    }
  }

  async function localList() {
    let rows;
    try {
      const db = await open();
      rows = (await done(db.transaction('transactions').objectStore('transactions').getAll())).concat(memory.transactions);
    } catch (e) {
      rows = memory.transactions.slice();
    }
    return rows.map((r) => ({ ...r, date: new Date(r.date) })).sort((a, b) => b.date - a.date);
  }

  /* ---------- Public functions (same for both modes) ---------- */

  async function loadProducts(defaults) {
    if (mode === 'server') {
      const list = (await api('products.php')).products;
      // Photos/icons fall back to the defaults if the database row has none.
      return list.map((p) => ({ ...(defaults.find((d) => d.id === p.id) || {}), ...p }));
    }
    return localProducts(defaults);
  }

  // Records a completed sale and returns the saved transaction.
  // sale = { method: 'cash'|'qr'|'card', amountPaid, items: [{id, name, price, qty}], total }
  async function recordSale(sale) {
    if (mode === 'server') {
      const res = await api('sales.php', {
        method: sale.method,
        amountPaid: sale.amountPaid,
        items: sale.items.map((l) => ({ id: l.id, qty: l.qty }))
      });
      return { ...fromServer(res.sale), saved: true };
    }
    const seq = await localNextSeq();
    const t = {
      number: 'TXN-' + new Date().getFullYear() + '-' + String(seq).padStart(5, '0'),
      date: new Date(),
      method: sale.method,
      items: sale.items.map((l) => ({ ...l })),
      total: sale.total,
      amountPaid: sale.amountPaid,
      change: sale.amountPaid - sale.total
    };
    t.saved = await localSave(t);
    return t;
  }

  async function listTransactions() {
    if (mode === 'server') return (await api('sales.php')).sales.map(fromServer);
    return localList();
  }

  function requestPersistence() {
    if (mode === 'local' && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  }

  window.KioskDB = {
    init, login, logout, loadProducts, recordSale, listTransactions, requestPersistence, AuthError,
    get mode() { return mode; }
  };
})();
