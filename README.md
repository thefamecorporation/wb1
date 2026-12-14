# WB1 — moyen d'épargne (pas une banque)

État honnête vérifié le 2026-12-14 (America/Toronto). Registre de preuves, aucun chiffre inventé.

## Ce que WB1 est / n'est pas
- WB1 est un moyen d'épargne / option de stockage d'argent opéré par The Fame Corporation.
- WB1 n'est pas une banque licenciée et ne détient aucun fonds : les fonds restent chez PayPal.
- Aucune carte WB1 pour l'instant (décision du 2026-12-14). Aucun partenariat bancaire signé.
- Dépôts clients fermés jusqu'au lancement : n'envoyez rien. Aucune inscription ouverte, aucun paiement accepté.
- Confirmation de dépôt manuelle par l'opérateur dans son PayPal; aucune confirmation automatique branchée sur la page.
- Auto-invest via MarketPulse inactif (aucun ordre réel possible). Aucun taux d'intérêt promis : modèle visé = surplus réel des frais d'abonnements encaissés, moins coûts réels et réserve, redistribué au prorata.

## Preuves publiques (fame-server v1.6.8)
- Santé : `GET /api/health` → status ok, paypal_configured true (configuration seulement, pas un dépôt prouvé).
- Infra : `GET /api/omega/infra/status` → total 1268/1600 (79,3 %), contrôles 64/64; WB1 81/100 (A20 B17 C16 D20 E8).
- Commerce : `GET /api/omega/commerce` → billing_connected false, webhook_connected false, commandes 0, abonnements 0, premier revenu prouvé 0 $; forfaits WB1 enregistrés (Blanc 0, Bleu 2,99, Rouge 4,49, Or 7,48, Platine 11,96, Diamant 17,94 $ US/mois), facturation non connectée.
- Connecteurs : `GET /api/omega/connectors-red` → 70 au registre, 4 connectés prouvés, 16 prêts locaux, 35 en attente Steve, 15 en attente d'approbation, 50 rouges; externes 0/35 connectés (`/api/omega/connectors/external/status`). Aucune connexion fictive.
- Modules : `GET /api/modules7` → 7 modules verts; WB1 rattaché à prédictive, cybersécurité, vocal contextuel, rapports financiers.
- Assistants : `GET /api/omega/assistants` → OMEGA et Alpha–Epsilon live, Zeta dégradé honnêtement (Navigateurs/Web).

## Limites connues (à ne pas masquer)
- Heartbeat écosystème WB1 hors ligne au dernier contrôle public (version rapportée 1.3.74 vs serveur 1.6.8), alors que la sonde infra heartbeat WB1 est présente : écart à réconcilier avant de compter un gain.
- Solde opérateur affiché sur la page = dernier relevé déclaré, pas un solde en direct ni un solde client.
- Textes « future banque / agrément bancaire / cartes virtuelles » encore présents dans la page : à aligner sur la décision « pas une banque, pas de carte » avant tout lancement.
- Webhook PayPal et facturation récurrente non connectés : secret en coffre sécurisé par Steve requis, jamais en clair.

Aucun secret, aucun identifiant financier et aucun solde client ne doivent être ajoutés à ce dépôt.
