import React, { useState, useEffect } from "react";
import { getRegistry, getNullifiers, getMempool, tryIllegalEndpoint } from "../api.js";
import { onWsEvent } from "../websocket.js";

/**
 * CORRECTIONS DE PERFORMANCE :
 * 1. onWsEvent("ANY") remplacé par listeners ciblés — HTTP_LOG exclu.
 * 2. setInterval réduit de 6s → 30s.
 * 3. loadAll() n'est plus déclenché sur HTTP_LOG (était : 3 requêtes API par paquet HTTP).
 */
export default function Registry() {
  const [commitments, setCommitments] = useState([]);
  const [nullifiers,  setNullifiers]  = useState([]);
  const [mempool,     setMempool]     = useState([]);
  const [activeTab,   setActiveTab]   = useState("commitments");
  const [hackAttempt, setHackAttempt] = useState(null);
  const [hackRunning, setHackRunning] = useState(false);
  const [expanded,    setExpanded]    = useState({});

  useEffect(() => {
    loadAll();

    // Listeners ciblés uniquement sur les événements qui changent les données
    const offMint  = onWsEvent("MINT_ACCEPTED",         () => loadAll());
    const offSpend = onWsEvent("SPEND_ACCEPTED",        () => loadAll());
    const offDS    = onWsEvent("DOUBLE_SPEND_DETECTED", () => loadAll());

    // Polling de secours toutes les 30s
    const interval = setInterval(loadAll, 30000);

    return () => {
      offMint();
      offSpend();
      offDS();
      clearInterval(interval);
    };
  }, []);

  async function loadAll() {
    const [c, n, m] = await Promise.allSettled([
      getRegistry(), getNullifiers(), getMempool()
    ]);
    if (c.value?.ok) setCommitments(c.value.data.commitments || []);
    if (n.value?.ok) setNullifiers(n.value.data.nullifiers || []);
    if (m.value?.ok) setMempool(m.value.data.mempool || []);
  }

  const illegalEndpoints = [
    { path: "/api/secrets", label: "GET /api/secrets" },
    { path: "/api/wallets", label: "GET /api/wallets" },
    { path: "/api/amounts", label: "GET /api/amounts" },
    { path: "/api/private", label: "GET /api/private" },
    { path: "/api/alice",   label: "GET /api/alice" },
  ];

  async function tryHack(endpoint) {
    setHackRunning(true);
    setHackAttempt(null);
    const result = await tryIllegalEndpoint(endpoint.path);
    setHackAttempt({ ...result, label: endpoint.label });
    setHackRunning(false);
  }

  function toggleExpand(id) {
    setExpanded(prev => ({ ...prev, [id]: !prev[id] }));
  }

  return (
    <div className="page-registry">
      <h2>📋 Registre — Vue d'Eve</h2>
      <p className="page-desc">
        Tout ce qu'Eve peut accéder sur Bob via les endpoints REST publics.
        Le montant des pièces est structurellement inaccessible : Bob ne le connaît pas.
      </p>

      <div className="reg-tabs">
        {[
          { id: "commitments", label: `Engagements (${commitments.length})` },
          { id: "nullifiers",  label: `Nullifiers (${nullifiers.length})` },
          { id: "mempool",     label: `Mempool (${mempool.length})` },
          { id: "hack",        label: "🚨 Tentatives d'intrusion" },
        ].map(tab => (
          <button
            key={tab.id}
            className={`reg-tab ${activeTab === tab.id ? "active" : ""}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* ENGAGEMENTS */}
      {activeTab === "commitments" && (
        <div className="tab-content">
          <p className="tab-note">
            Source : <code>GET /api/registry</code> — montant <strong>🔒 inconnu de Bob</strong>.
          </p>
          {commitments.length === 0 ? (
            <div className="eve-empty">Aucun engagement.</div>
          ) : (
            <div className="reg-list">
              {commitments.map((c, i) => (
                <div key={i} className={`reg-item ${c.spent ? "spent" : "unspent"}`}>
                  <div className="ri-header" onClick={() => toggleExpand(c.id)}>
                    <div className="ri-main">
                      <span className={`ri-status ${c.spent ? "spent" : "available"}`}>{c.spent ? "✓" : "●"}</span>
                      <code className="ri-chex">{c.Chex.slice(0, 24)}…</code>
                      <span className="ri-label">{c.label || "—"}</span>
                    </div>
                    <div className="ri-meta">
                      <span>{new Date(c.timestamp).toLocaleTimeString()}</span>
                      <span>{expanded[c.id] ? "▲" : "▼"}</span>
                    </div>
                  </div>
                  {expanded[c.id] && (
                    <div className="ri-detail">
                      <div className="rid-row"><span>Engagement C</span><code>{c.Chex}</code></div>
                      <div className="rid-row"><span>Timestamp</span><code>{new Date(c.timestamp).toLocaleString()}</code></div>
                      <div className="rid-row montant-row">
                        <span>Montant</span>
                        <strong className="locked">🔒 Inconnu de Bob — caché par range proof</strong>
                      </div>
                      <div className="rid-row">
                        <span>Range proof</span>
                        <span>{c.hasRangeProof ? `✅ ${c.rangeProofBits} bits` : "—"}</span>
                      </div>
                      <div className="rid-row">
                        <span>Statut</span>
                        <span>{c.spent ? `Dépensée` : "Non dépensée"}</span>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* NULLIFIERS */}
      {activeTab === "nullifiers" && (
        <div className="tab-content">
          <p className="tab-note">
            Source : <code>GET /api/nullifiers</code> — serials dépensés, permanents et publics.
          </p>
          {nullifiers.length === 0 ? (
            <div className="eve-empty">Aucun nullifier.</div>
          ) : (
            <div className="null-list-full">
              {nullifiers.map((n, i) => (
                <div key={i} className="null-item-full">
                  <div className="nf-serial">
                    <span className="nf-label">Serial (nullifier)</span>
                    <code>{n.serial}</code>
                  </div>
                  <div className="nf-meta">
                    <span>↔ C: <code>{n.Chex.slice(0, 24)}…</code></span>
                    <span>Ajouté : {new Date(n.added_at).toLocaleString()}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* MEMPOOL */}
      {activeTab === "mempool" && (
        <div className="tab-content">
          <p className="tab-note">
            Source : <code>GET /api/mempool</code> — preuves ZKP soumises. <strong>s et r absents.</strong>
          </p>
          {mempool.length === 0 ? (
            <div className="eve-empty">Mempool vide.</div>
          ) : (
            <div className="mp-list">
              {mempool.map((entry, i) => (
                <div key={i} className={`mp-item status-${entry.status?.toLowerCase()}`}>
                  <div className="mp-header">
                    <span className={`mp-status ${entry.status?.toLowerCase()}`}>{entry.status}</span>
                    <code className="mp-chex">{entry.Chex?.slice(0, 20)}…</code>
                    <span className="mp-ts">{new Date(entry.submitted_at).toLocaleTimeString()}</span>
                  </div>
                  <div className="mp-proof">
                    <div className="mp-row"><span>A (commit nonce)</span><code>{entry.Ahex?.slice(0, 20)}…</code></div>
                    <div className="mp-row"><span>e (challenge)</span><code>{entry.e?.slice(0, 20)}…</code></div>
                    <div className="mp-row"><span>z1</span><code>{entry.z1?.slice(0, 20)}…</code></div>
                    <div className="mp-row"><span>z2</span><code>{entry.z2?.slice(0, 20)}…</code></div>
                    <div className="mp-row"><span>serial</span><code>{entry.serial?.slice(0, 20)}…</code></div>
                    <div className="mp-row secret-absent"><span>s et r</span><span>❌ ABSENTS — jamais transmis</span></div>
                  </div>
                  {entry.reason && <div className="mp-reason">Raison : {entry.reason}</div>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TENTATIVES D'INTRUSION */}
      {activeTab === "hack" && (
        <div className="tab-content">
          <p className="tab-note">
            Eve tente d'accéder à des endpoints secrets. Bob retourne 404 — ils n'existent pas.
            La séparation est <strong>structurelle</strong>.
          </p>
          <div className="hack-endpoints">
            <h4>Endpoints à tenter</h4>
            <div className="hack-list">
              {illegalEndpoints.map((ep, i) => (
                <div key={i} className="hack-item">
                  <code className="hack-path">{ep.label}</code>
                  <button className="btn-hack" onClick={() => tryHack(ep)} disabled={hackRunning}>
                    {hackRunning ? "…" : "Tenter"}
                  </button>
                </div>
              ))}
            </div>
          </div>
          {hackAttempt && (
            <div className={`hack-result ${hackAttempt.status === 404 ? "blocked" : "unexpected"}`}>
              <h4>Résultat</h4>
              <div className="hr-row"><span>Endpoint</span><code>{hackAttempt.attempted}</code></div>
              <div className="hr-row">
                <span>Status HTTP</span>
                <span className={hackAttempt.status === 404 ? "status-404" : "status-other"}>
                  {hackAttempt.status} {hackAttempt.status === 404 ? "Not Found ← BLOQUÉ" : ""}
                </span>
              </div>
              <div className="hr-row"><span>Durée</span><code>{hackAttempt.duration}ms</code></div>
              {hackAttempt.data && (
                <div className="hr-row">
                  <span>Réponse</span>
                  <pre className="hr-body">{JSON.stringify(hackAttempt.data, null, 2)}</pre>
                </div>
              )}
              <div className="hr-conclusion">
                {hackAttempt.status === 404
                  ? "✅ Bob a rejeté — cet endpoint n'existe pas. s et r inaccessibles structurellement."
                  : "⚠️ Réponse inattendue."}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}