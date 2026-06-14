/* ========================================================================
   views.js — Rendering functions for each view
   ======================================================================== */

const Views = (() => {

  // ---- Formatting helpers ----
  const fmtEUR = new Intl.NumberFormat('fr-FR', {
    style: 'currency', currency: 'EUR', minimumFractionDigits: 2
  });
  function money(n, signed = false) {
    if (signed && n > 0) return '+' + fmtEUR.format(n);
    return fmtEUR.format(n);
  }
  function shortMoney(n) {
    const v = Math.round(n);
    if (Math.abs(v) >= 1000) return (v/1000).toFixed(v % 1000 === 0 ? 0 : 1).replace('.', ',') + 'k €';
    return v + ' €';
  }
  function fmtDate(iso) {
    if (!iso) return '';
    const d = new Date(iso + 'T00:00:00');
    const today = new Date(); today.setHours(0,0,0,0);
    const yest = new Date(today); yest.setDate(yest.getDate() - 1);
    const dDay = new Date(d); dDay.setHours(0,0,0,0);
    if (dDay.getTime() === today.getTime()) return "Aujourd'hui";
    if (dDay.getTime() === yest.getTime()) return 'Hier';
    return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: dDay.getFullYear() !== today.getFullYear() ? 'numeric' : undefined });
  }

  // ---- Top bar (current account) ----
  function renderTopBar() {
    const acc = Store.getCurrentAccount();
    const pill = document.getElementById('accountSelector');
    const nameEl = pill.querySelector('.account-name');
    const dotEl = pill.querySelector('.account-dot');
    if (!acc) {
      nameEl.textContent = 'Créer un compte';
      dotEl.style.background = 'var(--text-faint)';
    } else {
      nameEl.textContent = acc.name;
      dotEl.style.background = acc.color;
    }
  }

  // ---- Home view ----
  function renderHome() {
    const acc = Store.getCurrentAccount();
    const balance = acc ? Store.getBalance(acc.id) : 0;
    const balanceEl = document.getElementById('balanceAmount');
    const subEl = document.getElementById('balanceSub');

    if (!acc) {
      balanceEl.textContent = '—';
      balanceEl.classList.add('balanced');
      subEl.textContent = 'Aucun compte. Crée-en un pour démarrer.';
      document.getElementById('statToBalance').textContent = '—';
      document.getElementById('statMonthlyAvg').textContent = '—';
      document.getElementById('statThisMonth').textContent = '—';
      document.getElementById('recentList').innerHTML = emptyState('Crée un compte pour commencer à enregistrer tes virements.');
      return;
    }

    // Balance: negative when withdrawn money owed back
    const owed = Math.max(0, -balance);
    balanceEl.textContent = money(Math.abs(balance));
    balanceEl.classList.toggle('balanced', balance === 0);
    if (balance < 0) {
      subEl.textContent = `Tu as retiré ${money(owed)} de plus que ce que tu as remis`;
    } else if (balance > 0) {
      subEl.textContent = `Tu as remis ${money(balance)} de plus que retiré`;
    } else {
      subEl.textContent = 'Solde équilibré';
    }

    document.getElementById('statToBalance').textContent = owed > 0 ? shortMoney(owed) : '0 €';
    document.getElementById('statMonthlyAvg').textContent = shortMoney(Store.getMonthlyAverage(acc.id));

    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0,10);
    document.getElementById('statThisMonth').textContent = shortMoney(Store.getTotalWithdrawn(acc.id, monthStart));

    // Recent transactions (top 5)
    const txs = Store.getTransactions(acc.id).slice(0, 5);
    document.getElementById('recentList').innerHTML =
      txs.length === 0 ? emptyState('Aucun virement pour le moment.<br>Appuie sur « Nouveau virement » pour commencer.')
                       : txs.map(renderTxCard).join('');
    bindTxCards('recentList');
  }

  // ---- History view ----
  let _historyFilter = 'all';
  function renderHistory() {
    const acc = Store.getCurrentAccount();
    if (!acc) {
      document.getElementById('historyList').innerHTML = emptyState('Aucun compte.');
      return;
    }
    let txs = Store.getTransactions(acc.id);
    if (_historyFilter !== 'all') txs = txs.filter(t => t.type === _historyFilter);

    if (txs.length === 0) {
      document.getElementById('historyList').innerHTML = emptyState('Aucun virement à afficher.');
      return;
    }

    // Group by month
    const groups = new Map();
    for (const t of txs) {
      const key = t.date.slice(0, 7);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(t);
    }
    let html = '';
    for (const [key, list] of groups) {
      const d = new Date(key + '-01T00:00:00');
      const label = d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
      const monthTotal = list.reduce((s, t) => s + (t.type === 'withdrawal' ? t.totalAmount : -t.totalAmount), 0);
      html += `
        <div class="section-header" style="margin-top:18px;">
          <h2 style="font-size:14px; text-transform:uppercase; color:var(--text-muted); letter-spacing:0.05em;">${escapeHtml(label)}</h2>
          <span style="font-size:12px; color:var(--text-muted); font-variant-numeric:tabular-nums;">${monthTotal > 0 ? '−' : ''}${shortMoney(Math.abs(monthTotal))}</span>
        </div>`;
      html += list.map(renderTxCard).join('');
    }
    document.getElementById('historyList').innerHTML = html;
    bindTxCards('historyList');

    // Filter chips
    document.querySelectorAll('.filter-bar .chip').forEach(c => {
      c.classList.toggle('active', c.dataset.filter === _historyFilter);
    });
  }
  function setHistoryFilter(f) { _historyFilter = f; renderHistory(); }

  // ---- Transaction card ----
  function renderTxCard(t) {
    const isW = t.type === 'withdrawal';
    const sign = isW ? '−' : '+';
    const cls = isW ? 'neg' : 'pos';
    let icon = isW ? '↓' : '↑';
    let title = t.label || (isW ? 'Retrait' : 'Dépôt');

    // If splits exist, show their categories below
    let splitsHtml = '';
    if (t.splits && t.splits.length > 0) {
      splitsHtml = `<div class="tx-splits">${
        t.splits.map(s => {
          const cat = Store.getCategory(s.categoryId) || { emoji: '📦', name: 'Divers', color: '#888' };
          return `
            <div class="split-line">
              <span class="split-icon" style="background: ${cat.color}22; border-color: ${cat.color}55;">${escapeHtml(cat.emoji)}</span>
              <span class="split-label">${escapeHtml(s.label || cat.name)}</span>
              <span class="split-amount">${money(s.amount)}</span>
            </div>`;
        }).join('')
      }</div>`;
    }

    const noteHtml = t.note ? `<div class="tx-note">« ${escapeHtml(t.note)} »</div>` : '';

    return `
      <div class="tx" data-tx-id="${t.id}">
        <div class="tx-head">
          <div class="tx-icon">${icon}</div>
          <div class="tx-info">
            <div class="tx-title">${escapeHtml(title)}</div>
            <div class="tx-date">${fmtDate(t.date)}${t.splits && t.splits.length > 1 ? ` · ${t.splits.length} dépenses` : ''}</div>
          </div>
          <div class="tx-amount ${cls}">${sign}${money(t.totalAmount)}</div>
        </div>
        ${splitsHtml}
        ${noteHtml}
      </div>`;
  }

  function bindTxCards(containerId) {
    document.querySelectorAll(`#${containerId} .tx`).forEach(el => {
      el.addEventListener('click', () => {
        const id = el.dataset.txId;
        App.openTransferSheet(Store.getTransaction(id));
      });
    });
  }

  // ---- Stats view ----
  let _statsPeriod = 'month';
  function setStatsPeriod(p) { _statsPeriod = p; renderStats(); }

  function periodRange() {
    const now = new Date();
    if (_statsPeriod === 'all') return { since: null, until: null };
    let since;
    if (_statsPeriod === 'month') since = new Date(now.getFullYear(), now.getMonth(), 1);
    else if (_statsPeriod === '3months') since = new Date(now.getFullYear(), now.getMonth() - 2, 1);
    else if (_statsPeriod === 'year') since = new Date(now.getFullYear(), 0, 1);
    return { since: since.toISOString().slice(0,10), until: null };
  }

  function renderStats() {
    const acc = Store.getCurrentAccount();
    if (!acc) return;
    const { since, until } = periodRange();
    const total = Store.getTotalWithdrawn(acc.id, since, until);
    document.getElementById('kpiTotal').textContent = shortMoney(total);
    document.getElementById('kpiAvg').textContent = shortMoney(Store.getMonthlyAverage(acc.id));

    // Donut
    const breakdown = Store.getCategoryBreakdown(acc.id, since, until);
    const canvas = document.getElementById('categoryChart');
    const data = breakdown.items.map(i => ({
      label: i.category.name,
      value: i.amount,
      color: i.category.color
    }));
    ChartLib.donut(canvas, data, {
      size: 240,
      thickness: 32,
      centerText: shortMoney(breakdown.total),
      centerSub: 'total période'
    });

    // Legend
    const legend = document.getElementById('categoryLegend');
    if (breakdown.items.length === 0) {
      legend.innerHTML = `<div class="empty-state" style="padding: 14px;">Pas de dépense sur la période</div>`;
    } else {
      legend.innerHTML = breakdown.items.map(i => `
        <div class="legend-item">
          <span class="legend-swatch" style="background:${i.category.color}"></span>
          <span class="legend-label">${escapeHtml(i.category.emoji)} ${escapeHtml(i.category.name)}</span>
          <span class="legend-value">${money(i.amount)}</span>
          <span class="legend-pct">${i.pct}%</span>
        </div>
      `).join('');
    }

    // Monthly bars
    const monthly = Store.getMonthlyTotals(acc.id, 6);
    ChartLib.bars(document.getElementById('monthlyChart'), monthly.map(m => ({
      label: m.label, value: m.total
    })), { width: 320, height: 180, colorTop: '#ff7eb9', colorBottom: '#b389ff' });

    // Period tabs
    document.querySelectorAll('.period').forEach(p => {
      p.classList.toggle('active', p.dataset.period === _statsPeriod);
    });
  }

  // ---- Account list (sheet) ----
  function renderAccountList() {
    const acc = Store.getCurrentAccount();
    const list = document.getElementById('accountList');
    const accs = Store.getAccounts();
    if (accs.length === 0) {
      list.innerHTML = '';
      return;
    }
    list.innerHTML = accs.map(a => {
      const balance = Store.getBalance(a.id);
      const current = acc && acc.id === a.id;
      return `
        <button class="account-row ${current ? 'current' : ''}" data-acc-id="${a.id}">
          <span class="row-dot" style="background:${a.color}"></span>
          <span class="row-info">
            <span class="row-name">${escapeHtml(a.name)}</span>
            <span class="row-bal">${balance < 0 ? '−' : ''}${money(Math.abs(balance))}</span>
          </span>
          <span class="row-edit" data-edit-acc="${a.id}">✎</span>
        </button>
      `;
    }).join('');
  }

  // ---- Category grid (in transfer sheet) ----
  function renderCategoryGrid(selectedId, onPick) {
    const grid = document.getElementById('categoryGrid');
    const cats = Store.getCategories();
    grid.innerHTML = cats.map(c => `
      <button class="cat-cell ${c.id === selectedId ? 'selected' : ''}" data-cat-id="${c.id}">
        ${!c.isDefault ? `<span class="del" data-del-cat="${c.id}">✕</span>` : ''}
        <span class="emoji">${escapeHtml(c.emoji)}</span>
        <span class="label">${escapeHtml(c.name)}</span>
      </button>
    `).join('');
    grid.querySelectorAll('.cat-cell').forEach(el => {
      el.addEventListener('click', (e) => {
        if (e.target.dataset.delCat) {
          e.stopPropagation();
          const cid = e.target.dataset.delCat;
          App.confirm('Supprimer cette catégorie ?', 'Les dépenses associées seront re-catégorisées dans « Divers ».', () => {
            if (Store.deleteCategory(cid)) {
              renderCategoryGrid(selectedId, onPick);
            }
          });
          return;
        }
        onPick(el.dataset.catId);
      });
    });
  }

  // ---- Helpers ----
  function emptyState(html) {
    return `<div class="empty-state"><span class="icon">✨</span>${html}</div>`;
  }
  function escapeHtml(s) {
    if (s == null) return '';
    return String(s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  return {
    money, shortMoney, fmtDate, escapeHtml,
    renderTopBar, renderHome, renderHistory, renderStats,
    renderAccountList, renderCategoryGrid,
    setHistoryFilter, setStatsPeriod
  };
})();
