/* ========================================================================
   store.js — Data persistence layer (localStorage)
   ======================================================================== */

const Store = (() => {
  const KEY = 'epargne.v1';
  const VERSION = 1;

  const DEFAULT_CATEGORIES = [
    { id: 'cat-food',    name: 'Alimentation', emoji: '🛒', color: '#ff8e54', isDefault: true },
    { id: 'cat-resto',   name: 'Restaurant',   emoji: '🍽️', color: '#ff5fa2', isDefault: true },
    { id: 'cat-sport',   name: 'Sport',        emoji: '🏋️', color: '#4adba0', isDefault: true },
    { id: 'cat-trans',   name: 'Transport',    emoji: '🚗', color: '#4a9eff', isDefault: true },
    { id: 'cat-loisir',  name: 'Loisirs',      emoji: '🎮', color: '#b389ff', isDefault: true },
    { id: 'cat-sante',   name: 'Santé',        emoji: '💊', color: '#ff7eb9', isDefault: true },
    { id: 'cat-maison',  name: 'Maison',       emoji: '🏠', color: '#ffb84d', isDefault: true },
    { id: 'cat-shop',    name: 'Shopping',     emoji: '🛍️', color: '#c89bff', isDefault: true },
    { id: 'cat-cadeau',  name: 'Cadeaux',      emoji: '🎁', color: '#ff5c7a', isDefault: true },
    { id: 'cat-voyage',  name: 'Voyage',       emoji: '✈️', color: '#5dcaa5', isDefault: true },
    { id: 'cat-tech',    name: 'Tech',         emoji: '💻', color: '#7f77dd', isDefault: true },
    { id: 'cat-divers',  name: 'Divers',       emoji: '📦', color: '#888780', isDefault: true }
  ];

  const ACCOUNT_COLORS = [
    '#b389ff', '#ff7eb9', '#ff9d6c', '#4adba0',
    '#4a9eff', '#ffb84d', '#ff5c7a', '#5dcaa5'
  ];

  const initial = () => ({
    version: VERSION,
    currentAccountId: null,
    accounts: [],
    transactions: [],
    categories: structuredClone(DEFAULT_CATEGORIES)
  });

  let state = null;
  const listeners = new Set();

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) { state = initial(); return; }
      const parsed = JSON.parse(raw);
      // basic migration / sanity
      state = Object.assign(initial(), parsed);
      if (!Array.isArray(state.accounts)) state.accounts = [];
      if (!Array.isArray(state.transactions)) state.transactions = [];
      if (!Array.isArray(state.categories) || state.categories.length === 0) {
        state.categories = structuredClone(DEFAULT_CATEGORIES);
      }
    } catch (e) {
      console.warn('Store load failed, resetting', e);
      state = initial();
    }
  }

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {
      console.error('Store save failed', e);
    }
    listeners.forEach(fn => { try { fn(); } catch (_) {} });
  }

  function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }

  // ---- ID generator ----
  function uid(prefix = '') {
    return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  // ---- Accounts ----
  function getAccounts() { return state.accounts.slice(); }
  function getCurrentAccount() {
    return state.accounts.find(a => a.id === state.currentAccountId) || state.accounts[0] || null;
  }
  function setCurrentAccount(id) {
    if (state.accounts.find(a => a.id === id)) {
      state.currentAccountId = id;
      save();
    }
  }
  function addAccount({ name, color, bankAppUrl }) {
    const account = {
      id: uid('acc-'),
      name: (name || 'Compte').trim(),
      color: color || ACCOUNT_COLORS[state.accounts.length % ACCOUNT_COLORS.length],
      bankAppUrl: (bankAppUrl || '').trim(),
      createdAt: new Date().toISOString()
    };
    state.accounts.push(account);
    if (!state.currentAccountId) state.currentAccountId = account.id;
    save();
    return account;
  }
  function updateAccount(id, patch) {
    const a = state.accounts.find(x => x.id === id);
    if (!a) return;
    Object.assign(a, patch);
    save();
  }
  function deleteAccount(id) {
    state.accounts = state.accounts.filter(a => a.id !== id);
    state.transactions = state.transactions.filter(t => t.accountId !== id);
    if (state.currentAccountId === id) {
      state.currentAccountId = state.accounts[0]?.id || null;
    }
    save();
  }

  // ---- Transactions ----
  function getTransactions(accountId) {
    accountId = accountId || state.currentAccountId;
    return state.transactions
      .filter(t => t.accountId === accountId)
      .slice()
      .sort((a, b) => (b.date < a.date ? -1 : b.date > a.date ? 1 : (b.createdAt || '').localeCompare(a.createdAt || '')));
  }
  function addTransaction(tx) {
    const t = {
      id: uid('tx-'),
      accountId: tx.accountId || state.currentAccountId,
      type: tx.type === 'deposit' ? 'deposit' : 'withdrawal',
      totalAmount: round2(Math.abs(Number(tx.totalAmount) || 0)),
      date: tx.date || todayISO(),
      label: (tx.label || '').trim(),
      note: (tx.note || '').trim(),
      splits: Array.isArray(tx.splits) ? tx.splits.map(s => ({
        id: s.id || uid('sp-'),
        amount: round2(Math.abs(Number(s.amount) || 0)),
        categoryId: s.categoryId || null,
        label: (s.label || '').trim()
      })) : [],
      createdAt: new Date().toISOString()
    };
    state.transactions.push(t);
    save();
    return t;
  }
  function updateTransaction(id, patch) {
    const t = state.transactions.find(x => x.id === id);
    if (!t) return;
    Object.assign(t, patch);
    if (patch.totalAmount != null) t.totalAmount = round2(Math.abs(Number(patch.totalAmount) || 0));
    if (Array.isArray(patch.splits)) {
      t.splits = patch.splits.map(s => ({
        id: s.id || uid('sp-'),
        amount: round2(Math.abs(Number(s.amount) || 0)),
        categoryId: s.categoryId || null,
        label: (s.label || '').trim()
      }));
    }
    save();
  }
  function deleteTransaction(id) {
    state.transactions = state.transactions.filter(t => t.id !== id);
    save();
  }
  function getTransaction(id) {
    return state.transactions.find(t => t.id === id) || null;
  }

  // ---- Categories ----
  function getCategories() { return state.categories.slice(); }
  function getCategory(id) { return state.categories.find(c => c.id === id) || null; }
  function addCategory({ name, emoji, color }) {
    const c = {
      id: uid('cat-'),
      name: (name || 'Nouvelle').trim(),
      emoji: emoji || '🏷️',
      color: color || randomColor(),
      isDefault: false
    };
    state.categories.push(c);
    save();
    return c;
  }
  function deleteCategory(id) {
    const cat = state.categories.find(c => c.id === id);
    if (!cat || cat.isDefault) return false;
    // Reassign any splits using this category to "divers"
    const fallback = state.categories.find(c => c.id === 'cat-divers')?.id || null;
    state.transactions.forEach(t => {
      t.splits.forEach(s => {
        if (s.categoryId === id) s.categoryId = fallback;
      });
    });
    state.categories = state.categories.filter(c => c.id !== id);
    save();
    return true;
  }

  // ---- Stats ----
  function getBalance(accountId) {
    accountId = accountId || state.currentAccountId;
    let balance = 0;
    for (const t of state.transactions) {
      if (t.accountId !== accountId) continue;
      balance += (t.type === 'withdrawal' ? -t.totalAmount : t.totalAmount);
    }
    return round2(balance);
  }
  function getTotalWithdrawn(accountId, sinceDate, untilDate) {
    accountId = accountId || state.currentAccountId;
    let total = 0;
    for (const t of state.transactions) {
      if (t.accountId !== accountId) continue;
      if (t.type !== 'withdrawal') continue;
      if (sinceDate && t.date < sinceDate) continue;
      if (untilDate && t.date > untilDate) continue;
      total += t.totalAmount;
    }
    return round2(total);
  }
  function getMonthlyAverage(accountId) {
    accountId = accountId || state.currentAccountId;
    const txs = state.transactions.filter(t => t.accountId === accountId && t.type === 'withdrawal');
    if (txs.length === 0) return 0;
    const dates = txs.map(t => t.date).sort();
    const first = new Date(dates[0]);
    const last = new Date();
    const monthsSpan = Math.max(
      1,
      (last.getFullYear() - first.getFullYear()) * 12 + (last.getMonth() - first.getMonth()) + 1
    );
    const total = txs.reduce((s, t) => s + t.totalAmount, 0);
    return round2(total / monthsSpan);
  }
  function getCategoryBreakdown(accountId, sinceDate, untilDate) {
    accountId = accountId || state.currentAccountId;
    const map = new Map(); // categoryId -> amount
    for (const t of state.transactions) {
      if (t.accountId !== accountId) continue;
      if (t.type !== 'withdrawal') continue;
      if (sinceDate && t.date < sinceDate) continue;
      if (untilDate && t.date > untilDate) continue;
      if (!t.splits || t.splits.length === 0) {
        // No splits — bucket as "divers"
        map.set('cat-divers', (map.get('cat-divers') || 0) + t.totalAmount);
      } else {
        for (const s of t.splits) {
          const cid = s.categoryId || 'cat-divers';
          map.set(cid, (map.get(cid) || 0) + s.amount);
        }
      }
    }
    const items = [];
    map.forEach((amount, cid) => {
      const cat = getCategory(cid) || { id: cid, name: 'Divers', emoji: '📦', color: '#888' };
      items.push({ category: cat, amount: round2(amount) });
    });
    items.sort((a, b) => b.amount - a.amount);
    const total = items.reduce((s, i) => s + i.amount, 0);
    items.forEach(i => i.pct = total > 0 ? Math.round((i.amount / total) * 100) : 0);
    return { items, total: round2(total) };
  }
  function getMonthlyTotals(accountId, monthsBack = 6) {
    accountId = accountId || state.currentAccountId;
    const now = new Date();
    const buckets = [];
    for (let i = monthsBack - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = d.toISOString().slice(0, 7);
      buckets.push({ key, label: monthLabel(d), total: 0 });
    }
    for (const t of state.transactions) {
      if (t.accountId !== accountId) continue;
      if (t.type !== 'withdrawal') continue;
      const key = t.date.slice(0, 7);
      const b = buckets.find(x => x.key === key);
      if (b) b.total = round2(b.total + t.totalAmount);
    }
    return buckets;
  }

  // ---- Import / export ----
  function exportJSON() {
    return JSON.stringify(state, null, 2);
  }
  function importJSON(json) {
    try {
      const data = JSON.parse(json);
      if (!data || typeof data !== 'object') throw new Error('invalid');
      state = Object.assign(initial(), data);
      save();
      return true;
    } catch (e) {
      return false;
    }
  }
  function reset() {
    state = initial();
    save();
  }

  // ---- Utilities ----
  function round2(n) { return Math.round((n + Number.EPSILON) * 100) / 100; }
  function todayISO() { return new Date().toISOString().slice(0, 10); }
  function monthLabel(d) {
    return d.toLocaleDateString('fr-FR', { month: 'short' }).replace('.', '');
  }
  function randomColor() {
    const palette = ['#b389ff','#ff7eb9','#ff9d6c','#4adba0','#4a9eff','#ffb84d','#ff5c7a','#5dcaa5','#c89bff','#7f77dd'];
    return palette[Math.floor(Math.random() * palette.length)];
  }

  // ---- Boot ----
  load();

  return {
    VERSION,
    ACCOUNT_COLORS,
    subscribe,
    // accounts
    getAccounts, getCurrentAccount, setCurrentAccount,
    addAccount, updateAccount, deleteAccount,
    // tx
    getTransactions, addTransaction, updateTransaction, deleteTransaction, getTransaction,
    // categories
    getCategories, getCategory, addCategory, deleteCategory,
    // stats
    getBalance, getTotalWithdrawn, getMonthlyAverage, getCategoryBreakdown, getMonthlyTotals,
    // io
    exportJSON, importJSON, reset,
    // utils
    round2, todayISO
  };
})();
