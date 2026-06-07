/**
 * client-alice/src/api.js
 * Couche de communication HTTP avec le serveur Bob
 *
 * RÈGLE FONDAMENTALE :
 * s et r ne figurent JAMAIS dans les payloads envoyés à Bob.
 * Ils restent dans IndexedDB — seule la preuve ZKP transite sur le réseau.
 */

const BOB_URL = "http://localhost:3000";

// Log des requêtes HTTP pour le panneau Network d'Alice
const requestLog = [];
const listeners  = [];

function addLog(entry) {
  requestLog.unshift(entry);
  if (requestLog.length > 100) requestLog.pop();
  listeners.forEach(fn => fn([...requestLog]));
}

export function onNetworkLog(fn) {
  listeners.push(fn);
  return () => {
    const idx = listeners.indexOf(fn);
    if (idx !== -1) listeners.splice(idx, 1);
  };
}

export function getNetworkLog() {
  return [...requestLog];
}

/**
 * Requête générique avec logging
 */
async function request(method, path, body = null) {
  const url   = `${BOB_URL}${path}`;
  const start = Date.now();
  const logId = Date.now() + Math.random();

  const entry = {
    id:        logId,
    method,
    url,
    path,
    status:    null,
    duration:  null,
    body:      body ? sanitizeBody(body, path) : null,
    response:  null,
    timestamp: start,
    pending:   true,
  };

  addLog(entry);

  try {
    const options = {
      method,
      headers: { "Content-Type": "application/json" },
    };
    if (body) options.body = JSON.stringify(body);

    const res  = await fetch(url, options);
    const data = await res.json();
    const duration = Date.now() - start;

    entry.status   = res.status;
    entry.duration = duration;
    entry.response = data;
    entry.pending  = false;
    addLog(entry);

    return { ok: res.ok, status: res.status, data };
  } catch (err) {
    entry.status   = 0;
    entry.duration = Date.now() - start;
    entry.error    = err.message;
    entry.pending  = false;
    addLog(entry);
    throw err;
  }
}

/**
 * POST /api/mint
 * Envoie l'engagement C et la range proof à Bob.
 * NE contient PAS s ni r.
 *
 * @param {{ Chex, rangeProof, label }} payload
 */
export async function mintCoin({ Chex, rangeProof, label }) {
  // Vérification de sécurité — s et r ne doivent pas être dans le payload
  if ("s" in arguments[0] || "r" in arguments[0]) {
    throw new Error("SECURITY ERROR : s ou r présents dans mintCoin() — refusé");
  }

  return request("POST", "/api/mint", { Chex, rangeProof, label });
}

/**
 * POST /api/spend
 * Envoie la preuve Schnorr à Bob.
 * NE contient PAS s, r, k1, k2.
 *
 * @param {{ Chex, Ahex, e, z1, z2, serial, ctx }} payload
 */
export async function spendCoin({ Chex, Ahex, e, z1, z2, serial, ctx }) {
  // Vérification de sécurité
  if ("s" in arguments[0] || "r" in arguments[0]) {
    throw new Error("SECURITY ERROR : s ou r présents dans spendCoin() — refusé");
  }

  return request("POST", "/api/spend", { Chex, Ahex, e, z1, z2, serial, ctx });
}

/**
 * GET /api/registry
 */
export async function getRegistry() {
  return request("GET", "/api/registry");
}

/**
 * GET /api/stats
 */
export async function getStats() {
  return request("GET", "/api/stats");
}

/**
 * GET /api/health — vérifie que Bob est en vie
 */
export async function checkBobHealth() {
  try {
    const res = await fetch(`${BOB_URL}/api/health`);
    const data = await res.json();
    return { alive: res.ok, data };
  } catch {
    return { alive: false, error: "Bob inaccessible — démarrez le serveur" };
  }
}

/**
 * DELETE /api/reset — reset complet (démo uniquement)
 */
export async function resetBob() {
  return request("DELETE", "/api/reset");
}

/**
 * Sanitise le body pour les logs — jamais s ni r
 */
function sanitizeBody(body, path) {
  if (path.includes("/mint")) {
    return {
      Chex:           body.Chex?.slice(0, 20) + "…",
      label:          body.label || "",
      rangeProofBits: body.rangeProof?.bits || null,
      bitProofsCount: body.rangeProof?.bitProofs?.length || null,
      "⚠ s":         "ABSENT — dans IndexedDB uniquement",
      "⚠ r":         "ABSENT — dans IndexedDB uniquement",
    };
  }
  if (path.includes("/spend")) {
    return {
      Chex:   body.Chex?.slice(0, 20) + "…",
      Ahex:   body.Ahex?.slice(0, 20) + "…",
      e:      body.e?.toString().slice(0, 20) + "…",
      z1:     body.z1?.toString().slice(0, 20) + "…",
      z2:     body.z2?.toString().slice(0, 20) + "…",
      serial: body.serial?.slice(0, 20) + "…",
      "⚠ s": "ABSENT — la preuve ZKP ne contient pas s",
      "⚠ r": "ABSENT — la preuve ZKP ne contient pas r",
    };
  }
  return body;
}