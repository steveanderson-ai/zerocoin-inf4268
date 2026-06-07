import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { getStats } from "../api.js";
import { getWalletStats } from "../wallet.js";
import { onWsEvent } from "../websocket.js";

export default function Accueil({ bobStatus }) {
  const navigate = useNavigate();
  const [bobStats,    setBobStats]    = useState(null);
  const [walletStats, setWalletStats] = useState(null);
  const [events,      setEvents]      = useState([]);

  useEffect(() => {
    loadStats();

    const off = onWsEvent("ANY", (evt) => {
      setEvents(prev => [evt, ...prev].slice(0, 8));
      loadStats();
    });

    return off;
  }, []);

  async function loadStats() {
    const [bob, wallet] = await Promise.allSettled([
      getStats(),
      getWalletStats(),
    ]);
    if (bob.status === "fulfilled" && bob.value.ok)
      setBobStats(bob.value.data);
    if (wallet.status === "fulfilled")
      setWalletStats(wallet.value);
  }

  return (
    <div className="page-accueil">
      <section className="hero-section">
        <h2>Protocole ZeroCoin simplifié</h2>
        <p className="hero-desc">
          Système d'engagement de Pedersen et preuve à divulgation nulle (Σ-protocole de Schnorr)
          sur courbe elliptique secp256k1. Alice peut prouver qu'elle possède une pièce valide
          sans révéler son montant ni son identité.
        </p>
        <div className="protocol-flow">
          <div className="flow-step">
            <span className="flow-icon">🔐</span>
            <div>
              <strong>Mint</strong>
              <p>Alice choisit s, calcule C = s·G + r·H et envoie C à Bob</p>
            </div>
          </div>
          <div className="flow-arrow">→</div>
          <div className="flow-step">
            <span className="flow-icon">✍️</span>
            <div>
              <strong>Preuve ZKP</strong>
              <p>Alice génère un Σ-protocole prouvant la connaissance de (s,r)</p>
            </div>
          </div>
          <div className="flow-arrow">→</div>
          <div className="flow-step">
            <span className="flow-icon">✅</span>
            <div>
              <strong>Vérification</strong>
              <p>Bob vérifie z₁·G + z₂·H = A + e·C sans connaître s ni r</p>
            </div>
          </div>
        </div>
        <div className="hero-actions">
          <button className="btn-primary" onClick={() => navigate("/mint")}>
            ⚙️ Créer une pièce (Mint)
          </button>
          <button className="btn-secondary" onClick={() => navigate("/wallet")}>
            💼 Voir mon Wallet
          </button>
        </div>
      </section>

      {/* Stats */}
      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-label">Engagements (Bob)</div>
          <div className="stat-value">{bobStats?.totalMinted ?? "—"}</div>
          <div className="stat-sub">dans le registre SQLite</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Nullifiers (Bob)</div>
          <div className="stat-value">{bobStats?.totalSpent ?? "—"}</div>
          <div className="stat-sub">pièces dépensées</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Anonymity Set</div>
          <div className="stat-value">{bobStats?.anonymitySet?.size ?? "—"}</div>
          <div className="stat-sub">pièces non dépensées</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Pièces Alice</div>
          <div className="stat-value">{walletStats?.unspentCoins ?? "—"}</div>
          <div className="stat-sub">{walletStats?.totalBalance ?? 0} FCFA</div>
        </div>
        <div className="stat-card alert-card">
          <div className="stat-label">Double dépenses bloquées</div>
          <div className="stat-value">{bobStats?.doubleSpendAttempts ?? "0"}</div>
          <div className="stat-sub">détectées par nullifier set</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Clients WS connectés</div>
          <div className="stat-value">{bobStats?.wsClients ?? "—"}</div>
          <div className="stat-sub">Alice + Eve + autres</div>
        </div>
      </div>

      {/* Flux d'événements en temps réel */}
      <section className="events-section">
        <h3>⚡ Événements réseau en temps réel</h3>
        {events.length === 0 ? (
          <p className="empty-state">Aucun événement — mintez une pièce pour commencer</p>
        ) : (
          <div className="events-list">
            {events.map((evt, i) => (
              <div key={i} className={`event-row event-${evt.event?.toLowerCase().replace(/_/g, "-")}`}>
                <span className="event-time">{new Date(evt.timestamp).toLocaleTimeString()}</span>
                <span className="event-badge">{evt.event}</span>
                {evt.Chex && <span className="event-detail">C: {evt.Chex.slice(0, 16)}…</span>}
                {evt.serial && <span className="event-detail">serial: {evt.serial.slice(0, 12)}…</span>}
                {evt.alert && <span className="event-alert">{evt.alert}</span>}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Rappel architecture */}
      <section className="arch-section">
        <h3>🏗 Architecture active</h3>
        <div className="arch-grid">
          <div className={`arch-node ${bobStatus === "online" ? "online" : "offline"}`}>
            <strong>Bob :3000</strong>
            <p>Serveur Node.js + SQLite + WebSocket</p>
            <span className="arch-status">{bobStatus === "online" ? "● En ligne" : "● Hors ligne"}</span>
          </div>
          <div className="arch-node online">
            <strong>Alice :5173</strong>
            <p>React + IndexedDB (secrets locaux)</p>
            <span className="arch-status">● Actif</span>
          </div>
          <div className="arch-node neutral">
            <strong>Eve :5174</strong>
            <p>Observateur réseau + attaques</p>
            <span className="arch-status">● Port séparé</span>
          </div>
        </div>
      </section>
    </div>
  );
}