"use strict";
/**
 * server/crypto/schnorr.js
 * Vérification du Σ-protocole de Schnorr côté serveur (Bob)
 *
 * Bob vérifie : z1·G + z2·H = A + e·C
 * Il ne connaît jamais s ni r — il vérifie uniquement l'équation
 */

const { G, H, mod, CURVE, sha256ToScalar, Point } = require("./ecc");

/**
 * Recalcule le challenge Fiat-Shamir côté serveur
 * Doit donner le même résultat que le client
 * e = SHA256(Chex ∥ Ahex ∥ ctx)
 */
function computeChallenge(Chex, Ahex, ctx = "") {
  const data = Chex + Ahex + ctx;
  return sha256ToScalar(data);
}

/**
 * Vérifie une preuve Schnorr complète
 *
 * @param {string} Chex  - Engagement C en hex
 * @param {string} Ahex  - Commit de nonce A en hex
 * @param {string} eStr  - Challenge e (string décimal ou hex)
 * @param {string} z1Str - Réponse z1
 * @param {string} z2Str - Réponse z2
 * @param {string} ctx   - Contexte (ex: "spend:serial:montant")
 *
 * @returns {{ valid: boolean, steps: Array, reason?: string }}
 */
function verifySchnorr(Chex, Ahex, eStr, z1Str, z2Str, ctx = "") {
  const steps = [];

  try {
    // Reconstruction des points et scalaires
    const C  = Point.fromHex(Chex);
    const A  = Point.fromHex(Ahex);
    const e  = BigInt(eStr);
    const z1 = BigInt(z1Str);
    const z2 = BigInt(z2Str);

    // ── Étape 1 : Vérification du challenge Fiat-Shamir ──
    const eExpected = computeChallenge(Chex, Ahex, ctx);
    const challengeOk = eExpected === e;

    steps.push({
      label: "Vérification du challenge Fiat-Shamir",
      detail: `e_recomputed = SHA256(C ∥ A ∥ ctx)`,
      expected: eExpected.toString(16).slice(0, 16) + "…",
      received: e.toString(16).slice(0, 16) + "…",
      ok: challengeOk,
    });

    if (!challengeOk) {
      return {
        valid: false,
        reason: "CHALLENGE_MISMATCH",
        message: "Le challenge Fiat-Shamir ne correspond pas",
        steps,
      };
    }

    // ── Étape 2 : Calcul du membre gauche z1·G + z2·H ──
    const lhs = G.mul(z1).add(H.mul(z2));

    steps.push({
      label: "Calcul côté gauche",
      detail: "LHS = z1·G + z2·H",
      value: lhs.toShortHex(),
      ok: null,
    });

    // ── Étape 3 : Calcul du membre droit A + e·C ──
    const eC  = C.mul(e);
    const rhs = A.add(eC);

    steps.push({
      label: "Calcul côté droit",
      detail: "RHS = A + e·C",
      value: rhs.toShortHex(),
      ok: null,
    });

    // ── Étape 4 : Comparaison ──
    const valid = lhs.equals(rhs);

    steps.push({
      label: "Vérification finale",
      detail: `z1·G + z2·H ${valid ? "=" : "≠"} A + e·C`,
      ok: valid,
    });

    return {
      valid,
      reason: valid ? "VALIDE" : "EQUATION_FAILED",
      message: valid
        ? "Preuve Schnorr valide — Alice connaît (s, r) sans les révéler"
        : "Équation Schnorr échouée — preuve invalide ou falsifiée",
      steps,
      lhsHex: lhs.toHex(),
      rhsHex: rhs.toHex(),
    };

  } catch (err) {
    return {
      valid: false,
      reason: "PARSE_ERROR",
      message: `Erreur de parsing : ${err.message}`,
      steps,
    };
  }
}

module.exports = { verifySchnorr, computeChallenge };