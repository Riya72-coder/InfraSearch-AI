import { useState, useEffect, Fragment } from 'react';
import './App.css';

const BASE_URL = 'http://localhost:8080/api/products';

// ─── Status badge config ────────────────────────────────────────────────────
const STATUS_CONFIG = {
  needs_review: { label: '⚠️ Needs Review', color: '#dc3545', bg: '#fff5f5', clickable: true },
  resolved_pending_approval: { label: '⏳ Resolved — Pending Approval', color: '#856404', bg: '#fff8e1', clickable: true },
  verified: { label: '✓ Verified', color: '#198754', bg: 'transparent', clickable: false },
};

function getStatus(product) {
  if (product.status) return product.status;
  if (!product.needsReview) return 'verified';
  return 'needs_review';
}

function getConflictData(product) {
  try {
    if (product.conflictTraceJson) return JSON.parse(product.conflictTraceJson);
    if (product.rawSpecifications) return JSON.parse(product.rawSpecifications);
  } catch (e) {
    console.warn('Failed to parse conflict JSON for product', product.id, e);
  }
  return { conflictTitle: 'Unable to Parse', conflictDescription: 'Raw data could not be parsed.', discrepantValues: [] };
}

// ─── Per-field radio conflict picker ────────────────────────────────────────
function ConflictFieldPicker({ discrepancy, selection, onSelect, hasError }) {
  const { attribute, sourceA, sourceB } = discrepancy;
  const options = [
    { label: `Source A — ${sourceA}`, value: sourceA },
    { label: `Source B — ${sourceB}`, value: sourceB },
    { label: 'Other (manual input)', value: '__other__' },
  ];

  const isOther = selection?.choice === '__other__';

  return (
    <div style={{
      background: hasError ? '#fff0f0' : '#fff',
      border: `1px solid ${hasError ? '#dc3545' : '#ddd'}`,
      borderRadius: '6px',
      padding: '0.85rem 1rem',
      marginBottom: '0.75rem',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.6rem' }}>
        <strong style={{ fontSize: '0.9rem' }}>🏷 {attribute}</strong>
        {hasError && (
          <span style={{ color: '#dc3545', fontSize: '0.78rem', fontStyle: 'italic' }}>
            ← Please select a value
          </span>
        )}
      </div>

      {/* Source A — conflict summary read-only display */}
      <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.6rem', fontSize: '0.82rem', color: '#555' }}>
        <span style={{ background: '#e8f4fd', border: '1px solid #b8daff', borderRadius: '4px', padding: '2px 7px' }}>
          📄 Source A: <strong>{sourceA}</strong>
        </span>
        <span style={{ background: '#fde8e8', border: '1px solid #f5c6cb', borderRadius: '4px', padding: '2px 7px' }}>
          📋 Source B: <strong>{sourceB}</strong>
        </span>
      </div>

      {/* Radio options */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
        {options.map((opt) => (
          <label key={opt.value} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.88rem' }}>
            <input
              type="radio"
              name={`conflict-${attribute}`}
              value={opt.value}
              checked={selection?.choice === opt.value}
              onChange={() => onSelect(attribute, { choice: opt.value, custom: '' })}
            />
            {opt.label}
          </label>
        ))}
      </div>

      {/* Free-text input for "Other" */}
      {isOther && (
        <input
          type="text"
          placeholder={`Enter custom value for ${attribute}`}
          value={selection?.custom || ''}
          onChange={(e) => onSelect(attribute, { choice: '__other__', custom: e.target.value })}
          style={{
            marginTop: '0.5rem',
            width: '100%',
            padding: '0.4rem 0.6rem',
            border: '1px solid #aaa',
            borderRadius: '4px',
            fontSize: '0.87rem',
            boxSizing: 'border-box',
          }}
        />
      )}
    </div>
  );
}

// ─── Main App ────────────────────────────────────────────────────────────────
function App() {
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [products, setProducts] = useState([]);
  const [expandedId, setExpandedId] = useState(null);

  // fieldSelections: { [productId]: { [attribute]: { choice, custom } } }
  const [fieldSelections, setFieldSelections] = useState({});
  // fieldErrors: { [productId]: Set<attribute> }
  const [fieldErrors, setFieldErrors] = useState({});
  // actionLoading: { [productId]: 'resolve'|'approve'|null }
  const [actionLoading, setActionLoading] = useState({});

  useEffect(() => { fetchProducts(); }, []);

  async function fetchProducts() {
    try {
      const res = await fetch(`${BASE_URL}/all`);
      const data = await res.json();
      setProducts(data);
    } catch (err) {
      console.error('Error fetching products:', err);
    }
  }

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!file) return;
    const formData = new FormData();
    formData.append('file', file);
    setLoading(true);
    try {
      const res = await fetch(`${BASE_URL}/upload`, { method: 'POST', body: formData });
      if (res.ok) {
        alert('✅ Datasheet processed and analyzed for conflicts!');
        setFile(null);
        fetchProducts();
      } else {
        alert('❌ Failed to process datasheet.');
      }
    } catch (err) {
      console.error(err);
      alert('Error uploading file.');
    } finally {
      setLoading(false);
    }
  };

  // ── Field selection handler ─────────────────────────────────────────────────
  const handleFieldSelect = (productId, attribute, selection) => {
    setFieldSelections((prev) => ({
      ...prev,
      [productId]: { ...(prev[productId] || {}), [attribute]: selection },
    }));
    // Clear error for this field as soon as user picks something
    setFieldErrors((prev) => {
      const updated = new Set(prev[productId]);
      updated.delete(attribute);
      return { ...prev, [productId]: updated };
    });
  };

  // ── Resolve Conflict ────────────────────────────────────────────────────────
  const handleResolve = async (product, discrepancies) => {
    const selections = fieldSelections[product.id] || {};

    // Validate: every conflict field must have a selection
    const missing = new Set();
    for (const d of discrepancies) {
      const sel = selections[d.attribute];
      if (!sel || !sel.choice) {
        missing.add(d.attribute);
      } else if (sel.choice === '__other__' && !sel.custom?.trim()) {
        missing.add(d.attribute);
      }
    }
    if (missing.size > 0) {
      setFieldErrors((prev) => ({ ...prev, [product.id]: missing }));
      return;
    }

    // Build the resolved fields map: { attribute -> final chosen value }
    const resolvedFields = {};
    for (const [attr, sel] of Object.entries(selections)) {
      resolvedFields[attr] = sel.choice === '__other__' ? sel.custom.trim() : sel.choice;
    }

    setActionLoading((prev) => ({ ...prev, [product.id]: 'resolve' }));
    try {
      const res = await fetch(`${BASE_URL}/${product.id}/resolve`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(resolvedFields),
      });
      if (res.ok) {
        await fetchProducts();
        setExpandedId(null);
      } else {
        const err = await res.json().catch(() => ({}));
        alert(`❌ Resolve failed: ${err.error || res.status}`);
      }
    } catch (err) {
      console.error(err);
      alert('Network error during resolve.');
    } finally {
      setActionLoading((prev) => ({ ...prev, [product.id]: null }));
    }
  };

  // ── Approve ─────────────────────────────────────────────────────────────────
  const handleApprove = async (productId) => {
    setActionLoading((prev) => ({ ...prev, [productId]: 'approve' }));
    try {
      const res = await fetch(`${BASE_URL}/${productId}/approve`, { method: 'PATCH' });
      if (res.ok) {
        await fetchProducts();
        setExpandedId(null);
      } else {
        const err = await res.json().catch(() => ({}));
        alert(`❌ Approve failed: ${err.error || res.status}`);
      }
    } catch (err) {
      console.error(err);
      alert('Network error during approval.');
    } finally {
      setActionLoading((prev) => ({ ...prev, [productId]: null }));
    }
  };

  // ── Render ──────────────────────────────────────────────────────────────────
  return (
    <div style={{ padding: '2rem', fontFamily: 'Arial, sans-serif', maxWidth: '1200px', margin: '0 auto' }}>
      <h1>InfraSearch AI — Industrial Product Intelligence</h1>
      <p>Transform unstructured PDFs into commerce-ready product intelligence with full audit traceability.</p>

      {/* Upload Form */}
      <div style={{ background: '#f4f4f4', padding: '1.5rem', borderRadius: '8px', marginBottom: '2rem' }}>
        <h3>Upload Datasheet (PDF)</h3>
        <form onSubmit={handleUpload}>
          <input
            type="file"
            accept=".pdf"
            onChange={(e) => setFile(e.target.files[0])}
            style={{ marginBottom: '1rem', display: 'block' }}
          />
          <button
            type="submit"
            disabled={loading}
            style={{ background: '#007bff', color: 'white', padding: '0.5rem 1rem', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
          >
            {loading ? 'Analyzing Pipeline & Detecting Conflicts...' : 'Extract & Detect Conflicts'}
          </button>
        </form>
      </div>

      {/* Product Table */}
      <h3>Processed Product Catalog & Conflict Traceability</h3>
      <p style={{ fontSize: '0.85rem', color: '#666' }}>
        💡 Click any row flagged for review to inspect AI-detected conflicts and resolve them field by field.
      </p>

      <table border="1" cellPadding="10" style={{ width: '100%', borderCollapse: 'collapse', background: '#fff' }}>
        <thead>
          <tr style={{ background: '#e9ecef' }}>
            <th>ID</th>
            <th>Part Number</th>
            <th>Brand</th>
            <th>Product Name</th>
            <th>Confidence</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {products.length === 0 ? (
            <tr><td colSpan="6" style={{ textAlign: 'center' }}>No products in catalog yet. Upload a datasheet!</td></tr>
          ) : (
            products.map((p) => {
              const status = getStatus(p);
              const cfg = STATUS_CONFIG[status] || STATUS_CONFIG.verified;
              const conflict = getConflictData(p);
              const discrepancies = conflict.discrepantValues || [];
              const hasConflicts = discrepancies.length > 0;
              const isExpanded = expandedId === p.id;
              const isActionLoading = actionLoading[p.id];

              return (
                <Fragment key={p.id}>
                  {/* ── Main Row ─────────────────────────────────────── */}
                  <tr
                    onClick={() => cfg.clickable && setExpandedId(isExpanded ? null : p.id)}
                    style={{
                      cursor: cfg.clickable ? 'pointer' : 'default',
                      background: isExpanded ? cfg.bg : 'transparent',
                    }}
                  >
                    <td>{p.id}</td>
                    <td>{p.partNumber}</td>
                    <td>{p.brand}</td>
                    <td>{p.productName}</td>
                    <td>{((p.confidenceScore || 0) * 100).toFixed(0)}%</td>
                    <td style={{ color: cfg.color, fontWeight: 'bold', whiteSpace: 'nowrap' }}>
                      {cfg.label}
                    </td>
                  </tr>

                  {/* ── Expandable Traceability & Resolution Panel ────── */}
                  {isExpanded && (
                    <tr style={{ background: cfg.bg }}>
                      <td colSpan="6" style={{ padding: '1.5rem' }}>
                        <div style={{ borderLeft: `4px solid ${cfg.color}`, paddingLeft: '1rem' }}>

                          {/* Conflict summary (always visible — useful context) */}
                          <h4 style={{ margin: '0 0 0.4rem 0', color: cfg.color }}>
                            🔍 {conflict.conflictTitle || 'AI Traceability Analysis'}
                          </h4>
                          <p style={{ margin: '0 0 1.2rem 0', fontSize: '0.9rem', color: '#333' }}>
                            {conflict.conflictDescription || 'No specific conflicts detected.'}
                          </p>

                          {/* ── Conflict Field Pickers (only if conflicts exist & needs_review) ── */}
                          {hasConflicts && status === 'needs_review' && (
                            <>
                              <p style={{ fontWeight: 'bold', fontSize: '0.88rem', marginBottom: '0.5rem', color: '#555' }}>
                                Select the correct value for each conflicting field:
                              </p>
                              {discrepancies.map((d, idx) => (
                                <ConflictFieldPicker
                                  key={idx}
                                  discrepancy={d}
                                  selection={fieldSelections[p.id]?.[d.attribute]}
                                  onSelect={(attr, sel) => handleFieldSelect(p.id, attr, sel)}
                                  hasError={fieldErrors[p.id]?.has(d.attribute)}
                                />
                              ))}
                            </>
                          )}

                          {/* ── Read-only resolved values (after resolve) ── */}
                          {status === 'resolved_pending_approval' && p.resolvedValuesJson && (() => {
                            try {
                              const resolved = JSON.parse(p.resolvedValuesJson);
                              return (
                                <div style={{ background: '#f0fff4', border: '1px solid #b7efc5', borderRadius: '6px', padding: '0.75rem 1rem', marginBottom: '1rem' }}>
                                  <strong style={{ fontSize: '0.88rem', color: '#198754' }}>✓ Human-Selected Values (Audit Trail)</strong>
                                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.5rem' }}>
                                    {Object.entries(resolved).map(([k, v]) => (
                                      <span key={k} style={{ background: '#d1e7dd', borderRadius: '4px', padding: '2px 8px', fontSize: '0.82rem' }}>
                                        <strong>{k}:</strong> {v}
                                      </span>
                                    ))}
                                  </div>
                                </div>
                              );
                            } catch { return null; }
                          })()}

                          {/* ── Action Buttons ── */}
                          <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1rem', flexWrap: 'wrap' }}>

                            {/* Button 1: Resolve Conflict — only shown when needs_review AND has conflicts */}
                            {hasConflicts && status === 'needs_review' && (
                              <button
                                onClick={() => handleResolve(p, discrepancies)}
                                disabled={!!isActionLoading}
                                style={{
                                  background: '#ffc107',
                                  color: '#212529',
                                  border: 'none',
                                  padding: '0.5rem 1.1rem',
                                  borderRadius: '4px',
                                  cursor: isActionLoading ? 'not-allowed' : 'pointer',
                                  fontWeight: 'bold',
                                  opacity: isActionLoading ? 0.7 : 1,
                                }}
                              >
                                {isActionLoading === 'resolve' ? '⏳ Saving...' : '⚡ Resolve Conflict'}
                              </button>
                            )}

                            {/* Button 2: Approve & Save — shown when resolved or no conflicts */}
                            {(status === 'resolved_pending_approval' || (!hasConflicts && status !== 'verified')) && (
                              <button
                                onClick={() => handleApprove(p.id)}
                                disabled={!!isActionLoading}
                                style={{
                                  background: '#28a745',
                                  color: '#fff',
                                  border: 'none',
                                  padding: '0.5rem 1.1rem',
                                  borderRadius: '4px',
                                  cursor: isActionLoading ? 'not-allowed' : 'pointer',
                                  fontWeight: 'bold',
                                  opacity: isActionLoading ? 0.7 : 1,
                                }}
                              >
                                {isActionLoading === 'approve' ? '⏳ Approving...' : '💾 Approve & Save'}
                              </button>
                            )}

                            {/* Already verified message */}
                            {status === 'verified' && (
                              <span style={{ color: '#198754', fontWeight: 'bold', padding: '0.5rem 0' }}>
                                ✅ This record is fully verified. No further action needed.
                              </span>
                            )}
                          </div>

                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}

export default App;