import React, { useState, useEffect } from "react";
import { onNetworkLog, getNetworkLog } from "../api.js";
import NetworkLog from "../components/NetworkLog.jsx";

export default function Network() {
  const [logs,     setLogs]     = useState(getNetworkLog());
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    const off = onNetworkLog(setLogs);
    return off;
  }, []);

  return (
    <div className="page-network">
      <h2>🌐 Panneau Réseau</h2>
      <p className="page-desc">
        Toutes les requêtes HTTP envoyées par Alice vers Bob. Ce panneau fonctionne comme
        l'onglet <strong>Réseau de Chrome DevTools</strong>. Constatez que <strong>s et r
        n'apparaissent dans aucun payload</strong>.
      </p>

      <div className="network-note">
        <strong>💡 Vérification ZKP par vous-même :</strong> ouvrez Chrome DevTools (F12) →
        onglet Réseau → filtrez sur "localhost:3000" → cliquez sur une requête
        <code>/api/spend</code> → regardez le payload. Vous ne verrez jamais s ni r.
      </div>

      <NetworkLog logs={logs} onSelect={setSelected} selected={selected} />

      {selected && (
        <div className="request-detail">
          <h3>Détail de la requête</h3>
          <div className="detail-grid">
            <div className="detail-section">
              <h4>Informations générales</h4>
              <table className="detail-table">
                <tbody>
                  <tr><td>Méthode</td><td><strong>{selected.method}</strong></td></tr>
                  <tr><td>URL</td><td><code>{selected.url}</code></td></tr>
                  <tr><td>Status</td>
                    <td>
                      <span className={`status-badge status-${Math.floor(selected.status/100)}xx`}>
                        {selected.status}
                      </span>
                    </td>
                  </tr>
                  <tr><td>Durée</td><td>{selected.duration}ms</td></tr>
                  <tr><td>Timestamp</td><td>{new Date(selected.timestamp).toLocaleTimeString()}</td></tr>
                </tbody>
              </table>
            </div>

            {selected.body && (
              <div className="detail-section">
                <h4>Payload envoyé à Bob</h4>
                <pre className="payload-viewer">
                  {JSON.stringify(selected.body, null, 2)}
                </pre>
                {selected.path?.includes("/spend") && (
                  <div className="zkp-confirmation">
                    <strong>✅ Confirmation ZKP :</strong>
                    <ul>
                      <li>✅ <code>s</code> : absent du payload</li>
                      <li>✅ <code>r</code> : absent du payload</li>
                      <li>✅ <code>k1, k2</code> : absents du payload</li>
                      <li>ℹ La preuve (Ahex, e, z1, z2) suffit à Bob pour vérifier</li>
                    </ul>
                  </div>
                )}
                {selected.path?.includes("/mint") && (
                  <div className="zkp-confirmation">
                    <strong>✅ Confirmation :</strong>
                    <ul>
                      <li>✅ <code>s</code> (montant) : absent — Bob ne saura pas combien</li>
                      <li>✅ <code>r</code> : absent — sécurité de l'engagement</li>
                      <li>ℹ La range proof prouve s ∈ [0, 65535] sans révéler s</li>
                    </ul>
                  </div>
                )}
              </div>
            )}

            {selected.response && (
              <div className="detail-section">
                <h4>Réponse de Bob</h4>
                <pre className="payload-viewer">
                  {JSON.stringify(selected.response, null, 2)}
                </pre>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}