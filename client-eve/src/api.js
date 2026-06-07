/**
 * client-eve/src/api.js
 * Couche HTTP d'Eve — accès aux endpoints PUBLICS de Bob uniquement.
 *
 * Eve peut appeler :
 *   GET /api/registry    → engagements publics (sans montant)
 *   GET /api/nullifiers  → serials dépensés
 *   GET /api/mempool     → preuves soumises
 *   GET /api/logs        → journal HTTP de Bob
 *   GET /api/txlog       → journal des transactions
 *   GET /api/stats       → statistiques globales
 *
 * Eve NE PEUT PAS appeler d'endpoint qui retournerait s ou r
 * — parce que ces endpoints n'existent pas sur Bob.
 * Toute tentative d'appeler /api/secrets → 404 Not Found.
 */

const BOB_URL = "http://localhost:3000";

async function get(path) {
  try {
    const res  = await fetch(`${BOB_URL}${path}`);
    const data = await res.json();
    return { ok: res.ok, status: res.status, data };
  } catch (err) {
    return { ok: false, status: 0, error: err.message };
  }
}

// ── Endpoints publics ─────────────────────────────────────────────────────

export async function getRegistry() {
  return get("/api/registry");
}

export async function getNullifiers() {
  return get("/api/nullifiers");
}

export async function getMempool() {
  return get("/api/mempool");
}

export async function getLogs() {
  return get("/api/logs");
}

export async function getTxLog() {
  return get("/api/txlog");
}

export async function getStats() {
  return get("/api/stats");
}

export async function checkBobHealth() {
  try {
    const res  = await fetch(`${BOB_URL}/api/health`);
    const data = await res.json();
    return { alive: res.ok, data };
  } catch {
    return { alive: false };
  }
}

/**
 * Tentative d'attaque — Eve essaie d'appeler un endpoint inexistant.
 * Bob retourne 404. Cela démontre la séparation structurelle.
 */
export async function tryIllegalEndpoint(path) {
  const start = Date.now();
  try {
    const res  = await fetch(`${BOB_URL}${path}`);
    const data = await res.json();
    return {
      attempted: path,
      status:    res.status,
      success:   res.ok,
      data,
      duration:  Date.now() - start,
    };
  } catch (err) {
    return {
      attempted: path,
      status:    0,
      success:   false,
      error:     err.message,
      duration:  Date.now() - start,
    };
  }
}