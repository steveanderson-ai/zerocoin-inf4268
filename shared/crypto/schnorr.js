"use strict";
/**
 * shared/crypto/schnorr.js
 * Σ-protocole de Schnorr — vérification partagée
 *
 * PROTOCOLE :
 *   Alice prouve qu'elle connaît (s, r) tel que C = s·G + r·H
 *   SANS révéler s ni r.
 *
 *   1. Alice choisit k1, k2 aléatoires
 *   2. Alice envoie  A = k1·G + k2·H
 *   3. Challenge     e = SHA256(C ∥ A ∥ ctx)
 *   4. Alice envoie  z1 = k1 + e·s (mod n)
 *                    z2 = k2 + e·r (mod n)
 *
 * VÉRIFICATION (Bob) :
 *   z1·G + z2·H  =  A + e·C
 *
 * PREUVE DE CORRECTION :
 *   z1·G + z2·H
 *     = (k1 + e·s)·G + (k2 + e·r)·H
 *     = k1·G + k2·H + e·(s·G + r·H)
 *     = A + e·C   ✓
 */

const { G, H, mod, CURVE, sha256ToScalar, Point } = require("./ecc");

/**
 * Recalcule le challenge Fiat-Shamir
 * DOIT produire le même résultat que le client Alice
 *
 * @param {string} Chex  - hex du point C
 * @param {string} Ahex  - hex du point A
 * @param {string} ctx   - contexte libre (ex: "spend:serial:montant")
 * @returns {BigInt}
 */
function computeChallenge(Chex, Ahex, ctx = "") {
  return sha256ToScalar(Chex + Ahex + ctx);
}

/**
 * Vérifie une preuve Schnorr complète côté serveur
 *
 * @param {string} Chex   - engagement C (128 hex)
 * @param {string} Ahex   - commit de nonce A (128 hex)
 * @param {string} eStr   - challenge e (string décimal)
 * @param {string} z1Str  - réponse z1
 * @param {string} z2Str  - réponse z2
 * @param {string} ctx    - contexte
 *
 * @returns {{ valid: boolean, reason: string, steps: Array }}
 */
function verifySchnorr(Chex, Ahex, eStr, z1Str, z2Str, ctx = "") {
  const steps = [];

  try {
    const C  = Point.fromHex(Chex);
    const A  = Point.fromHex(Ahex);
    const e  = BigInt(eStr);
    const z1 = BigInt(z1Str);
    const z2 = BigInt(z2Str);

    // Étape 1 — Vérification du challenge Fiat-Shamir
    const eRecomputed = computeChallenge(Chex, Ahex, ctx);
    const challengeOk = eRecomputed === e;

    steps.push({
      label: "Challenge Fiat-Shamir",
      detail: "e_recomputed = SHA256(C ∥ A ∥ ctx)",
      expected: eRecomputed.toString(16).slice(0, 16) + "…",
      received: e.toString(16).slice(0, 16) + "…",
      ok: challengeOk,
    });

    if (!challengeOk) {
      return {
        valid: false,
        reason: "CHALLENGE_MISMATCH",
        message: "Le challenge Fiat-Shamir recalculé ne correspond pas",
        steps,
      };
    }

    // Étape 2 — Membre gauche : z1·G + z2·H
    const lhs = G.mul(z1).add(H.mul(z2));
    steps.push({
      label:  "LHS = z1·G + z2·H",
      value:  lhs.toShortHex(),
      ok:     null,
    });

    // Étape 3 — Membre droit : A + e·C
    const rhs = A.add(C.mul(e));
    steps.push({
      label:  "RHS = A + e·C",
      value:  rhs.toShortHex(),
      ok:     null,
    });

    // Étape 4 — Comparaison
    const valid = lhs.equals(rhs);
    steps.push({
      label:  `z1·G + z2·H ${valid ? "=" : "≠"} A + e·C`,
      ok:     valid,
    });

    return {
      valid,
      reason:  valid ? "VALIDE" : "EQUATION_FAILED",
      message: valid
        ? "Preuve Schnorr valide — connaissance de (s,r) prouvée sans révélation"
        : "Équation Schnorr échouée — preuve invalide ou falsifiée",
      steps,
      lhsHex: lhs.toHex(),
      rhsHex: rhs.toHex(),
    };

  } catch (err) {
    return {
      valid:   false,
      reason:  "PARSE_ERROR",
      message: `Erreur de parsing : ${err.message}`,
      steps,
    };
  }
}

module.exports = { verifySchnorr, computeChallenge };