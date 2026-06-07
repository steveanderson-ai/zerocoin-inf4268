import React, { useState } from "react";

/**
 * Limites de l'anonymat — analyse académique complète
 *
 * Ce que le protocole ZeroCoin simplifié protège bien,
 * ce qu'il ne protège pas, et les améliorations possibles.
 *
 * Cette vue est pédagogique — elle discute les limites théoriques
 * et pratiques du système implémenté.
 */

const sections = [
  {
    id: "what_works",
    title: "✅ Ce que le protocole garantit",
    color: "#00cc66",
    items: [
      {
        title: "Confidentialité du montant",
        detail: "Bob ne connaît jamais le montant s. L'engagement C = s·G + r·H est computationnellement parfait : sans r, impossible d'extraire s. La range proof prouve s ∈ [0, 65535] sans révéler la valeur exacte.",
        proof: "Propriété Hiding de Pedersen : pour tout s, la distribution de C = s·G + r·H (r uniforme) est uniforme sur la courbe.",
      },
      {
        title: "Preuve de connaissance sans révélation (ZKP)",
        detail: "Alice prouve qu'elle possède (s, r) tel que C = s·G + r·H sans les révéler. Le Σ-protocole de Schnorr garantit : Completeness (Alice honnête réussit toujours) + Soundness (un menteur échoue avec probabilité 1 - 1/n) + Zero-Knowledge (Bob apprend 0 information sur s et r).",
        proof: "Équation vérifiée : z₁·G + z₂·H = A + e·C ✓",
      },
      {
        title: "Protection contre la double dépense",
        detail: "Chaque serial = SHA256(s) est unique et lié à s. Bob maintient un nullifier set persistant dans SQLite. Une tentative de double dépense est détectée avant même la vérification ZKP.",
        proof: "Propriété Binding : impossible de produire deux preuves valides pour des serials différents avec le même C (nécessiterait de casser SHA256).",
      },
      {
        title: "Séparation structurelle Alice / Bob",
        detail: "s et r ne quittent jamais le navigateur d'Alice (IndexedDB). Bob ne les reçoit jamais. La séparation est physique : trois processus, trois ports, trois bases de données distinctes.",
        proof: "Vérifiable dans Chrome DevTools → Réseau : aucun payload ne contient s ou r.",
      },
    ],
  },
  {
    id: "what_fails",
    title: "⚠️ Limites et vulnérabilités",
    color: "#ffaa00",
    items: [
      {
        title: "Anonymity set réduit",
        detail: "Dans ce prototype, un seul utilisateur (Alice) minte et dépense. L'anonymity set est donc trivial : 1. Eve identifie Alice avec certitude. Dans un vrai système, de nombreux utilisateurs participent simultanément.",
        severity: "Élevée en démo, faible en production avec N utilisateurs",
      },
      {
        title: "Corrélation temporelle",
        detail: "Les timestamps des mints et des dépenses sont publics dans le registre Bob. Si Alice minte à T₁ et dépense rapidement à T₂, et que peu de pièces existent, Eve peut attribuer la transaction avec forte probabilité.",
        severity: "Modérée — réduite par des délais aléatoires et un grand anonymity set",
      },
      {
        title: "Corrélation d'IP",
        detail: "Bob logue l'adresse IP de chaque requête. Si Alice minte et dépense depuis la même IP, Eve (ou Bob) peut établir la corrélation. Dans notre implémentation, l'IP est visible dans /api/logs.",
        severity: "Élevée — contournée par Tor ou un mixnet dans un vrai système",
      },
      {
        title: "Bits exposés dans les bitCommitments",
        detail: "Notre implémentation pédagogique expose les bits individuels (bitCommitments.bit) dans la range proof. Un observateur pourrait reconstruire s bit par bit. Dans un vrai système ZeroCoin, seuls les engagements Cᵢ sont publiés, pas les bits.",
        severity: "Critique dans notre implémentation — absence dans les vrais systèmes",
      },
      {
        title: "Un seul type de dénomination",
        detail: "ZeroCoin original utilise des pièces de valeur fixe (1, 10, 25, 50, 100 Zerocoin) pour empêcher la dénomination d'identifier une transaction. Notre système expose la plage [0, 65535], ce qui peut donner des indices sur les montants courants.",
        severity: "Modérée",
      },
      {
        title: "Pas de mixage des sorties",
        detail: "Dans un vrai protocole de paiement anonyme, Alice reçoit des pièces qui ont été mélangées entre de nombreux utilisateurs. Ici, la traçabilité mint→spend est directe via le Chex.",
        severity: "Élevée — contournée par Confidential Transactions ou Zcash zk-SNARKs",
      },
    ],
  },
  {
    id: "improvements",
    title: "🚀 Améliorations vers un vrai système",
    color: "#00aaff",
    items: [
      {
        title: "Zcash / zk-SNARKs (Sapling, Orchard)",
        detail: "Zcash remplace les Σ-protocoles interactifs par des preuves non-interactives (SNARK). Une preuve Groth16 fait ~200 octets et se vérifie en ~2ms, contre plusieurs Ko pour nos OR-proofs. Les montants sont entièrement cachés (notes chiffrées).",
      },
      {
        title: "Monero / Ring Signatures + Bulletproofs",
        detail: "Monero utilise des ring signatures (l'expéditeur est caché parmi N signataires) et des Bulletproofs (range proofs compactes logarithmiques). L'anonymity set est structurellement garanti par le protocole.",
      },
      {
        title: "Mixnets et protocoles de routage",
        detail: "Pour cacher la corrélation IP, les transactions peuvent passer par un réseau de mixage (comme Tor ou I2P) qui masque l'origine des paquets.",
      },
      {
        title: "Dénominations fixes",
        detail: "Utiliser des pièces de valeur standard (ex: 1000 FCFA, 5000 FCFA) pour que toutes les transactions d'une même dénomination soient indistinguables.",
      },
      {
        title: "Suppression des timestamps publics",
        detail: "Ne pas publier les timestamps dans le registre public. Bob peut les utiliser en interne pour l'anti-spam, sans les exposer.",
      },
    ],
  },
  {
    id: "real_world",
    title: "🌍 Applications réelles",
    color: "#9977ff",
    items: [
      {
        title: "Zcash (ZEC)",
        detail: "Implémentation production de ZeroCoin avec zk-SNARKs. Transactions shielded entièrement confidentielles. Utilisé pour des paiements réels depuis 2016.",
      },
      {
        title: "Monero (XMR)",
        detail: "Confidentialité par défaut : ring signatures + stealth addresses + Bulletproofs. Tout est caché (montant, expéditeur, destinataire) par défaut.",
      },
      {
        title: "Vote électronique anonyme",
        detail: "Les mêmes primitives (engagements, preuves ZKP) peuvent garantir qu'un vote est valide (1 vote par personne, vote dans [0,1]) sans révéler pour qui.",
      },
      {
        title: "Authentification anonyme",
        detail: "Prouver qu'on appartient à un groupe (ex: abonnés payants) sans révéler son identité. Utilisé dans les systèmes de credentials anonymes (Idemix, U-Prove).",
      },
    ],
  },
];

export default function Limites() {
  const [open, setOpen] = useState({ what_works: true });

  function toggle(id) {
    setOpen(prev => ({ ...prev, [id]: !prev[id] }));
  }

  return (
    <div className="page-limites">
      <h2>📚 Analyse des limites d'anonymat</h2>
      <p className="page-desc">
        Discussion académique des propriétés, limites, et pistes d'amélioration
        du protocole ZeroCoin simplifié implémenté dans ce projet.
      </p>

      {/* Résumé rapide */}
      <div className="limits-summary">
        <div className="ls-card good">
          <h4>✅ Protections cryptographiques</h4>
          <ul>
            <li>Confidentialité du montant (Pedersen hiding)</li>
            <li>ZKP Schnorr — zero-knowledge prouvé</li>
            <li>Anti-double-spend (nullifier set SQLite)</li>
            <li>Séparation physique Alice/Bob/Eve</li>
          </ul>
        </div>
        <div className="ls-card warn">
          <h4>⚠️ Vulnérabilités résiduelles</h4>
          <ul>
            <li>Anonymity set trivial (1 utilisateur)</li>
            <li>Corrélation temporelle (timestamps publics)</li>
            <li>Corrélation IP (logs de Bob)</li>
            <li>Bits exposés dans range proof (pédagogique)</li>
          </ul>
        </div>
      </div>

      {/* Sections détaillées */}
      {sections.map(section => (
        <div key={section.id} className="limits-section">
          <div
            className="ls-header"
            style={{ borderLeftColor: section.color }}
            onClick={() => toggle(section.id)}
          >
            <h3>{section.title}</h3>
            <span>{open[section.id] ? "▲" : "▼"}</span>
          </div>

          {open[section.id] && (
            <div className="ls-body">
              {section.items.map((item, i) => (
                <div key={i} className="ls-item">
                  <div className="lsi-title" style={{ color: section.color }}>
                    {item.title}
                  </div>
                  <p className="lsi-detail">{item.detail}</p>
                  {item.proof && (
                    <div className="lsi-proof">
                      <strong>Preuve :</strong> <code>{item.proof}</code>
                    </div>
                  )}
                  {item.severity && (
                    <div className="lsi-severity">
                      <strong>Sévérité :</strong> {item.severity}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      ))}

      {/* Conclusion */}
      <div className="limits-conclusion">
        <h3>Conclusion</h3>
        <p>
          Ce projet démontre les fondements cryptographiques d'un protocole de paiement anonyme :
          engagements de Pedersen, Σ-protocoles de Schnorr, range proofs à base d'OR-proofs,
          et gestion d'un nullifier set. La séparation réelle entre Alice (client React + IndexedDB),
          Bob (serveur Node.js + SQLite + WebSocket), et Eve (observateur distinct) rend le système
          démonstratif et réaliste.
        </p>
        <p>
          Les limites identifiées — anonymity set réduit, corrélation temporelle et IP — sont
          caractéristiques des systèmes de première génération. Les protocoles modernes (Zcash,
          Monero) les résolvent par des preuves non-interactives plus compactes, des ring signatures,
          et des architectures réseau dédiées à la confidentialité.
        </p>
      </div>
    </div>
  );
}