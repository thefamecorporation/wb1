/* WB1 — code identifiant central du compte (v1.3.57, staging).
 *
 * Chaque compte possède un code à 10 chiffres (1000000000-9999999999),
 * unique et persistant, attribué par le serveur fame-server (table
 * user_codes, endpoints centraux /api/account/me/code et
 * /api/account/lookup). UN COMPTE = UN CODE : le même code sur les
 * 7 applications (Relay, MarketPulse, Business Ultimum, OMEGA AI,
 * Bunkers OS Zeta, WB1, XchanGe) ; le code de Steve est 7777777777.
 * Le code sert à se retrouver entre comptes, comme un numéro de
 * téléphone : il n'expose ni courriel ni mot de passe.
 *
 * Ce code central est DIFFÉRENT du numéro de compte WB1 (formulaire
 * « Retrouver votre dossier » : #wb1-acct + #wb1-token) : les deux
 * identifiants sont affichés avec des libellés distincts, sans
 * ambiguïté.
 *
 * Ce fichier ne fait qu'ajouter : affichage du code dans
 * #mon-compte (+ bouton copier) et recherche par code dans
 * #mon-compte (carte résultat : nom affiché + code seulement — le
 * serveur ne renvoie jamais l'email). Aucune messagerie n'est
 * inventée : la carte résultat suffit. Le client n'attribue JAMAIS
 * de code lui-même (serveur seul, attribution paresseuse à la
 * première lecture) et n'affiche jamais l'email d'autrui.
 * FR + EN : data-fr/data-en dans le HTML, t() ici pour les textes
 * générés en JavaScript.
 */
(function () {
  'use strict';

  var CODE_RE = /^[1-9][0-9]{9}$/;
  var SERVER_FALLBACK = 'https://fame-server.thastevefame.workers.dev';

  var lastLookup = null; // { user_code, display_name } — dernier résultat affiché.

  function isEnglish() {
    var l = (document.documentElement.lang || '').toLowerCase();
    return l.indexOf('en') === 0;
  }
  function t(fr, en) { return isEnglish() ? en : fr; }

  function toast(msg) {
    if (window.Fame && typeof Fame.toast === 'function') Fame.toast(msg);
  }

  function serverBase() {
    if (window.Fame && Fame.activeServer && Fame.activeServer.base) return Fame.activeServer.base;
    if (window.Fame && Fame.SERVER) return Fame.SERVER;
    return SERVER_FALLBACK;
  }

  function loginToken() {
    try { return window.sessionStorage.getItem('fame-pin-login-token') || ''; } catch (e) { return ''; }
  }

  function loggedIn() {
    try { return !!(window.FamePin && typeof FamePin.isLoggedIn === 'function' && FamePin.isLoggedIn()); } catch (e) { return false; }
  }

  function displayNameOf(person) {
    var n = person && typeof person.display_name === 'string' ? person.display_name.trim() : '';
    return n || t('Utilisateur WB1', 'WB1 user');
  }

  /* --- Mon code (section Mon compte, #mon-compte-connecte) --- */
  var codeBlock = null, searchBlock = null, codeVal = null, copyBtn = null;

  function showMyCode(code) {
    if (!codeBlock) return;
    codeBlock.hidden = false;
    if (codeVal) codeVal.textContent = code;
    if (copyBtn) copyBtn.disabled = false;
  }
  function showMyCodeUnavailable() {
    if (!codeBlock) return;
    codeBlock.hidden = false;
    if (codeVal) codeVal.textContent = t('Indisponible pour le moment', 'Unavailable right now');
    if (copyBtn) copyBtn.disabled = true;
  }
  function hideMyCode() {
    if (codeBlock) codeBlock.hidden = true;
    if (searchBlock) searchBlock.hidden = true;
    var box = document.getElementById('wb1-code-result');
    if (box) box.replaceChildren();
    lastLookup = null;
  }

  function refreshMyCode() {
    if (!loggedIn()) { hideMyCode(); return; }
    var token = loginToken();
    if (!token) { hideMyCode(); return; }
    if (searchBlock) searchBlock.hidden = false;
    fetch(serverBase() + '/api/account/me/code', { headers: { 'X-Login-Session': token } })
      .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
      .then(function (d) {
        if (d && typeof d.user_code === 'string' && CODE_RE.test(d.user_code)) showMyCode(d.user_code);
        else showMyCodeUnavailable();
      })
      .catch(function () { showMyCodeUnavailable(); });
  }

  function copyMyCode() {
    var code = codeVal ? codeVal.textContent.trim() : '';
    if (!code || !CODE_RE.test(code)) { toast(t('Aucun code à copier pour le moment.', 'No code to copy right now.')); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(code).then(function () {
        toast(t('Code identifiant copié : ', 'ID code copied: ') + code);
      }, function () {
        toast(t('Copie impossible dans ce navigateur — sélectionnez le code à la main.', 'Copy failed in this browser — select the code manually.'));
      });
    } else {
      toast(t('Copie automatique indisponible — sélectionnez le code à la main.', 'Automatic copy unavailable — select the code manually.'));
    }
  }

  /* --- Recherche par code --- */
  function renderResult(person) {
    var box = document.getElementById('wb1-code-result');
    if (!box) return;
    box.replaceChildren();
    var card = document.createElement('div');
    card.className = 'wb1-code-result-card';
    var name = document.createElement('b');
    name.textContent = displayNameOf(person);
    var code = document.createElement('span');
    code.textContent = t('Code identifiant ', 'ID code ') + person.user_code;
    var note = document.createElement('span');
    note.className = 'wb1-code-result-note';
    note.textContent = t('Seul le nom affiché et le code sont visibles — ni courriel, ni téléphone.', 'Only the display name and code are shown — no email, no phone number.');
    card.appendChild(name);
    card.appendChild(code);
    card.appendChild(note);
    box.appendChild(card);
  }

  function renderResultError(msg) {
    var box = document.getElementById('wb1-code-result');
    if (!box) return;
    box.replaceChildren();
    var p = document.createElement('p');
    p.className = 'wb1-code-error';
    p.textContent = msg;
    box.appendChild(p);
  }

  function doLookup() {
    var input = document.getElementById('wb1-code-input');
    if (!input) return;
    var code = input.value.replace(/\D/g, '').slice(0, 10);
    input.value = code;
    if (!CODE_RE.test(code)) {
      renderResultError(t('Code invalide — entrez 10 chiffres, de 1000000000 à 9999999999.', 'Invalid code — enter 10 digits, from 1000000000 to 9999999999.'));
      return;
    }
    if (!loggedIn()) {
      renderResultError(t('Connectez-vous pour rechercher un code identifiant.', 'Sign in to search for an ID code.'));
      return;
    }
    var token = loginToken();
    if (!token) {
      renderResultError(t('Session introuvable — reconnectez-vous.', 'Session not found — please sign in again.'));
      return;
    }
    renderResultError(t('Recherche en cours…', 'Searching…'));
    fetch(serverBase() + '/api/account/lookup?code=' + encodeURIComponent(code), { headers: { 'X-Login-Session': token } })
      .then(function (r) {
        if (r.status === 400) throw { kind: 'bad' };
        if (r.status === 401) throw { kind: 'auth' };
        if (r.status === 404) throw { kind: 'notfound' };
        if (!r.ok) throw { kind: 'http' };
        return r.json();
      })
      .then(function (d) {
        if (!d || typeof d.user_code !== 'string') throw { kind: 'http' };
        lastLookup = { user_code: d.user_code, display_name: (typeof d.display_name === 'string' ? d.display_name : null) };
        renderResult(lastLookup);
      })
      .catch(function (err) {
        var kind = err && err.kind;
        if (kind === 'bad') renderResultError(t('Code invalide — entrez 10 chiffres, de 1000000000 à 9999999999.', 'Invalid code — enter 10 digits, from 1000000000 to 9999999999.'));
        else if (kind === 'auth') renderResultError(t('Session expirée — reconnectez-vous pour rechercher.', 'Session expired — please sign in again to search.'));
        else if (kind === 'notfound') renderResultError(t('Aucun compte avec le code ', 'No account with code ') + code + '.');
        else renderResultError(t('Serveur injoignable — réessayez plus tard.', 'Server unreachable — please try again later.'));
      });
  }

  /* --- Initialisation --- */
  function init() {
    codeBlock = document.getElementById('wb1-my-code');
    searchBlock = document.getElementById('wb1-code-search');
    codeVal = document.getElementById('wb1-my-code-val');
    copyBtn = document.getElementById('wb1-my-code-copy');
    if (copyBtn) copyBtn.addEventListener('click', copyMyCode);
    var searchBtn = document.getElementById('wb1-code-search-btn');
    if (searchBtn) searchBtn.addEventListener('click', doLookup);
    var input = document.getElementById('wb1-code-input');
    if (input) input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); doLookup(); } });
    // Changement de langue FR/EN : réafficher les textes générés.
    ['wb1LangFR', 'wb1LangEN'].forEach(function (id) {
      var b = document.getElementById(id);
      if (b) b.addEventListener('click', function () {
        setTimeout(function () {
          if (lastLookup) renderResult(lastLookup);
        }, 0);
      });
    });
    refreshMyCode();
    document.addEventListener('fame-pin:login', refreshMyCode);
    document.addEventListener('fame-pin:logout', function () { hideMyCode(); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
