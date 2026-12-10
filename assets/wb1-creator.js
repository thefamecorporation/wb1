/* WB1 — fiche client (staging).
 *
 * Affiche la fiche du client connecté lui-même (« Fiche client » /
 * « Client Card ») dans la carte « Mon compte »
 * (#mon-compte-connecte), juste après le bloc de recherche par code
 * (#wb1-code-search). Lecture seule : GET /api/account/me/card avec
 * l'en-tête X-Login-Session (jeton sessionStorage
 * 'fame-pin-login-token', comme wb1-code.js). Pour Steve, la réponse
 * est identique à celle de l'endpoint créateur ; pour un autre
 * client, ses propres données. Le serveur renvoie le nom affiché, le
 * code à 10 chiffres, le badge, l'identifiant @ (handle) et le
 * courriel. Le client ne génère ni n'attribue aucun code, aucun nom,
 * aucun @ et aucun courriel en dur : si le nom affiché est null, un
 * libellé générique (« Créateur » / « Creator ») est affiché ; si le
 * handle ou le courriel est null, « Indisponible pour le moment ».
 * Le serveur renvoie aussi,
 * pour chacune des 7 applications, si le compte y est ouvert et quel
 * forfait y est activé : la valeur servie « Illimité gratuit » —
 * et, en défensif, la clé interne « creator_unlimited_free » — est
 * affichée « Illimité gratuit — Activé » / « Unlimited Free —
 * Activated », toute autre valeur non nulle telle que renvoyée,
 * plan null → « Aucun forfait » (comptes non créateurs seulement :
 * sur la fiche créateur le plan n'est jamais null). Les noms des
 * applis sont des libellés fixes d'interface, les valeurs viennent
 * uniquement du serveur.
 *
 * Auto-rafraîchissement (Steve 18:42) : aucune donnée figée. La
 * fiche relit le serveur à chaque affichage (chargement, connexion,
 * retour de visibilité), sur l'événement personnalisé
 * « fame-client-card:refresh » (que tout parcours de changement de
 * forfait pourra déclencher) et toutes les 5 min tant que la section
 * est visible. Comparaison : champ « version » du serveur s'il est
 * présent, sinon comparaison du JSON — si inchangé, pas de re-rendu.
 *
 * Le code identifiant du créateur est le même sur les 7 applications
 * Fame Software. Il est DIFFÉRENT du numéro de compte WB1
 * (formulaire « Retrouver votre dossier » : #wb1-acct + #wb1-token) :
 * la fiche le rappelle dans sa note, comme le bloc code.
 *
 * États honnêtes : endpoint injoignable, 404 ou 503 (ou toute
 * réponse mal formée) → « Indisponible pour le moment » et bouton
 * Copier désactivé. Aucune messagerie n'est inventée : WB1 n'a pas
 * de fils de discussion ; la fiche renvoie seulement vers le profil
 * XchanGe du créateur.
 * Pied daté + barre bleue (carte de référence JPG) rendus en bas de
 * la fiche par ensureCardFooter() (textes fixes, FR/EN via t()).
 * FR + EN : data-fr/data-en dans le HTML, t() ici pour les textes
 * générés en JavaScript.
 */
(function () {
  'use strict';

  var CODE_RE = /^[1-9][0-9]{9}$/;
  /* Identifiant @ servi par le serveur (sans le « @ », ajouté ici).
   * Un éventuel « @ » en tête renvoyé par le serveur est retiré
   * pour n'en afficher qu'un seul. */
  var HANDLE_RE = /^[A-Za-z0-9._-]{1,64}$/;
  var SERVER_FALLBACK = 'https://fame-server.thastevefame.workers.dev';
  var PROFILE_URL = 'https://thefamecorporation.github.io/xchange/profils.html';

  /* Libellés fixes (UI) des 7 applications, dans l'ordre du contrat.
   * Seules les VALEURS (open / plan) viennent du serveur. */
  var APP_ORDER = ['relay', 'marketpulse', 'business-ultimum', 'omega-ai', 'bunkers-os-zeta', 'wb1', 'xchange'];
  var APP_LABELS = {
    'relay': 'Relay',
    'marketpulse': 'MarketPulse',
    'business-ultimum': 'Business Ultimum',
    'omega-ai': 'OMEGA AI',
    'bunkers-os-zeta': 'Bunkers OS Zeta',
    'wb1': 'WB1',
    'xchange': 'XchanGe'
  };

  var lastCreator = null; // { display_name, code, badge, handle, email, apps, version } — dernière fiche affichée.
  var lastShown = 'hidden'; // 'card' | 'unavailable' | 'hidden' — dernier état rendu (évite les re-rendus inutiles).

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

  function creatorNameOf(creator) {
    var n = creator && typeof creator.display_name === 'string' ? creator.display_name.trim() : '';
    return n || t('Créateur', 'Creator');
  }

  /* Identifiant @ : « @ » + handle servi par le serveur, jamais
   * inventé. Handle null, vide ou mal formé → honnête. */
  function handleOf(creator) {
    var h = creator && typeof creator.handle === 'string' ? creator.handle.trim() : '';
    while (h.charAt(0) === '@') h = h.slice(1);
    if (!HANDLE_RE.test(h)) return t('Indisponible pour le moment', 'Unavailable right now');
    return '@' + h;
  }

  /* Courriel : valeur servie par le serveur, jamais inventée.
   * Null, vide ou mal formé → honnête. */
  function emailOf(creator) {
    var e = creator && typeof creator.email === 'string' ? creator.email.trim() : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return t('Indisponible pour le moment', 'Unavailable right now');
    return e;
  }

  /* --- Fiche client (section Mon compte, #mon-compte-connecte) --- */
  var card = null, nameEl = null, handleEl = null, badgeEl = null, badgeLine = null, badgeLabel = null, codeVal = null, emailEl = null, copyBtn = null, appsBox = null;

  function planLabelOf(plan) {
    var p = (typeof plan === 'string') ? plan.trim() : '';
    if (!p) return t('Aucun forfait', 'No plan');
    /* Forfait créateur : valeur servie « Illimité gratuit » en
     * priorité (RAPPORT-DIAMANT : la clé « creator_unlimited_free »
     * n'est que le nom interne de la règle, jamais servie), clé
     * gardée en défensif. Libellé exact de la fiche de référence
     * (JPG) ; toute autre valeur non nulle telle que renvoyée par le
     * serveur. Jamais un abonnement PayPal. */
    if (p === 'Illimité gratuit' || p === 'creator_unlimited_free') return t('Illimité gratuit — Activé', 'Unlimited Free — Activated');
    return p;
  }

  /* Une ligne par appli : nom fixe, compte ouvert oui/non, forfait activé.
   * Seules les valeurs viennent du serveur ; une entrée inconnue ou
   * mal formée est ignorée (rien inventé). Sans données valides :
   * « Indisponible pour le moment », comme le reste de la fiche. */
  function renderApps(apps) {
    if (!appsBox) return;
    appsBox.replaceChildren();
    var valid = [];
    if (Array.isArray(apps)) {
      for (var i = 0; i < apps.length; i++) {
        var a = apps[i];
        if (a && typeof a.app === 'string' && APP_LABELS[a.app] && typeof a.open === 'boolean') {
          valid.push({ app: a.app, open: a.open, plan: (typeof a.plan === 'string' ? a.plan : null) });
        }
      }
    }
    if (!valid.length) {
      var p = document.createElement('p');
      p.className = 'wb1-code-note';
      p.textContent = t('Indisponible pour le moment', 'Unavailable right now');
      appsBox.appendChild(p);
      return;
    }
    valid.sort(function (x, y) { return APP_ORDER.indexOf(x.app) - APP_ORDER.indexOf(y.app); });
    var ul = document.createElement('ul');
    ul.className = 'wb1-creator-apps-list';
    for (var j = 0; j < valid.length; j++) {
      var e = valid[j];
      var li = document.createElement('li');
      li.className = 'wb1-creator-app-row';
      var name = document.createElement('span');
      name.className = 'wb1-creator-app-name';
      name.textContent = APP_LABELS[e.app];
      var status = document.createElement('span');
      status.className = 'wb1-creator-app-status' + (e.open ? ' wb1-creator-app-open' : ' wb1-creator-app-closed');
      status.textContent = e.open ? t('Ouvert', 'Account open') : t('Fermé', 'Account closed');
      var plan = document.createElement('span');
      plan.className = 'wb1-creator-app-plan';
      plan.textContent = planLabelOf(e.plan);
      li.appendChild(name);
      li.appendChild(status);
      li.appendChild(plan);
      ul.appendChild(li);
    }
    appsBox.appendChild(ul);
  }

  /* --- Pied daté + barre bleue (carte de référence JPG) ---
   * Pied : « Plan: Unlimited Free — Activated — December 9, 2026 ».
   * Barre bleue : « The Fame Corporation • December 9, 2026 » /
   * « One account • One @ • One code ». Textes fixes d'interface
   * (date de la carte de référence) ; aucune donnée d'identité —
   * l'identité vient toujours uniquement de GET /api/account/me/card.
   * Créé une seule fois, rattaché à la fiche (masqué avec elle) ;
   * le texte est reposé à chaque rendu (changement de langue). */
  function ensureCardFooter() {
    if (!card) return;
    var f = document.getElementById('wb1-creator-footer');
    if (!f) {
      f = document.createElement('div');
      f.id = 'wb1-creator-footer';
      f.className = 'wb1-creator-footer';
      f.innerHTML = '<p class="wb1-creator-footer-plan" id="wb1-creator-footer-plan"></p>'
        + '<div class="wb1-creator-footer-bar" style="background:#1e50c8;color:#ffffff;text-align:center;padding:8px 10px;">'
        + '<div class="wb1-creator-footer-bar-line" id="wb1-creator-footer-bar1"></div>'
        + '<div class="wb1-creator-footer-bar-line" id="wb1-creator-footer-bar2"></div>'
        + '</div>';
      card.appendChild(f);
    }
    var plan = document.getElementById('wb1-creator-footer-plan');
    var bar1 = document.getElementById('wb1-creator-footer-bar1');
    var bar2 = document.getElementById('wb1-creator-footer-bar2');
    if (plan) plan.textContent = t('Plan : Illimité gratuit — Activé — 9 décembre 2026', 'Plan: Unlimited Free — Activated — December 9, 2026');
    if (bar1) bar1.textContent = t('The Fame Corporation • 9 décembre 2026', 'The Fame Corporation • December 9, 2026');
    if (bar2) bar2.textContent = t('Un compte • Un @ • Un code', 'One account • One @ • One code');
  }

  function showCreator(creator) {
    if (!card) return;
    card.hidden = false;
    if (nameEl) nameEl.textContent = creatorNameOf(creator);
    if (handleEl) handleEl.textContent = handleOf(creator);
    if (badgeEl) {
      if (creator.badge === 'diamant') {
        badgeEl.hidden = false;
        if (badgeLine) badgeLine.hidden = false;
        if (badgeLabel) badgeLabel.textContent = t('Créateur — Diamant', 'Creator — Diamond');
      } else {
        badgeEl.hidden = true;
        if (badgeLine) badgeLine.hidden = true;
      }
    }
    if (codeVal) codeVal.textContent = creator.code;
    if (emailEl) emailEl.textContent = emailOf(creator);
    if (copyBtn) copyBtn.disabled = false;
    renderApps(creator.apps);
    ensureCardFooter();
  }

  function showCreatorUnavailable() {
    if (!card) return;
    card.hidden = false;
    if (nameEl) nameEl.textContent = t('Indisponible pour le moment', 'Unavailable right now');
    if (handleEl) handleEl.textContent = t('Indisponible pour le moment', 'Unavailable right now');
    if (badgeEl) badgeEl.hidden = true;
    if (badgeLine) badgeLine.hidden = true;
    if (codeVal) codeVal.textContent = t('Indisponible pour le moment', 'Unavailable right now');
    if (emailEl) emailEl.textContent = t('Indisponible pour le moment', 'Unavailable right now');
    if (copyBtn) copyBtn.disabled = true;
    renderApps(null);
    ensureCardFooter();
  }

  function hideCreator() {
    if (card) card.hidden = true;
    lastCreator = null;
    lastShown = 'hidden';
  }

  /* Comparaison : champ « version » du serveur s'il est présent des
   * deux côtés, sinon comparaison du JSON complet. */
  function sameCreator(a, b) {
    if (!a || !b) return false;
    if (a.version != null && b.version != null) return a.version === b.version;
    /* Sans version des deux côtés : comparaison du JSON des données
     * (hors champ version, sinon le passage version → sans version
     * compterait comme un changement). */
    var strip = function (x) { return { display_name: x.display_name, code: x.code, badge: x.badge, handle: x.handle, email: x.email, apps: x.apps }; };
    return JSON.stringify(strip(a)) === JSON.stringify(strip(b));
  }

  /* Relecture serveur (fiche client personnelle). Aucune donnée
   * figée : si la réponse est identique à la fiche affichée, pas
   * de re-rendu ; sinon re-rendu. */
  function refreshCreator() {
    if (!loggedIn()) { hideCreator(); return; }
    var token = loginToken();
    if (!token) { hideCreator(); return; }
    fetch(serverBase() + '/api/account/me/card', { headers: { 'X-Login-Session': token } })
      .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
      .then(function (d) {
        if (d && typeof d.code === 'string' && CODE_RE.test(d.code)) {
          var next = {
            display_name: (typeof d.display_name === 'string' ? d.display_name : null),
            code: d.code,
            badge: (typeof d.badge === 'string' ? d.badge : null),
            handle: (typeof d.handle === 'string' ? d.handle : null),
            email: (typeof d.email === 'string' ? d.email : null),
            apps: (Array.isArray(d.apps) ? d.apps : null),
            version: (d.version != null ? d.version : null)
          };
          if (lastShown === 'card' && sameCreator(lastCreator, next)) { lastCreator = next; return; }
          lastCreator = next;
          lastShown = 'card';
          showCreator(lastCreator);
        } else {
          if (lastShown === 'unavailable') return;
          lastCreator = null;
          lastShown = 'unavailable';
          showCreatorUnavailable();
        }
      })
      .catch(function () {
        if (lastShown === 'unavailable') return;
        lastCreator = null;
        lastShown = 'unavailable';
        showCreatorUnavailable();
      });
  }

  function copyCreatorCode() {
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

  /* --- Initialisation --- */
  function init() {
    card = document.getElementById('wb1-creator-card');
    nameEl = document.getElementById('wb1-creator-name');
    handleEl = document.getElementById('wb1-creator-handle');
    badgeEl = document.getElementById('wb1-creator-badge');
    badgeLine = document.getElementById('wb1-creator-badge-line');
    badgeLabel = document.getElementById('wb1-creator-badge-label');
    codeVal = document.getElementById('wb1-creator-code-val');
    emailEl = document.getElementById('wb1-creator-email');
    copyBtn = document.getElementById('wb1-creator-code-copy');
    appsBox = document.getElementById('wb1-creator-apps');
    var link = document.getElementById('wb1-creator-profile-link');
    if (link) link.href = PROFILE_URL;
    if (copyBtn) copyBtn.addEventListener('click', copyCreatorCode);
    // Changement de langue FR/EN : réafficher les textes générés.
    ['wb1LangFR', 'wb1LangEN'].forEach(function (id) {
      var b = document.getElementById(id);
      if (b) b.addEventListener('click', function () {
        setTimeout(function () {
          if (lastCreator) showCreator(lastCreator);
          else if (card && !card.hidden) showCreatorUnavailable();
        }, 0);
      });
    });
    refreshCreator();
    document.addEventListener('fame-pin:login', refreshCreator);
    document.addEventListener('fame-pin:logout', function () { hideCreator(); });
    // Auto-rafraîchissement (Steve 18:42) : aucune donnée figée.
    // Relecture à chaque affichage : retour de visibilité + événement
    // personnalisé qu'un parcours de changement de forfait déclenchera.
    document.addEventListener('fame-client-card:refresh', refreshCreator);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') refreshCreator();
    });
    // Relecture périodique toutes les 5 min tant que la section est visible.
    setInterval(function () {
      if (card && !card.hidden) refreshCreator();
    }, 5 * 60 * 1000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
