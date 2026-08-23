import { useState, useEffect, Fragment } from 'react';
import './App.css';

const BASE_URL = 'http://localhost:8080/api/products';

// ─── Status helpers ──────────────────────────────────────────────────────
const STATUS_CONFIG = {
  needs_review:              { label: 'Needs Review',   badge: 'needs-review', clickable: true },
  resolved_pending_approval: { label: 'Pending Approval', badge: 'pending',   clickable: true },
  verified:                  { label: 'Verified',       badge: 'verified',     clickable: false },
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

// ─── Conflict Field Picker ───────────────────────────────────────────────
function ConflictFieldPicker({ discrepancy, selection, onSelect, hasError }) {
  const { attribute, sourceA, sourceB } = discrepancy;
  const options = [
    { label: `Source A — ${sourceA}`, value: sourceA },
    { label: `Source B — ${sourceB}`, value: sourceB },
    { label: 'Other (manual input)', value: '__other__' },
  ];
  const isOther = selection?.choice === '__other__';

  return (
    <div className={`picker-card${hasError ? ' has-error' : ''}`}>
      <div className="picker-header">
        <span className="picker-label">{attribute}</span>
        {hasError && <span className="picker-error">← Select a value</span>}
      </div>

      <div className="source-chips">
        <span className="source-chip a">Source A: <strong>{sourceA}</strong></span>
        <span className="source-chip b">Source B: <strong>{sourceB}</strong></span>
      </div>

      <div className="radio-group">
        {options.map((opt) => (
          <label key={opt.value}>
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

      {isOther && (
        <input
          type="text"
          className="custom-input"
          placeholder={`Enter custom value for ${attribute}`}
          value={selection?.custom || ''}
          onChange={(e) => onSelect(attribute, { choice: '__other__', custom: e.target.value })}
        />
      )}
    </div>
  );
}

// ─── Main App ────────────────────────────────────────────────────────────
function App() {
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [products, setProducts] = useState([]);
  const [expandedId, setExpandedId] = useState(null);
  const [fieldSelections, setFieldSelections] = useState({});
  const [fieldErrors, setFieldErrors] = useState({});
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
        alert('Datasheet processed and analyzed for conflicts!');
        setFile(null);
        fetchProducts();
      } else {
        alert('Failed to process datasheet.');
      }
    } catch (err) {
      console.error(err);
      alert('Error uploading file.');
    } finally {
      setLoading(false);
    }
  };

  const handleFieldSelect = (productId, attribute, selection) => {
    setFieldSelections((prev) => ({
      ...prev,
      [productId]: { ...(prev[productId] || {}), [attribute]: selection },
    }));
    setFieldErrors((prev) => {
      const updated = new Set(prev[productId]);
      updated.delete(attribute);
      return { ...prev, [productId]: updated };
    });
  };

  const handleResolve = async (product, discrepancies) => {
    const selections = fieldSelections[product.id] || {};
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
        alert(`Resolve failed: ${err.error || res.status}`);
      }
    } catch (err) {
      console.error(err);
      alert('Network error during resolve.');
    } finally {
      setActionLoading((prev) => ({ ...prev, [product.id]: null }));
    }
  };

  const handleApprove = async (productId) => {
    setActionLoading((prev) => ({ ...prev, [productId]: 'approve' }));
    try {
      const res = await fetch(`${BASE_URL}/${productId}/approve`, { method: 'PATCH' });
      if (res.ok) {
        await fetchProducts();
        setExpandedId(null);
      } else {
        const err = await res.json().catch(() => ({}));
        alert(`Approve failed: ${err.error || res.status}`);
      }
    } catch (err) {
      console.error(err);
      alert('Network error during approval.');
    } finally {
      setActionLoading((prev) => ({ ...prev, [productId]: null }));
    }
  };

  // ── Compute stats ────────────────────────────────────────────────────────
  const totalProducts = products.length;
  const verifiedCount = products.filter(p => getStatus(p) === 'verified').length;
  const reviewCount = products.filter(p => getStatus(p) === 'needs_review').length;
  const pendingCount = products.filter(p => getStatus(p) === 'resolved_pending_approval').length;

  // ── Render ───────────────────────────────────────────────────────────────
  return (
    <div className="app-shell">

      {/* ── Top Header ── */}
      <header className="top-header">
        <div className="top-header-inner">
          <div className="brand">
            <div className="brand-icon">IS</div>
            <div>
              <div className="brand-name">InfraSearch AI</div>
              <div className="brand-tag">Industrial Product Intelligence Platform</div>
            </div>
          </div>
          <span className="header-badge">UniHack 2026</span>
        </div>
      </header>

      {/* ── Main Content ── */}
      <main className="main-content">

        {/* Upload Card */}
        <div className="upload-card">
          <div className="section-heading">
            <span className="section-icon">📄</span>
            <h2>Upload Datasheet</h2>
          </div>
          <p className="section-subtitle">
            Upload a PDF product datasheet to extract structured data and detect conflicting values.
          </p>
          <form onSubmit={handleUpload} className="upload-area">
            <div className="file-input-wrapper">
              <input
                type="file"
                accept=".pdf"
                onChange={(e) => setFile(e.target.files[0])}
              />
            </div>
            <button type="submit" disabled={loading} className="btn btn-primary">
              {loading ? 'Analyzing…' : 'Extract & Detect'}
            </button>
          </form>
        </div>

        {/* Stats Row */}
        <div className="stats-row">
          <div className="stat-card">
            <div className="stat-label">Total Products</div>
            <div className="stat-value">{totalProducts}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Verified</div>
            <div className="stat-value success">{verifiedCount}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Needs Review</div>
            <div className="stat-value danger">{reviewCount}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Pending Approval</div>
            <div className="stat-value warning">{pendingCount}</div>
          </div>
        </div>

        {/* Product Table */}
        <div className="section-heading">
          <span className="section-icon">📋</span>
          <h2>Product Catalog</h2>
        </div>
        <p className="section-subtitle">
          Click any row flagged for review to inspect AI-detected conflicts and resolve them.
        </p>

        <div className="table-wrapper">
          <table className="product-table">
            <thead>
              <tr>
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
                <tr>
                  <td colSpan="6" className="empty-state">
                    <span className="empty-state-icon">📦</span>
                    No products in catalog yet. Upload a datasheet to get started.
                  </td>
                </tr>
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
                      {/* Main Row */}
                      <tr
                        className={`${cfg.clickable ? 'clickable-row' : ''} ${isExpanded ? 'expanded-row' : ''}`}
                        onClick={() => cfg.clickable && setExpandedId(isExpanded ? null : p.id)}
                      >
                        <td className="cell-id">{p.id}</td>
                        <td className="cell-part">{p.partNumber}</td>
                        <td>{p.brand}</td>
                        <td>{p.productName}</td>
                        <td className="cell-confidence">
                          {((p.confidenceScore || 0) * 100).toFixed(0)}%
                        </td>
                        <td>
                          <span className={`status-badge ${cfg.badge}`}>
                            {cfg.label}
                          </span>
                        </td>
                      </tr>

                      {/* Expanded Panel */}
                      {isExpanded && (
                        <tr className="expand-panel">
                          <td colSpan="6">
                            <div className="expand-inner">

                              {/* Conflict summary */}
                              <div className="conflict-header">
                                <h4>{conflict.conflictTitle || 'AI Traceability Analysis'}</h4>
                              </div>
                              <p className="conflict-desc">
                                {conflict.conflictDescription || 'No specific conflicts detected.'}
                              </p>

                              {/* Per-field conflict pickers */}
                              {hasConflicts && status === 'needs_review' && (
                                <>
                                  <p className="picker-instruction">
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

                              {/* Resolved audit trail */}
                              {status === 'resolved_pending_approval' && p.resolvedValuesJson && (() => {
                                try {
                                  const resolved = JSON.parse(p.resolvedValuesJson);
                                  return (
                                    <div className="audit-trail">
                                      <div className="audit-title">Human-Selected Values (Audit Trail)</div>
                                      <div className="audit-chips">
                                        {Object.entries(resolved).map(([k, v]) => (
                                          <span key={k} className="audit-chip">
                                            <strong>{k}:</strong> {v}
                                          </span>
                                        ))}
                                      </div>
                                    </div>
                                  );
                                } catch { return null; }
                              })()}

                              {/* Action buttons */}
                              <div className="action-row">
                                {hasConflicts && status === 'needs_review' && (
                                  <button
                                    className="btn btn-warning"
                                    onClick={() => handleResolve(p, discrepancies)}
                                    disabled={!!isActionLoading}
                                  >
                                    {isActionLoading === 'resolve' ? 'Saving…' : 'Resolve Conflict'}
                                  </button>
                                )}

                                {(status === 'resolved_pending_approval' || (!hasConflicts && status !== 'verified')) && (
                                  <button
                                    className="btn btn-success"
                                    onClick={() => handleApprove(p.id)}
                                    disabled={!!isActionLoading}
                                  >
                                    {isActionLoading === 'approve' ? 'Approving…' : 'Approve & Save'}
                                  </button>
                                )}

                                {status === 'verified' && (
                                  <span className="verified-msg">
                                    This record is fully verified.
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
      </main>

      {/* Footer */}
      <footer className="app-footer">
        InfraSearch AI · Built for UniHack 2026
      </footer>
    </div>
  );
}

export default App;