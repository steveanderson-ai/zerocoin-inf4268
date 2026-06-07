import React from "react";

/**
 * Ligne de paquet réseau — style tcpdump / Wireshark
 * Affiche les informations publiques d'une requête HTTP interceptée
 */
export default function PacketRow({ log, selected, onClick }) {
  const isSpend = log.url?.includes("/spend") || log.path?.includes("/spend");
  const isMint  = log.url?.includes("/mint")  || log.path?.includes("/mint");
  const ok      = log.status >= 200 && log.status < 300;
  const warn    = log.status === 409;
  const err     = log.status >= 400 && log.status !== 409;

  const statusClass = ok ? "ok" : warn ? "warn" : err ? "err" : "pending";
  const methodColor = log.method === "POST" ? "#5599ff" : log.method === "GET" ? "#55cc88" : "#ff9955";

  return (
    <div
      className={`packet-row ${selected ? "selected" : ""} pkt-${statusClass} ${log.pending ? "pending" : ""}`}
      onClick={onClick}
    >
      {/* Timestamp */}
      <span className="pkt-ts">
        {new Date(log.ts).toLocaleTimeString("fr-FR", { hour12: false })}
      </span>

      {/* Méthode */}
      <span className="pkt-method" style={{ color: methodColor }}>
        {log.method}
      </span>

      {/* URL */}
      <span className="pkt-url">
        {log.url?.replace("http://localhost:3000", "") || log.path || "—"}
      </span>

      {/* Status */}
      <span className={`pkt-status pkt-status-${statusClass}`}>
        {log.pending ? "…" : log.status}
      </span>

      {/* Durée */}
      <span className="pkt-duration">{log.pending ? "…" : `${log.duration}ms`}</span>

      {/* Résumé payload */}
      <span className="pkt-summary">
        {isSpend && <span className="pkt-tag tag-spend">SPEND</span>}
        {isMint  && <span className="pkt-tag tag-mint">MINT</span>}
        {log.status === 409 && <span className="pkt-tag tag-ds">DOUBLE-SPEND</span>}
        {log.bodySummary?.Chex && (
          <span className="pkt-chex">C:{log.bodySummary.Chex}</span>
        )}
      </span>

      {/* Icône secret */}
      <span className="pkt-secret-icon" title="s et r absents de ce paquet">
        🔒
      </span>
    </div>
  );
}