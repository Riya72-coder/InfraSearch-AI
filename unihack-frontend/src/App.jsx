import { useState, useEffect } from 'react';
import './App.css';

function App() {
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [products, setProducts] = useState([]);

  useEffect(() => {
    fetchProducts();
  }, []);

  // Use a regular function declaration here so it gets hoisted correctly
  async function fetchProducts() {
    try {
      const res = await fetch('http://localhost:8080/api/products/all');
      const data = await res.json();
      setProducts(data);
    } catch (err) {
      console.error("Error fetching products:", err);
    }
  }

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!file) return;

    const formData = new FormData();
    formData.append('file', file);

    setLoading(true);
    try {
      const res = await fetch('http://localhost:8080/api/products/upload', {
        method: 'POST',
        body: formData,
      });
      if (res.ok) {
        alert('Product datasheet processed and enriched successfully!');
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

  return (
    <div style={{ padding: '2rem', fontFamily: 'Arial, sans-serif', maxWidth: '1200px', margin: '0 auto' }}>
      <h1>InfraSearch AI — Industrial Product Intelligence</h1>
      <p>Transform unstructured PDFs into commerce-ready product intelligence.</p>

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
            {loading ? 'Processing Pipeline...' : 'Extract & Enrich Product'}
          </button>
        </form>
      </div>

      {/* Product Table */}
      <h3>Processed Product Catalog</h3>
      <table border="1" cellPadding="10" style={{ width: '100%', borderCollapse: 'collapse', background: '#fff' }}>
        <thead>
          <tr style={{ background: '#e9ecef' }}>
            <th>ID</th>
            <th>Part Number</th>
            <th>Brand</th>
            <th>Product Name</th>
            <th>Confidence</th>
            <th>Needs Review?</th>
          </tr>
        </thead>
        <tbody>
          {products.length === 0 ? (
            <tr><td colSpan="6" style={{ textAlign: 'center' }}>No products in catalog yet. Upload a datasheet!</td></tr>
          ) : (
            products.map((p) => (
              <tr key={p.id}>
                <td>{p.id}</td>
                <td>{p.partNumber}</td>
                <td>{p.brand}</td>
                <td>{p.productName}</td>
                <td>{(p.confidenceScore * 100).toFixed(0)}%</td>
                <td style={{ color: p.needsReview ? 'red' : 'green', fontWeight: 'bold' }}>
                  {p.needsReview ? '⚠️ Yes (Review)' : '✓ Verified'}
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

export default App;