"use strict";
/**
 * shared/crypto/pedersen.js
 * Engagement de Pedersen — logique partagée
 *
 * C = s·G + r·H
 *
 * Propriétés :
 *   Binding  : impossible de trouver s',r' ≠ s,r avec s'·G + r'·H = C
 *              (aussi dur que le DLOG sur secp256k1)
 *   Hiding   : pour tout s, C = s·G + r·H (r aléatoire) est uniforme
 *              → Bob ne peut pas déduire s depuis C seul
 */

const { G, H, Point } = require("./ecc");

/**
 * Calcule l'engagement C = s·G + r·H
 */
function commit(s, r) {
  return G.mul(s).add(H.mul(r));
}

/**
 * Vérifie qu'un engagement correspond à (s, r) connus
 * Utilisé uniquement par Alice (qui connaît ses secrets)
 */
function verifyCommitment(C, s, r) {
  return C.equals(commit(s, r));
}

/**
 * Valide qu'un hex représente un point sur secp256k1
 * Utilisé par Bob lors du mint (validation de C avant insertion)
 */
function validateCommitmentHex(Chex) {
  try {
    const C = Point.fromHex(Chex);
    if (C.isInfinity()) return { valid: false, reason: "Point à l'infini" };

    // Vérification que le point est sur la courbe : y² = x³ + 7 (mod p)
    const { CURVE, mod: modFn } = require("./ecc");
    const lhs = modFn(C.y * C.y, CURVE.p);
    const rhs = modFn(C.x * C.x * C.x + CURVE.b, CURVE.p);
    if (lhs !== rhs) return { valid: false, reason: "Point non sur la courbe secp256k1" };

    return { valid: true, point: C };
  } catch (err) {
    return { valid: false, reason: err.message };
  }
}

module.exports = { commit, verifyCommitment, validateCommitmentHex };