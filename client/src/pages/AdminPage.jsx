import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { authRequest, getFromServer } from "@/lib/api";

export default function AdminPage() {
  const navigate = useNavigate();
  const [adminUser, setAdminUser] = useState(null);
  const [suggestions, setSuggestions] = useState([]);
  const [filter, setFilter] = useState("all");
  const [suggestionMsg, setSuggestionMsg] = useState({ text: "", ok: false });
  const [users, setUsers] = useState([]);
  const [usersMsg, setUsersMsg] = useState({ text: "", ok: false });
  const [dbReport, setDbReport] = useState(null);
  const [dbReportMsg, setDbReportMsg] = useState("");

  const loadSuggestions = useCallback(async () => {
    const data = await getFromServer("/api/admin/suggestions");
    setSuggestions(data.suggestions || []);
  }, []);

  const loadDbReport = useCallback(async () => {
    const data = await getFromServer("/api/admin/database-report");
    setDbReport(data);
  }, []);

  const loadUsers = useCallback(async () => {
    const data = await getFromServer("/api/admin/users");
    setUsers(data.users || []);
  }, []);

  useEffect(() => {
    document.title = "Admin Dashboard — NutriSearch";
    let cancelled = false;

    getFromServer("/api/auth/me")
      .then(async (data) => {
        if (cancelled) return;
        if (!data.user || !data.user.isAdmin) {
          navigate("/");
          return;
        }
        setAdminUser(data.user);
        try {
          await loadSuggestions();
        } catch (err) {
          if (!cancelled) setSuggestionMsg({ text: err.message || "Failed to load suggestions.", ok: false });
        }
        try {
          await loadDbReport();
        } catch (err) {
          if (!cancelled) setDbReportMsg(err.message || "Failed to load database report.");
        }
        if (data.user.isOwnerAdmin) {
          try {
            await loadUsers();
          } catch (err) {
            if (!cancelled) setUsersMsg({ text: err.message || "Failed to load users.", ok: false });
          }
        }
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.status === 401 || err.status === 403) {
          navigate("/login.html");
          return;
        }
        setSuggestionMsg({ text: err.message || "Failed to verify session.", ok: false });
      });

    return () => {
      cancelled = true;
    };
  }, [navigate, loadSuggestions, loadDbReport, loadUsers]);

  if (!adminUser) return null;

  const pendingCount = suggestions.filter((s) => s.status === "pending").length;
  const approvedCount = suggestions.filter((s) => s.status === "approved").length;
  const rejectedCount = suggestions.filter((s) => s.status === "rejected").length;
  const adminsCount = users.filter((u) => u.isAdmin).length;
  const visibleSuggestions = suggestions.filter((s) => filter === "all" || s.status === filter);

  async function handleApprove(item) {
    try {
      await authRequest(`/api/admin/suggestions/${encodeURIComponent(item.id)}/approve`, {});
      setSuggestionMsg({ text: `Approved and published "${item.name}".`, ok: true });
      await loadSuggestions();
    } catch (err) {
      setSuggestionMsg({ text: err.message, ok: false });
    }
  }

  async function handleReject(item) {
    try {
      await authRequest(`/api/admin/suggestions/${encodeURIComponent(item.id)}/reject`, {});
      setSuggestionMsg({ text: `Rejected "${item.name}".`, ok: false });
      await loadSuggestions();
    } catch (err) {
      setSuggestionMsg({ text: err.message, ok: false });
    }
  }

  async function handleToggleAdmin(u) {
    try {
      await authRequest(`/api/admin/users/${encodeURIComponent(u.id)}/admin`, { isAdmin: !u.isAdmin }, "PATCH");
      setUsersMsg({ text: `Updated admin access for ${u.email}.`, ok: true });
      await loadUsers();
    } catch (err) {
      setUsersMsg({ text: err.message, ok: false });
    }
  }

  async function handleDeleteUser(u) {
    if (!window.confirm(`Delete ${u.email} permanently from the database? This cannot be undone.`)) return;
    try {
      await authRequest(`/api/admin/users/${encodeURIComponent(u.id)}`, {}, "DELETE");
      setUsersMsg({ text: `Deleted user ${u.email} from database.`, ok: true });
      await loadUsers();
    } catch (err) {
      setUsersMsg({ text: err.message, ok: false });
    }
  }

  return (
    <main>
      <section className="profile-page" id="adminPage">
        <div className="page-container">
          <div className="profile-header">
            <div className="profile-avatar" id="adminAvatar">
              {(adminUser.name || "?").charAt(0).toUpperCase()}
            </div>
            <div className="profile-id">
              <h1>Admin Dashboard</h1>
              <p id="adminIdentity">{adminUser.name} ({adminUser.email})</p>
            </div>
            <span className="role-badge is-owner" id="adminRoleBadge">
              {adminUser.isOwnerAdmin ? "Default Admin" : "Admin"}
            </span>
          </div>

          <div className="stat-row">
            <div className="stat-card">
              <div className="feature-icon">⏳</div>
              <div><strong id="statPending">{pendingCount}</strong><span>Pending product reviews</span></div>
            </div>
            <div className="stat-card">
              <div className="feature-icon">✓</div>
              <div><strong id="statApproved">{approvedCount}</strong><span>Approved products</span></div>
            </div>
            <div className="stat-card">
              <div className="feature-icon">✕</div>
              <div><strong id="statRejected">{rejectedCount}</strong><span>Rejected product reviews</span></div>
            </div>
            {adminUser.isOwnerAdmin && (
              <div className="stat-card" id="statUsersCard">
                <div className="feature-icon">👥</div>
                <div><strong id="statAdmins">{adminsCount}</strong><span>Active admins</span></div>
              </div>
            )}
          </div>

          {/* Inventory Redirect Banner (All Admins) */}
          <section className="admin-inventory-banner" aria-labelledby="invBannerTitle">
            {/* Flowing green waves & botanical accents */}
            <svg className="inv-banner-waves" viewBox="0 0 900 280" preserveAspectRatio="none" aria-hidden="true">
              <defs>
                <linearGradient id="invWaveGrad1" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#0B5737" stopOpacity="0.55" />
                  <stop offset="100%" stopColor="#052D20" stopOpacity="0.1" />
                </linearGradient>
                <linearGradient id="invWaveGrad2" x1="0%" y1="100%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#0B5737" stopOpacity="0.4" />
                  <stop offset="100%" stopColor="#75E85B" stopOpacity="0.12" />
                </linearGradient>
              </defs>
              <path d="M360,280 C480,190 610,235 740,145 C820,90 865,60 900,45 L900,280 Z" fill="url(#invWaveGrad1)" />
              <path d="M470,280 C590,215 695,245 815,175 C855,152 882,135 900,125 L900,280 Z" fill="url(#invWaveGrad2)" />
              {/* Low-opacity botanical leaf silhouettes */}
              <path d="M520,250 C525,210 560,190 585,200 C570,230 545,248 520,250 Z" fill="#75E85B" opacity="0.06" />
              <path d="M845,55 C855,25 882,12 895,22 C885,48 865,58 845,55 Z" fill="#A4FF70" opacity="0.07" />
            </svg>

            <div className="inv-banner-content">
              <div className="inv-banner-cube" aria-hidden="true">
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#75E85B" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
                  <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
                  <line x1="12" y1="22.08" x2="12" y2="12" />
                </svg>
              </div>

              <h2 id="invBannerTitle" className="inv-banner-title">
                Inventory <span className="inv-banner-highlight">Management</span>
              </h2>

              <p className="inv-banner-desc">
                View product photos, search the catalog, and edit or delete inventory items on the dedicated inventory page.
              </p>

              <div className="inv-banner-chips" role="list" aria-label="Inventory capabilities">
                <span className="inv-banner-chip" role="listitem">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="3" y="3" width="18" height="18" rx="3" />
                    <circle cx="8.5" cy="8.5" r="1.5" />
                    <path d="m21 15-5-5L5 21" />
                  </svg>
                  View Products
                </span>
                <span className="inv-banner-chip" role="listitem">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="11" cy="11" r="7" />
                    <path d="m20 20-3.5-3.5" />
                  </svg>
                  Search Catalog
                </span>
                <span className="inv-banner-chip" role="listitem">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 20h9" />
                    <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
                  </svg>
                  Edit / Delete Items
                </span>
              </div>

              <Link to="/inventory.html" className="inv-banner-cta">
                <span>Open Inventory Management</span>
                <span className="inv-banner-arrow" aria-hidden="true">→</span>
              </Link>
            </div>

            <div className="inv-banner-visual" aria-hidden="true">
              <div className="inv-banner-glow" />
              <svg className="inv-banner-illus" viewBox="0 0 340 240" fill="none">
                <defs>
                  <linearGradient id="boxFront" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#D99B66" />
                    <stop offset="100%" stopColor="#B5733D" />
                  </linearGradient>
                  <linearGradient id="boxSide" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#9E5E2D" />
                    <stop offset="100%" stopColor="#7A441D" />
                  </linearGradient>
                  <linearGradient id="boxFlap" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#E8B27E" />
                    <stop offset="100%" stopColor="#C9874F" />
                  </linearGradient>
                  <linearGradient id="leafGrad1" x1="0" y1="1" x2="1" y2="0">
                    <stop offset="0%" stopColor="#0B5737" />
                    <stop offset="100%" stopColor="#75E85B" />
                  </linearGradient>
                  <linearGradient id="leafGrad2" x1="0" y1="1" x2="1" y2="0">
                    <stop offset="0%" stopColor="#196F3D" />
                    <stop offset="100%" stopColor="#A4FF70" />
                  </linearGradient>
                  <linearGradient id="cartonFront" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#F5FAF7" />
                    <stop offset="100%" stopColor="#CFE5D7" />
                  </linearGradient>
                  <linearGradient id="jarGrad" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#E6F7EC" />
                    <stop offset="100%" stopColor="#9EDBB4" />
                  </linearGradient>
                  <filter id="softShadow" x="-15%" y="-15%" width="130%" height="135%">
                    <feDropShadow dx="0" dy="10" stdDeviation="8" floodColor="#01120D" floodOpacity="0.48" />
                  </filter>
                </defs>

                {/* Ground shadow */}
                <ellipse cx="172" cy="212" rx="112" ry="15" fill="#01120D" opacity="0.55" />

                {/* Botanical leaves emerging behind box */}
                <path d="M105,135 C72,95 62,55 82,36 C106,52 118,90 118,132 Z" fill="url(#leafGrad1)" opacity="0.92" />
                <path d="M82,36 C93,72 103,104 114,132" stroke="#A4FF70" strokeWidth="1.5" strokeLinecap="round" opacity="0.45" />
                <path d="M225,130 C252,85 278,60 296,74 C284,104 256,125 228,134 Z" fill="url(#leafGrad2)" opacity="0.88" />
                <path d="M168,112 C164,68 182,32 204,28 C206,62 192,94 176,116 Z" fill="url(#leafGrad1)" opacity="0.82" />

                {/* Box interior back */}
                <polygon points="88,112 172,82 256,112 172,142" fill="#633616" />

                {/* Packaged food items inside box */}
                <g filter="url(#softShadow)">
                  {/* Milk / Juice Carton */}
                  <rect x="108" y="64" width="44" height="70" rx="6" fill="url(#cartonFront)" />
                  <polygon points="108,64 130,48 152,64" fill="#A4FF70" />
                  <rect x="115" y="76" width="30" height="20" rx="3" fill="#0B5737" />
                  <circle cx="130" cy="86" r="5" fill="#A4FF70" />
                  <rect x="116" y="102" width="28" height="4" rx="2" fill="#75E85B" opacity="0.7" />

                  {/* Food Jar / Container */}
                  <rect x="160" y="72" width="42" height="58" rx="10" fill="url(#jarGrad)" />
                  <rect x="165" y="62" width="32" height="12" rx="4" fill="#75E85B" />
                  <rect x="166" y="84" width="30" height="26" rx="4" fill="#052D20" />
                  <circle cx="181" cy="97" r="7" fill="#22C55E" />
                  <text x="181" y="100" textAnchor="middle" fontSize="9" fontWeight="800" fill="#FFFFFF">A</text>

                  {/* Snack / Ingredient Pouch */}
                  <rect x="200" y="54" width="44" height="66" rx="8" fill="#FF9F43" transform="rotate(8 222 87)" />
                  <rect x="207" y="68" width="30" height="22" rx="4" fill="#FFF8EE" transform="rotate(8 222 79)" />
                  <circle cx="222" cy="79" r="5" fill="#0B5737" />
                </g>

                {/* Open Cardboard Box Front & Side */}
                <g filter="url(#softShadow)">
                  <polygon points="88,112 172,142 172,208 88,176" fill="url(#boxFront)" />
                  <polygon points="172,142 256,112 256,176 172,208" fill="url(#boxSide)" />
                  {/* Front left open flap */}
                  <polygon points="88,112 172,142 152,162 68,132" fill="url(#boxFlap)" />
                  {/* Front right open flap */}
                  <polygon points="172,142 256,112 276,132 192,162" fill="#D5945C" />
                  {/* Shipping label on box */}
                  <rect x="102" y="150" width="36" height="22" rx="3" fill="#F8FAF9" opacity="0.92" transform="skewY(18)" />
                  <rect x="106" y="155" width="18" height="3" rx="1.5" fill="#052D20" opacity="0.6" transform="skewY(18)" />
                  <rect x="106" y="161" width="26" height="2.5" rx="1.2" fill="#0B5737" opacity="0.45" transform="skewY(18)" />
                </g>

                {/* Floating Barcode Scanner Badge with Neon Brackets */}
                <g transform="translate(226, 26)" filter="url(#softShadow)">
                  <rect x="0" y="0" width="84" height="58" rx="12" fill="#031F17" stroke="#75E85B" strokeOpacity="0.45" strokeWidth="1.2" />
                  {/* Neon-green corner brackets */}
                  <path d="M12 20 V12 H20 M64 12 H72 V20 M12 38 V46 H20 M64 46 H72 V38" stroke="#A4FF70" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
                  {/* Barcode bars */}
                  <g fill="#FFFFFF" opacity="0.9">
                    <rect x="21" y="19" width="3" height="20" rx="1" />
                    <rect x="27" y="19" width="1.8" height="20" rx="0.9" />
                    <rect x="32" y="19" width="4" height="20" rx="1" />
                    <rect x="39" y="19" width="2" height="20" rx="1" />
                    <rect x="44" y="19" width="3.5" height="20" rx="1" />
                    <rect x="50" y="19" width="1.8" height="20" rx="0.9" />
                    <rect x="55" y="19" width="3.2" height="20" rx="1" />
                    <rect x="61" y="19" width="2" height="20" rx="1" />
                  </g>
                  {/* Neon scan line */}
                  <line x1="15" y1="29" x2="69" y2="29" stroke="#A4FF70" strokeWidth="2" strokeLinecap="round" />
                </g>

                {/* Small decorative green elements */}
                <circle cx="54" cy="148" r="4" fill="#A4FF70" opacity="0.7" />
                <circle cx="292" cy="156" r="5" fill="#75E85B" opacity="0.6" />
                <circle cx="148" cy="34" r="3" fill="#A4FF70" opacity="0.55" />
                <path d="M62 82 L65 75 L68 82 L75 85 L68 88 L65 95 L62 88 L55 85 Z" fill="#A4FF70" opacity="0.7" />
              </svg>
            </div>
          </section>

          {/* Database Cleanup & Automatic Grading Report */}
          <div className="personalise-card" id="dbReportCard" style={{ marginBottom: 20 }}>
            <div className="personalise-head">
              <div>
                <h2>Database Quality &amp; Grading Report</h2>
                <p>
                  Summary of database cleanup, Nutri-Score automatic grading (<code>nutriscore-fsa-v1</code>), and live catalog distribution.
                </p>
              </div>
              {dbReport?.live && (
                <span className="role-badge">
                  Live Catalog: {dbReport.live.totalProducts.toLocaleString()}
                </span>
              )}
            </div>

            {dbReportMsg && <p className="status-message error">{dbReportMsg}</p>}

            {dbReport?.report ? (
              <>
                <div className="grade-stats-row" style={{ marginBottom: 14 }}>
                  <div className="grade-stat-card">
                    <span className="grade-stat-letter">Before</span>
                    <strong className="grade-stat-count">{dbReport.report.totalBefore.toLocaleString()}</strong>
                  </div>
                  <div className="grade-stat-card">
                    <span className="grade-stat-letter">After</span>
                    <strong className="grade-stat-count">{dbReport.report.totalAfter.toLocaleString()}</strong>
                  </div>
                  <div className="grade-stat-card">
                    <span className="grade-stat-letter">Deleted</span>
                    <strong className="grade-stat-count">{dbReport.report.deletedCount.toLocaleString()}</strong>
                  </div>
                  <div className="grade-stat-card">
                    <span className="grade-stat-letter">No Image Kept</span>
                    <strong className="grade-stat-count">{dbReport.report.retainedWithoutImage.toLocaleString()}</strong>
                  </div>
                  <div className="grade-stat-card">
                    <span className="grade-stat-letter">Preserved A–E</span>
                    <strong className="grade-stat-count">{dbReport.report.existingGradedPreserved.toLocaleString()}</strong>
                  </div>
                  <div className="grade-stat-card">
                    <span className="grade-stat-letter">Newly Graded</span>
                    <strong className="grade-stat-count">{dbReport.report.newlyGradedCount.toLocaleString()}</strong>
                  </div>
                  <div className="grade-stat-card">
                    <span className="grade-stat-letter">Ungraded</span>
                    <strong className="grade-stat-count">{dbReport.report.remainingUngradedCount.toLocaleString()}</strong>
                  </div>
                  <div className="grade-stat-card">
                    <span className="grade-stat-letter">Invalid Nutr.</span>
                    <strong className="grade-stat-count">{dbReport.report.rejectedInvalidNutrition.toLocaleString()}</strong>
                  </div>
                  <div className="grade-stat-card">
                    <span className="grade-stat-letter">Ingred. Only</span>
                    <strong className="grade-stat-count">{dbReport.report.retainedIngredientsOnly.toLocaleString()}</strong>
                  </div>
                </div>

                {dbReport.live?.grades && (
                  <p className="status-message" style={{ textAlign: "left", marginBottom: 10 }}>
                    <strong>Live Grades:</strong> A: {dbReport.live.grades.a} · B: {dbReport.live.grades.b} · C: {dbReport.live.grades.c} · D: {dbReport.live.grades.d} · E: {dbReport.live.grades.e} · Ungraded: {dbReport.live.grades.ungraded}
                    {" · "}
                    <strong>Audit File:</strong> <code>{dbReport.report.auditFile}</code>
                  </p>
                )}

                <details style={{ marginTop: 8 }}>
                  <summary style={{ cursor: "pointer", fontWeight: 600, fontSize: 13 }}>
                    Audit Sample: Newly Graded ({dbReport.report.gradedSample?.length || 0} shown) &amp; Deleted ({dbReport.report.deletedSample?.length || 0} shown)
                  </summary>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 12, marginTop: 10, maxHeight: 240, overflowY: "auto" }}>
                    <div>
                      <strong style={{ fontSize: 12 }}>Newly Graded Sample</strong>
                      <ul style={{ fontSize: 12, paddingLeft: 18, marginTop: 4 }}>
                        {(dbReport.report.gradedSample || []).slice(0, 25).map((item) => (
                          <li key={item.code}>
                            <code>{item.code}</code> — {item.name} (Grade {String(item.grade).toUpperCase()}, score {item.score})
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <strong style={{ fontSize: 12 }}>Deleted Sample</strong>
                      <ul style={{ fontSize: 12, paddingLeft: 18, marginTop: 4 }}>
                        {(dbReport.report.deletedSample || []).slice(0, 25).map((item) => (
                          <li key={item.code}>
                            <code>{item.code}</code> — {item.name} ({item.reason})
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </details>
              </>
            ) : (
              !dbReportMsg && <p className="status-message">No database cleanup report recorded yet.</p>
            )}
          </div>

          {/* Suggested Products */}
          <div className="personalise-card">
            <div className="personalise-head">
              <div>
                <h2>Suggested products for review</h2>
                <p>Approve user-submitted products to publish them to the NutriSearch catalog, or reject invalid entries.</p>
              </div>
              <div className="filter-chips admin-filters" role="group" aria-label="Filter product suggestions">
                <button
                  type="button"
                  className={`filter-chip admin-chip-all${filter === "all" ? " active" : ""}`}
                  aria-pressed={filter === "all"}
                  onClick={() => setFilter("all")}
                >
                  <span>All ({suggestions.length})</span>
                </button>
                <button
                  type="button"
                  className={`filter-chip admin-chip-pending${filter === "pending" ? " active" : ""}`}
                  aria-pressed={filter === "pending"}
                  onClick={() => setFilter("pending")}
                >
                  <span>Pending ({pendingCount})</span>
                </button>
                <button
                  type="button"
                  className={`filter-chip admin-chip-approved${filter === "approved" ? " active" : ""}`}
                  aria-pressed={filter === "approved"}
                  onClick={() => setFilter("approved")}
                >
                  <span>Approved ({approvedCount})</span>
                </button>
                <button
                  type="button"
                  className={`filter-chip admin-chip-rejected${filter === "rejected" ? " active" : ""}`}
                  aria-pressed={filter === "rejected"}
                  onClick={() => setFilter("rejected")}
                >
                  <span>Rejected ({rejectedCount})</span>
                </button>
              </div>
            </div>

            {suggestionMsg.text && (
              <p id="adminSuggestionMsg" className={`auth-message${suggestionMsg.ok ? " is-success" : ""}`} role="alert">
                {suggestionMsg.text}
              </p>
            )}

            <div className="admin-list" id="suggestionsList">
              {visibleSuggestions.length === 0 ? (
                <p className="status-message">
                  {filter === "pending" ? "No pending product suggestions to review." : "No product suggestions found."}
                </p>
              ) : (
                visibleSuggestions.map((item) => (
                  <div key={item.id} className="admin-item">
                    <div className="admin-item-info">
                      <div className="admin-item-head">
                        <strong>{item.name}</strong>
                        <span
                          className={`role-badge ${
                            item.status === "approved"
                              ? "is-healthy"
                              : item.status === "rejected"
                              ? "is-rejected"
                              : "is-pending"
                          }`}
                        >
                          {item.status.charAt(0).toUpperCase() + item.status.slice(1)}
                        </span>
                      </div>
                      <div className="admin-item-meta">
                        {[
                          "Barcode: " + item.code,
                          item.brand ? "Brand: " + item.brand : "",
                          item.size ? "Size: " + item.size : "",
                          "Submitted by: " + item.submittedBy
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </div>
                      {item.ingredients && (
                        <div className="admin-item-meta">Ingredients: {item.ingredients}</div>
                      )}
                    </div>
                    <div className="admin-actions">
                      {item.status === "pending" && (
                        <>
                          <button type="button" className="btn-primary" onClick={() => handleApprove(item)}>
                            Approve
                          </button>
                          <button type="button" className="btn-danger" onClick={() => handleReject(item)}>
                            Reject
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Manage Admin Access (Default Admin Only) */}
          {adminUser.isOwnerAdmin && (
            <div className="personalise-card" id="adminAccessCard">
              <div className="personalise-head">
                <div>
                  <h2>Manage admin access</h2>
                  <p>Only the default admin can grant or revoke admin access for other users.</p>
                </div>
                <span className="privacy-tag">🔒 Owner admin only</span>
              </div>

              {usersMsg.text && (
                <p id="adminUsersMsg" className={`auth-message${usersMsg.ok ? " is-success" : ""}`} role="alert">
                  {usersMsg.text}
                </p>
              )}

              <div className="admin-list" id="adminUsersList">
                {users.map((u) => (
                  <div key={u.id} className="admin-item">
                    <div className="admin-item-info">
                      <div className="admin-item-head">
                        <strong>{u.name}</strong>
                        <span className={`role-badge ${u.isOwnerAdmin ? "is-owner" : u.isAdmin ? "is-healthy" : ""}`}>
                          {u.isOwnerAdmin ? "Default Admin" : u.isAdmin ? "Admin" : "User"}
                        </span>
                      </div>
                      <div className="admin-item-meta">
                        {u.email}
                        {u.authProviders?.length ? ` · ${u.authProviders.join(", ")}` : ""}
                      </div>
                    </div>
                    <div className="admin-actions">
                      {!u.isOwnerAdmin && (
                        <>
                          <button
                            type="button"
                            className={u.isAdmin ? "btn-danger" : "btn-outline"}
                            onClick={() => handleToggleAdmin(u)}
                          >
                            {u.isAdmin ? "Revoke admin" : "Make admin"}
                          </button>
                          <button type="button" className="btn-danger" onClick={() => handleDeleteUser(u)}>
                            Delete user
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
