import React, { useState, useEffect } from "react";
import { Routes, Route, NavLink, useNavigate } from "react-router-dom";
import Accueil  from "./views/Accueil.jsx";
import Mint     from "./views/Mint.jsx";
import Spend    from "./views/Spend.jsx";
import Wallet   from "./views/Wallet.jsx";
import Network  from "./views/Network.jsx";
import Courbe   from "./views/Courbe.jsx";
import Users    from "./views/Users.jsx";
import { checkBobHealth } from "./api.js";
import { onWsEvent } from "./websocket.js";
import { initUsers, getUsers } from "./wallet.js";

// Clé localStorage pour retenir l'utilisateur actif entre sessions
const ACTIVE_USER_KEY = "zerocoin_active_user";

export default function App() {
  const [bobStatus,   setBobStatus]   = useState("checking");
  const [wsStatus,    setWsStatus]    = useState("disconnected");
  const [lastEvent,   setLastEvent]   = useState(null);
  const [activeUser,  setActiveUser]  = useState(null);
  const [users,       setUsers]       = useState([]);
  const [userLoading, setUserLoading] = useState(true);

  // ── Initialisation au démarrage ──────────────────────────────────────────
  useEffect(() => {
    async function boot() {
      setUserLoading(true);
      const us = await initUsers();
      setUsers(us);

      const savedId = localStorage.getItem(ACTIVE_USER_KEY);
      const found   = savedId ? us.find(u => u.id === savedId) : null;
      setActiveUser(found || us[0] || null);

      setUserLoading(false);
    }
    boot();
  }, []);

  // ── Santé de Bob ─────────────────────────────────────────────────────────
  useEffect(() => {
    checkBobHealth().then(r => setBobStatus(r.alive ? "online" : "offline"));
    const interval = setInterval(() => {
      checkBobHealth().then(r => setBobStatus(r.alive ? "online" : "offline"));
    }, 10000);

    const offConn = onWsEvent("CONNECTION", ({ status }) => {
      setWsStatus(status === "connected" ? "connected" : "disconnected");
    });
    const offAny = onWsEvent("ANY", evt => setLastEvent(evt));

    return () => {
      clearInterval(interval);
      offConn();
      offAny();
    };
  }, []);

  // ── Changement d'utilisateur actif ──────────────────────────────────────
  async function handleUserChange(user) {
    setActiveUser(user);
    if (user) {
      localStorage.setItem(ACTIVE_USER_KEY, user.id);
    } else {
      localStorage.removeItem(ACTIVE_USER_KEY);
    }
    // Rafraîchir la liste
    const updated = await getUsers();
    setUsers(updated);
  }

  // Appelé depuis Users.jsx après création/suppression
  async function refreshUsers() {
    const updated = await getUsers();
    setUsers(updated);
    // Si l'utilisateur actif a été supprimé, basculer sur le premier
    if (activeUser && !updated.find(u => u.id === activeUser.id)) {
      const fallback = updated[0] || null;
      setActiveUser(fallback);
      if (fallback) localStorage.setItem(ACTIVE_USER_KEY, fallback.id);
      else localStorage.removeItem(ACTIVE_USER_KEY);
    }
  }

  // ── Couleurs statut ──────────────────────────────────────────────────────
  const bobColor = bobStatus === "online"  ? "#00ff88"
                 : bobStatus === "offline" ? "#ff4444" : "#ffaa00";
  const wsColor  = wsStatus === "connected" ? "#00ff88" : "#ff4444";

  if (userLoading) {
    return (
      <div className="alice-app" style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh" }}>
        <div style={{ textAlign: "center", color: "#c8d8e8" }}>
          <div style={{ fontSize: 48, marginBottom: 16 }}>🪙</div>
          <p style={{ color: "#7a92a8" }}>Initialisation du wallet…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="alice-app">

      {/* ── Header ── */}
      <header className="alice-header">
        <div className="alice-title">
          <span className="alice-icon">🪙</span>
          <div>
            <h1>ZeroCoin — Wallet</h1>
            <p className="alice-subtitle">Protocole de paiement anonyme basé sur ECC</p>
          </div>
        </div>

        {/* Sélecteur utilisateur actif dans le header */}
        {activeUser ? (
          <div className="active-user-pill" style={{ borderColor: activeUser.color + "88" }}>
            <span className="aup-avatar">{activeUser.avatar}</span>
            <div className="aup-info">
              <div className="aup-name" style={{ color: activeUser.color }}>
                {activeUser.name}
              </div>
              <div className="aup-sub">utilisateur actif</div>
            </div>
            <NavLink to="/users" className="aup-change">
              Changer →
            </NavLink>
          </div>
        ) : (
          <NavLink to="/users" className="no-user-header-btn">
            ⚠️ Sélectionner un utilisateur
          </NavLink>
        )}

        {/* Statuts réseau */}
        <div className="alice-status-bar">
          <div className="status-pill">
            <span className="status-dot" style={{ background: bobColor }} />
            <span>Bob {bobStatus === "online" ? "en ligne" : bobStatus === "offline" ? "hors ligne" : "…"}</span>
          </div>
          <div className="status-pill">
            <span className="status-dot" style={{ background: wsColor }} />
            <span>WS {wsStatus === "connected" ? "✓" : "✗"}</span>
          </div>
          {lastEvent && (
            <div className="status-pill event-pill">
              <span>⚡ {lastEvent.event}</span>
            </div>
          )}
        </div>
      </header>

      {/* ── Navigation ── */}
      <nav className="alice-nav">
        <NavLink to="/"        end className={({ isActive }) => isActive ? "nav-link active" : "nav-link"}>
          🏠 Accueil
        </NavLink>
        <NavLink to="/users"       className={({ isActive }) => isActive ? "nav-link active" : "nav-link"}>
          👥 Utilisateurs
          {users.length > 0 && (
            <span className="nav-badge">{users.length}</span>
          )}
        </NavLink>
        <NavLink to="/mint"        className={({ isActive }) => isActive ? "nav-link active" : "nav-link"}>
          ⚙️ Minter
        </NavLink>
        <NavLink to="/spend"       className={({ isActive }) => isActive ? "nav-link active" : "nav-link"}>
          💸 Dépenser
        </NavLink>
        <NavLink to="/wallet"      className={({ isActive }) => isActive ? "nav-link active" : "nav-link"}>
          💼 Wallet
        </NavLink>
        <NavLink to="/network"     className={({ isActive }) => isActive ? "nav-link active" : "nav-link"}>
          🌐 Réseau
        </NavLink>
        <NavLink to="/courbe"      className={({ isActive }) => isActive ? "nav-link active" : "nav-link"}>
          📈 Courbe ECC
        </NavLink>
      </nav>

      {/* Bandeau Bob hors ligne */}
      {bobStatus === "offline" && (
        <div className="bob-offline-banner">
          ⚠️ Bob est hors ligne — démarrez le serveur : <code>cd server && node index.js</code>
        </div>
      )}

      {/* ── Contenu ── */}
      <main className="alice-main">
        <Routes>
          <Route path="/"
            element={<Accueil bobStatus={bobStatus} activeUser={activeUser} users={users} />}
          />
          <Route path="/users"
            element={
              <Users
                activeUser={activeUser}
                users={users}
                onUserChange={handleUserChange}
                onRefresh={refreshUsers}
              />
            }
          />
          <Route path="/mint"
            element={<Mint activeUser={activeUser} />}
          />
          <Route path="/spend"
            element={<Spend activeUser={activeUser} />}
          />
          <Route path="/wallet"
            element={<Wallet activeUser={activeUser} users={users} />}
          />
          <Route path="/network" element={<Network />} />
          <Route path="/courbe"  element={<Courbe />} />
        </Routes>
      </main>
    </div>
  );
}