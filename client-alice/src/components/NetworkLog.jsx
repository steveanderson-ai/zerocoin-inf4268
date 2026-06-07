import React from "react";

export default function NetworkLog({ logs, onSelect, selected }) {
  if (logs.length === 0) {
    return (
      <div className="network-empty">
        Aucune requête — mintez ou dépensez une pièce pour voir le trafic réseau.
      </div>
    );
  }

  return (
    <div className="network-log">
      <div className="network-log-header">
        <span>Méthode</span>
        <span>URL</span>
        <span>Status</span>
        <span>Durée</span>
        <span>Heure</span>
        <span>Payload (résumé)</span>
      </div>
      {logs.map((log) => (
        <div
          key={log.id}
          className={`network-row ${selected?.id === log.id ? "selected" : ""} status-${log.status >= 200 && log.status < 300 ? "ok" : log.status >= 400 ? "err" : "warn"} ${log.pending ? "pending" : ""}`}
          onClick={() => onSelect(log)}
        >
          <span className={`method-badge method-${log.method}`}>{log.method}</span>
          <span className="log-path">{log.path}</span>
          <span className={`status-badge s-${Math.floor(log.status / 100)}xx`}>
            {log.pending ? "…" : log.status}
          </span>
          <span className="log-duration">{log.pending ? "…" : `${log.duration}ms`}</span>
          <span className="log-time">{new Date(log.timestamp).toLocaleTimeString()}</span>
          <span className="log-summary">
            {log.body ? (
              log.path?.includes("/spend")
                ? <span className="no-secrets">✅ Pas de s ni r</span>
                : log.path?.includes("/mint")
                ? <span className="no-secrets">✅ Montant caché</span>
                : null
            ) : null}
          </span>
        </div>
      ))}
    </div>
  );
}