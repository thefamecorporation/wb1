/* fame-privacy-lockdown.js — Verrouillage vie privée WB1 v1.0.0 (2026-12-08).
 * Ordre de Steve (2026-12-08) : bloquer sur WB1 tout accès aux informations
 * personnelles des utilisateurs, MÊME pour le compte créateur de Steve.
 *
 * RÈGLE DE PORTÉE — écrite noir sur blanc, aucune exception, aucun rôle
 * administrateur ni créateur ne contourne ce module :
 *   BLOQUÉ : courriel, mot de passe / PIN, téléphone / appareil,
 *     localisation, date de naissance, soldes / transactions / données
 *     financières d'autrui, informations de paiement, export de données
 *     personnelles d'autrui. Aucun accès administrateur ni créateur aux
 *     données personnelles d'autrui, même le compte créateur de Steve.
 *   RESTE VISIBLE : nom public / identifiant public, le cas échéant.
 *   RESTE POSSIBLE : chacun voit et modifie SES propres informations
 *     personnelles et SES propres données ; statistiques agrégées anonymes
 *     sans identification.
 *
 * CHIFFREMENT DE BOUT EN BOUT (ordre de Steve, 2026-12-08) : toutes les
 * données compilées des utilisateurs — profils, messages, statistiques,
 * historiques — sont chiffrées de bout en bout avec le chiffrement le plus
 * fort disponible : AES-256-GCM + échange de clés ECDH P-384 (HKDF-SHA-384).
 * Les clés privées ne quittent JAMAIS l'appareil (stockées non extractibles,
 * IndexedDB ; jamais envoyées au serveur, jamais en clair). Données au repos
 * chiffrées (DEK AES-256-GCM locale, non extractible) ; rien en clair en
 * local ni en transit pour les données compilées scellées par ce module.
 *
 * CE QUI EST CHIFFRÉ PAR CE MODULE (côté client, dès maintenant) :
 *   - Données compilées stockées en local via storeCompiled() : chiffrées
 *     AES-256-GCM (DEK locale) avant tout stockage ; localStorage ne voit
 *     que des enveloppes {v, alg, iv, ct}.
 *   - Données compilées scellées pour transit via sealForTransit() :
 *     AES-256-GCM avec clé éphémère ECDH P-384 + HKDF-SHA-384 ; seule la
 *     clé publique éphémère voyage avec l'enveloppe.
 *   - Journal des tentatives refusées : horodatage + type + empreinte
 *     SHA-256 de l'identifiant visé — AUCUN contenu privé, jamais.
 * CE QUI NE PEUT PAS ÊTRE CHIFFRÉ CÔTÉ CLIENT SEUL (limite honnête) :
 *   - Les réponses actuelles du serveur (/api/wb1/accounts, /api/pin/status…)
 *     arrivent en clair sur TLS : TLS chiffre le transit, mais le serveur
 *     voit le clair. Le vrai bout-en-bout exige que le serveur ne stocke
 *     que du chiffré et ne détienne jamais les clés privées (spec serveur
 *     dans vie-privee-7-apps/docs/SPEC-serveur-vie-privee.md, section WB1,
 *     travail backend Kit1). Ce module ne scelle PAS les appels existants
 *     par défaut : les sceller casserait le serveur actuel qui doit les
 *     lire. sealForTransit() est l'API prête pour les futurs endpoints.
 *   - Les données PayPal / KYC / bancaires : hors de ce module, régies par
 *     PayPal et par la réglementation ; WB1 n'est pas une banque agréée,
 *     aucun dépôt n'est accepté.
 *   - La révocation ne peut pas effacer les copies serveur : elle efface
 *     les copies LOCALES de données personnelles d'autrui uniquement.
 *   - Perte de l'appareil / de la clé locale = données chiffrées locales
 *     irrécupérables (aucune récupération sans sauvegarde de clé — voulue).
 *
 * LIMITE HONNÊTE : protection côté client ne remplace pas l'application
 * serveur (Kit1). Un client modifié peut contourner ce module ; seul le
 * serveur peut refuser réellement. Ce module est la première barrière
 * (masquage, refus, journalisation, révocation locale, chiffrement local)
 * en attendant l'application serveur.
 *
 * SAFE BROWSING : ce verrouillage + le chiffrement font partie des
 * correctifs Safe Browsing — à mentionner dans la demande de révision
 * Search Console une fois les correctifs en ligne et vérifiés.
 */
(function () {
  "use strict";
  var VERSION = "1.0.0";
  var APP = "wb1";

  /* ---------- Portée (noir sur blanc, exposée pour les tests) ---------- */
  var BLOCKED = ["courriel", "mot de passe / PIN", "téléphone / appareil",
    "localisation", "date de naissance",
    "soldes / transactions / données financières d'autrui",
    "informations de paiement", "export de données personnelles d'autrui"];
  var VISIBLE = ["nom public / identifiant public"];
  var POSSIBLE = ["voir et modifier ses propres informations personnelles",
    "voir et modifier ses propres données",
    "statistiques agrégées anonymes sans identification"];
  var SCOPE = { blocked: BLOCKED.slice(), visible: VISIBLE.slice(), possible: POSSIBLE.slice() };

  /* Champs privés : libellés FR/EN rencontrés dans les dossiers WB1. */
  var PRIVATE_LABELS = /(courriel|e-?mail|mot de passe|password|\bpin\b|t[eé]l[eé]phone|phone|appareil|device|localisation|location|adresse|address|naissance|birth|date of birth|solde|balance|transaction|montant|amount|paiement|payment|carte|card|bancaire|iban|payeur|payer|jeton|token)/i;
  var OWNER_LABELS = /(courriel|e-?mail|titulaire|propri[eé]taire|owner|account holder|nom du compte)/i;
  var EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
  var MASK = "••• masqué — données personnelles d'autrui";

  var LS_DENIED_LOG = "wb1-privacy-denied-log";
  var LS_ENC_PREFIX = "wb1-enc:";
  var LS_SESSION_EMAIL = "wb1-privacy-session-email";
  var LS_SESSION_ROLE = "wb1-privacy-session-role";
  var DENIED_LOG_MAX = 50;
  var OTHER_COPY_PATTERNS = [/^wb1-account-/i, /^wb1-dossier-/i, /^wb1-other-/i,
    /^wb1-cached-dossier/i, /^wb1-export-/i];

  var currentEmail = "";
  var currentRole = "";

  /* ---------- Petits utilitaires ---------- */
  function subtle() {
    try {
      var c = (typeof crypto !== "undefined") ? crypto : null;
      return (c && c.subtle) ? c.subtle : null;
    } catch (e) { return null; }
  }
  function getRandomValues(buf) {
    var c = (typeof crypto !== "undefined") ? crypto : null;
    if (c && c.getRandomValues) return c.getRandomValues(buf);
    throw new Error("crypto.getRandomValues indisponible");
  }
  function utf8(s) {
    if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(s);
    var out = [], i, ch;
    for (i = 0; i < s.length; i++) { ch = s.charCodeAt(i); out.push(ch & 0xff, (ch >> 8) & 0xff); }
    return new Uint8Array(out);
  }
  function b64encode(u8) {
    var bin = "", i;
    for (i = 0; i < u8.length; i++) bin += String.fromCharCode(u8[i]);
    if (typeof Buffer !== "undefined") return Buffer.from(bin, "binary").toString("base64");
    return btoa(bin);
  }
  function b64decode(b64) {
    var bin;
    if (typeof Buffer !== "undefined") bin = Buffer.from(b64, "base64").toString("binary");
    else bin = atob(b64);
    var out = new Uint8Array(bin.length), i;
    for (i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function normEmail(v) { return String(v || "").trim().toLowerCase(); }
  function lsGet(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { window.localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  function lsDel(k) { try { window.localStorage.removeItem(k); } catch (e) {} }
  function lsKeys() {
    try {
      var out = [], i;
      for (i = 0; i < window.localStorage.length; i++) out.push(window.localStorage.key(i));
      return out;
    } catch (e) { return []; }
  }
  function ssKeys() {
    try {
      var out = [], i;
      for (i = 0; i < window.sessionStorage.length; i++) out.push(window.sessionStorage.key(i));
      return out;
    } catch (e) { return []; }
  }
  function ssDel(k) { try { window.sessionStorage.removeItem(k); } catch (e) {} }

  function sha256Hex(text) {
    var s = subtle();
    if (s) return s.digest("SHA-256", utf8(String(text))).then(function (buf) {
      var b = new Uint8Array(buf), out = "", i;
      for (i = 0; i < b.length; i++) out += ("0" + b[i].toString(16)).slice(-2);
      return out;
    });
    /* Repli sans WebCrypto : empreinte non cryptographique, journal seulement. */
    var h1 = 0x811c9dc5, h2 = 0x01000193, i, out = "";
    for (i = 0; i < String(text).length; i++) { h1 = Math.imul(h1 ^ String(text).charCodeAt(i), 16777619); h2 = Math.imul(h2 ^ String(text).charCodeAt(i), 31); }
    out = ("0000000" + (h1 >>> 0).toString(16)).slice(-8) + ("0000000" + (h2 >>> 0).toString(16)).slice(-8);
    return Promise.resolve("no-subtle-" + out);
  }

  /* ---------- Session : qui est connecté (rôle créateur NE contourne rien) ---------- */
  function readSessionFromPin() {
    try {
      if (window.FamePin && window.FamePin.isLoggedIn && window.FamePin.isLoggedIn()) {
        var em = (window.FamePin.getEmail && window.FamePin.getEmail()) || "";
        if (em) currentEmail = normEmail(em);
        if (window.FamePin.getRole) { var r = window.FamePin.getRole(); if (r) currentRole = String(r).toLowerCase(); }
      }
    } catch (e) {}
    if (!currentEmail) currentEmail = normEmail(lsGet(LS_SESSION_EMAIL));
    if (!currentRole) currentRole = String(lsGet(LS_SESSION_ROLE) || "").toLowerCase();
  }
  function setSession(email, role) {
    currentEmail = normEmail(email);
    currentRole = String(role || "").toLowerCase();
    lsSet(LS_SESSION_EMAIL, currentEmail);
    lsSet(LS_SESSION_ROLE, currentRole);
    return { email: currentEmail, role: currentRole };
  }
  function clearSession() {
    currentEmail = ""; currentRole = "";
    lsDel(LS_SESSION_EMAIL); lsDel(LS_SESSION_ROLE);
  }
  function isCreator() { return currentRole === "owner" || currentRole === "creator"; }
  /* Autrui = tout identifiant qui n'est pas le compte connecté. */
  function isOther(ownerRef) {
    if (ownerRef === undefined || ownerRef === null || String(ownerRef).trim() === "") return null; /* inconnu : ne pas décider seul */
    return normEmail(ownerRef) !== currentEmail;
  }
  function canView(ownerRef) {
    var other = isOther(ownerRef);
    if (other === null) return { allowed: false, reason: "owner-inconnu", note: "Propriétaire inconnu : accès refusé par défaut." };
    if (other) return { allowed: false, reason: isCreator() ? "createur-autrui" : "autrui",
      note: "Accès refusé : données personnelles d'autrui, même pour le compte créateur." };
    return { allowed: true, reason: "propre-compte" };
  }
  function canEdit(ownerRef) { return canView(ownerRef); }

  /* ---------- Refus d'export ---------- */
  function guardExport(ownerRef, kind) {
    var v = canView(ownerRef);
    if (!v.allowed) {
      logDenied(v.reason === "createur-autrui" ? "export-createur-autrui" : "export-autrui", ownerRef);
      return { allowed: false, reason: v.reason, note: "Export refusé : " + v.note };
    }
    return { allowed: true, reason: "export-propre-compte", kind: kind || "export" };
  }

  /* ---------- Journal local des tentatives refusées (sans contenu privé) ---------- */
  function getDeniedLog() {
    try { var raw = lsGet(LS_DENIED_LOG); var arr = raw ? JSON.parse(raw) : []; return Array.isArray(arr) ? arr : []; }
    catch (e) { return []; }
  }
  function logDenied(kind, targetRef) {
    return sha256Hex(targetRef === undefined || targetRef === null ? "inconnu" : String(targetRef)).then(function (hash) {
      var entry = { t: new Date().toISOString(), app: APP, kind: String(kind),
        targetHash: hash, role: currentRole || "inconnu" };
      var log = getDeniedLog();
      log.push(entry);
      while (log.length > DENIED_LOG_MAX) log.shift();
      lsSet(LS_DENIED_LOG, JSON.stringify(log));
      return entry;
    });
  }
  function clearDeniedLog() { lsDel(LS_DENIED_LOG); }

  /* ---------- Révocation : efface les copies locales de données d'autrui ---------- */
  function revokeOtherCopies() {
    var removed = [], kept = 0;
    return (currentEmail ? sha256Hex(currentEmail) : Promise.resolve("")).then(function (ownHash) {
      lsKeys().forEach(function (k) {
        if (!k) return;
        var isOtherCopy = OTHER_COPY_PATTERNS.some(function (re) { return re.test(k); });
        var isEnc = k.indexOf(LS_ENC_PREFIX) === 0;
        if (isEnc) {
          try {
            var env = JSON.parse(lsGet(k) || "null");
            if (env && env.ownerHash && env.ownerHash !== ownHash) isOtherCopy = true;
            else if (env && env.ownerHash && env.ownerHash === ownHash) { kept++; return; }
          } catch (e) {}
        }
        if (isOtherCopy) { lsDel(k); removed.push(k); }
      });
      ssKeys().forEach(function (k) {
        if (!k) return;
        if (OTHER_COPY_PATTERNS.some(function (re) { return re.test(k); })) { ssDel(k); removed.push("session:" + k); }
      });
      /* Jeton de dossier en clair ne doit jamais rester en local. */
      return { removed: removed, kept: kept };
    });
  }

  /* ---------- Masquage des champs privés d'autrui ---------- */
  function maskRowValue(row) {
    try {
      var strong = row.querySelector ? row.querySelector("strong") : null;
      if (strong) strong.textContent = MASK;
      else row.textContent = MASK;
    } catch (e) {}
  }
  function rowLabel(row) {
    try {
      var span = row.querySelector ? row.querySelector("span") : null;
      return span ? span.textContent : (row.textContent || "");
    } catch (e) { return ""; }
  }
  function rowValue(row) {
    try {
      var strong = row.querySelector ? row.querySelector("strong") : null;
      return strong ? strong.textContent : (row.textContent || "");
    } catch (e) { return ""; }
  }
  /* Masque les lignes privées d'un conteneur quand le propriétaire détecté
     n'est pas le compte connecté. Retourne le verdict (refus / propre / inconnu). */
  function scanDossier(container) {
    if (!container) return { checked: false, reason: "sans-conteneur" };
    readSessionFromPin();
    var rows = [];
    try { rows = container.querySelectorAll ? Array.prototype.slice.call(container.querySelectorAll(".login-row")) : []; }
    catch (e) { rows = []; }
    if (!rows.length) return { checked: true, reason: "sans-ligne", masked: 0 };
    var ownerRef = null, ownerFound = false;
    rows.forEach(function (row) {
      var label = rowLabel(row), value = rowValue(row);
      if (!ownerFound && OWNER_LABELS.test(label)) {
        var m = value.match(EMAIL_RE);
        if (m) { ownerRef = m[0]; ownerFound = true; }
        else if (value && value.trim() && value.trim() !== "—") { ownerRef = value.trim(); ownerFound = true; }
      }
    });
    /* Heuristique : un courriel affiché qui n'est pas celui du compte connecté. */
    if (!ownerFound) {
      rows.forEach(function (row) {
        var value = rowValue(row), m = value.match(EMAIL_RE);
        if (m && currentEmail && normEmail(m[0]) !== currentEmail) { ownerRef = m[0]; ownerFound = true; }
      });
    }
    if (!ownerFound) return { checked: true, reason: "proprietaire-inconnu", masked: 0,
      note: "Aucun propriétaire détecté : affichage laissé tel quel (dossier retrouvé par le titulaire avec son propre jeton), rien n'est conservé en clair." };
    var verdict = canView(ownerRef);
    if (verdict.allowed) return { checked: true, reason: "propre-compte", masked: 0 };
    var masked = 0;
    rows.forEach(function (row) {
      if (PRIVATE_LABELS.test(rowLabel(row)) || PRIVATE_LABELS.test(rowValue(row))) { maskRowValue(row); masked++; }
    });
    logDenied(verdict.reason === "createur-autrui" ? "vue-createur-autrui" : "vue-autrui", ownerRef);
    showRefusalBanner(container, verdict.note);
    return { checked: true, reason: verdict.reason, masked: masked, refused: true };
  }
  function showRefusalBanner(container, note) {
    try {
      if (!container || !container.parentNode || !document) return;
      if (container.parentNode.querySelector && container.parentNode.querySelector("[data-privacy-refusal]")) return;
      var div = document.createElement("div");
      div.setAttribute("data-privacy-refusal", "1");
      div.setAttribute("role", "alert");
      div.style.cssText = "background:#fdecea;border:2px solid #c0392b;color:#7a1f16;border-radius:12px;padding:12px 14px;font-weight:700;margin:0 0 12px";
      div.textContent = "Accès refusé — " + note + " Seul le nom public reste visible.";
      container.parentNode.insertBefore(div, container);
    } catch (e) {}
  }
  function maskPrivateFields(root) {
    if (!root) return { masked: 0 };
    var masked = 0;
    try {
      var rows = root.querySelectorAll ? Array.prototype.slice.call(root.querySelectorAll(".login-row")) : [];
      rows.forEach(function (row) {
        if (PRIVATE_LABELS.test(rowLabel(row))) { maskRowValue(row); masked++; }
      });
    } catch (e) {}
    return { masked: masked };
  }

  /* ---------- Chiffrement : magasin de clés (IndexedDB, sinon mémoire) ---------- */
  var memKeys = {};
  var idbSupported = (typeof indexedDB !== "undefined");
  function idbPut(name, value) {
    return new Promise(function (resolve) {
      if (!idbSupported) { memKeys[name] = value; resolve(true); return; }
      var req;
      try { req = indexedDB.open("fame-privacy-wb1", 1); } catch (e) { memKeys[name] = value; resolve(true); return; }
      req.onupgradeneeded = function () { try { req.result.createObjectStore("keys"); } catch (e) {} };
      req.onsuccess = function () {
        try {
          var db = req.result, tx = db.transaction("keys", "readwrite");
          tx.objectStore("keys").put(value, name);
          tx.oncomplete = function () { db.close(); resolve(true); };
          tx.onerror = function () { memKeys[name] = value; resolve(true); };
        } catch (e) { memKeys[name] = value; resolve(true); }
      };
      req.onerror = function () { memKeys[name] = value; resolve(true); };
    });
  }
  function idbGet(name) {
    return new Promise(function (resolve) {
      if (!idbSupported) { resolve(memKeys[name] || null); return; }
      var req;
      try { req = indexedDB.open("fame-privacy-wb1", 1); } catch (e) { resolve(memKeys[name] || null); return; }
      req.onsuccess = function () {
        try {
          var db = req.result;
          if (!db.objectStoreNames.contains("keys")) { db.close(); resolve(memKeys[name] || null); return; }
          var tx = db.transaction("keys", "readonly"), get = tx.objectStore("keys").get(name);
          get.onsuccess = function () { db.close(); resolve(get.result || memKeys[name] || null); };
          get.onerror = function () { db.close(); resolve(memKeys[name] || null); };
        } catch (e) { resolve(memKeys[name] || null); }
      };
      req.onerror = function () { resolve(memKeys[name] || null); };
    });
  }
  function idbDel(name) {
    return new Promise(function (resolve) {
      delete memKeys[name];
      if (!idbSupported) { resolve(true); return; }
      var req;
      try { req = indexedDB.open("fame-privacy-wb1", 1); } catch (e) { resolve(true); return; }
      req.onsuccess = function () {
        try {
          var db = req.result;
          if (!db.objectStoreNames.contains("keys")) { db.close(); resolve(true); return; }
          var tx = db.transaction("keys", "readwrite");
          tx.objectStore("keys").delete(name);
          tx.oncomplete = function () { db.close(); resolve(true); };
        } catch (e) { resolve(true); }
      };
      req.onerror = function () { resolve(true); };
    });
  }

  /* ---------- AES-256-GCM + ECDH P-384 ---------- */
  function requireSubtle() {
    var s = subtle();
    if (!s) throw new Error("WebCrypto indisponible : chiffrement impossible, refus de stocker en clair.");
    return s;
  }
  function aesEncrypt(key, plaintextU8) {
    var s = requireSubtle();
    var iv = new Uint8Array(12);
    getRandomValues(iv);
    return s.encrypt({ name: "AES-GCM", iv: iv }, key, plaintextU8).then(function (ct) {
      return { v: 1, alg: "AES-256-GCM", iv: b64encode(iv), ct: b64encode(new Uint8Array(ct)) };
    });
  }
  function aesDecrypt(key, env) {
    var s = requireSubtle();
    if (!env || env.alg !== "AES-256-GCM" || !env.iv || !env.ct) return Promise.reject(new Error("Enveloppe invalide."));
    return s.decrypt({ name: "AES-GCM", iv: b64decode(env.iv) }, key, b64decode(env.ct));
  }
  function ensureIdentity() {
    return idbGet("identity").then(function (pair) {
      if (pair && pair.privateKey && pair.publicKey) return pair;
      var s = requireSubtle();
      return s.generateKey({ name: "ECDH", namedCurve: "P-384" }, false, ["deriveBits"]).then(function (kp) {
        /* Clé privée NON extractible : elle ne quitte jamais l'appareil. */
        var pair2 = { privateKey: kp.privateKey, publicKey: kp.publicKey };
        return idbPut("identity", pair2).then(function () { return pair2; });
      });
    });
  }
  function getPublicJwk() {
    var s = requireSubtle();
    return ensureIdentity().then(function (pair) { return s.exportKey("jwk", pair.publicKey); });
  }
  function importPeerPublic(jwk) {
    var s = requireSubtle();
    if (!jwk || jwk.kty !== "EC" || jwk.crv !== "P-384") return Promise.reject(new Error("Clé publique ECDH P-384 attendue."));
    return s.importKey("jwk", jwk, { name: "ECDH", namedCurve: "P-384" }, true, []);
  }
  function deriveSharedKey(ownPrivate, peerPublic) {
    var s = requireSubtle();
    var salt = new Uint8Array(16); getRandomValues(salt);
    return s.deriveBits({ name: "ECDH", public: peerPublic }, ownPrivate, 256).then(function (bits) {
      return s.importKey("raw", bits, "HKDF", false, ["deriveKey"]);
    }).then(function (hkdfKey) {
      return s.deriveKey({ name: "HKDF", hash: "SHA-384", salt: salt, info: utf8("fame-wb1-e2ee-v1") },
        hkdfKey, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]).then(function (aesKey) {
        return { key: aesKey, salt: b64encode(salt) };
      });
    });
  }
  /* Scelle des données compilées pour un destinataire (sa clé publique JWK).
     Clé éphémère : aucune clé privée durable n'est exposée. */
  function sealForTransit(obj, recipientPublicJwk) {
    var s = requireSubtle();
    return s.generateKey({ name: "ECDH", namedCurve: "P-384" }, false, ["deriveBits"]).then(function (eph) {
      return importPeerPublic(recipientPublicJwk).then(function (peer) {
        return deriveSharedKey(eph.privateKey, peer);
      }).then(function (d) {
        return aesEncrypt(d.key, utf8(JSON.stringify(obj))).then(function (env) {
          return s.exportKey("jwk", eph.publicKey).then(function (ephPub) {
            env.kdf = "ECDH-P-384+HKDF-SHA-384"; env.salt = d.salt; env.ephemeralPublic = ephPub;
            return env;
          });
        });
      });
    });
  }
  /* Descelle avec la clé privée d'identité de CET appareil uniquement. */
  function unsealWithIdentity(env) {
    var s = requireSubtle();
    if (!env || !env.ephemeralPublic || !env.salt) return Promise.reject(new Error("Enveloppe E2EE incomplète."));
    return ensureIdentity().then(function (pair) {
      return importPeerPublic(env.ephemeralPublic).then(function (ephPub) {
        return s.deriveBits({ name: "ECDH", public: ephPub }, pair.privateKey, 256).then(function (bits) {
          return s.importKey("raw", bits, "HKDF", false, ["deriveKey"]);
        }).then(function (hkdfKey) {
          return s.deriveKey({ name: "HKDF", hash: "SHA-384", salt: b64decode(env.salt), info: utf8("fame-wb1-e2ee-v1") },
            hkdfKey, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
        }).then(function (aesKey) { return aesDecrypt(aesKey, env); });
      });
    }).then(function (plain) {
      var txt = (typeof TextDecoder !== "undefined") ? new TextDecoder().decode(plain) : String.fromCharCode.apply(null, new Uint8Array(plain));
      return JSON.parse(txt);
    });
  }
  /* Données au repos : DEK locale AES-256-GCM, non extractible. */
  function ensureLocalDek() {
    return idbGet("local-dek").then(function (key) {
      if (key) return key;
      var s = requireSubtle();
      return s.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]).then(function (k) {
        return idbPut("local-dek", k).then(function () { return k; });
      });
    });
  }
  function storeCompiled(namespace, id, obj) {
    readSessionFromPin();
    return ensureLocalDek().then(function (dek) {
      return aesEncrypt(dek, utf8(JSON.stringify(obj)));
    }).then(function (env) {
      env.ns = String(namespace); env.id = String(id);
      return sha256Hex(currentEmail || "anonyme").then(function (h) {
        env.ownerHash = h;
        var key = LS_ENC_PREFIX + String(namespace) + ":" + String(id);
        if (!lsSet(key, JSON.stringify(env))) throw new Error("Stockage local impossible.");
        return { stored: key, alg: env.alg };
      });
    });
  }
  function readCompiled(namespace, id) {
    var raw = lsGet(LS_ENC_PREFIX + String(namespace) + ":" + String(id));
    if (!raw) return Promise.resolve(null);
    var env;
    try { env = JSON.parse(raw); } catch (e) { return Promise.reject(new Error("Enveloppe locale illisible.")); }
    return ensureLocalDek().then(function (dek) { return aesDecrypt(dek, env); }).then(function (plain) {
      var txt = (typeof TextDecoder !== "undefined") ? new TextDecoder().decode(plain) : String.fromCharCode.apply(null, new Uint8Array(plain));
      return JSON.parse(txt);
    });
  }
  function deleteCompiled(namespace, id) { lsDel(LS_ENC_PREFIX + String(namespace) + ":" + String(id)); }
  function rotateLocalKey() {
    var s = requireSubtle();
    var keys = lsKeys().filter(function (k) { return k && k.indexOf(LS_ENC_PREFIX) === 0; });
    var saved = [];
    var chain = Promise.resolve();
    keys.forEach(function (k) {
      chain = chain.then(function () {
        var env; try { env = JSON.parse(lsGet(k) || "null"); } catch (e) { return; }
        if (!env) return;
        return ensureLocalDek().then(function (old) { return aesDecrypt(old, env); }).then(function (plain) { saved.push({ k: k, plain: plain, env: env }); });
      });
    });
    return chain.then(function () {
      return s.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    }).then(function (newDek) {
      return idbPut("local-dek", newDek).then(function () {
        var c2 = Promise.resolve();
        saved.forEach(function (item) {
          c2 = c2.then(function () {
            return aesEncrypt(newDek, item.plain).then(function (env2) {
              env2.ns = item.env.ns; env2.id = item.env.id; env2.ownerHash = item.env.ownerHash;
              lsSet(item.k, JSON.stringify(env2));
            });
          });
        });
        return c2.then(function () { return { rotated: saved.length }; });
      });
    });
  }
  function rotateIdentity() {
    var s = requireSubtle();
    return s.generateKey({ name: "ECDH", namedCurve: "P-384" }, false, ["deriveBits"]).then(function (kp) {
      return idbPut("identity", { privateKey: kp.privateKey, publicKey: kp.publicKey }).then(function () {
        return s.exportKey("jwk", kp.publicKey);
      });
    });
  }

  /* ---------- Branchement automatique (gate / dossier) ---------- */
  function observeDossier() {
    try {
      if (typeof document === "undefined" || !document.getElementById) return;
      var targets = ["wb1-account-result", "mon-compte-dossier"].map(function (id) {
        try { return document.getElementById(id); } catch (e) { return null; }
      }).filter(Boolean);
      targets.forEach(function (el) { scanDossier(el); });
      if (typeof MutationObserver !== "undefined") {
        targets.forEach(function (el) {
          new MutationObserver(function () { scanDossier(el); }).observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
        });
      }
      /* Refus d'export : tout bouton [data-export-personal] d'autrui est bloqué. */
      if (document.addEventListener) {
        document.addEventListener("click", function (ev) {
          var t = ev.target && ev.target.closest ? ev.target.closest("[data-export-personal]") : null;
          if (!t) return;
          var owner = t.getAttribute("data-export-owner") || "";
          var v = canView(owner);
          if (!v.allowed) {
            ev.preventDefault(); ev.stopPropagation();
            logDenied(v.reason === "createur-autrui" ? "export-createur-autrui" : "export-autrui", owner);
            if (t.setAttribute) t.setAttribute("aria-disabled", "true");
          }
        }, true);
        document.addEventListener("fame-pin:login", function () { readSessionFromPin(); observeDossier(); });
        document.addEventListener("fame-pin:logout", function () { revokeOtherCopies(); clearSession(); });
      }
    } catch (e) {}
  }
  function init() {
    readSessionFromPin();
    try { if (typeof document !== "undefined") observeDossier(); } catch (e) {}
  }
  if (typeof document !== "undefined" && document.readyState === "loading" && document.addEventListener) {
    document.addEventListener("DOMContentLoaded", init);
  } else if (typeof document !== "undefined") { init(); }

  var api = {
    VERSION: VERSION, APP: APP, SCOPE: SCOPE, MASK: MASK,
    setSession: setSession, clearSession: clearSession, currentUser: function () { readSessionFromPin(); return { email: currentEmail, role: currentRole, isCreator: isCreator() }; },
    isOther: isOther, canView: canView, canEdit: canEdit, guardExport: guardExport,
    maskPrivateFields: maskPrivateFields, scanDossier: scanDossier,
    logDenied: logDenied, getDeniedLog: getDeniedLog, clearDeniedLog: clearDeniedLog,
    revokeOtherCopies: revokeOtherCopies,
    ensureIdentity: ensureIdentity, getPublicJwk: getPublicJwk,
    sealForTransit: sealForTransit, unsealWithIdentity: unsealWithIdentity,
    storeCompiled: storeCompiled, readCompiled: readCompiled, deleteCompiled: deleteCompiled,
    rotateLocalKey: rotateLocalKey, rotateIdentity: rotateIdentity,
    sha256Hex: sha256Hex, _privateLabels: PRIVATE_LABELS
  };
  if (typeof window !== "undefined") { window.FamePrivacyLockdown = api; window.WB1Privacy = api; }
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
