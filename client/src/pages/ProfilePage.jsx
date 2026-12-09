import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { authRequest, getFromServer, isSafeImage } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { AnimatedNumber, NutriBadge, useReducedMotionPref } from "@/components/MotionPrimitives";

const ACTIVITY_OPTIONS = [
  { label: "Not specified", value: "" },
  { label: "Sedentary", value: "Sedentary" },
  { label: "Lightly active", value: "Lightly active" },
  { label: "Moderately active", value: "Moderately active" },
  { label: "Very active", value: "Very active" }
];

const GOAL_OPTIONS = [
  { label: "Not specified", value: "" },
  { label: "Lose weight", value: "Lose weight" },
  { label: "Maintain", value: "Maintain" },
  { label: "Build muscle", value: "Build muscle" },
  { label: "Eat healthier", value: "Eat healthier" }
];

const DIET_OPTIONS = [
  { label: "Not specified", value: "" },
  { label: "Vegetarian", value: "Vegetarian" },
  { label: "Eggetarian", value: "Eggetarian" },
  { label: "Vegan", value: "Vegan" },
  { label: "Non-veg", value: "Non-veg" }
];

const FOCUS_OPTIONS = ["Low sugar", "Low sodium", "High protein", "Low fat", "High fibre"];
const RESTRICTION_OPTIONS = ["Gluten-free", "Dairy-free"];
const DEFAULT_ALLERGIES = ["Peanuts", "Gluten", "Dairy", "Soy", "Tree nuts", "Eggs"];

function computeTargets(p) {
  const age = Number(p.age);
  const weight = Number(p.weight);
  const height = Number(p.height);
  if (!(age > 0) || !(weight > 0) || !(height > 0)) {
    return { calories: 2000, protein: 50, sugar: 30, sodium: 2.3, estimated: false };
  }
  const base = p.sex === "Male"
    ? 10 * weight + 6.25 * height - 5 * age + 5
    : 10 * weight + 6.25 * height - 5 * age - 161;
  const mult =
    p.activityLevel === "Very active" ? 1.725
    : p.activityLevel === "Moderately active" ? 1.55
    : p.activityLevel === "Lightly active" ? 1.375
    : 1.2;
  let calories = Math.round(base * mult);
  if (p.goal === "Lose weight") calories = Math.max(1200, calories - 400);
  if (p.goal === "Build muscle") calories += 250;
  const protein = Math.round(weight * (p.goal === "Build muscle" ? 1.6 : 1.0));
  const sugar = Math.round((calories * 0.05) / 4);
  const sodium = (p.focusOn || []).includes("Low sodium") ? 1.5 : 2.3;
  return { calories, protein, sugar, sodium, estimated: true };
}

function TargetRing({ id, icon, value, max, label, decimals = 0, reduced }) {
  const r = 30;
  const circ = 2 * Math.PI * r;
  const pct = Math.min(1, Math.max(0.12, value / max));
  return (
    <div className="stat-card ring-stat-card">
      <div className="ring-wrap">
        <svg width="72" height="72" viewBox="0 0 72 72" aria-hidden="true">
          <circle cx="36" cy="36" r={r} fill="none" stroke="var(--border-color)" strokeWidth="4.5" />
          <motion.circle
            cx="36"
            cy="36"
            r={r}
            fill="none"
            stroke="var(--primary)"
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeDasharray={circ}
            initial={reduced ? { strokeDashoffset: circ * (1 - pct) } : { strokeDashoffset: circ }}
            animate={{ strokeDashoffset: circ * (1 - pct) }}
            transition={{ duration: reduced ? 0 : 0.75, ease: [0.16, 1, 0.3, 1] }}
          />
        </svg>
        <strong id={id}>
          <AnimatedNumber value={value} decimals={decimals} />
        </strong>
      </div>
      <span>{icon} {label}</span>
    </div>
  );
}

export default function ProfilePage() {
  const { setUser, logout, savedProducts, savedLoading, savedError, removeSavedProduct } = useAuth();
  const navigate = useNavigate();
  const reduced = useReducedMotionPref();
  const [removingCode, setRemovingCode] = useState("");

  const [account, setAccount] = useState(null);
  const [loadingAccount, setLoadingAccount] = useState(true);
  const [loadStatus, setLoadStatus] = useState("Loading saved preferences...");
  const [loadError, setLoadError] = useState(false);

  const [form, setForm] = useState({
    age: "",
    sex: "",
    height: "",
    weight: "",
    activityLevel: "",
    goal: "",
    diet: "",
    focusOn: [],
    allergies: [],
    restrictions: [],
    foodPreferences: []
  });
  const [customAvoid, setCustomAvoid] = useState("");
  const [customPref, setCustomPref] = useState("");
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileSavedTick, setProfileSavedTick] = useState(false);
  const [profileMsg, setProfileMsg] = useState({ text: "", ok: false });

  const [accName, setAccName] = useState("");
  const [accEmail, setAccEmail] = useState("");
  const [accPass, setAccPass] = useState("");
  const [accPass2, setAccPass2] = useState("");
  const [showPass1, setShowPass1] = useState(false);
  const [showPass2, setShowPass2] = useState(false);
  const [accSaving, setAccSaving] = useState(false);
  const [accMsg, setAccMsg] = useState({ text: "", ok: false });

  useEffect(() => {
    document.title = "Profile — NutriSearch";
    let cancelled = false;

    getFromServer("/api/auth/me")
      .then((data) => {
        if (cancelled) return;
        const u = data.user;
        setAccount(u);
        setUser(u);
        setAccName(u.name || "");
        setAccEmail(u.email || "");
        const p = u.profile || {};
        setForm({
          age: p.age ?? "",
          sex: p.sex ?? "",
          height: p.height ?? "",
          weight: p.weight ?? "",
          activityLevel: p.activityLevel ?? "",
          goal: p.goal ?? "",
          diet: p.diet ?? "",
          focusOn: Array.isArray(p.focusOn) ? p.focusOn : [],
          allergies: Array.isArray(p.allergies) ? p.allergies : [],
          restrictions: Array.isArray(p.restrictions) ? p.restrictions : [],
          foodPreferences: Array.isArray(p.foodPreferences) ? p.foodPreferences : []
        });
        setLoadError(false);
        setLoadingAccount(false);
        setLoadStatus(u.profile ? "Saved preferences loaded." : "No preferences saved yet. All fields are optional.");
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.status === 401) {
          navigate("/login.html");
          return;
        }
        setLoadingAccount(false);
        setLoadError(true);
        setLoadStatus(err.message || "Could not load your profile.");
      });

    return () => {
      cancelled = true;
    };
  }, [navigate, setUser]);

  const targets = useMemo(() => computeTargets(form), [form]);

  const allAllergyChips = useMemo(() => {
    const merged = [...DEFAULT_ALLERGIES];
    form.allergies.forEach((a) => {
      if (!merged.some((m) => m.toLowerCase() === a.toLowerCase())) merged.push(a);
    });
    return merged;
  }, [form.allergies]);

  function toggleMulti(field, val) {
    setForm((prev) => {
      const exists = prev[field].some((v) => v.toLowerCase() === val.toLowerCase());
      return {
        ...prev,
        [field]: exists ? prev[field].filter((v) => v.toLowerCase() !== val.toLowerCase()) : [...prev[field], val]
      };
    });
  }

  function addCustomAvoid() {
    const val = customAvoid.trim();
    if (!val) return;
    setForm((prev) => {
      if (prev.allergies.some((a) => a.toLowerCase() === val.toLowerCase())) return prev;
      return { ...prev, allergies: [...prev.allergies, val] };
    });
    setCustomAvoid("");
  }

  function addCustomPref() {
    const val = customPref.trim();
    if (!val) return;
    setForm((prev) => {
      if (prev.foodPreferences.some((p) => p.toLowerCase() === val.toLowerCase())) return prev;
      return { ...prev, foodPreferences: [...prev.foodPreferences, val] };
    });
    setCustomPref("");
  }

  async function handleSaveProfile(e) {
    e.preventDefault();
    setProfileMsg({ text: "", ok: false });
    setProfileSaving(true);
    try {
      const data = await authRequest("/api/auth/me", { profile: form }, "PATCH");
      setUser(data.user);
      setProfileMsg({ text: "Profile preferences saved.", ok: true });
      setProfileSavedTick(true);
      setTimeout(() => setProfileSavedTick(false), 1800);
    } catch (err) {
      setProfileMsg({ text: err.message, ok: false });
    } finally {
      setProfileSaving(false);
    }
  }

  async function handleSaveAccount() {
    setAccMsg({ text: "", ok: false });
    if (accPass !== accPass2) {
      setAccMsg({ text: "New passwords do not match.", ok: false });
      return;
    }
    const payload = { name: accName, email: accEmail };
    if (accPass) payload.password = accPass;
    setAccSaving(true);
    try {
      const data = await authRequest("/api/auth/me", payload, "PATCH");
      setAccount(data.user);
      setUser(data.user);
      setAccPass("");
      setAccPass2("");
      setAccMsg({ text: "Account details updated.", ok: true });
    } catch (err) {
      setAccMsg({ text: err.message, ok: false });
    } finally {
      setAccSaving(false);
    }
  }

  async function handleLogout() {
    await logout();
    navigate("/login.html");
  }

  return (
    <main>
      <section className="profile-page" id="profile">
        <div className="page-container">
          <div className="profile-header">
            <div className="profile-avatar" aria-hidden="true">
              {account?.name ? account.name.charAt(0).toUpperCase() : "?"}
            </div>
            <div className="profile-id">
              <h1>{loadingAccount ? "Loading account..." : account ? account.name : "Account unavailable"}</h1>
              <p>{account?.email || ""}</p>
            </div>
          </div>

          <div className="stat-row" aria-label="Daily nutrition targets">
            <TargetRing id="targetCalories" icon="🔥" value={targets.calories} max={3200} label="Calories (kcal)" reduced={reduced} />
            <TargetRing id="targetProtein" icon="💪" value={targets.protein} max={160} label="Protein (g)" reduced={reduced} />
            <TargetRing id="targetSugar" icon="🍬" value={targets.sugar} max={80} label="Sugar (g)" reduced={reduced} />
            <TargetRing id="targetSodium" icon="🧂" value={targets.sodium} max={3.5} decimals={1} label="Sodium (g)" reduced={reduced} />
          </div>
          <p className="targets-note" id="dailyTargetsNote" role="note">
            {targets.estimated
              ? "Estimated daily reference values based on your profile."
              : "General adult reference values. Add profile details for an estimate."}
          </p>

          <form className="personalise-card" id="personalisationForm" aria-busy={loadingAccount} onSubmit={handleSaveProfile}>
            <div className="personalise-head">
              <div>
                <h2>Personalise your results</h2>
                <p>
                  Choose optional food preferences. Product information may be incomplete, and matches are general food information—not medical advice.
                </p>
                <p style={{ marginTop: 6, fontSize: 12, opacity: 0.85 }}>
                  Privacy: Your name, email, saved products, and optional profile preferences are stored only in your NutriSearch account to estimate targets and food matches, and are never shared with third-party advertisers. You can clear any preference field anytime.
                </p>
              </div>
              <span className="privacy-tag">🔒 Private · optional</span>
            </div>

            <p id="profileLoadStatus" className={`status-message${loadError ? " error" : ""}`} role="status">
              {loadStatus}
            </p>

            <fieldset id="profileControls" disabled={!account}>
              <legend className="sr-only">Optional profile and food preferences</legend>
              <div className="measure-row">
                <div className="form-field">
                  <label htmlFor="age">Age</label>
                  <div className="input-box">
                    <input type="number" id="age" min="1" max="120" step="1" value={form.age} onChange={(e) => setForm({ ...form, age: e.target.value })} />
                    <span className="unit">years</span>
                  </div>
                </div>
                <div className="form-field">
                  <label htmlFor="sex">Sex</label>
                  <div className="input-box">
                    <select id="sex" value={form.sex} onChange={(e) => setForm({ ...form, sex: e.target.value })}>
                      <option value="">Optional</option>
                      <option>Male</option>
                      <option>Female</option>
                      <option>Other</option>
                    </select>
                  </div>
                </div>
                <div className="form-field">
                  <label htmlFor="height">Height</label>
                  <div className="input-box">
                    <input type="number" id="height" min="50" max="260" step="1" value={form.height} onChange={(e) => setForm({ ...form, height: e.target.value })} />
                    <span className="unit">cm</span>
                  </div>
                </div>
                <div className="form-field">
                  <label htmlFor="weight">Weight</label>
                  <div className="input-box">
                    <input type="number" id="weight" min="15" max="350" step="0.1" value={form.weight} onChange={(e) => setForm({ ...form, weight: e.target.value })} />
                    <span className="unit">kg</span>
                  </div>
                </div>
              </div>

              <div className="option-row">
                <div className="option-group" role="group" aria-labelledby="activityLabel" data-select="single" data-profile-field="activityLevel">
                  <span className="group-label" id="activityLabel">Activity level</span>
                  <div className="option-list">
                    {ACTIVITY_OPTIONS.map((opt) => {
                      const active = form.activityLevel === opt.value;
                      return (
                        <motion.button
                          key={opt.label}
                          type="button"
                          className={`option-chip${active ? " active" : ""}`}
                          aria-pressed={active}
                          whileTap={reduced ? undefined : { scale: 0.94 }}
                          onClick={() => setForm({ ...form, activityLevel: opt.value })}
                        >
                          {opt.label}
                        </motion.button>
                      );
                    })}
                  </div>
                </div>

                <div className="option-group" role="group" aria-labelledby="goalLabel" data-select="single" data-profile-field="goal">
                  <span className="group-label" id="goalLabel">Your goal</span>
                  <div className="option-list">
                    {GOAL_OPTIONS.map((opt) => {
                      const active = form.goal === opt.value;
                      return (
                        <motion.button
                          key={opt.label}
                          type="button"
                          className={`option-chip${active ? " active" : ""}`}
                          aria-pressed={active}
                          whileTap={reduced ? undefined : { scale: 0.94 }}
                          onClick={() => setForm({ ...form, goal: opt.value })}
                        >
                          {opt.label}
                        </motion.button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="option-row">
                <div className="option-group" role="group" aria-labelledby="dietLabel" data-select="single" data-profile-field="diet">
                  <span className="group-label" id="dietLabel">Diet</span>
                  <div className="option-list">
                    {DIET_OPTIONS.map((opt) => {
                      const active = form.diet === opt.value;
                      return (
                        <motion.button
                          key={opt.label}
                          type="button"
                          className={`option-chip${active ? " active" : ""}`}
                          aria-pressed={active}
                          whileTap={reduced ? undefined : { scale: 0.94 }}
                          onClick={() => setForm({ ...form, diet: opt.value })}
                        >
                          {opt.label}
                        </motion.button>
                      );
                    })}
                  </div>
                </div>

                <div className="option-group" role="group" aria-labelledby="focusLabel" data-select="multi" data-profile-field="focusOn">
                  <span className="group-label" id="focusLabel">Focus on</span>
                  <div className="option-list">
                    {FOCUS_OPTIONS.map((opt) => {
                      const active = form.focusOn.includes(opt);
                      return (
                        <motion.button
                          key={opt}
                          type="button"
                          className={`option-chip${active ? " active" : ""}`}
                          aria-pressed={active}
                          whileTap={reduced ? undefined : { scale: 0.94 }}
                          onClick={() => toggleMulti("focusOn", opt)}
                        >
                          {opt}
                        </motion.button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="option-group" role="group" aria-labelledby="allergiesLabel" data-select="multi" data-profile-field="allergies">
                <span className="group-label" id="allergiesLabel">Allergies / ingredients to avoid</span>
                <div className="option-list">
                  {allAllergyChips.map((opt) => {
                    const active = form.allergies.some((a) => a.toLowerCase() === opt.toLowerCase());
                    return (
                      <motion.button
                        key={opt}
                        type="button"
                        className={`option-chip${active ? " active" : ""}`}
                        aria-pressed={active}
                        whileTap={reduced ? undefined : { scale: 0.94 }}
                        onClick={() => toggleMulti("allergies", opt)}
                      >
                        {opt}
                      </motion.button>
                    );
                  })}
                </div>
                <div className="add-avoid-row">
                  <label className="sr-only" htmlFor="customAvoidInput">Add another ingredient to avoid</label>
                  <input
                    type="text"
                    id="customAvoidInput"
                    maxLength={80}
                    placeholder="Add another ingredient to avoid"
                    value={customAvoid}
                    onChange={(e) => setCustomAvoid(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addCustomAvoid();
                      }
                    }}
                  />
                  <button type="button" className="btn-outline" id="addAvoidBtn" onClick={addCustomAvoid}>Add</button>
                </div>
              </div>

              <div className="option-row" style={{ marginTop: 14 }}>
                <div className="option-group" role="group" aria-labelledby="restrictionsLabel">
                  <span className="group-label" id="restrictionsLabel">Dietary restrictions</span>
                  <div className="option-list">
                    {RESTRICTION_OPTIONS.map((opt) => {
                      const active = form.restrictions.some((r) => r.toLowerCase() === opt.toLowerCase());
                      return (
                        <motion.button
                          key={opt}
                          type="button"
                          className={`option-chip${active ? " active" : ""}`}
                          aria-pressed={active}
                          whileTap={reduced ? undefined : { scale: 0.94 }}
                          onClick={() => toggleMulti("restrictions", opt)}
                        >
                          {opt}
                        </motion.button>
                      );
                    })}
                  </div>
                </div>

                <div className="option-group" role="group" aria-labelledby="foodPrefsLabel">
                  <span className="group-label" id="foodPrefsLabel">Food preferences (e.g. oats, milk, snacks)</span>
                  <div className="option-list">
                    {form.foodPreferences.map((pref) => (
                      <button
                        key={pref}
                        type="button"
                        className="option-chip active"
                        onClick={() => toggleMulti("foodPreferences", pref)}
                        title="Click to remove"
                      >
                        {pref} ✕
                      </button>
                    ))}
                  </div>
                  <div className="add-avoid-row">
                    <label className="sr-only" htmlFor="customPrefInput">Add a food preference</label>
                    <input
                      type="text"
                      id="customPrefInput"
                      maxLength={50}
                      placeholder="Add a food preference (e.g. Oats)"
                      value={customPref}
                      onChange={(e) => setCustomPref(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addCustomPref();
                        }
                      }}
                    />
                    <button type="button" className="btn-outline" onClick={addCustomPref}>Add</button>
                  </div>
                </div>
              </div>
            </fieldset>

            {profileMsg.text && (
              <p id="profileMessage" className={`auth-message${profileMsg.ok ? " is-success" : ""}`} role="alert">
                {profileMsg.text}
              </p>
            )}

            <div className="form-footer">
              <button type="submit" className="btn-primary" id="saveProfileBtn" disabled={!account || profileSaving}>
                {profileSaving ? "Saving..." : profileSavedTick ? "✓ Saved" : "Save profile"}
              </button>
              <small>Age, sex, height and weight are saved for this form only and are not used in product matching.</small>
            </div>
          </form>

          <div className="account-row">
            <div className="account-card">
              <h2>Account details</h2>
              <div className="two-col">
                <div className="form-field">
                  <label htmlFor="accName">Full name</label>
                  <div className="input-box">
                    <span aria-hidden="true">👤</span>
                    <input type="text" id="accName" placeholder="Your full name" value={accName} onChange={(e) => setAccName(e.target.value)} />
                  </div>
                </div>
                <div className="form-field">
                  <label htmlFor="accEmail">Email</label>
                  <div className="input-box">
                    <span aria-hidden="true">✉</span>
                    <input type="email" id="accEmail" placeholder="you@example.com" value={accEmail} onChange={(e) => setAccEmail(e.target.value)} />
                  </div>
                </div>
              </div>

              <div className="two-col">
                <div className="form-field">
                  <label htmlFor="accPass">New password</label>
                  <div className="input-box">
                    <span aria-hidden="true">🔒</span>
                    <input type={showPass1 ? "text" : "password"} id="accPass" placeholder="Leave blank to keep current" autoComplete="new-password" value={accPass} onChange={(e) => setAccPass(e.target.value)} />
                    <button type="button" className="eye-btn" data-toggle-password aria-label={showPass1 ? "Hide password" : "Show password"} aria-pressed={showPass1} onClick={() => setShowPass1((v) => !v)}>👁</button>
                  </div>
                </div>
                <div className="form-field">
                  <label htmlFor="accPass2">Confirm new password</label>
                  <div className="input-box">
                    <span aria-hidden="true">🔒</span>
                    <input type={showPass2 ? "text" : "password"} id="accPass2" placeholder="Re-enter new password" autoComplete="new-password" value={accPass2} onChange={(e) => setAccPass2(e.target.value)} />
                    <button type="button" className="eye-btn" data-toggle-password aria-label={showPass2 ? "Hide password" : "Show password"} aria-pressed={showPass2} onClick={() => setShowPass2((v) => !v)}>👁</button>
                  </div>
                </div>
              </div>

              {accMsg.text && (
                <p id="accountMessage" className={`auth-message${accMsg.ok ? " is-success" : ""}`} role="alert">
                  {accMsg.text}
                </p>
              )}
              <button type="button" className="btn-primary" id="saveAccountBtn" disabled={!account || accSaving} onClick={handleSaveAccount}>
                {accSaving ? "Saving..." : "Save changes"}
              </button>
            </div>

            <div className="account-side">
              <div className="saved-card" id="profileSavedCard">
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 8 }}>
                  <h2 style={{ margin: 0 }}>Saved Products ({savedProducts.length})</h2>
                  <Link to="/saved.html" className="link-green" style={{ fontSize: 9.5, fontWeight: 600 }}>
                    View all →
                  </Link>
                </div>

                {savedLoading && savedProducts.length === 0 ? (
                  <p>Loading saved products...</p>
                ) : savedError ? (
                  <p className="auth-message" role="alert">{savedError}</p>
                ) : savedProducts.length === 0 ? (
                  <div>
                    <p>No saved products yet. Explore NutriSearch and save products you want to revisit.</p>
                    <Link to="/results.html" className="btn-outline" style={{ marginTop: 8, display: "inline-flex" }}>
                      Explore Products
                    </Link>
                  </div>
                ) : (
                  <div className="profile-saved-list">
                    {savedProducts.map((item) => (
                      <div key={item.code} className="saved-item">
                        <Link
                          to={`/product.html?code=${encodeURIComponent(item.code)}`}
                          state={{ previewProduct: item }}
                          className="saved-item-link"
                        >
                          <div className="saved-thumb">
                            {isSafeImage(item.image) ? (
                              <img src={item.image} alt="" loading="lazy" />
                            ) : (
                              <span aria-hidden="true">📦</span>
                            )}
                          </div>
                          <div className="saved-text">
                            <strong>{item.name}</strong>
                            <span>{[item.brand, item.size].filter(Boolean).join(" · ") || `Barcode: ${item.code}`}</span>
                          </div>
                          {item.score && <NutriBadge score={item.score} />}
                        </Link>
                        <button
                          type="button"
                          className="btn-danger"
                          style={{ padding: "4px 8px", fontSize: 8.5 }}
                          disabled={removingCode === item.code}
                          onClick={async () => {
                            setRemovingCode(item.code);
                            try {
                              await removeSavedProduct(item.code);
                            } finally {
                              setRemovingCode("");
                            }
                          }}
                        >
                          {removingCode === item.code ? "..." : "Remove"}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <button type="button" className="btn-danger full" id="logoutBtn" onClick={handleLogout}>
                Log out
              </button>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
