import React, { useState, useEffect } from "react";
import { Routes, Route, NavLink } from "react-router-dom";
import Dashboard    from "./views/Dashboard.jsx";
import Sniffer      from "./views/Sniffer.jsx";
import TimingAttack from "./views/TimingAttack.jsx";
import AmountAttack from "./views/AmountAttack.jsx";
import Registry     from "./views/Registry.jsx";
import Limites      from "./views/Limites.jsx";
import { checkBobHealth } from "./api.js";
import { onWsEvent } from "./websocket.js";

/**
 * CORRECTIONS DE PERFORMANCE :
 * 1. Health-check réduit de 10s → 60s (la connexion WS suffit comme indicateur).
 * 2. onWsEvent("ANY") remplacé par listeners ciblés — HTTP_LOG exclu du compteur.
 * 3. L'alerte double-spend disparaît après 5s (inchangé — OK).
 */
export default function App() {
  const [bobStatus,  setBobStatus]  = useState("checking");
  const [wsStatus,   setWsStatus]   = useState("disconnected");
  const [lastEvent,  setLastEvent]  = useState(null);
  const [eventCount, setEventCount] = useState(0);
  const [alertEvent, setAlertEvent] = useState(null);

  useEffect(() => {
    // Vérification initiale
    checkBobHealth().then(r => setBobStatus(r.alive ? "online" : "offline"));

    // Polling réduit : 60s au lieu de 10s
    // Le WS suffit pour détecter que Bob est vivant
    const interval = setInterval(() => {
      checkBobHealth().then(r => setBobStatus(r.alive ? "online" : "offline"));
    }, 60000);

    // Statut WebSocket
    const offConn = onWsEvent("CONNECTION", ({ status }) => {
      setWsStatus(status);
      if (status === "connected") setBobStatus("online");
    });

    // Compteur d'événements métier uniquement (pas HTTP_LOG)
    const METIER = [
      "MINT_ACCEPTED", "SPEND_ACCEPTED", "SPEND_REJECTED",
      "DOUBLE_SPEND_DETECTED", "SERVER_READY", "STATS_UPDATE",
    ];

    const offs = METIER.map(evtType =>
      onWsEvent(evtType, (evt) => {
        setLastEvent(evt);
        setEventCount(n => n + 1);

        if (evtType === "DOUBLE_SPEND_DETECTED") {
          setAlertEvent(evt);
          setTimeout(() => setAlertEvent(null), 5000);
        }
      })
    );

    return () => {
      clearInterval(interval);
      offConn();
      offs.forEach(off => off());
    };
  }, []);

  return (
    <div className="eve-app">

      {alertEvent && (
        <div className="ds-alert">
          🚨 DOUBLE DÉPENSE DÉTECTÉE ET BLOQUÉE — serial: {alertEvent.serial?.slice(0, 16)}…
        </div>
      )}

      <header className="eve-header">
        <div className="eve-title">
          <span className="eve-icon">👁</span>
          <div>
            <h1>Eve — Observateur Réseau ZeroCoin</h1>
            <p className="eve-subtitle">Analyse passive · Interception · Attaques de métadonnées</p>
          </div>
        </div>

        <div className="eve-status-bar">
          <div className={`eve-status-pill ${bobStatus === "online" ? "online" : "offline"}`}>
            <span className="esp-dot" />
            Bob {bobStatus === "online" ? "en ligne" : bobStatus === "offline" ? "hors ligne" : "…"}
          </div>
          <div className={`eve-status-pill ${wsStatus === "connected" ? "online" : "offline"}`}>
            <span className="esp-dot" />
            WS {wsStatus === "connected" ? "✓ connecté" : "✗ déconnecté"}
          </div>
          {lastEvent && (
            <div className="eve-status-pill event-pill">
              ⚡ {lastEvent.event}
            </div>
          )}
          <div className="eve-status-pill count-pill">
            {eventCount} événements métier
          </div>
        </div>
      </header>

      <nav className="eve-nav">
        <NavLink to="/"          end className={({ isActive }) => isActive ? "elink active" : "elink"}>🏠 Dashboard</NavLink>
        <NavLink to="/sniffer"       className={({ isActive }) => isActive ? "elink active" : "elink"}>🔬 Sniffer</NavLink>
        <NavLink to="/timing"        className={({ isActive }) => isActive ? "elink active" : "elink"}>⏱ Timing</NavLink>
        <NavLink to="/amount"        className={({ isActive }) => isActive ? "elink active" : "elink"}>💰 Montants</NavLink>
        <NavLink to="/registry"      className={({ isActive }) => isActive ? "elink active" : "elink"}>📋 Registre</NavLink>
        <NavLink to="/limites"       className={({ isActive }) => isActive ? "elink active" : "elink"}>📚 Limites</NavLink>
      </nav>

      {bobStatus === "offline" && (
        <div className="eve-offline-banner">
          ⚠️ Bob hors ligne — <code>cd server && node index.js</code>
        </div>
      )}

      <main className="eve-main">
        <Routes>
          <Route path="/"         element={<Dashboard bobStatus={bobStatus} />} />
          <Route path="/sniffer"  element={<Sniffer />} />
          <Route path="/timing"   element={<TimingAttack />} />
          <Route path="/amount"   element={<AmountAttack />} />
          <Route path="/registry" element={<Registry />} />
          <Route path="/limites"  element={<Limites />} />
        </Routes>
      </main>
    </div>
  );
}