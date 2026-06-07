/**
 * client-alice/src/crypto/pedersen.js
 * Engagement de Pedersen — côté Alice
 * C = s·G + r·H
 *
 * s = montant (secret, reste dans IndexedDB)
 * r = blinding factor (secret, reste dans IndexedDB)
 * C = engagement public (envoyé à Bob)
 */

import { G, H } from "./ecc.js";

/**
 * Calcule l'engagement de Pedersen C = s·G + r·H
 * @param {BigInt} s - Le secret (montant)
 * @param {BigInt} r - Le facteur d'aveuglement aléatoire
 * @returns {Point} C — engagement public
 */
export function commit(s, r) {
  const sG = G.mul(s);
  const rH = H.mul(r);
  return sG.add(rH);
}

/**
 * Vérifie un engagement (uniquement si on connaît s et r)
 * Alice peut l'utiliser pour vérifier sa propre pièce
 */
export function verifyCommitment(C, s, r) {
  const expected = commit(s, r);
  return C.equals(expected);
}

export { G, H };