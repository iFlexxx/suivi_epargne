/* ========================================================================
   app.js — Main controller, events, navigation, sheets
   ======================================================================== */

const App = (() => {

  let currentView = 'home';
  let editingAccountId = null;
  let editingTxId = null;
  let txDraft = null; // current form state for transfer sheet
  let pendingCatTargetSplitIdx = null;

  // ---- Navigation ----
  function goTo(view) {
    if (currentView === view) {
      // Re-render in case of refresh
    }
    currentView = view;
    document.querySelectorAll('.view').forEach(v => {
      v.hidden = v.dataset.view !== view;
    });
    document.querySelectorAll('.tab').forEach(t => {
      t.classList.toggle('active', t.dataset.go === view);
    });
    document.querySelector('.view-root').scrollTop = 0;
    renderAll();
  }

  function renderAll() {
    Views.renderTopBar();
    if (currentView === 'home') Views.renderHome();
    if (currentView === 'history') Views.renderHistory();
    if (currentView === 'stats') Views.renderStats();
  }

  // ---- Sheet helpers ----
  let openSheets = [];
  function openSheet(id) {
    const sheet = document.getElementById(id);
    const backdrop = document.getElementById('sheetBackdrop');
    backdrop.hidden = false;
    sheet.hidden = false;
    // Force reflow so the transition triggers
    void sheet.offsetWidth;
    backdrop.classList.add('show');
    sheet.classList.add('show');
    openSheets.push(id);
  }
  function closeSheet(id) {
    const sheet = id ? document.getElementById(id) : document.getElementById(openSheets[openSheets.length-1]);
    if (!sheet) return;
    sheet.classList.remove('show');
    setTimeout(() => { sheet.hidden = true; }, 350);
    openSheets = openSheets.filter(s => s !== sheet.id);
    if (openSheets.length === 0) {
      const backdrop = document.getElementById('sheetBackdrop');
      backdrop.classList.remove('show');
      setTimeout(() => { backdrop.hidden = true; }, 350);
    }
  }
  function closeAllSheets() {
    while (openSheets.length) {
      closeSheet(openSheets[openSheets.length-1]);
    }
  }

  // ---- Toast ----
  let toastTimer = null;
  function toast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.hidden = false;
    void t.offsetWidth;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      t.classList.remove('show');
      setTimeout(() => { t.hidden = true; }, 300);
    }, 2200);
  }

  // ---- Confirm modal ----
  let confirmCallback = null;
  function confirm(title, message, onOk, okLabel = 'Confirmer') {
    document.getElementById('confirmTitle').textContent = title;
    document.getElementById('confirmMessage').innerHTML = Views.escapeHtml(message);
    document.getElementById('confirmOk').textContent = okLabel;
    document.getElementById('confirmModal').hidden = false;
    confirmCallback = onOk;
  }
  function closeConfirm() {
    document.getElementById('confirmModal').hidden = true;
    confirmCallback = null;
  }

  // ===================== Account flows =====================
  function openAccountList() {
    Views.renderAccountList();
    openSheet('accountSheet');
  }

  function openAccountEdit(accountId) {
    editingAccountId = accountId || null;
    const isNew = !accountId;
    const acc = accountId ? Store.getAccounts().find(a => a.id === accountId) : null;
    document.getElementById('accountEditTitle').textContent = isNew ? 'Nouveau compte' : 'Modifier le compte';
    document.getElementById('accNameInput').value = acc ? acc.name : '';
    document.getElementById('accBankUrlInput').value = acc ? (acc.bankAppUrl || '') : '';
    const selectedColor = acc ? acc.color : Store.ACCOUNT_COLORS[0];
    const picker = document.getElementById('accColorPicker');
    picker.innerHTML = Store.ACCOUNT_COLORS.map(c => `
      <button type="button" class="color-swatch ${c === selectedColor ? 'selected' : ''}" data-color="${c}" style="background:${c}"></button>
    `).join('');
    picker.querySelectorAll('.color-swatch').forEach(s => {
      s.addEventListener('click', () => {
        picker.querySelectorAll('.color-swatch').forEach(x => x.classList.remove('selected'));
        s.classList.add('selected');
      });
    });
    document.getElementById('deleteAccBtn').hidden = isNew;
    openSheet('accountEditSheet');
    setTimeout(() => document.getElementById('accNameInput').focus(), 350);
  }

  function saveAccount() {
    const name = document.getElementById('accNameInput').value.trim();
    if (!name) { toast('Donne un nom au compte'); return; }
    const color = document.querySelector('#accColorPicker .color-swatch.selected')?.dataset.color || Store.ACCOUNT_COLORS[0];
    const bankAppUrl = document.getElementById('accBankUrlInput').value.trim();
    if (editingAccountId) {
      Store.updateAccount(editingAccountId, { name, color, bankAppUrl });
      toast('Compte mis à jour');
    } else {
      const a = Store.addAccount({ name, color, bankAppUrl });
      Store.setCurrentAccount(a.id);
      toast('Compte créé');
    }
    closeSheet('accountEditSheet');
    closeSheet('accountSheet');
    renderAll();
  }

  function deleteCurrentEditedAccount() {
    if (!editingAccountId) return;
    confirm('Supprimer le compte ?', 'Toutes les transactions associées seront aussi supprimées. Cette action est définitive.', () => {
      Store.deleteAccount(editingAccountId);
      editingAccountId = null;
      closeSheet('accountEditSheet');
      closeSheet('accountSheet');
      renderAll();
      toast('Compte supprimé');
    }, 'Supprimer');
  }

  // ===================== Transfer flow =====================
  function newTransfer() {
    const acc = Store.getCurrentAccount();
    if (!acc) {
      toast('Crée d\'abord un compte');
      openAccountEdit(null);
      return;
    }
    // Try opening bank app, then open the sheet
    if (acc.bankAppUrl) {
      try { window.location.href = acc.bankAppUrl; } catch(_) {}
    }
    // Open sheet right away — when the user returns it's already there
    openTransferSheet(null);
  }

  function emptyDraft() {
    return {
      id: null,
      type: 'withdrawal',
      totalAmount: '',
      date: Store.todayISO(),
      label: '',
      note: '',
      splits: [ { id: 'tmp-' + Date.now(), categoryId: 'cat-divers', label: '', amount: '' } ]
    };
  }

  function openTransferSheet(existingTx) {
    if (existingTx) {
      editingTxId = existingTx.id;
      txDraft = {
        id: existingTx.id,
        type: existingTx.type,
        totalAmount: String(existingTx.totalAmount).replace('.', ','),
        date: existingTx.date,
        label: existingTx.label || '',
        note: existingTx.note || '',
        splits: (existingTx.splits && existingTx.splits.length > 0)
          ? existingTx.splits.map(s => ({
              id: s.id, categoryId: s.categoryId || 'cat-divers',
              label: s.label || '', amount: String(s.amount).replace('.', ',')
            }))
          : [ { id: 'tmp-' + Date.now(), categoryId: 'cat-divers', label: '', amount: '' } ]
      };
      document.getElementById('transferTitle').textContent = 'Modifier le virement';
      document.getElementById('deleteTransferBtn').hidden = false;
    } else {
      editingTxId = null;
      txDraft = emptyDraft();
      document.getElementById('transferTitle').textContent = 'Nouveau virement';
      document.getElementById('deleteTransferBtn').hidden = true;
    }
    renderTransferSheet();
    openSheet('transferSheet');
    setTimeout(() => document.getElementById('totalAmountInput').focus(), 350);
  }

  function renderTransferSheet() {
    // Type toggle
    document.querySelectorAll('#transferSheet .type-opt').forEach(b => {
      b.classList.toggle('active', b.dataset.type === txDraft.type);
    });
    document.getElementById('totalAmountInput').value = txDraft.totalAmount;
    document.getElementById('transferDateInput').value = txDraft.date;
    document.getElementById('transferLabelInput').value = txDraft.label;
    document.getElementById('transferNoteInput').value = txDraft.note;

    renderSplits();
    updateSplitsBalance();
  }

  function renderSplits() {
    const list = document.getElementById('splitsList');
    list.innerHTML = txDraft.splits.map((s, idx) => {
      const cat = Store.getCategory(s.categoryId) || { emoji: '📦' };
      return `
        <div class="split-row" data-idx="${idx}">
          <button type="button" class="cat-btn" data-pick-cat="${idx}">${Views.escapeHtml(cat.emoji)}</button>
          <div class="split-name"><input type="text" placeholder="Description (ex. Salle)" data-split-label="${idx}" value="${Views.escapeHtml(s.label)}" /></div>
          <div class="split-amt"><input type="text" inputmode="decimal" placeholder="0,00" data-split-amount="${idx}" value="${Views.escapeHtml(s.amount)}" /></div>
          ${txDraft.splits.length > 1 ? `<button type="button" class="remove-split" data-remove-split="${idx}">✕</button>` : ''}
        </div>
      `;
    }).join('');

    list.querySelectorAll('[data-pick-cat]').forEach(el => {
      el.addEventListener('click', () => {
        pendingCatTargetSplitIdx = parseInt(el.dataset.pickCat, 10);
        openCategoryPicker();
      });
    });
    list.querySelectorAll('[data-split-label]').forEach(el => {
      el.addEventListener('input', () => {
        txDraft.splits[+el.dataset.splitLabel].label = el.value;
      });
    });
    list.querySelectorAll('[data-split-amount]').forEach(el => {
      el.addEventListener('input', () => {
        txDraft.splits[+el.dataset.splitAmount].amount = el.value.replace(/[^0-9.,]/g, '');
        updateSplitsBalance();
      });
    });
    list.querySelectorAll('[data-remove-split]').forEach(el => {
      el.addEventListener('click', () => {
        const idx = parseInt(el.dataset.removeSplit, 10);
        txDraft.splits.splice(idx, 1);
        if (txDraft.splits.length === 0) {
          txDraft.splits.push({ id: 'tmp-' + Date.now(), categoryId: 'cat-divers', label: '', amount: '' });
        }
        renderSplits();
        updateSplitsBalance();
      });
    });
  }

  function parseAmount(s) {
    if (!s) return 0;
    const n = parseFloat(String(s).replace(',', '.'));
    return isNaN(n) ? 0 : n;
  }

  function updateSplitsBalance() {
    const total = parseAmount(txDraft.totalAmount);
    const sum = txDraft.splits.reduce((s, x) => s + parseAmount(x.amount), 0);
    const diff = Math.round((total - sum) * 100) / 100;
    const el = document.getElementById('splitsBalance');
    el.classList.remove('warn', 'ok');
    if (total === 0 && sum === 0) {
      el.textContent = '';
    } else if (diff === 0) {
      el.textContent = '✓ Réparti';
      el.classList.add('ok');
    } else if (diff > 0) {
      el.textContent = `Reste à répartir : ${Views.money(diff)}`;
      el.classList.add('warn');
    } else {
      el.textContent = `Excédent : ${Views.money(-diff)}`;
      el.classList.add('warn');
    }
  }

  function saveTransfer() {
    const total = parseAmount(txDraft.totalAmount);
    if (total <= 0) { toast('Indique un montant'); return; }
    if (!txDraft.date) { toast('Indique une date'); return; }

    // Process splits: keep only those with amount > 0
    const splits = txDraft.splits
      .filter(s => parseAmount(s.amount) > 0)
      .map(s => ({
        id: s.id,
        categoryId: s.categoryId || 'cat-divers',
        label: (s.label || '').trim(),
        amount: parseAmount(s.amount)
      }));

    const payload = {
      type: txDraft.type,
      totalAmount: total,
      date: txDraft.date,
      label: (txDraft.label || '').trim(),
      note: (txDraft.note || '').trim(),
      splits
    };

    // Warn if splits don't sum to total (only if any splits provided)
    if (splits.length > 0) {
      const sum = splits.reduce((s, x) => s + x.amount, 0);
      if (Math.abs(sum - total) > 0.01) {
        confirm('Total / détail différents', `Tes dépenses (${Views.money(sum)}) ne couvrent pas le montant total (${Views.money(total)}). Enregistrer quand même ?`, () => {
          doSaveTransfer(payload);
        }, 'Enregistrer');
        return;
      }
    }

    doSaveTransfer(payload);
  }

  function doSaveTransfer(payload) {
    if (editingTxId) {
      Store.updateTransaction(editingTxId, payload);
      toast('Virement mis à jour');
    } else {
      Store.addTransaction(payload);
      toast('Virement enregistré');
    }
    closeSheet('transferSheet');
    renderAll();
  }

  function deleteCurrentTransfer() {
    if (!editingTxId) return;
    confirm('Supprimer ce virement ?', 'Cette action est définitive.', () => {
      Store.deleteTransaction(editingTxId);
      editingTxId = null;
      closeSheet('transferSheet');
      renderAll();
      toast('Virement supprimé');
    }, 'Supprimer');
  }

  // ===================== Category picker =====================
  function openCategoryPicker() {
    const selected = pendingCatTargetSplitIdx != null
      ? txDraft.splits[pendingCatTargetSplitIdx].categoryId
      : null;
    Views.renderCategoryGrid(selected, (catId) => {
      if (pendingCatTargetSplitIdx != null) {
        txDraft.splits[pendingCatTargetSplitIdx].categoryId = catId;
        renderSplits();
      }
      closeSheet('categorySheet');
    });
    openSheet('categorySheet');
  }

  function addNewCategory() {
    const name = document.getElementById('newCatNameInput').value.trim();
    const emoji = document.getElementById('newCatEmojiInput').value.trim() || '🏷️';
    if (!name) { toast('Nom requis'); return; }
    const cat = Store.addCategory({ name, emoji });
    document.getElementById('newCatNameInput').value = '';
    document.getElementById('newCatEmojiInput').value = '';
    // Re-render with the new cat selected
    if (pendingCatTargetSplitIdx != null) {
      txDraft.splits[pendingCatTargetSplitIdx].categoryId = cat.id;
    }
    Views.renderCategoryGrid(cat.id, (catId) => {
      if (pendingCatTargetSplitIdx != null) {
        txDraft.splits[pendingCatTargetSplitIdx].categoryId = catId;
        renderSplits();
      }
      closeSheet('categorySheet');
    });
  }

  // ===================== Settings =====================
  function openSettings() {
    renderSecuritySettings();
    openSheet('settingsSheet');
  }

  function renderSecuritySettings() {
    const enabled = Lock.isEnabled();
    document.getElementById('lockToggleValue').textContent = enabled ? 'Activé' : 'Désactivé';
    document.getElementById('changePinRow').hidden = !enabled;
    const bioAvailable = Lock.isBiometricAvailable();
    document.getElementById('biometricRow').hidden = !(enabled && bioAvailable);
    document.getElementById('biometricValue').textContent = Lock.isBiometricEnabled() ? 'Activé' : 'Désactivé';
    document.getElementById('autolockRow').hidden = !enabled;
    document.getElementById('autolockValue').textContent = Lock.getAutoLockLabel();
  }

  // Generic option picker
  function pickOption(title, options, currentValue, onPick) {
    document.getElementById('optionSheetTitle').textContent = title;
    document.getElementById('optionSheetList').innerHTML = options.map(o => `
      <button class="option-row ${String(o.value) === String(currentValue) ? 'selected' : ''}" data-val="${String(o.value)}">
        <span>${Views.escapeHtml(o.label)}</span>
        ${String(o.value) === String(currentValue) ? '<span class="check">✓</span>' : ''}
      </button>
    `).join('');
    document.querySelectorAll('#optionSheetList .option-row').forEach(b => {
      b.addEventListener('click', () => {
        const v = b.dataset.val;
        const opt = options.find(o => String(o.value) === v);
        closeSheet('optionSheet');
        if (opt) onPick(opt.value);
      });
    });
    openSheet('optionSheet');
  }

  // ---- Lock settings flows ----
  function toggleLock() {
    if (Lock.isEnabled()) {
      confirm('Désactiver le verrouillage ?', 'L\'app ne sera plus protégée par un code.', () => {
        Lock.disable();
        renderSecuritySettings();
        toast('Verrouillage désactivé');
      }, 'Désactiver');
    } else {
      // Fermer le sheet réglages pour montrer l'overlay PIN
      closeSheet('settingsSheet');
      setTimeout(() => {
        Lock.showLockForSetup((ok) => {
          if (!ok) return;
          toast('Code activé');
          // Propose Face ID si dispo
          if (Lock.isBiometricAvailable()) {
            setTimeout(() => {
              confirm('Activer Face ID / Touch ID ?', 'Tu pourras déverrouiller avec la reconnaissance biométrique en plus du code.', async () => {
                try {
                  await Lock.registerBiometric();
                  toast('Biométrie activée');
                } catch (e) {
                  toast('Activation impossible');
                }
              }, 'Activer');
            }, 400);
          }
        });
      }, 300);
    }
  }

  function changePin() {
    closeSheet('settingsSheet');
    setTimeout(() => {
      Lock.showLockForSetup((ok) => {
        if (ok) toast('Code modifié');
      });
    }, 300);
  }

  async function toggleBiometric() {
    if (Lock.isBiometricEnabled()) {
      confirm('Désactiver la biométrie ?', 'Tu ne pourras plus déverrouiller avec Face ID / Touch ID.', () => {
        Lock.disableBiometric();
        renderSecuritySettings();
        toast('Biométrie désactivée');
      }, 'Désactiver');
    } else {
      try {
        await Lock.registerBiometric();
        renderSecuritySettings();
        toast('Biométrie activée');
      } catch (e) {
        toast('Activation impossible');
      }
    }
  }

  function pickAutoLock() {
    const opts = Lock.getAutoLockOptions();
    const current = Lock.getSettings().autoLockDelay;
    pickOption('Verrouillage auto', opts, current, (val) => {
      Lock.setAutoLockDelay(val);
      renderSecuritySettings();
      // Re-rouvrir le sheet réglages
      openSheet('settingsSheet');
    });
  }

  function manageCategories() {
    // Use the existing category sheet but without a target split
    pendingCatTargetSplitIdx = null;
    Views.renderCategoryGrid(null, () => {}); // picks do nothing in management mode
    openSheet('categorySheet');
  }

  function exportData() {
    const json = Store.exportJSON();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const today = new Date().toISOString().slice(0,10);
    a.href = url;
    a.download = `epargne-${today}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Sauvegarde exportée');
  }

  function importData() {
    document.getElementById('importFileInput').click();
  }
  function handleImportFile(e) {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      confirm('Importer ces données ?', 'Cela remplacera complètement tes données actuelles.', () => {
        if (Store.importJSON(reader.result)) {
          toast('Import réussi');
          closeAllSheets();
          renderAll();
        } else {
          toast('Fichier invalide');
        }
      }, 'Importer');
    };
    reader.readAsText(f);
    e.target.value = '';
  }

  function resetAll() {
    confirm('Tout effacer ?', 'Tous tes comptes, virements et catégories personnalisées seront supprimés. Cette action est définitive.', () => {
      Store.reset();
      closeAllSheets();
      renderAll();
      toast('Données effacées');
    }, 'Tout effacer');
  }

  // ===================== Wiring =====================
  function wire() {
    // Tabs
    document.querySelectorAll('[data-go]').forEach(el => {
      el.addEventListener('click', () => goTo(el.dataset.go));
    });

    // Top bar
    document.getElementById('accountSelector').addEventListener('click', openAccountList);
    document.getElementById('settingsBtn').addEventListener('click', openSettings);

    // CTA
    document.getElementById('newTransferBtn').addEventListener('click', newTransfer);

    // History filters
    document.querySelectorAll('.filter-bar .chip').forEach(c => {
      c.addEventListener('click', () => Views.setHistoryFilter(c.dataset.filter));
    });

    // Stats periods
    document.querySelectorAll('.period').forEach(p => {
      p.addEventListener('click', () => Views.setStatsPeriod(p.dataset.period));
    });

    // Sheet close buttons (any [data-close-sheet] inside a sheet)
    document.querySelectorAll('[data-close-sheet]').forEach(b => {
      b.addEventListener('click', (e) => {
        const sheet = e.target.closest('.sheet');
        if (sheet) closeSheet(sheet.id);
      });
    });
    // Backdrop click closes top-most sheet
    document.getElementById('sheetBackdrop').addEventListener('click', () => {
      if (openSheets.length) closeSheet(openSheets[openSheets.length-1]);
    });

    // Account list interactions
    document.getElementById('accountList').addEventListener('click', (e) => {
      const editId = e.target.dataset.editAcc;
      if (editId) {
        e.stopPropagation();
        openAccountEdit(editId);
        return;
      }
      const row = e.target.closest('[data-acc-id]');
      if (row) {
        Store.setCurrentAccount(row.dataset.accId);
        closeSheet('accountSheet');
        renderAll();
      }
    });
    document.getElementById('addAccountBtn').addEventListener('click', () => openAccountEdit(null));
    document.getElementById('saveAccBtn').addEventListener('click', saveAccount);
    document.getElementById('deleteAccBtn').addEventListener('click', deleteCurrentEditedAccount);

    // Transfer sheet
    document.querySelectorAll('#transferSheet .type-opt').forEach(b => {
      b.addEventListener('click', () => {
        txDraft.type = b.dataset.type;
        document.querySelectorAll('#transferSheet .type-opt').forEach(x => {
          x.classList.toggle('active', x === b);
        });
      });
    });
    document.getElementById('totalAmountInput').addEventListener('input', (e) => {
      txDraft.totalAmount = e.target.value.replace(/[^0-9.,]/g, '');
      updateSplitsBalance();
    });
    document.getElementById('transferDateInput').addEventListener('change', (e) => {
      txDraft.date = e.target.value;
    });
    document.getElementById('transferLabelInput').addEventListener('input', (e) => {
      txDraft.label = e.target.value;
    });
    document.getElementById('transferNoteInput').addEventListener('input', (e) => {
      txDraft.note = e.target.value;
    });
    document.getElementById('addSplitBtn').addEventListener('click', () => {
      txDraft.splits.push({ id: 'tmp-' + Date.now(), categoryId: 'cat-divers', label: '', amount: '' });
      renderSplits();
      updateSplitsBalance();
    });
    document.getElementById('saveTransferBtn').addEventListener('click', saveTransfer);
    document.getElementById('deleteTransferBtn').addEventListener('click', deleteCurrentTransfer);

    // Category
    document.getElementById('addCatBtn').addEventListener('click', addNewCategory);

    // Settings
    document.getElementById('lockToggleRow').addEventListener('click', toggleLock);
    document.getElementById('changePinRow').addEventListener('click', changePin);
    document.getElementById('biometricRow').addEventListener('click', toggleBiometric);
    document.getElementById('autolockRow').addEventListener('click', pickAutoLock);
    document.getElementById('manageCategoriesBtn').addEventListener('click', manageCategories);
    document.getElementById('exportDataBtn').addEventListener('click', exportData);
    document.getElementById('importDataBtn').addEventListener('click', importData);
    document.getElementById('importFileInput').addEventListener('change', handleImportFile);
    document.getElementById('resetDataBtn').addEventListener('click', resetAll);
    document.getElementById('versionLabel').textContent = 'v1.1.0';

    // Confirm modal
    document.getElementById('confirmOk').addEventListener('click', () => {
      const cb = confirmCallback;
      closeConfirm();
      if (cb) cb();
    });
    document.getElementById('confirmCancel').addEventListener('click', closeConfirm);

    // Re-render on data changes
    Store.subscribe(() => {
      // Defer to next tick to allow caller to finish first
      setTimeout(renderAll, 0);
    });

    // Escape closes the top-most sheet / modal
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (!document.getElementById('confirmModal').hidden) { closeConfirm(); return; }
      if (openSheets.length) closeSheet(openSheets[openSheets.length-1]);
    });

    // First account onboarding
    if (Store.getAccounts().length === 0) {
      setTimeout(() => openAccountEdit(null), 500);
    }
  }

  // Boot
  document.addEventListener('DOMContentLoaded', () => {
    wire();
    Lock.init();
    goTo('home');
  });

  return {
    goTo, toast, confirm,
    openTransferSheet
  };
})();
