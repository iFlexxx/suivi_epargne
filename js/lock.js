/* ========================================================================
   lock.js — Verrouillage : code PIN + Face ID (WebAuthn) + auto-lock
   ========================================================================
   - PIN hashé via PBKDF2 (100k itérations, SHA-256, salt aléatoire)
   - Face ID / Touch ID via WebAuthn (platform authenticator)
   - Auto-lock paramétrable au retour de l'arrière-plan
   - Privacy screen instantané au passage en arrière-plan
======================================================================== */

const Lock = (() => {
  const KEY = 'epargne.lock.v1';
  const PIN_LENGTH = 4;

  const AUTOLOCK_OPTIONS = [
    { value: 0,    label: 'Immédiatement' },
    { value: 30,   label: '30 secondes' },
    { value: 60,   label: '1 minute' },
    { value: 300,  label: '5 minutes' },
    { value: 900,  label: '15 minutes' },
    { value: -1,   label: 'Au lancement uniquement' }
  ];

  let state = null;
  let isLocked = false;
  let hiddenAt = null;
  let pinBuffer = '';
  let mode = 'verify'; // 'verify' | 'setup' | 'confirm'
  let setupFirstPin = '';
  let onSetupCompleteCb = null;

  // ---- Storage ----
  function blankState() {
    return { enabled: false, pinHash: null, salt: null, credentialId: null, autoLockDelay: 0 };
  }
  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      state = raw ? JSON.parse(raw) : null;
    } catch (e) { state = null; }
    if (!state) state = blankState();
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (_) {}
  }
  function reset() { state = blankState(); save(); }

  // ---- Public state ----
  function isEnabled() { return !!(state && state.enabled && state.pinHash); }
  function getSettings() { return { ...state }; }
  function getAutoLockOptions() { return AUTOLOCK_OPTIONS.slice(); }
  function getAutoLockLabel() {
    const opt = AUTOLOCK_OPTIONS.find(o => o.value === state.autoLockDelay);
    return opt ? opt.label : 'Immédiatement';
  }

  // ---- Encoding helpers ----
  function bufToHex(buf) {
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
  }
  function hexToBuf(hex) {
    const bytes = new Uint8Array(hex.length / 2);
    for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.substr(i*2, 2), 16);
    return bytes;
  }
  function bufToBase64(buf) {
    const bytes = new Uint8Array(buf);
    let s = '';
    for (const b of bytes) s += String.fromCharCode(b);
    return btoa(s);
  }
  function base64ToBuf(s) {
    const bin = atob(s);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  // ---- PIN hashing ----
  async function hashPin(pin, saltHex) {
    const enc = new TextEncoder();
    const salt = saltHex ? hexToBuf(saltHex) : crypto.getRandomValues(new Uint8Array(16));
    const keyMaterial = await crypto.subtle.importKey(
      'raw', enc.encode(pin), { name: 'PBKDF2' }, false, ['deriveBits']
    );
    const derived = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
      keyMaterial, 256
    );
    return { hash: bufToHex(derived), salt: bufToHex(salt) };
  }

  async function setupPin(pin) {
    const { hash, salt } = await hashPin(pin);
    state.pinHash = hash;
    state.salt = salt;
    state.enabled = true;
    save();
  }
  async function verifyPin(pin) {
    if (!state.pinHash) return false;
    const { hash } = await hashPin(pin, state.salt);
    return hash === state.pinHash;
  }
  function disable() { state = blankState(); save(); }
  function setAutoLockDelay(s) { state.autoLockDelay = s; save(); }

  // ---- WebAuthn (biométrie) ----
  function isBiometricAvailable() {
    return !!(window.PublicKeyCredential && navigator.credentials && navigator.credentials.create);
  }
  function isBiometricEnabled() { return isEnabled() && !!state.credentialId; }

  async function registerBiometric() {
    if (!isBiometricAvailable()) throw new Error('Biométrie indisponible');
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const opts = {
      publicKey: {
        challenge,
        rp: { name: 'Épargne' },
        user: {
          id: new TextEncoder().encode('epargne-' + Date.now()),
          name: 'epargne',
          displayName: 'Épargne'
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },   // ES256
          { type: 'public-key', alg: -257 }  // RS256
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required'
        },
        timeout: 60000,
        attestation: 'none'
      }
    };
    if (location.hostname) opts.publicKey.rp.id = location.hostname;
    const cred = await navigator.credentials.create(opts);
    state.credentialId = bufToBase64(cred.rawId);
    save();
    return true;
  }

  async function verifyBiometric() {
    if (!state.credentialId || !isBiometricAvailable()) return false;
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    try {
      const opts = {
        publicKey: {
          challenge,
          allowCredentials: [{ type: 'public-key', id: base64ToBuf(state.credentialId) }],
          userVerification: 'required',
          timeout: 60000
        }
      };
      if (location.hostname) opts.publicKey.rpId = location.hostname;
      const assertion = await navigator.credentials.get(opts);
      return !!assertion;
    } catch (e) {
      return false;
    }
  }
  function disableBiometric() { state.credentialId = null; save(); }

  // ---- Lock screen UI ----
  function renderDots(filled) {
    document.querySelectorAll('#pinDots .pin-dot').forEach((d, i) => {
      d.classList.toggle('filled', i < filled);
    });
  }
  function setLockMessage(msg) {
    const el = document.getElementById('lockMessage');
    if (el) el.textContent = msg;
  }
  function setMode(m) {
    mode = m;
    const faceBtn = document.getElementById('faceIdBtn');
    const cancelBtn = document.getElementById('lockCancelBtn');
    if (m === 'verify') {
      setLockMessage('Entre ton code');
      if (faceBtn) faceBtn.hidden = !isBiometricEnabled();
      if (cancelBtn) cancelBtn.hidden = true;
    } else if (m === 'setup') {
      setLockMessage('Choisis un code à 4 chiffres');
      if (faceBtn) faceBtn.hidden = true;
      if (cancelBtn) cancelBtn.hidden = false;
    } else if (m === 'confirm') {
      setLockMessage('Confirme ton code');
      if (faceBtn) faceBtn.hidden = true;
      if (cancelBtn) cancelBtn.hidden = false;
    }
  }
  function shake() {
    const c = document.getElementById('lockContent');
    if (!c) return;
    c.classList.remove('shake');
    void c.offsetWidth;
    c.classList.add('shake');
  }

  async function onPinComplete() {
    if (mode === 'verify') {
      const ok = await verifyPin(pinBuffer);
      pinBuffer = '';
      if (ok) {
        renderDots(0);
        hideLock();
      } else {
        shake();
        renderDots(0);
        setLockMessage('Code incorrect');
        if (navigator.vibrate) navigator.vibrate(200);
        setTimeout(() => { if (isLocked && mode === 'verify') setLockMessage('Entre ton code'); }, 1500);
      }
    } else if (mode === 'setup') {
      setupFirstPin = pinBuffer;
      pinBuffer = '';
      renderDots(0);
      setMode('confirm');
    } else if (mode === 'confirm') {
      if (pinBuffer === setupFirstPin) {
        await setupPin(pinBuffer);
        pinBuffer = '';
        setupFirstPin = '';
        renderDots(0);
        hideLock();
        const cb = onSetupCompleteCb;
        onSetupCompleteCb = null;
        if (cb) cb(true);
      } else {
        shake();
        pinBuffer = '';
        setupFirstPin = '';
        renderDots(0);
        setLockMessage('Les codes ne correspondent pas');
        if (navigator.vibrate) navigator.vibrate(200);
        setTimeout(() => { if (isLocked) setMode('setup'); }, 1400);
      }
    }
  }

  function pressKey(k) {
    if (!isLocked) return;
    if (k === 'del') {
      if (pinBuffer.length > 0) {
        pinBuffer = pinBuffer.slice(0, -1);
        renderDots(pinBuffer.length);
      }
      return;
    }
    if (pinBuffer.length >= PIN_LENGTH) return;
    pinBuffer += k;
    renderDots(pinBuffer.length);
    if (pinBuffer.length === PIN_LENGTH) {
      setTimeout(onPinComplete, 120);
    }
  }

  async function tryBiometric() {
    if (!isBiometricEnabled() || mode !== 'verify' || !isLocked) return;
    setLockMessage('Identification…');
    const ok = await verifyBiometric();
    if (ok) {
      hideLock();
    } else if (isLocked) {
      setLockMessage('Entre ton code');
    }
  }

  // ---- Show / hide ----
  function showLockForVerify() {
    const overlay = document.getElementById('lockOverlay');
    if (!overlay) return;
    overlay.classList.remove('privacy');
    isLocked = true;
    pinBuffer = '';
    renderDots(0);
    setMode('verify');
    overlay.hidden = false;
    document.body.classList.add('locked');
    if (isBiometricEnabled()) setTimeout(tryBiometric, 350);
  }

  function showLockForSetup(onComplete) {
    const overlay = document.getElementById('lockOverlay');
    if (!overlay) return;
    overlay.classList.remove('privacy');
    isLocked = true;
    pinBuffer = '';
    setupFirstPin = '';
    renderDots(0);
    setMode('setup');
    onSetupCompleteCb = onComplete;
    overlay.hidden = false;
    document.body.classList.add('locked');
  }

  function showPrivacyOverlay() {
    const overlay = document.getElementById('lockOverlay');
    if (!overlay) return;
    overlay.classList.add('privacy');
    overlay.hidden = false;
    document.body.classList.add('locked');
  }

  function hideLock() {
    const overlay = document.getElementById('lockOverlay');
    if (!overlay) return;
    isLocked = false;
    overlay.hidden = true;
    overlay.classList.remove('privacy');
    document.body.classList.remove('locked');
  }

  function cancelSetup() {
    pinBuffer = '';
    setupFirstPin = '';
    renderDots(0);
    const cb = onSetupCompleteCb;
    onSetupCompleteCb = null;
    hideLock();
    if (cb) cb(false);
  }

  // ---- Visibility / auto-lock ----
  function shouldLockOnReturn() {
    if (!isEnabled()) return false;
    if (hiddenAt == null) return true;
    if (state.autoLockDelay < 0) return false; // "au lancement uniquement"
    const elapsedSec = (Date.now() - hiddenAt) / 1000;
    return elapsedSec >= state.autoLockDelay;
  }

  function onVisibilityChange() {
    if (document.hidden) {
      hiddenAt = Date.now();
      if (isEnabled() && !isLocked) {
        // Affiche immédiatement l'overlay (privacy) pour cacher les données
        // dans la capture du multitâche iOS.
        showPrivacyOverlay();
      }
    } else {
      if (!isEnabled()) return;
      if (isLocked) {
        // Si on était en mode privacy, passe en mode verify ou ferme selon délai
        const overlay = document.getElementById('lockOverlay');
        const wasPrivacy = overlay && overlay.classList.contains('privacy');
        if (wasPrivacy) {
          if (shouldLockOnReturn()) {
            showLockForVerify();
          } else {
            hideLock();
          }
        }
        // Si déjà en verify (jamais déverrouillé) → laisse tel quel
      } else if (shouldLockOnReturn()) {
        showLockForVerify();
      }
    }
  }

  function init() {
    load();
    // Wire pin pad
    document.querySelectorAll('#pinPad .pin-key[data-key]').forEach(btn => {
      btn.addEventListener('click', () => pressKey(btn.dataset.key));
    });
    const faceBtn = document.getElementById('faceIdBtn');
    if (faceBtn) faceBtn.addEventListener('click', tryBiometric);
    const cancelBtn = document.getElementById('lockCancelBtn');
    if (cancelBtn) cancelBtn.addEventListener('click', () => {
      if (mode === 'setup' || mode === 'confirm') cancelSetup();
    });
    // Clavier
    document.addEventListener('keydown', (e) => {
      if (!isLocked) return;
      if (e.key >= '0' && e.key <= '9') { pressKey(e.key); e.preventDefault(); }
      else if (e.key === 'Backspace') { pressKey('del'); e.preventDefault(); }
    });
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', () => {
      hiddenAt = Date.now();
      if (isEnabled() && !isLocked) showPrivacyOverlay();
    });
    window.addEventListener('pageshow', () => {
      // pageshow can fire when restored from bfcache
      if (isEnabled() && !isLocked && shouldLockOnReturn()) showLockForVerify();
    });

    // Verrouille au lancement si activé
    if (isEnabled()) showLockForVerify();
  }

  return {
    init, reset,
    isEnabled, isBiometricAvailable, isBiometricEnabled,
    showLockForSetup,
    registerBiometric, disableBiometric, disable,
    setAutoLockDelay, getAutoLockOptions, getAutoLockLabel, getSettings
  };
})();
