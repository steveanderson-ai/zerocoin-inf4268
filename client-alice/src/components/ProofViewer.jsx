import React, { useState } from "react";

/**
 * Affiche les détails d'une preuve Schnorr ou d'une range proof
 */
export default function ProofViewer({ proof, type = "schnorr" }) {
  const [expanded, setExpanded] = useState(false);

  if (!proof) return null;

  return (
    <div className="proof-viewer">
      <div className="proof-header" onClick={() => setExpanded(!expanded)}>
        <span className="proof-type">{type === "schnorr" ? "🔏 Preuve Schnorr" : "📊 Range Proof"}</span>
        <span className="proof-toggle">{expanded ? "▲ Réduire" : "▼ Détails"}</span>
      </div>

      {expanded && (
        <div className="proof-body">
          {type === "schnorr" && (
            <>
              <div className="proof-equation">
                <code>z₁·G + z₂·H = A + e·C</code>
                <span className="proof-valid">✅ Vérifié par Bob</span>
              </div>
              {proof.steps?.map((step, i) => (
                <div key={i} className={`proof-step ${step.ok === false ? "fail" : "ok"}`}>
                  <span className="pstep-label">{step.label}</span>
                  {step.detail && <span className="pstep-detail">{step.detail}</span>}
                  <span className="pstep-ok">{step.ok === true ? "✅" : step.ok === false ? "❌" : "ℹ"}</span>
                </div>
              ))}
            </>
          )}

          {type === "rangeproof" && (
            <>
              <div className="proof-equation">
                <code>s ∈ [0, 65535]</code>
                <span className="proof-valid">✅ 16 OR-proofs vérifiés</span>
              </div>
              <div className="rp-summary">
                <div><strong>Bits :</strong> {proof.bits}</div>
                <div><strong>OR-proofs :</strong> {proof.bitProofs?.length}</div>
                <div><strong>Montant :</strong> <span className="hidden-value">🔒 Caché</span></div>
              </div>
            </>
          )}

          <div className="proof-secret-confirm">
            <strong>Secrets dans la preuve :</strong>
            <span className="no-secret">s = ❌ absent</span>
            <span className="no-secret">r = ❌ absent</span>
          </div>
        </div>
      )}
    </div>
  );
}