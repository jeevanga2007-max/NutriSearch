import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { authRequest, getFromServer } from "@/lib/api";

function ProductThumb({ url, alt, large = false }) {
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    setBroken(false);
  }, [url]);

  const clean = String(url || "").trim();
  return (
    <div className={`inventory-thumb${large ? " inventory-thumb-lg" : ""}`}>
      {clean && !broken ? (
        <img src={clean} alt={alt || "Product photo"} loading="lazy" onError={() => setBroken(true)} />
      ) : (
        <span>No photo</span>
      )}
    </div>
  );
}

export default function InventoryPage() {
  const navigate = useNavigate();
  const [adminUser, setAdminUser] = useState(null);
  const [products, setProducts] = useState([]);
  const [total, setTotal] = useState(0);
  const [statTotal, setStatTotal] = useState(0);
  const [gradeCounts, setGradeCounts] = useState({ a: 0, b: 0, c: 0, d: 0, e: 0, unrated: 0 });
  const [gradesSyncing, setGradesSyncing] = useState(true);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(8);
  const [searchInput, setSearchInput] = useState("");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState({ text: "", ok: false });

  const [editing, setEditing] = useState(null);
  const [editMsg, setEditMsg] = useState({ text: "", ok: false });
  const [saving, setSaving] = useState(false);

  const inventorySeqRef = useRef(0);
  const gradeSeqRef = useRef(0);
  const mountedRef = useRef(true);
  const modalCardRef = useRef(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadInventory = useCallback(async (targetPage, targetQuery, targetLimit = limit) => {
    const seq = ++inventorySeqRef.current;
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(targetPage),
        limit: String(targetLimit)
      });
      if (targetQuery) params.set("q", targetQuery);
      const data = await getFromServer("/api/admin/products?" + params.toString());
      if (!mountedRef.current || seq !== inventorySeqRef.current) return;
      setProducts(data.products || []);
      setTotal(data.total || 0);
      if (!targetQuery) setStatTotal(data.total || 0);
    } catch (err) {
      if (!mountedRef.current || seq !== inventorySeqRef.current) return;
      setMsg({ text: err.message, ok: false });
    } finally {
      if (mountedRef.current && seq === inventorySeqRef.current) {
        setLoading(false);
      }
    }
  }, [limit]);

  /* Fetch real-time Nutri-Score grade counts in one fast query */
  const loadGradeCounts = useCallback(async () => {
    const seq = ++gradeSeqRef.current;
    if (mountedRef.current) setGradesSyncing(true);
    try {
      const data = await getFromServer("/api/admin/products/stats");
      if (!mountedRef.current || seq !== gradeSeqRef.current) return;
      if (data.gradeCounts) {
        setGradeCounts({
          a: data.gradeCounts.a || 0,
          b: data.gradeCounts.b || 0,
          c: data.gradeCounts.c || 0,
          d: data.gradeCounts.d || 0,
          e: data.gradeCounts.e || 0,
          unrated: data.gradeCounts.unrated || 0
        });
      }
      if (typeof data.total === "number") setStatTotal(data.total);
    } catch {
      /* non-critical — keep existing counts */
    } finally {
      if (mountedRef.current && seq === gradeSeqRef.current) {
        setGradesSyncing(false);
      }
    }
  }, []);

  useEffect(() => {
    document.title = "Inventory Management — NutriSearch";
    let cancelled = false;

    getFromServer("/api/auth/me")
      .then(async (data) => {
        if (cancelled) return;
        if (!data.user || !data.user.isAdmin) {
          navigate("/");
          return;
        }
        setAdminUser(data.user);
        await loadInventory(1, "");
        loadGradeCounts();
      })
      .catch(() => {
        if (!cancelled) navigate("/login.html");
      });

    return () => {
      cancelled = true;
    };
  }, [navigate, loadInventory, loadGradeCounts]);

  useEffect(() => {
    if (!adminUser) return undefined;
    const intervalId = setInterval(() => {
      if (document.visibilityState === "visible") {
        loadGradeCounts();
      }
    }, 30000);
    const onFocus = () => loadGradeCounts();
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(intervalId);
      window.removeEventListener("focus", onFocus);
    };
  }, [adminUser, loadGradeCounts]);

  useEffect(() => {
    if (editing && modalCardRef.current) {
      modalCardRef.current.focus();
    }
  }, [editing]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape" && editing && !saving) setEditing(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editing, saving]);

  if (!adminUser) return null;

  const totalPages = Math.max(1, Math.ceil(total / limit));

  function openEdit(item) {
    setEditMsg({ text: "", ok: false });
    setEditing({
      code: item.code || "",
      image: item.image || "",
      name: item.name || "",
      brand: item.brand || "",
      size: item.size || "",
      score: item.score || "",
      ingredients: item.ingredients || "",
      categoryTags: (item.categoryTags || []).join(", "),
      energy: item.energy ?? "",
      fat: item.fat ?? "",
      saturatedFat: item.saturatedFat ?? "",
      carbohydrates: item.carbohydrates ?? "",
      sugars: item.sugars ?? "",
      fiber: item.fiber ?? "",
      proteins: item.proteins ?? "",
      salt: item.salt ?? ""
    });
  }

  async function handleSaveEdit(e) {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    setEditMsg({ text: "", ok: false });
    try {
      const { code, ...payload } = editing;
      const res = await authRequest(`/api/admin/products/${encodeURIComponent(code)}`, payload, "PATCH");
      setEditing(null);
      setMsg({ text: `Updated "${res.product.name}".`, ok: true });
      await Promise.all([loadInventory(page, query), loadGradeCounts()]);
    } catch (err) {
      setEditMsg({ text: err.message, ok: false });
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(item) {
    if (!window.confirm(`Delete "${item.name}" (${item.code}) from inventory? This cannot be undone.`)) return;
    try {
      await authRequest(`/api/admin/products/${encodeURIComponent(item.code)}`, {}, "DELETE");
      setMsg({ text: `Deleted "${item.name}" from inventory.`, ok: true });
      const nextPage = products.length === 1 && page > 1 ? page - 1 : page;
      setPage(nextPage);
      await Promise.all([loadInventory(nextPage, query), loadGradeCounts()]);
    } catch (err) {
      setMsg({ text: err.message, ok: false });
    }
  }

  function handleSearchSubmit(e) {
    e.preventDefault();
    const q = searchInput.trim();
    setQuery(q);
    setPage(1);
    loadInventory(1, q);
  }

  function handleClear() {
    setSearchInput("");
    setQuery("");
    setPage(1);
    loadInventory(1, "");
  }

  return (
    <main>
      <section className="profile-page" id="inventoryPage">
        <div className="page-container">
          <Link to="/admin.html" className="back-link">← Back to Admin Dashboard</Link>

          <div className="profile-header">
            <div className="profile-avatar" id="inventoryAvatar">
              {adminUser.name.charAt(0).toUpperCase()}
            </div>
            <div className="profile-id">
              <h1>Inventory Management</h1>
              <p id="inventoryIdentity">{adminUser.name} ({adminUser.email})</p>
            </div>
            <span className="role-badge is-owner" id="inventoryRoleBadge">
              {adminUser.isOwnerAdmin ? "Default Admin" : "Admin"}
            </span>
          </div>

          <div className="stat-row">
            <div className="stat-card">
              <div className="feature-icon">📦</div>
              <div><strong id="statInventory">{statTotal}</strong><span>Products in inventory</span></div>
            </div>
          </div>

          {/* Real-time Nutri-Score grade breakdown */}
          <div className="grade-stats-header">
            <span className="grade-stats-title">Real-time products by Nutri-Score grade</span>
            <span className={`grade-live-pill${gradesSyncing ? " is-syncing" : ""}`}>
              <span className="grade-live-dot" aria-hidden="true" />
              {gradesSyncing ? "Syncing…" : "Live"}
            </span>
          </div>
          <div className="grade-stats-row" aria-live="polite">
            {[
              { grade: "A", key: "a", cls: "grade-a", label: "Grade A" },
              { grade: "B", key: "b", cls: "grade-b", label: "Grade B" },
              { grade: "C", key: "c", cls: "grade-c", label: "Grade C" },
              { grade: "D", key: "d", cls: "grade-d", label: "Grade D" },
              { grade: "E", key: "e", cls: "grade-e", label: "Grade E" }
            ].map((g) => (
              <div key={g.key} className={`grade-stat-card ${g.cls}`} title={g.label}>
                <span className="grade-stat-letter">{g.grade}</span>
                <div className="grade-stat-meta">
                  <span className="grade-stat-count">{gradeCounts[g.key]}</span>
                  <span className="grade-stat-sub">products</span>
                </div>
              </div>
            ))}
            {gradeCounts.unrated > 0 && (
              <div className="grade-stat-card grade-unrated" title="Unrated">
                <span className="grade-stat-letter">?</span>
                <div className="grade-stat-meta">
                  <span className="grade-stat-count">{gradeCounts.unrated}</span>
                  <span className="grade-stat-sub">unrated</span>
                </div>
              </div>
            )}
          </div>

          <div className="personalise-card" id="inventoryCard">
            <div className="personalise-head">
              <div>
                <h2>Catalog inventory</h2>
                <p>Photos, nutrition details, and quick edit/delete controls ({limit} per page).</p>
              </div>
              <div className="inventory-toolbar">
                <form className="inventory-search-form" id="inventorySearchForm" onSubmit={handleSearchSubmit}>
                  <input
                    type="search"
                    id="inventorySearchInput"
                    className="inventory-search-input"
                    placeholder="Search name, brand, or barcode..."
                    aria-label="Search inventory"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                  />
                  <button type="submit" className="btn-outline">Search</button>
                  {query && (
                    <button type="button" className="btn-outline" id="inventoryClearBtn" onClick={handleClear}>
                      Clear
                    </button>
                  )}
                </form>
                <label className="inventory-limit-label">
                  <span>Show</span>
                  <select
                    aria-label="Products per page"
                    value={limit}
                    onChange={(e) => {
                      const nextLimit = Number(e.target.value);
                      setLimit(nextLimit);
                      setPage(1);
                      loadInventory(1, query, nextLimit);
                    }}
                  >
                    <option value={5}>5</option>
                    <option value={8}>8</option>
                    <option value={10}>10</option>
                  </select>
                </label>
              </div>
            </div>

            {msg.text && (
              <p id="adminInventoryMsg" className={`auth-message${msg.ok ? " is-success" : ""}`} role="alert">
                {msg.text}
              </p>
            )}

            <div className="inventory-grid" id="inventoryList">
              {loading ? (
                <p className="status-message">Loading inventory...</p>
              ) : products.length === 0 ? (
                <p className="status-message">
                  {query ? `No inventory products match "${query}".` : "No products found in inventory."}
                </p>
              ) : (
                products.map((item) => (
                  <article key={item.code} className="inventory-card">
                    <div className="inventory-card-top">
                      <ProductThumb url={item.image} alt={item.name} />
                      <div className="inventory-card-title-wrap">
                        <div className="inventory-card-badges">
                          {item.score ? (
                            <span className={`nutri-badge nutri-${item.score.toLowerCase()}`}>
                              {item.score.toUpperCase()}
                            </span>
                          ) : (
                            <span className="nutri-badge nutri-unknown">?</span>
                          )}
                          {item.brand && <span className="inventory-brand-tag">{item.brand}</span>}
                        </div>
                        <h3 className="inventory-card-name">{item.name}</h3>
                        <p className="inventory-card-code">
                          #{item.code}{item.size ? ` · ${item.size}` : ""}
                        </p>
                      </div>
                    </div>

                    <div className="inventory-card-specs">
                      {item.energy !== null && <span>{item.energy} kcal</span>}
                      {item.proteins !== null && <span>{item.proteins}g protein</span>}
                      {item.sugars !== null && <span>{item.sugars}g sugar</span>}
                      {item.salt !== null && <span>{item.salt}g salt</span>}
                    </div>

                    {item.ingredients && (
                      <p className="inventory-card-ingredients">
                        {item.ingredients.length > 100 ? item.ingredients.slice(0, 100) + "…" : item.ingredients}
                      </p>
                    )}

                    <div className="inventory-card-actions">
                      <button type="button" className="btn-outline" onClick={() => openEdit(item)}>
                        Edit
                      </button>
                      <button type="button" className="btn-danger" onClick={() => handleDelete(item)}>
                        Delete
                      </button>
                    </div>
                  </article>
                ))
              )}
            </div>

            {totalPages > 1 && (
              <div className="inventory-pagination" id="inventoryPagination">
                <button
                  type="button"
                  className="btn-outline"
                  disabled={page <= 1}
                  onClick={() => {
                    const p = page - 1;
                    setPage(p);
                    loadInventory(p, query);
                  }}
                >
                  Previous
                </button>
                <span className="inventory-page-info">
                  Page {page} of {totalPages} ({total} items)
                </span>
                <button
                  type="button"
                  className="btn-outline"
                  disabled={page >= totalPages}
                  onClick={() => {
                    const p = page + 1;
                    setPage(p);
                    loadInventory(p, query);
                  }}
                >
                  Next
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {editing && (
        <div
          className="admin-modal"
          id="inventoryEditModal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="inventoryEditTitle"
          onClick={(e) => {
            if (e.target === e.currentTarget && !saving) setEditing(null);
          }}
        >
          <div className="admin-modal-card" ref={modalCardRef} tabIndex={-1}>
            <div className="admin-modal-head">
              <h2 id="inventoryEditTitle">Edit inventory item</h2>
              <button type="button" className="admin-modal-close" aria-label="Close modal" disabled={saving} onClick={() => setEditing(null)}>
                &times;
              </button>
            </div>

            {editMsg.text && (
              <p id="inventoryEditMsg" className={`auth-message${editMsg.ok ? " is-success" : ""}`} role="alert">
                {editMsg.text}
              </p>
            )}

            <form id="inventoryEditForm" className="inventory-edit-form" onSubmit={handleSaveEdit}>
              <div className="inventory-edit-photo-row">
                <ProductThumb url={editing.image} alt={editing.name} large />
                <div className="form-field" style={{ flex: 1 }}>
                  <label htmlFor="editProductImage">Product photo URL</label>
                  <div className="input-box">
                    <input
                      id="editProductImage"
                      name="image"
                      type="url"
                      maxLength={500}
                      placeholder="https://..."
                      value={editing.image}
                      onChange={(e) => setEditing({ ...editing, image: e.target.value })}
                    />
                  </div>
                </div>
              </div>

              <div className="two-col">
                <div className="form-field">
                  <label htmlFor="editProductCode">Barcode</label>
                  <div className="input-box">
                    <input id="editProductCode" name="code" readOnly disabled value={editing.code} />
                  </div>
                </div>
                <div className="form-field">
                  <label htmlFor="editProductScore">Nutri-Score</label>
                  <div className="input-box">
                    <select id="editProductScore" name="score" value={editing.score} onChange={(e) => setEditing({ ...editing, score: e.target.value })}>
                      <option value="">Not set</option>
                      <option value="a">A</option>
                      <option value="b">B</option>
                      <option value="c">C</option>
                      <option value="d">D</option>
                      <option value="e">E</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="form-field">
                <label htmlFor="editProductName">Product name</label>
                <div className="input-box">
                  <input id="editProductName" name="name" required minLength={2} maxLength={100} value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
                </div>
              </div>

              <div className="two-col">
                <div className="form-field">
                  <label htmlFor="editProductBrand">Brand</label>
                  <div className="input-box">
                    <input id="editProductBrand" name="brand" maxLength={60} value={editing.brand} onChange={(e) => setEditing({ ...editing, brand: e.target.value })} />
                  </div>
                </div>
                <div className="form-field">
                  <label htmlFor="editProductSize">Pack size</label>
                  <div className="input-box">
                    <input id="editProductSize" name="size" maxLength={30} placeholder="e.g. 500 g" value={editing.size} onChange={(e) => setEditing({ ...editing, size: e.target.value })} />
                  </div>
                </div>
              </div>

              <div className="form-field">
                <label htmlFor="editProductIngredients">Ingredients</label>
                <div className="input-box">
                  <textarea id="editProductIngredients" name="ingredients" rows={3} maxLength={1500} value={editing.ingredients} onChange={(e) => setEditing({ ...editing, ingredients: e.target.value })} />
                </div>
              </div>

              <div className="form-field">
                <label htmlFor="editProductCategoryTags">Category tags</label>
                <div className="input-box">
                  <input id="editProductCategoryTags" name="categoryTags" maxLength={300} placeholder="e.g. dairy, milk, beverages" value={editing.categoryTags} onChange={(e) => setEditing({ ...editing, categoryTags: e.target.value })} />
                </div>
                <small>Comma-separated. These tags power same-category product suggestions.</small>
              </div>

              <div className="section-label">Nutrition per 100 g (optional)</div>

              <div className="two-col">
                {[
                  { key: "energy", label: "Energy (kcal)", max: 900 },
                  { key: "fat", label: "Fat (g)", max: 100 },
                  { key: "saturatedFat", label: "Saturated fat (g)", max: 100 },
                  { key: "carbohydrates", label: "Carbohydrates (g)", max: 100 },
                  { key: "sugars", label: "Sugars (g)", max: 100 },
                  { key: "fiber", label: "Fibre (g)", max: 100 },
                  { key: "proteins", label: "Protein (g)", max: 100 },
                  { key: "salt", label: "Salt (g)", max: 100 }
                ].map((f) => (
                  <div className="form-field" key={f.key}>
                    <label htmlFor={`edit_${f.key}`}>{f.label}</label>
                    <div className="input-box">
                      <input
                        id={`edit_${f.key}`}
                        type="number"
                        step="any"
                        min="0"
                        max={f.max}
                        value={editing[f.key]}
                        onChange={(e) => setEditing({ ...editing, [f.key]: e.target.value })}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="admin-modal-actions">
                <button type="button" className="btn-outline" disabled={saving} onClick={() => setEditing(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn-primary" disabled={saving}>
                  {saving ? "Saving..." : "Save changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
