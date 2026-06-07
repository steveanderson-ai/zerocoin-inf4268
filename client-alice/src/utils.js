/**
 * client-alice/src/utils.js
 * Utilitaires divers
 */

export function randomUUID() {
  return crypto.randomUUID
    ? crypto.randomUUID()
    : "xxxx-xxxx-xxxx".replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));
}

export function shortHex(hex, chars = 16) {
  if (!hex) return "";
  return hex.slice(0, chars) + "…";
}

export function formatDate(ts) {
  return new Date(ts).toLocaleString("fr-FR");
}
