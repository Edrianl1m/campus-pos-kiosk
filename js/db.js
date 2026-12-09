/* =========================================================
   KIOSK DATABASE (IndexedDB)
   A small database built into the browser. No server, no account,
   and it keeps working offline like the rest of the kiosk.

   Object stores ("tables"):
     products      key: id      the menu (seeded from the default list on first run)
     transactions  key: number  every completed sale, with its items
     meta          key: key     counters, e.g. the transaction sequence

   If IndexedDB is unavailable (private mode, blocked storage),
   every function falls back to memory so the kiosk still works.
   ========================================================= */
(function () {
  'use strict';

  const DB_NAME = 'campus-pos-kiosk';
  const DB_VERSION = 1;
  const LEGACY_TXN_KEY = 'campus-store-pos:txn-seq';   // old localStorage counter, migrated once

  let dbPromise = null;
  const memory = { products: null, transactions: [], seq: 0 };

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) { reject(new Error('IndexedDB not supported')); return; }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('products')) db.createObjectStore('products', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('transactions')) {
          const t = db.createObjectStore('transactions', { keyPath: 'number' });
          t.createIndex('date', 'date');
        }
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('Database blocked'));
    });
    dbPromise.catch(() => {});   // callers handle the fallback
    return dbPromise;
  }

  // Wraps a request or transaction in a promise.
  const done = (req) => new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  const committed = (tx) => new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
  });

  /* ---------- Products ---------- */

  // Returns the menu from the database. On first run, saves the defaults.
  async function loadProducts(defaults) {
    try {
      const db = await open();
      const all = await done(db.transaction('products').objectStore('products').getAll());
      if (all.length > 0) {
        const order = defaults.map((p) => p.id);   // keep the original display order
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

  /* ---------- Transaction numbers ---------- */

  // Next number in the sequence, stored in the database so it survives reloads.
  async function nextSequence() {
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
      memory.seq = seq;
      return seq;
    } catch (e) {
      memory.seq = Math.max(memory.seq, legacy) + 1;
      return memory.seq;
    }
  }

  /* ---------- Sales ---------- */

  // Saves a completed sale. Returns true if it reached the database.
  async function saveTransaction(t) {
    const record = { ...t, date: t.date.toISOString(), items: t.items.map((l) => ({ ...l })) };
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

  // All saved sales, newest first, with dates turned back into Date objects.
  async function listTransactions() {
    let rows;
    try {
      const db = await open();
      rows = await done(db.transaction('transactions').objectStore('transactions').getAll());
      rows = rows.concat(memory.transactions);
    } catch (e) {
      rows = memory.transactions.slice();
    }
    return rows
      .map((r) => ({ ...r, date: new Date(r.date) }))
      .sort((a, b) => b.date - a.date);
  }

  async function clearTransactions() {
    memory.transactions = [];
    try {
      const db = await open();
      const tx = db.transaction('transactions', 'readwrite');
      tx.objectStore('transactions').clear();
      await committed(tx);
    } catch (e) { /* nothing stored */ }
  }

  // Asks the browser not to evict the database when space runs low.
  function requestPersistence() {
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  }

  window.KioskDB = { loadProducts, nextSequence, saveTransaction, listTransactions, clearTransactions, requestPersistence };
})();
