/* wb1-access-gate.js — Acces WB1 reserve aux comptes inscrits (Steve, 2026-12-07).
 * Adapte omega-access-gate v1.1 (OMEGA AI, commits 9a6f619 / ad6b4d6 / befd45d)
 * au vrai WB1 : index.html monofichier + assets/fame-pin.js v1.1.0 deja en
 * place (creation de compte, connexion, double PIN, mot de passe oublie).
 * Ce fichier ne fait que verifier la session et verrouiller l'interface :
 * aucun identifiant ni PIN n'est lu, stocke ou envoye ici.
 *
 * REGLES (Steve, 2026-12-07)
 * 1. Connexion obligatoire : la boite s'ouvre AUTOMATIQUEMENT a l'ouverture
 *    quand l'utilisateur n'est pas connecte / compte non verifie. Acces
 *    bloque sans compte actif VERIFIE COTE SERVEUR (GET /api/pin/status
 *    avec X-Login-Session). Si le serveur ne repond pas, acces bloque,
 *    aucune connexion n'est inventee.
 * 2. Aucun contournement : aucun bouton pour contourner la connexion.
 *    Fermer la boite la rouvre avec « Connexion requise ».
 * 3. Session gardee tant qu'il y a utilisation, sans limite : chaque
 *    activite (clic, touche, envoi, navigation) met a jour l'horodatage
 *    de derniere activite. Apres 1 HEURE SANS utilisation, DECONNEXION
 *    AUTOMATIQUE (FamePin.logout() : jeton efface) et la boite de
 *    RECONNEXION MANUELLE reapparait a la prochaine ouverture / activite.
 *    Aucune reconnexion automatique silencieuse n'est tentee.
 * 4. UNE SEULE connexion par compte et par application (Steve, 2026-12-07).
 *    Option choisie : la DEUXIEME connexion est REFUSEE (la premiere
 *    session n'est jamais deconnectee par une tentative concurrente : c'est
 *    l'option la plus sure — deconnecter la premiere session permettrait a
 *    n'importe qui de couper la session legitime — et la plus simple a
 *    verifier cote serveur plus tard : un futur POST /api/accounts/login
 *    pourra renvoyer 409 already_connected, et /api/pin/status un
 *    indicateur de conflit ; les deux sont deja geres ici avec le message
 *    « Ce compte est déjà connecté sur cette application »).
 *    Garde cote navigateur (meme navigateur, autre onglet) : verrou
 *    localStorage « wb1-active-session » {courriel, onglet, battement}
 *    avec battement toutes les 30 s ; verrou perime apres 90 s sans
 *    battement (onglet ferme / plante). Un onglet qui perd le verrou se
 *    deconnecte et affiche le refus.
 * 5. LIMITE HONNETE — le serveur ne garantit PAS l'unicite aujourd'hui :
 *    les sessions serveur durent 15 min, le jeton vit en sessionStorage
 *    (par onglet) et le serveur n'expose aucun registre de sessions
 *    actives (POST /api/accounts/login renvoie {token, expires_at,
 *    pin_set, role} sans identifiant de session ni signal de conflit).
 *    Donc : meme compte sur un autre appareil / navigateur = NON DETECTE
 *    par ce fichier. Travail backend restant (Kit1) : registre de sessions
 *    actives par compte + application (KV / D1), login refuse avec 409
 *    already_connected si une session est deja active, /api/pin/status
 *    renvoie 409 ou session_conflict quand le jeton n'est plus la session
 *    active, et une duree de session serveur d'1 h / un rafraichissement
 *    pour tenir la promesse « 1 h sans utilisation » cote serveur aussi.
 *    La double verification par PIN est appliquee par FamePin quand le
 *    serveur l'active (note actuelle : pas encore activee cote serveur).
 * 6. Ce fichier ne garde que des horodatages / marqueurs (jamais un jeton
 *    ni un secret) et ne change rien au produit : WB1 n'est pas une banque
 *    agreee, aucune inscription ni aucun paiement n'est ouvert ici, aucun
 *    depot n'est accepte.
 */
(function () {
  "use strict";
  var SERVER = "https://fame-server.thastevefame.workers.dev";
  var APP = "wb1";
  /* Appareil de confiance de Steve (owner) — voir assets/fame-trusted-device.js. */
  function trusted() { return window.FameTrustedDevice || null; }
  var SESSION_KEEP_MS = 3600000; // 1 heure apres le dernier travail
  var HEARTBEAT_MS = 30000; // battement du verrou de session unique
  var LOCK_STALE_MS = 90000; // verrou perime apres 90 s sans battement
  var LS_LAST_ACTIVITY = "wb1-last-activity"; // horodatage (ms) — jamais un jeton
  var LS_HAD_SESSION = "wb1-had-session"; // "1" si une session a deja ete ouverte ici
  var LS_LOCK = "wb1-active-session"; // verrou de session unique (meme navigateur)
  var ACTIVITY_THROTTLE_MS = 30000;
  var lastActivityWrite = 0;
  var locked = true, verifiedOnce = false, overlay = null, pinSection = null, pinPlaceholder = null, reconnectMode = false;

  /* Phase 0.1 (2026-12-08) — sondage PIN allege : plus de minuteur fixe
     a 60 s vers le Worker (GET /api/pin/status). Onglet visible : la
     verification serveur part sur activite seulement (au plus 1x / 5 min).
     Onglet masque : 1 verification / 5 min. Trafic Worker divise par 5.
     Le battement du verrou local (localStorage, 0 requete Worker) garde
     son rythme : il ne depend pas du sondage. */
  var VERIFY_IDLE_MS = 5 * 60 * 1000;       // 5 min : onglet inactif
  var VERIFY_ACTIVE_MIN_MS = 5 * 60 * 1000; // 5 min : delai minimal entre 2 verifications sur activite
  var lastServerVerifyAt = 0;               // horodatage de la derniere verification serveur

  function periodicServerCheck() {
    if (!verifiedOnce) return;
    if (locked && reconnectMode) return; // boite manuelle : on attend le clic « Se reconnecter »
    checkIdle();
    if (window.FameTrustedDevice) FameTrustedDevice.maybeRefresh(); // appareil de confiance : rafraîchissement anticipé (404 tant que le backend ne l'offre pas)
    if (!locked) { lastServerVerifyAt = Date.now(); verify(false); }
  }

  function serverCheckOnActivity() {
    if (document.hidden || !verifiedOnce) return;
    var now = Date.now();
    if (now - lastServerVerifyAt < VERIFY_ACTIVE_MIN_MS) return;
    periodicServerCheck();
  }
  var tabId = "wb1-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  var heartbeatTimer = null, refusalActive = false, autoLogoutPending = false;
  var STR = {
    fr: {
      title: "Connexion requise — WB1",
      lede: "WB1 est réservé aux comptes inscrits. Connectez-vous ou créez un compte pour voir votre compte, votre dossier et vos dépôts.",
      notLoggedIn: "Vous n'êtes pas connecté. Connectez-vous ou créez un compte ci-dessous.",
      sessionInvalid: "Votre session n'est plus valable côté serveur. Reconnectez-vous.",
      serverDown: "Vérification impossible : le serveur ne répond pas. Accès bloqué — réessayez dans un instant, aucune connexion n'est accordée sans vérification.",
      closeBlocked: "Connexion requise : WB1 est réservé aux comptes inscrits et actifs.",
      close: "Fermer", retry: "Revérifier ma connexion",
      reconnectTitle: "Session expirée — Reconnectez-vous",
      reconnectLede: "Votre session WB1 est gardée tant que vous utilisez l'application, et 1 heure après votre dernier travail. Ce délai est dépassé, ou la session n'est plus valable côté serveur : cliquez sur « Se reconnecter » pour reprendre. Aucune reconnexion automatique n'est faite.",
      sessionExpired: "Votre session a expiré après 1 heure sans activité (ou n'est plus valable côté serveur). Cliquez sur « Se reconnecter ».",
      reconnect: "Se reconnecter",
      alreadyConnectedTitle: "Compte déjà connecté — WB1",
      alreadyConnected: "Ce compte est déjà connecté sur cette application. Fermez l'autre onglet ou déconnectez-vous là-bas, puis réessayez ici.",
      alreadyConnectedLede: "Un compte ne peut être connecté qu'une seule fois à la fois sur WB1. Cette deuxième connexion est refusée ; votre première session reste active."
    },
    en: {
      title: "Sign-in required — WB1",
      lede: "WB1 is for registered accounts only. Sign in or create an account to see your account, file and deposits.",
      notLoggedIn: "You are not signed in. Sign in or create an account below.",
      sessionInvalid: "Your session is no longer valid on the server. Please sign in again.",
      serverDown: "Verification impossible: the server is not answering. Access blocked — try again in a moment; no access is granted without verification.",
      closeBlocked: "Sign-in required: WB1 is for registered, active accounts only.",
      close: "Close", retry: "Check my sign-in again",
      reconnectTitle: "Session expired — Reconnect",
      reconnectLede: "Your WB1 session is kept while you use the app, and for 1 hour after your last work. That time is over, or the session is no longer valid on the server: click “Reconnect” to resume. No automatic reconnection is attempted.",
      sessionExpired: "Your session expired after 1 hour without activity (or is no longer valid on the server). Click “Reconnect”.",
      reconnect: "Reconnect",
      alreadyConnectedTitle: "Account already signed in — WB1",
      alreadyConnected: "This account is already signed in on this application. Close the other tab or sign out there, then try again here.",
      alreadyConnectedLede: "An account can only be signed in once at a time on WB1. This second sign-in is refused; your first session stays active."
    }
  };
  function lang() { return (document.documentElement.lang || "fr").slice(0, 2) === "en" ? "en" : "fr"; }
  function t(k) { return STR[lang()][k] || STR.fr[k]; }
  function $(id) { return document.getElementById(id); }
  function pinApi() { return window.FamePin || null; }

  /* Horodatages / marqueurs seulement, jamais un jeton ni un secret. */
  function lsGet(k) { try { return window.localStorage.getItem(k) || ""; } catch (e) { return ""; } }
  function lsSet(k, v) { try { window.localStorage.setItem(k, v); } catch (e) {} }
  function lsDel(k) { try { window.localStorage.removeItem(k); } catch (e) {} }
  function hadSession() { return lsGet(LS_HAD_SESSION) === "1"; }
  function markHadSession() { lsSet(LS_HAD_SESSION, "1"); }
  function clearSessionMarkers() { lsDel(LS_HAD_SESSION); lsDel(LS_LAST_ACTIVITY); }
  function readLastActivity() { var n = parseInt(lsGet(LS_LAST_ACTIVITY), 10); return isNaN(n) ? 0 : n; }
  function touchActivity(force) {
    if (locked) return;
    var now = Date.now();
    if (!force && now - lastActivityWrite < ACTIVITY_THROTTLE_MS) return;
    lastActivityWrite = now;
    lsSet(LS_LAST_ACTIVITY, String(now));
  }
  function sessionKeptExpired() {
    if (window.FameTrustedDevice && FameTrustedDevice.isOwnerTrusted()) return false; // appareil de confiance de Steve : pas de déconnexion après 1 h
    var last = readLastActivity();
    return last > 0 && (Date.now() - last) > SESSION_KEEP_MS;
  }

  /* ---------- session unique : verrou local (meme navigateur) ---------- */
  function readLock() {
    try { var raw = lsGet(LS_LOCK); if (!raw) return null; var o = JSON.parse(raw); if (!o || !o.email || !o.tabId || !o.hb) return null; return o; }
    catch (e) { return null; }
  }
  function lockIsLiveFor(email) {
    var l = readLock();
    return !!l && l.email === email && l.tabId !== tabId && (Date.now() - l.hb) < LOCK_STALE_MS;
  }
  function claimLock(email) {
    lsSet(LS_LOCK, JSON.stringify({ app: APP, email: email, tabId: tabId, hb: Date.now() }));
  }
  function confirmLock(email) {
    // Dernier ecrivain gagne : on verifie apres un delai qu'on detient toujours le verrou.
    return new Promise(function (resolve) {
      claimLock(email);
      setTimeout(function () {
        var l = readLock();
        resolve(!!l && l.email === email && l.tabId === tabId);
      }, 150);
    });
  }
  function releaseLock() {
    var l = readLock();
    if (l && l.tabId === tabId) lsDel(LS_LOCK);
  }
  function startHeartbeat(email) {
    stopHeartbeat();
    heartbeatTimer = setInterval(function () {
      if (locked) { stopHeartbeat(); return; }
      var l = readLock();
      if (l && l.email === email && l.tabId !== tabId) { refuseConcurrent(email); return; }
      claimLock(email);
    }, HEARTBEAT_MS);
  }
  function stopHeartbeat() { if (heartbeatTimer) { clearInterval(heartbeatTimer); heartbeatTimer = null; } }

  /* Refus de la deuxieme connexion : on efface le jeton de CET onglet
     (FamePin.logout : sessionStorage local a l'onglet) et on verrouille
     avec le message exact. La premiere session n'est jamais touchee. */
  function refuseConcurrent(email) {
    if (refusalActive) return;
    refusalActive = true;
    stopHeartbeat();
    releaseLock();
    var pin = pinApi();
    try { if (pin && pin.logout) pin.logout(); } catch (e) {}
    // L'evenement fame-pin:logout arrive pendant logout() et verrouille deja
    // avec le message de refus ; on le repose ici au cas ou.
    lock("already-connected");
    refusalActive = false;
  }

  function injectStyle() {
    if ($("wb1-access-gate-style")) return;
    var s = document.createElement("style");
    s.id = "wb1-access-gate-style";
    s.textContent =
      "#fame-login-modal-overlay{position:fixed;inset:0;background:rgba(0,0,0,.88);z-index:9970;display:flex;align-items:flex-start;justify-content:center;padding:24px 16px;box-sizing:border-box;overflow-y:auto}" +
      "#fame-login-modal-overlay[hidden]{display:none!important}" +
      /* Boite compacte 340 px, style Zeta (Steve, 2026-12-07) : la section #fame-pin
         EST la boite (fond noir, bordure rouge, coins coupes) ; le titre et le lede
         du gate sont masques car repris par l'en-tete de la section. Logique inchangee. */
      "#fame-login-modal-overlay .fame-login-modal{background:transparent;border:none;border-radius:0;max-width:340px;width:100%;padding:0;box-sizing:border-box}" +
      "#fame-login-modal-overlay .fame-login-modal h3{display:none}" +
      "#fame-login-modal-overlay .fame-login-lede{display:none}" +
      "#fame-login-modal-overlay .fame-login-status{color:#c8cdd4;font-size:.88rem;margin:0 0 10px;min-height:1.2em;text-align:center}" +
      "#fame-login-modal-overlay .fame-login-status.error{color:#ff6b6b}" +
      "#fame-login-modal-overlay #fame-pin{display:block!important;position:static!important;margin:0!important;max-width:340px!important;width:100%!important}" +
      "#fame-login-modal-overlay .fame-login-bigbtn{appearance:none;background:#101216;color:#f2f4f6;border:1px solid #2b2f36;border-radius:0;padding:9px 14px;font:inherit;font-weight:700;font-size:.88rem;cursor:pointer}" +
      "#fame-login-modal-overlay .fame-login-bigbtn-primary{background:#e53238;border-color:#e53238;color:#fff}" +
      "#fame-login-modal-overlay #fame-pin .fame-pin-title{display:none}" +
      "body.wb1-locked header,body.wb1-locked main,body.wb1-locked footer{pointer-events:none;opacity:.55}" +
      "body.wb1-locked #fame-login-modal-overlay{pointer-events:auto;opacity:1}";
    document.head.appendChild(s);
  }

  function buildOverlay() {
    if (overlay) return overlay;
    injectStyle();
    overlay = document.createElement("div");
    overlay.id = "fame-login-modal-overlay";
    overlay.hidden = true;
    overlay.innerHTML =
      '<div class="fame-login-modal" role="dialog" aria-modal="true" aria-labelledby="wb1-gate-title">' +
      '<h3 id="wb1-gate-title"></h3><p class="fame-login-lede"></p>' +
      '<p class="fame-login-status" id="wb1-gate-status" role="status" aria-live="polite"></p>' +
      '<div id="wb1-gate-pin-slot"></div>' +
      '<div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">' +
      '<button type="button" class="fame-login-bigbtn fame-login-bigbtn-primary" id="wb1-gate-retry"></button>' +
      '<button type="button" class="fame-login-bigbtn" id="wb1-gate-close"></button>' +
      "</div></div>";
    document.body.appendChild(overlay);
    overlay.querySelector("#wb1-gate-retry").addEventListener("click", function () { verify(true); });
    overlay.querySelector("#wb1-gate-close").addEventListener("click", function () {
      if (locked) { setStatus(t("closeBlocked"), true); setTimeout(function () { if (locked) openLogin(); }, 600); }
      else hideOverlay();
    });
    overlay.addEventListener("click", function (ev) { if (ev.target === overlay && locked) setStatus(t("closeBlocked"), true); });
    return overlay;
  }

  function setStatus(msg, isError) {
    var el = $("wb1-gate-status");
    if (el) { el.textContent = msg || ""; el.className = "fame-login-status" + (isError ? " error" : ""); }
  }
  function applyLabels(mode) {
    var o = buildOverlay();
    reconnectMode = (mode === "reconnect");
    if (mode === "already-connected") {
      o.querySelector("#wb1-gate-title").textContent = t("alreadyConnectedTitle");
      o.querySelector(".fame-login-lede").textContent = t("alreadyConnectedLede");
      o.querySelector("#wb1-gate-retry").textContent = t("retry");
    } else if (reconnectMode) {
      o.querySelector("#wb1-gate-title").textContent = t("reconnectTitle");
      o.querySelector(".fame-login-lede").textContent = t("reconnectLede");
      o.querySelector("#wb1-gate-retry").textContent = t("reconnect");
    } else {
      o.querySelector("#wb1-gate-title").textContent = t("title");
      o.querySelector(".fame-login-lede").textContent = t("lede");
      o.querySelector("#wb1-gate-retry").textContent = t("retry");
    }
    o.querySelector("#wb1-gate-close").textContent = t("close");
  }

  /* Accueil sans connexion (2026-12-08) : la boite et le formulaire dossier
     ne sont injectes qu'au clic « Se connecter » (ou a la reprise d'une
     session active au chargement). */
  var loginUIReady = false;
  function ensureLoginUI() {
    if (loginUIReady) return true;
    var T = window.WB1LoginTemplates;
    if (!T || !T.injectLoginUI) return false;
    if (!T.injectLoginUI()) return false;
    loginUIReady = true;
    return true;
  }
  function requestLogin() {
    ensureLoginUI();
    lock("not-logged-in");
  }
  window.WB1RequestLogin = requestLogin;

  function mountPinSection() {
    pinSection = $("fame-pin");
    if (!pinSection) return;
    if (!pinPlaceholder) {
      pinPlaceholder = document.createComment("wb1-gate: fame-pin placeholder");
      pinSection.parentNode.insertBefore(pinPlaceholder, pinSection);
    }
    var slot = $("wb1-gate-pin-slot");
    if (slot && pinSection.parentNode !== slot) slot.appendChild(pinSection);
  }
  function unmountPinSection() {
    if (pinSection && pinPlaceholder && pinPlaceholder.parentNode) pinPlaceholder.parentNode.insertBefore(pinSection, pinPlaceholder);
  }

  function openLogin() {
    ensureLoginUI();
    buildOverlay(); applyLabels(); mountPinSection();
    overlay.hidden = false;
    var email = $("fame-pin-email") || $("fame-pin-email-new");
    if (email) setTimeout(function () { try { email.focus(); } catch (e) {} }, 100);
  }
  function hideOverlay() { if (overlay) overlay.hidden = true; }

  function setControlsDisabled(disabled) {
    ["main-content"].forEach(function (id) {
      var root = $(id) || document.querySelector("main") || document.body; if (!root) return;
      root.querySelectorAll("input,textarea,select,button").forEach(function (el) {
        if (overlay && overlay.contains(el)) return;
        if (disabled) { if (!el.disabled) { el.dataset.wb1GateDisabled = "1"; el.disabled = true; } }
        else if (el.dataset.wb1GateDisabled === "1") { delete el.dataset.wb1GateDisabled; el.disabled = false; }
      });
    });
    var header = document.querySelector("header"), footer = document.querySelector("footer");
    [header, footer].forEach(function (root) {
      if (!root) return;
      root.querySelectorAll("input,textarea,select,button").forEach(function (el) {
        if (overlay && overlay.contains(el)) return;
        if (disabled) { if (!el.disabled) { el.dataset.wb1GateDisabled = "1"; el.disabled = true; } }
        else if (el.dataset.wb1GateDisabled === "1") { delete el.dataset.wb1GateDisabled; el.disabled = false; }
      });
    });
  }

  function lock(reason) {
    locked = true;
    ensureLoginUI();
    stopHeartbeat();
    document.body.classList.add("wb1-locked");
    setControlsDisabled(true);
    buildOverlay();
    if (reason === "already-connected") {
      applyLabels("already-connected"); mountPinSection();
      setStatus(t("alreadyConnected"), true);
    } else if (reason === "session-expired") {
      applyLabels("reconnect"); mountPinSection();
      setStatus(t("sessionExpired"), true);
    } else {
      applyLabels(); mountPinSection();
      setStatus(t(reason === "session-invalid" ? "sessionInvalid" : reason === "server-down" ? "serverDown" : "notLoggedIn"), true);
    }
    overlay.hidden = false;
  }
  function unlock(email) {
    locked = false;
    document.body.classList.remove("wb1-locked");
    setControlsDisabled(false);
    hideOverlay();
    unmountPinSection();
    markHadSession();
    touchActivity(true);
    if (email) startHeartbeat(email);
  }

  /* Deconnexion automatique apres 1 h sans utilisation : le jeton est
     efface (FamePin.logout) et la boite de reconnexion manuelle apparait. */
  function autoLogout() {
    if (locked) return;
    autoLogoutPending = true;
    stopHeartbeat();
    releaseLock();
    clearSessionMarkers();
    var pin = pinApi();
    try { if (pin && pin.logout) pin.logout(); } catch (e) {}
    // L'evenement fame-pin:logout arrive pendant logout() et verrouille deja
    // en mode reconnexion ; on le repose ici au cas ou.
    lock("session-expired");
    autoLogoutPending = false;
  }
  function checkIdle() {
    if (!locked && sessionKeptExpired()) autoLogout();
  }

  function verify(openIfLocked) {
    var pin = pinApi();
    if (!pin || !pin.isLoggedIn) return Promise.resolve("pending");
    /* Accueil sans connexion (2026-12-08, Safe Browsing) : un visiteur anonyme
       ne voit plus la boite automatiquement ; il reste sur l'accueil neutre
       et clique « Se connecter » pour l'ouvrir (requestLogin). */
    if (!pin.isLoggedIn()) { return Promise.resolve("need-login"); }
    var email = (pin.getEmail && pin.getEmail()) || "";
    if (email && lockIsLiveFor(email)) { refuseConcurrent(email); return Promise.resolve("already-connected"); }
    var headers = (pin.authHeaders && pin.authHeaders()) || {};
    /* Cache client v1.0.0 (fame-cache.js, 8 déc. 2026) : le statut PIN est
       mis en cache 10 min et les appels simultanés sont dédupliqués — le
       gate et FamePin partagent la même vérification au lieu d'en faire
       deux. Les vérifications manuelles (openIfLocked) forcent une
       lecture fraîche ; les vérifications périodiques utilisent le cache.
       Sans fame-cache.js, repli sur l'appel direct (comportement d'avant). */
    var pinStatusPromise = (window.FameCache && FameCache.getPinStatus)
      ? FameCache.getPinStatus(email, headers, openIfLocked)
      : fetch(SERVER + "/api/pin/status?email=" + encodeURIComponent(email), { headers: headers })
          .then(function (r) { return r.json().catch(function () { return null; }).then(function (d) { return { ok: r.ok, status: r.status, data: d }; }); });
    return pinStatusPromise
      .then(function (res) {
        verifiedOnce = true;
        // Signal serveur de conflit de session (a venir : 409 ou indicateur).
        if (res.status === 409 || (res.data && (res.data.error === "already_connected" || res.data.session_conflict === true))) {
          refuseConcurrent(email); return "already-connected";
        }
        if (res.ok && res.data && typeof res.data.role === "string") {
          return confirmLock(email).then(function (owned) {
            if (!owned) { refuseConcurrent(email); return "already-connected"; }
            var td = trusted(); if (td) td.noteVerified(email, res.data.role);
            unlock(email); return "open";
          });
        }
        if (res.status === 401 || res.status === 404) {
          var td = trusted(); if (td) { td.clearMirror(); td.noteLocked(); }
          /* Session rejetee par le serveur : on efface le jeton local avant
             de verrouiller, sinon la modale n'affiche plus le formulaire
             de connexion (fame-pin.js cache le panneau compte tant qu'un
             jeton est present). Le miroir de l'appareil de confiance est
             deja efface ci-dessus : pas de restauration du jeton. */
          if (pin && pin.isLoggedIn && pin.isLoggedIn() && pin.logout) { try { pin.logout(); } catch (e) {} }
          lock(hadSession() ? "session-expired" : "session-invalid"); return "session-invalid";
        }
        lock("server-down"); return "server-down";
      })
      .catch(function () { verifiedOnce = true; lock("server-down"); return "server-down"; });
  }

  /* Ouverture (accueil sans connexion, 2026-12-08) : reprise sans clic tant que
     la session est active et que l'heure sans utilisation n'est pas depassee ;
     boite de reconnexion MANUELLE sinon (session connue mais plus active /
     delai d'1 h depasse / deconnexion automatique). Un visiteur jamais connecte
     reste sur l'accueil neutre : aucune boite automatique, il clique
     « Se connecter ». En mode reconnexion, AUCUNE verification automatique
     n'est tentee : seul le clic « Se reconnecter » relance la verification. */
  function resumeOrReconnect() {
    var pin = pinApi();
    if (!pin || !pin.isLoggedIn) return;
    if (pin.isLoggedIn()) {
      if (sessionKeptExpired()) { autoLogout(); return; }
      verify(true);
    } else if (hadSession()) {
      lock("session-expired");
    } else {
      verify(true);
    }
  }

  function start() {
    var td = trusted(); if (td) td.init({ app: APP }); // appareil de confiance : enregistrement + restauration du miroir de session
    buildOverlay(); applyLabels();
    ensureLoginUI(); // session active : formulaire + boite presents sans boite affichee
    document.querySelectorAll("[data-wb1-login]").forEach(function (btn) {
      btn.addEventListener("click", function (ev) { ev.preventDefault(); requestLogin(); });
    });
    var tries = 0;
    var timer = setInterval(function () {
      tries++;
      if (pinApi() && pinApi().isLoggedIn) {
        clearInterval(timer);
        resumeOrReconnect();
      } else if (tries > 40) { clearInterval(timer); lock("server-down"); }
    }, 500);
    document.addEventListener("fame-pin:login", function () { setTimeout(function () { verify(true); }, 300); });
    document.addEventListener("fame-pin:verified", function () { setTimeout(function () { verify(true); }, 300); });
    document.addEventListener("fame-pin:logout", function () {
      var td = trusted();
      if (td && td.handleLogoutEvent()) { setTimeout(function () { verify(true); }, 400); return; } // appareil de confiance : la déconnexion est annulée, on revérifie
      if (refusalActive) { lock("already-connected"); return; }
      if (autoLogoutPending) { lock("session-expired"); return; }
      clearSessionMarkers(); releaseLock(); stopHeartbeat();
      setTimeout(function () { verify(true); }, 400);
    });
    document.addEventListener("visibilitychange", function () {
      if (document.hidden || !verifiedOnce) return;
      if (locked && reconnectMode) return; // boite manuelle : on attend le clic « Se reconnecter »
      checkIdle();
      if (!locked) lastServerVerifyAt = Date.now(); verify(false);
    });
        /* Phase 0.1 (2026-12-08) — sondage PIN allege : le minuteur fixe
       a 60 s est remplace. Onglet visible : la verification serveur
       part sur activite seulement (serverCheckOnActivity, au plus
       1x / 5 min). Onglet masque : 1 verification / 5 min. */
    setInterval(function () {
      if (!document.hidden) return; // onglet visible : l'activite pilote la verification
      periodicServerCheck();
    }, VERIFY_IDLE_MS);
    // Activite = clic, touche, envoi, navigation. On verifie d'abord
    // l'inactivite (deconnexion automatique a 1 h), puis on prolonge.
    function onActivity() { checkIdle(); touchActivity(false); serverCheckOnActivity(); }
    document.addEventListener("pointerdown", onActivity);
    document.addEventListener("keydown", onActivity);
    document.addEventListener("hashchange", onActivity);
    document.addEventListener("submit", function (ev) { if (locked) { ev.preventDefault(); ev.stopPropagation(); openLogin(); } else { touchActivity(true); serverCheckOnActivity(); } }, true);
    // Session unique, meme navigateur : un autre onglet prend le verrou.
    window.addEventListener("storage", function (ev) {
      if (ev.key !== LS_LOCK || locked || !verifiedOnce) return;
      var pin = pinApi();
      var email = (pin && pin.getEmail && pin.getEmail()) || "";
      if (email && lockIsLiveFor(email)) refuseConcurrent(email);
    });
    window.addEventListener("pagehide", function () { releaseLock(); });
    var form = $("wb1-login-form");
    if (form) form.addEventListener("submit", function (ev) { if (locked) { ev.preventDefault(); ev.stopPropagation(); openLogin(); } else { touchActivity(true); serverCheckOnActivity(); } }, true);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
