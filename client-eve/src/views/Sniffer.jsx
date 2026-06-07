import React, { useState, useEffect, useRef } from "react";
import { getLogs } from "../api.js";
import { onWsEvent } from "../websocket.js";
import PacketRow from "../components/PacketRow.jsx";

/**
 * CORRECTIONS DE PERFORMANCE :
 * 1. HTTP_LOG via WS : accepté UNIQUEMENT dans cet onglet (le seul endroit pertinent).
 *    Mais on n'accepte plus en temps réel en permanence — on RATE-LIMITE à 1 update/2s
 *    via un buffer (sinon 31 000 events = 31 000 re-renders).
 * 2. Le polling setInterval est supprimé quand on reçoit déjà le WS.
 * 3. Buffer intermédiaire : les HTTP_LOG entrants sont accumulés 2s puis flushés en
 *    un seul setState — au lieu d'un setState par paquet.
 * 4. MAX_LOGS réduit de 200 à 80.
 */

const MAX_LOGS  = 80;
const FLUSH_MS  = 2000; // Flush du buffer toutes les 2s max

export default function Sniffer() {
  const [logs,     setLogs]     = useState([]);
  const [selected, setSelected] = useState(null);
  const [paused,   setPaused]   = useState(false);
  const [filter,   setFilter]   = useState("ALL");
  const [wsActive, setWsActive] = useState(false);

  const bufferRef  = useRef([]);   // Buffer intermédiaire non-réactif
  const pausedRef  = useRef(false);
  const timerRef   = useRef(null);

  // Synchroniser pausedRef avec l'état React
  useEffect(() => { pausedRef.current = paused; }, [paused]);

  useEffect(() => {
    // Chargement initial via HTTP (une seule fois)
    getLogs().then(res => {
      if (res.ok) setLogs((res.data.logs || []).slice(0, MAX_LOGS));
    });

    // Écoute WS des HTTP_LOG avec buffer + flush différé
    const off = onWsEvent("HTTP_LOG", ({ logEntry }) => {
      if (pausedRef.current) return;

      bufferRef.current.unshift(logEntry);

      // Programmer un flush si pas déjà en attente
      if (!timerRef.current) {
        timerRef.current = setTimeout(() => {
          const batch = bufferRef.current.splice(0); // Vider le buffer
          timerRef.current = null;
          if (batch.length === 0) return;
          setLogs(prev => [...batch, ...prev].slice(0, MAX_LOGS));
        }, FLUSH_MS);
      }
    });

    return () => {
      off();
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  // Rafraîchissement manuel uniquement
  async function refresh() {
    const res = await getLogs();
    if (res.ok) setLogs((res.data.logs || []).slice(0, MAX_LOGS));
  }

  const filtered = logs.filter(l => {
    const url = l.url || l.path || "";
    if (filter === "ALL")    return true;
    if (filter === "MINT")   return url.includes("/mint");
    if (filter === "SPEND")  return url.includes("/spend");
    if (filter === "ERRORS") return l.status >= 400;
    return true;
  });

  const mintCount   = logs.filter(l => (l.url||l.path||"").includes("/mint")).length;
  const spendCount  = logs.filter(l => (l.url||l.path||"").includes("/spend")).length;
  const errorCount  = logs.filter(l => l.status >= 400).length;

  return (
    <div className="page-sniffer">
      <h2>🔬 Sniffer Réseau — Interception des paquets</h2>
      <p className="page-desc">
        Eve intercepte le journal public du nœud Bob. Les paquets sont mis à jour
        toutes les {FLUSH_MS / 1000}s pour ne pas surcharger le navigateur.
        <strong> s et r sont absents de tous les paquets.</strong>
      </p>

      {/* Barre d'outils */}
      <div className="sniffer-toolbar">
        <div className="filter-tabs">
          {[
            { id: "ALL",    label: "Tout",  count: logs.length },
            { id: "MINT",   label: "MINT",  count: mintCount },
            { id: "SPEND",  label: "SPEND", count: spendCount },
            { id: "ERRORS", label: "Erreurs", count: errorCount, red: true },
          ].map(f => (
            <button
              key={f.id}
              className={`filter-tab ${filter === f.id ? "active" : ""}`}
              onClick={() => setFilter(f.id)}
            >
              {f.label}
              <span className={`tab-count ${f.red ? "tab-red" : ""}`}>{f.count}</span>
            </button>
          ))}
        </div>
        <div className="sniffer-controls">
          <button
            className={`btn-pause ${paused ? "paused" : ""}`}
            onClick={() => setPaused(p => !p)}
          >
            {paused ? "▶ Reprendre" : "⏸ Pause"}
          </button>
          <button className="btn-refresh-sm" onClick={refresh} title="Recharger depuis Bob">
            ↻
          </button>
          <button className="btn-clear" onClick={() => { setLogs([]); bufferRef.current = []; }}>
            ✕ Vider
          </button>
          <span className="pkt-count">{filtered.length} paquets</span>
        </div>
      </div>

      {/* En-tête colonnes */}
      <div className="sniffer-header">
        <span>Heure</span>
        <span>Méthode</span>
        <span>URL</span>
        <span>Status</span>
        <span>Durée</span>
        <span>Résumé</span>
        <span>🔒</span>
      </div>

      {/* Liste des paquets */}
      <div className="sniffer-body">
        {filtered.length === 0 ? (
          <div className="sniffer-empty">
            Aucun paquet. Attendez qu'Alice minte ou dépense, ou cliquez ↻ pour recharger.
          </div>
        ) : (
          filtered.map((log, i) => (
            <PacketRow
              key={log.id || i}
              log={log}
              selected={selected?.id === log.id}
              onClick={() => setSelected(selected?.id === log.id ? null : log)}
            />
          ))
        )}
      </div>

      {/* Détail du paquet sélectionné */}
      {selected && (
        <div className="packet-detail">
          <div className="pd-header">
            <h3>📦 {selected.method} {(selected.url || selected.path || "").replace("http://localhost:3000", "")}</h3>
            <button onClick={() => setSelected(null)}>✕</button>
          </div>

          <div className="pd-grid">
            <div className="pd-section">
              <h4>Informations réseau</h4>
              <div className="pd-table">
                <div className="pd-row"><span>Timestamp</span><code>{new Date(selected.ts || selected.timestamp).toLocaleString()}</code></div>
                <div className="pd-row"><span>IP source</span><code>{selected.ip || "127.0.0.1"}</code></div>
                <div className="pd-row"><span>Méthode</span><code>{selected.method}</code></div>
                <div className="pd-row"><span>Status</span><code>{selected.status}</code></div>
                <div className="pd-row"><span>Durée</span><code>{selected.duration}ms</code></div>
              </div>
            </div>

            <div className="pd-section">
              <h4>Payload intercepté</h4>
              {selected.bodySummary ? (
                <pre className="pd-payload">{JSON.stringify(selected.bodySummary, null, 2)}</pre>
              ) : (
                <div className="pd-empty">Aucune donnée de body</div>
              )}
            </div>

            <div className="pd-section pd-zkp">
              <h4>🔍 Analyse ZKP</h4>
              {(selected.url || selected.path || "").includes("/spend") && (
                <div className="zkp-analysis">
                  <div className="zkp-row"><span>s présent</span><span className="zkp-no">❌ NON</span></div>
                  <div className="zkp-row"><span>r présent</span><span className="zkp-no">❌ NON</span></div>
                  <div className="zkp-row"><span>k1, k2 présents</span><span className="zkp-no">❌ NON</span></div>
                  <div className="zkp-row"><span>Preuve (Ahex, e, z1, z2)</span><span className="zkp-yes">✅ visible — inutilisable sans s,r</span></div>
                  <div className="zkp-conclusion">Le Σ-protocole de Schnorr garantit la confidentialité par construction.</div>
                </div>
              )}
              {(selected.url || selected.path || "").includes("/mint") && (
                <div className="zkp-analysis">
                  <div className="zkp-row"><span>Montant réel (s)</span><span className="zkp-no">❌ caché par range proof</span></div>
                  <div className="zkp-row"><span>Blinding factor (r)</span><span className="zkp-no">❌ NON</span></div>
                  <div className="zkp-row"><span>Range proof</span><span className="zkp-yes">✅ 16 OR-proofs publics</span></div>
                  <div className="zkp-conclusion">Eve sait que s ∈ [0, 65535] — pas la valeur exacte.</div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="sniffer-legend">
        <h4>Légende</h4>
        <div className="legend-grid">
          <span className="leg-item"><span className="leg-dot mint" />MINT</span>
          <span className="leg-item"><span className="leg-dot spend" />SPEND</span>
          <span className="leg-item"><span className="leg-dot ds" />409 Double-spend</span>
          <span className="leg-item">🔒 s et r absents de tous les paquets</span>
        </div>
      </div>
    </div>
  );
}