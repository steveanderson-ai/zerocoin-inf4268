import React, { useState, useEffect } from "react";
import { getStats, getRegistry, getNullifiers } from "../api.js";
import { onWsEvent } from "../websocket.js";
import AnonymityMeter from "../components/AnonymityMeter.jsx";

/**
 * CORRECTIONS DE PERFORMANCE :
 * 1. onWsEvent("ANY") remplacé par des listeners ciblés sur les vrais événements métier
 *    uniquement (MINT_ACCEPTED, SPEND_ACCEPTED, DOUBLE_SPEND_DETECTED, SPEND_REJECTED).
 *    HTTP_LOG est EXCLU — il arrive à chaque requête et ne concerne pas le Dashboard.
 * 2. setInterval réduit de 8s → 30s (les données ne changent que lors d'actions Alice).
 * 3. loadAll() n'est appelé que sur événements métier, pas sur HTTP_LOG.
 * 4. La liste d'événements est limitée à 12 entrées max.
 */

// Événements métier utiles — HTTP_LOG volontairement EXCLU
const METIER_EVENTS = [
  "MINT_ACCEPTED",
  "SPEND_ACCEPTED",
  "SPEND_REJECTED",
  "DOUBLE_SPEND_DETECTED",
  "STATS_UPDATE",
  "SERVER_READY",
];

export default function Dashboard({ bobStatus }) {
  const [stats,       setStats]       = useState(null);
  const [events,      setEvents]      = useState([]);
  const [commitments, setCommitments] = useState([]);
  const [nullifiers,  setNullifiers]  = useState([]);

  useEffect(() => {
    loadAll();

    // Listener STATS_UPDATE : met à jour les stats sans recharger tout
    const offStats = onWsEvent("STATS_UPDATE", ({ stats }) => {
      setStats(stats);
    });

    // Listeners ciblés par type d'événement métier — HTTP_LOG ignoré ici
    const offMint = onWsEvent("MINT_ACCEPTED", (evt) => {
      addEvent(evt);
      loadAll(); // Nouveau mint → rafraîchir le registre
    });

    const offSpend = onWsEvent("SPEND_ACCEPTED", (evt) => {
      addEvent(evt);
      loadAll();
    });

    const offReject = onWsEvent("SPEND_REJECTED", (evt) => {
      addEvent(evt);
    });

    const offDS = onWsEvent("DOUBLE_SPEND_DETECTED", (evt) => {
      addEvent(evt);
    });

    // Polling léger toutes les 30s (secours si WS rate un événement)
    const interval = setInterval(loadAll, 30000);

    return () => {
      offStats();
      offMint();
      offSpend();
      offReject();
      offDS();
      clearInterval(interval);
    };
  }, []);

  function addEvent(evt) {
    setEvents(prev => [{ ...evt, receivedAt: Date.now() }, ...prev].slice(0, 12));
  }

  async function loadAll() {
    const [s, r, n] = await Promise.allSettled([
      getStats(),
      getRegistry(),
      getNullifiers(),
    ]);
    if (s.value?.ok) setStats(s.value.data);
    if (r.value?.ok) setCommitments(r.value.data.commitments || []);
    if (n.value?.ok) setNullifiers(n.value.data.nullifiers || []);
  }

  const eventTypeClass = (evt) => {
    if (evt.event === "MINT_ACCEPTED")         return "ev-mint";
    if (evt.event === "SPEND_ACCEPTED")        return "ev-spend";
    if (evt.event === "DOUBLE_SPEND_DETECTED") return "ev-ds";
    if (evt.event === "SPEND_REJECTED")        return "ev-reject";
    return "ev-other";
  };

  return (
    <div className="page-dashboard">
      <section className="eve-intro">
        <div className="eve-intro-icon">👁</div>
        <div>
          <h2>Eve — Observateur réseau</h2>
          <p>
            Eve observe <strong>les événements métier</strong> du nœud Bob en temps réel
            via WebSocket. Elle voit les engagements C, les serials, les preuves (A, e, z1, z2)
            — mais <strong>jamais s ni r</strong>, car ils ne transitent jamais sur le réseau.
          </p>
        </div>
      </section>

      {/* Statut Bob */}
      <div className={`bob-status-banner ${bobStatus === "online" ? "online" : "offline"}`}>
        <span className="bsb-dot" />
        Bob {bobStatus === "online" ? "en ligne — Eve connectée au WebSocket" : "hors ligne — Eve attend..."}
        {bobStatus === "online" && (
          <span className="bsb-ws">● ws://localhost:3000</span>
        )}
      </div>

      {/* Statistiques */}
      <div className="eve-stats-grid">
        <div className="eve-stat">
          <div className="es-label">Engagements dans Bob</div>
          <div className="es-value">{stats?.totalMinted ?? "—"}</div>
          <div className="es-sub">mints acceptés</div>
        </div>
        <div className="eve-stat">
          <div className="es-label">Pièces dépensées</div>
          <div className="es-value">{stats?.totalSpent ?? "—"}</div>
          <div className="es-sub">nullifiers enregistrés</div>
        </div>
        <div className="eve-stat highlight">
          <div className="es-label">Anonymity Set</div>
          <div className="es-value">{stats?.anonymitySet?.size ?? "—"}</div>
          <div className="es-sub">pièces non dépensées</div>
        </div>
        <div className="eve-stat danger">
          <div className="es-label">Double dépenses</div>
          <div className="es-value">{stats?.doubleSpendAttempts ?? "0"}</div>
          <div className="es-sub">bloquées par Bob</div>
        </div>
        <div className="eve-stat">
          <div className="es-label">Clients WS</div>
          <div className="es-value">{stats?.wsClients ?? "—"}</div>
          <div className="es-sub">Alice + Eve + autres</div>
        </div>
        <div className="eve-stat">
          <div className="es-label">Uptime Bob</div>
          <div className="es-value">{stats?.uptime ? `${stats.uptime}s` : "—"}</div>
          <div className="es-sub">depuis le démarrage</div>
        </div>
      </div>

      {/* Jauge anonymat */}
      <div className="eve-section">
        <h3>📊 Niveau d'anonymat actuel</h3>
        <AnonymityMeter setSize={stats?.anonymitySet?.size ?? 0} />
        <p className="section-note">
          {stats?.anonymitySet?.description}
        </p>
      </div>

      {/* Flux d'événements temps réel — uniquement événements métier */}
      <div className="eve-section">
        <h3>⚡ Événements métier en temps réel (WebSocket)</h3>
        <p className="section-note">
          Seuls les événements métier sont affichés (MINT, SPEND, DOUBLE_SPEND).
          Les événements HTTP_LOG sont traités uniquement dans l'onglet Sniffer.
        </p>
        {events.length === 0 ? (
          <div className="eve-empty">
            Aucun événement — attendez qu'Alice minte ou dépense une pièce.
          </div>
        ) : (
          <div className="events-stream">
            {events.map((evt, i) => (
              <div key={i} className={`event-entry ${eventTypeClass(evt)}`}>
                <span className="ev-time">
                  {new Date(evt.receivedAt).toLocaleTimeString("fr-FR")}
                </span>
                <span className="ev-badge">{evt.event}</span>
                {evt.Chex && (
                  <span className="ev-field">C: <code>{evt.Chex.slice(0, 16)}…</code></span>
                )}
                {evt.serial && (
                  <span className="ev-field">serial: <code>{evt.serial.slice(0, 12)}…</code></span>
                )}
                {evt.alert && (
                  <span className="ev-alert">{evt.alert}</span>
                )}
                {evt.ip && (
                  <span className="ev-ip">IP: {evt.ip}</span>
                )}
                <span className="ev-hidden">s=🔒 r=🔒</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Registre public vu par Eve */}
      <div className="eve-section">
        <h3>📋 Registre public — ce qu'Eve voit</h3>
        <p className="section-note">
          Le montant est affiché comme <strong>🔒 Inconnu</strong> — Bob lui-même ne le connaît pas.
        </p>
        {commitments.length === 0 ? (
          <div className="eve-empty">Registre vide.</div>
        ) : (
          <div className="registry-table">
            <div className="reg-header">
              <span>Engagement C</span>
              <span>Timestamp</span>
              <span>Montant</span>
              <span>Range Proof</span>
              <span>Statut</span>
            </div>
            {commitments.map((c, i) => (
              <div key={i} className={`reg-row ${c.spent ? "spent" : "unspent"}`}>
                <span className="reg-chex">
                  <code>{c.Chex.slice(0, 20)}…</code>
                </span>
                <span className="reg-ts">
                  {new Date(c.timestamp).toLocaleTimeString("fr-FR")}
                </span>
                <span className="reg-montant locked">🔒 Inconnu de Bob</span>
                <span className="reg-rp">
                  {c.hasRangeProof ? `✅ ${c.rangeProofBits} bits` : "—"}
                </span>
                <span className={`reg-status ${c.spent ? "spent" : "available"}`}>
                  {c.spent ? "✓ Dépensée" : "● Disponible"}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Nullifiers */}
      {nullifiers.length > 0 && (
        <div className="eve-section">
          <h3>🗂 Nullifier Set — serials dépensés</h3>
          <div className="null-list">
            {nullifiers.map((n, i) => (
              <div key={i} className="null-row">
                <code className="null-serial">{n.serial.slice(0, 32)}…</code>
                <span className="null-chex">↔ C:{n.Chex.slice(0, 16)}…</span>
                <span className="null-ts">{new Date(n.added_at).toLocaleTimeString()}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}