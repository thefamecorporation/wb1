/* wb1-login-templates.js — Gabarits de connexion WB1 injectes au clic (2026-12-08).
 * Correctif Safe Browsing : la page d'accueil servie au visiteur anonyme ne
 * contient PLUS aucun champ identifiant / mot de passe / courriel (0 champ
 * type="password" dans index.html). Le HTML ci-dessous est le contenu VERBATIM
 * de l'ancienne section #fame-pin et de l'ancien formulaire #wb1-login-form,
 * retires de index.html ; il n'est injecte dans le DOM que quand l'utilisateur
 * clique « Se connecter » (ou quand une session active est reprise au
 * chargement). Les formulaires ne sont jamais presents dans le HTML initial,
 * meme masques.
 * Apres injection : FamePin.init({app:"wb1"}) + branchements de la page
 * (inscription, oeil mot de passe, « rester connecte », mot de passe / PIN
 * oublies, reconnexion, envoi du dossier) — anciennement des <script> en ligne
 * dans index.html, deplaces ici car leurs elements n'existent plus au chargement.
 */
(function () {
  "use strict";
  var PIN_SECTION_HTML = `<section class="fame-pin" id="fame-pin" aria-label="Connexion — WB1">
<div class="fame-login-brand"><svg viewBox="0 0 48 52" aria-hidden="true"><path d="M24 2 44 9v14c0 12-8.5 22-20 27C12.5 45 4 35 4 23V9L24 2z" fill="none" stroke="#e53238" stroke-width="2.5"/><path d="M18 14h13v4.6H23v5h6v4.6h-6V38h-5V14z" fill="#e53238"/></svg><span>Fame Software</span></div>
<p class="fame-login-app">WB1</p>
<p class="fame-login-required">Login required — Connexion requise</p>
<div class="fame-pin-server-note" id="fame-pin-server-note" hidden><span>La double vérification par PIN n’est pas encore activée sur le serveur. Vos comptes et votre connexion actuelle restent disponibles.</span> <button class="fame-pin-btn fame-pin-btn-small" type="button" id="fame-pin-server-retry">Réessayer</button></div>
<div id="fame-pin-account">
<div class="fame-pin-panel" id="fame-pin-login">
<label class="fame-pin-label" for="fame-pin-email">Courriel</label>
<div class="fame-pin-field"><svg class="fame-pin-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5"/></svg><input class="fame-pin-input" id="fame-pin-email" type="email" autocomplete="email" placeholder="vous@exemple.ca"></div>
<label class="fame-pin-label" for="fame-pin-password">Mot de passe</label>
<div class="fame-pin-field fame-pin-field-eye"><svg class="fame-pin-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="1"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg><input class="fame-pin-input" id="fame-pin-password" type="password" autocomplete="current-password" placeholder="Votre mot de passe"><button type="button" class="fame-pin-eye" id="fame-pin-eye" aria-label="Afficher le mot de passe"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.8"/></svg></button></div>
<!-- Rester connecte : preference d'affichage seulement. La session reste gardee pendant l'utilisation et la deconnexion auto apres 1 h sans utilisation s'applique toujours (wb1-access-gate.js) ; la case ne contourne jamais la regle d'1 h. -->
<label class="fame-login-stay"><input type="checkbox" id="fame-pin-stay" checked> Rester connecté</label>
<div class="fame-pin-actions"><button class="fame-pin-btn fame-pin-btn-primary" type="button" id="fame-pin-login-btn">Se connecter</button></div>
</div>
<hr class="fame-login-sep">
<button type="button" class="fame-login-toggle" id="fame-login-signup-toggle" aria-expanded="false" aria-controls="fame-pin-create-account">Créer un compte</button>
<div class="fame-pin-panel" id="fame-pin-create-account" hidden>
<h3 class="fame-pin-subtitle">Créer mon compte</h3>
<label class="fame-pin-label" for="fame-pin-email-new">Courriel</label>
<input class="fame-pin-input" id="fame-pin-email-new" type="email" autocomplete="email" placeholder="vous@exemple.ca">
<label class="fame-pin-label" for="fame-pin-password-new">Mot de passe (8 caractères minimum)</label>
<input class="fame-pin-input" id="fame-pin-password-new" type="password" autocomplete="new-password" placeholder="Au moins 8 caractères">
<label class="fame-pin-label" for="fame-pin-password-confirm">Confirmer le mot de passe</label>
<input class="fame-pin-input" id="fame-pin-password-confirm" type="password" autocomplete="new-password" placeholder="Retapez votre mot de passe">
<div class="fame-pin-actions"><button class="fame-pin-btn fame-pin-btn-primary" type="button" id="fame-pin-create-account-btn">Créer mon compte</button></div>
<p class="fame-pin-note">Compte client : inscription libre. Les comptes « owner » (Steve) et « VIP » sont créés par l’administrateur.</p>
</div>
<div class="fame-login-links"><button type="button" id="fame-login-forgot-password">Mot de passe oublié</button><button type="button" id="fame-login-forgot-pin">PIN oublié</button><button type="button" id="fame-login-reconnect">Se reconnecter</button></div>
<p class="fame-login-sec">Encrypted Session • Quantum TLS 1.4 • Do not share your access credentials</p>
</div>
<div id="fame-pin-forms" hidden>
<p id="fame-pin-logged-in" hidden><span>Connecté : </span><span id="fame-pin-current-email"></span> <button class="fame-pin-btn fame-pin-btn-small" type="button" id="fame-pin-logout-btn">Se déconnecter</button></p>
<div class="fame-pin-panel" id="fame-pin-create" data-fame-pin-panel="create" hidden>
<h3 class="fame-pin-subtitle">Créer mes deux PIN</h3>
<p class="fame-pin-note">Chaque PIN : exactement 4 chiffres. PIN 1 et PIN 2 doivent être différents. Saisissez chaque PIN deux fois (confirmation).</p>
<div id="fame-pin-current-pins" hidden>
<p class="fame-pin-group-label">Vos PIN actuels (pour modifier la paire)</p>
<p class="fame-pin-group-label">PIN 1 actuel</p>
<div class="fame-pin-group" role="group" aria-label="PIN 1 actuel" data-fame-pin-group="cur1"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 1 actuel, chiffre 1 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 1 actuel, chiffre 2 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 1 actuel, chiffre 3 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 1 actuel, chiffre 4 sur 4"></div>
<p class="fame-pin-group-label">PIN 2 actuel</p>
<div class="fame-pin-group" role="group" aria-label="PIN 2 actuel" data-fame-pin-group="cur2"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 2 actuel, chiffre 1 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 2 actuel, chiffre 2 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 2 actuel, chiffre 3 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 2 actuel, chiffre 4 sur 4"></div>
</div>
<p class="fame-pin-group-label">PIN 1 (nouveau)</p>
<div class="fame-pin-group" role="group" aria-label="PIN 1" data-fame-pin-group="new1"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 1, chiffre 1 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 1, chiffre 2 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 1, chiffre 3 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 1, chiffre 4 sur 4"></div>
<p class="fame-pin-group-label">Confirmer le PIN 1</p>
<div class="fame-pin-group" role="group" aria-label="Confirmer le PIN 1" data-fame-pin-group="new1c"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="Confirmer le PIN 1, chiffre 1 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="Confirmer le PIN 1, chiffre 2 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="Confirmer le PIN 1, chiffre 3 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="Confirmer le PIN 1, chiffre 4 sur 4"></div>
<p class="fame-pin-group-label">PIN 2 (nouveau, différent du PIN 1)</p>
<div class="fame-pin-group" role="group" aria-label="PIN 2" data-fame-pin-group="new2"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 2, chiffre 1 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 2, chiffre 2 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 2, chiffre 3 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 2, chiffre 4 sur 4"></div>
<p class="fame-pin-group-label">Confirmer le PIN 2</p>
<div class="fame-pin-group" role="group" aria-label="Confirmer le PIN 2" data-fame-pin-group="new2c"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="Confirmer le PIN 2, chiffre 1 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="Confirmer le PIN 2, chiffre 2 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="Confirmer le PIN 2, chiffre 3 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="Confirmer le PIN 2, chiffre 4 sur 4"></div>
<div class="fame-pin-keypad" id="fame-pin-keypad-create" aria-label="Clavier numérique"></div>
<div class="fame-pin-actions"><button class="fame-pin-btn fame-pin-btn-primary" type="button" id="fame-pin-set-btn">Définir mes deux PIN</button></div>
</div>
<div class="fame-pin-panel" id="fame-pin-verify" data-fame-pin-panel="verify" hidden>
<h3 class="fame-pin-subtitle">Vérifier mes deux PIN</h3>
<p class="fame-pin-note">Saisissez votre PIN 1 puis votre PIN 2 (4 chiffres chacun). Après 5 échecs, le compte est verrouillé 5 minutes.</p>
<div class="fame-pin-pinrow"><div><p class="fame-pin-group-label">PIN 1</p>
<div class="fame-pin-group" role="group" aria-label="PIN 1" data-fame-pin-group="v1"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 1, chiffre 1 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 1, chiffre 2 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 1, chiffre 3 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 1, chiffre 4 sur 4"></div></div>
<div><p class="fame-pin-group-label">PIN 2</p>
<div class="fame-pin-group" role="group" aria-label="PIN 2" data-fame-pin-group="v2"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 2, chiffre 1 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 2, chiffre 2 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 2, chiffre 3 sur 4"><input class="fame-pin-box" type="password" inputmode="numeric" autocomplete="off" autocorrect="off" maxlength="1" pattern="[0-9]*" aria-label="PIN 2, chiffre 4 sur 4"></div></div></div>
<div class="fame-pin-keypad" id="fame-pin-keypad-verify" aria-label="Clavier numérique"></div>
<div class="fame-pin-actions"><button class="fame-pin-btn fame-pin-btn-primary" type="button" id="fame-pin-verify-btn">Vérifier mes PIN</button><button class="fame-pin-btn" type="button" id="fame-pin-verify-cancel" hidden>Annuler</button><button class="fame-pin-btn" type="button" id="fame-pin-forgot-btn">PIN oubliés ?</button></div>
</div>
<div class="fame-pin-panel" id="fame-pin-locked" hidden>
<h3 class="fame-pin-subtitle">Compte verrouillé</h3>
<p>Trop de tentatives échouées. Réessayez dans <span id="fame-pin-countdown">…</span>. Votre connexion (courriel + mot de passe) continue de fonctionner en lecture seule.</p>
</div>
<div class="fame-pin-panel" id="fame-pin-reset" hidden>
<h3 class="fame-pin-subtitle">PIN oubliés — réinitialisation</h3>
<p class="fame-pin-note" id="fame-pin-reset-hint">Seul l’administrateur (Steve) peut réinitialiser les PIN. Contactez-le par votre canal habituel : il réinitialisera vos PIN, puis vous pourrez en définir de nouveaux après connexion.</p>
<div id="fame-pin-reset-admin" hidden>
<label class="fame-pin-label" for="fame-pin-reset-email">Courriel du compte</label>
<input class="fame-pin-input" id="fame-pin-reset-email" type="email" autocomplete="email" placeholder="vous@exemple.ca">
<div class="fame-pin-actions"><button class="fame-pin-btn" type="button" id="fame-pin-reset-btn">Réinitialiser les PIN</button></div>
</div>
</div>
<div class="fame-pin-panel" id="fame-pin-elevate" hidden>
<h3 class="fame-pin-subtitle">Action sensible</h3>
<p class="fame-pin-note">Les actions sensibles (confirmer un dépôt, révoquer une clé, révéler un jeton) exigent une re-vérification de vos deux PIN.</p>
<div class="fame-pin-actions"><button class="fame-pin-btn" type="button" id="fame-pin-elevate-btn">Vérifier mes PIN pour une action sensible</button></div>
</div>
</div>
<p class="fame-pin-status" id="fame-pin-status" role="status" aria-live="polite"></p>
</section>`;
  var DOSSIER_FORM_HTML = `<form id="wb1-login-form" class="login-form" autocomplete="off"><div class="login-fields"><label>Numéro de compte WB1 <input id="wb1-acct" name="account" type="text" autocomplete="off" placeholder="Votre numéro de compte WB1" required></label> <label>Jeton de référence <input id="wb1-token" name="token" type="password" autocomplete="off" placeholder="Votre jeton de référence" required></label> <button type="button" id="wb1-token-toggle" class="fame-pin-btn fame-pin-btn-small" aria-pressed="false">Afficher le jeton</button></div><button class="btn btn-primary" type="submit">Afficher mon dossier</button><p class="login-msg" id="wb1-login-msg" role="status"></p></form>`;
  var initialized = false;

  function wireLoginExtras() {
function $(id){return document.getElementById(id)}
var toggle=$("fame-login-signup-toggle"),panel=$("fame-pin-create-account");
if(toggle&&panel){toggle.addEventListener("click",function(){var open=panel.hidden;panel.hidden=!open;toggle.setAttribute("aria-expanded",open?"true":"false");toggle.textContent=open?"Masquer l\u2019inscription":"Cr\u00e9er un compte";if(open){var e=$("fame-pin-email-new");if(e)e.focus()}})}
var eye=$("fame-pin-eye"),pw=$("fame-pin-password");
if(eye&&pw){eye.addEventListener("click",function(){var show=pw.type==="password";pw.type=show?"text":"password";eye.setAttribute("aria-label",show?"Masquer le mot de passe":"Afficher le mot de passe");pw.focus()})}
var stay=$("fame-pin-stay");
if(stay){try{stay.checked=localStorage.getItem("wb1-stay-signed-in")!=="0"}catch(e){}stay.addEventListener("change",function(){try{localStorage.setItem("wb1-stay-signed-in",stay.checked?"1":"0")}catch(e){}})}
function status(msg){var s=$("fame-pin-status");if(s){s.textContent=msg;s.classList.add("error")}}
var en=(document.documentElement.lang||"fr").slice(0,2)==="en";
var fp=$("fame-login-forgot-password");
if(fp){fp.addEventListener("click",function(){status(en?"Forgot password: only the administrator (Steve) can reset a password. Contact him through your usual channel.":"Mot de passe oubli\u00e9 : seul l\u2019administrateur (Steve) peut r\u00e9initialiser un mot de passe. Contactez-le par votre canal habituel.")})}
var fpin=$("fame-login-forgot-pin");
if(fpin){fpin.addEventListener("click",function(){var b=$("fame-pin-forgot-btn");if(b)b.click();status(en?"Only the administrator (Steve) can reset PINs. Contact him through your usual channel: he will reset your PINs, then you can set new ones after signing in.":"Seul l\u2019administrateur (Steve) peut r\u00e9initialiser les PIN. Contactez-le par votre canal habituel : il r\u00e9initialisera vos PIN, puis vous pourrez en d\u00e9finir de nouveaux apr\u00e8s connexion.")})}
var rc=$("fame-login-reconnect");
if(rc){rc.addEventListener("click",function(){var b=$("wb1-gate-retry");if(b)b.click();else location.reload()})}

  }

/* ACCÈS VIP — DURCISSEMENT REQUIS AVANT TOUTE ACTIVATION (R34) : aucun code VIP n'est actif sur cette page (VIP_SERIES vide, dormant — ne pas activer en l'état). Avant toute activation : (1) code tiré d'un aléa serveur, jamais dérivé de SHA-256(courriel|PIN 4–6 chiffres), environ 10^6 combinaisons ; (2) validation côté serveur uniquement ; (3) rien en clair dans localStorage ({email, code, created} en clair interdit). */
  function wireDossierForm() {
var e=document.getElementById("wb1-login-form");if(e){var t=document.getElementById("wb1-acct"),n=document.getElementById("wb1-token"),o=document.getElementById("wb1-login-msg"),r=document.getElementById("wb1-account-result");e.addEventListener("submit",function(e){e.preventDefault();if(window.FamePin&&window.FamePin.isLoggedIn&&!window.FamePin.isLoggedIn()){if(window.WB1RequestLogin)window.WB1RequestLogin();return;}var o=t.value.replace(/^\s+|\s+$/g,""),u=n.value;r.hidden=!0,r.textContent="",o&&u?(a("Connexion au serveur WB1…",!1),window.wb1Fetch("/api/wb1/accounts",{headers:{"X-Account-Number":o,"X-Account-Token":u}},1e4,!0).then(function(e){var t=e.response;return t.json().catch(function(){return null}).then(function(n){t.ok?(a("Compte chargé depuis le serveur WB1 ("+e.server.label+").",!1),function(e){r.textContent="",r.hidden=!1;var t=e&&"object"==typeof e?e.account||e:{},n=0;Object.keys(t).forEach(function(e){var o=t[e];null!=o&&("[object Array]"===Object.prototype.toString.call(o)?o.forEach(function(t){if(t&&"object"==typeof t){var a=[];["amount","montant","currency","devise","status","statut","date","created_at"].forEach(function(e){void 0!==t[e]&&null!==t[e]&&a.push(String(t[e]))}),r.appendChild(c(e,a.length?a.join(" · "):"—")),n++}else r.appendChild(c(e,String(o))),n++}):"object"!=typeof o&&(r.appendChild(c(e,String(o))),n++))}),n||r.appendChild(c("Compte","Réponse du serveur reçue, sans détail affichable."))}(n)):401===t.status||403===t.status?a("Accès refusé : vérifiez votre numéro de compte et votre jeton d’accès.",!0):404===t.status?a("Compte introuvable sur le serveur WB1.",!0):a("Le serveur WB1 a répondu avec une erreur ("+t.status+"). Réessayez plus tard.",!0)})}).catch(function(){a("Serveur WB1 injoignable pour l’instant. Réessayez plus tard.",!0)})):a("Entrez votre numéro de compte WB1 et votre jeton d’accès.",!0)})}function a(e,t){o.textContent=e,o.className="login-msg"+(t?" error":"")}function c(e,t){var n=document.createElement("div");n.className="login-row";var o=document.createElement("span");o.textContent=e;var r=document.createElement("strong");return r.textContent=t,n.appendChild(o),n.appendChild(r),n}
  }

  /* Injecte la boite de connexion et le formulaire dossier, puis initialise
     FamePin une seule fois. Idempotent : ne re-injecte ni ne re-initialise pas. */
  function injectLoginUI() {
    var pin = document.getElementById("fame-pin");
    if (!pin) {
      var slot = document.getElementById("wb1-login-slot");
      if (slot) slot.innerHTML = PIN_SECTION_HTML;
      pin = document.getElementById("fame-pin");
    }
    if (!document.getElementById("wb1-login-form")) {
      var dslot = document.getElementById("wb1-dossier-slot");
      if (dslot) dslot.innerHTML = DOSSIER_FORM_HTML;
      var note = document.getElementById("wb1-dossier-note");
      if (note) note.hidden = true;
    }
    if (!initialized) {
      initialized = true;
      var pinApi = window.FamePin;
      if (pinApi && pinApi.init) {
        try { pinApi.init({ app: "wb1" }); } catch (e) {}
      }
      wireLoginExtras();
      wireDossierForm();
    }
    if (window.wb1SetLang) {
      try { wb1SetLang((document.documentElement.lang || "fr").slice(0, 2) === "en" ? "en" : "fr"); } catch (e) {}
    }
    return !!document.getElementById("fame-pin");
  }

  window.WB1LoginTemplates = {
    pinSectionHTML: PIN_SECTION_HTML,
    dossierFormHTML: DOSSIER_FORM_HTML,
    injectLoginUI: injectLoginUI
  };
})();
