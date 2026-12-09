import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { apiUrl, authRequest, FETCH_CREDENTIALS, getFromServer } from "@/lib/api";

const AuthContext = createContext({
  user: null,
  loading: true,
  authError: "",
  savedProducts: [],
  savedLoading: false,
  savedError: "",
  refreshUser: async () => null,
  setUser: () => {},
  logout: async () => {},
  refreshSaved: async () => [],
  saveProduct: async () => [],
  removeSavedProduct: async () => []
});

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState("");
  const [savedProducts, setSavedProducts] = useState([]);
  const [savedLoading, setSavedLoading] = useState(false);
  const [savedError, setSavedError] = useState("");

  const refreshSaved = useCallback(async () => {
    setSavedLoading(true);
    setSavedError("");
    try {
      const data = await getFromServer("/api/auth/saved");
      const list = Array.isArray(data.savedProducts) ? data.savedProducts : [];
      setSavedProducts(list);
      return list;
    } catch (err) {
      if (err.status === 401) {
        setSavedProducts([]);
        setSavedError("");
        return [];
      }
      setSavedError(err.message || "Unable to load saved products.");
      return [];
    } finally {
      setSavedLoading(false);
    }
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const data = await getFromServer("/api/auth/me");
      const nextUser = data.user || null;
      setAuthError("");
      setUser(nextUser);
      if (nextUser) {
        refreshSaved();
      } else {
        setSavedProducts([]);
      }
      return nextUser;
    } catch (err) {
      if (err && err.status === 401) {
        setAuthError("");
        setUser(null);
        setSavedProducts([]);
        return null;
      }
      setAuthError((err && err.message) || "Could not verify your session. Please try again.");
      return null;
    } finally {
      setLoading(false);
    }
  }, [refreshSaved]);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const logout = useCallback(async () => {
    await fetch(apiUrl("/api/auth/logout"), { method: "POST", credentials: FETCH_CREDENTIALS })
      .then((res) => res.text())
      .catch(() => {});
    setAuthError("");
    setUser(null);
    setSavedProducts([]);
    setSavedError("");
  }, []);

  const saveProduct = useCallback(async (code) => {
    const data = await authRequest("/api/auth/saved", { code }, "POST");
    const list = Array.isArray(data.savedProducts) ? data.savedProducts : [];
    setSavedProducts(list);
    return list;
  }, []);

  const removeSavedProduct = useCallback(async (code) => {
    const data = await authRequest(`/api/auth/saved/${encodeURIComponent(code)}`, {}, "DELETE");
    const list = Array.isArray(data.savedProducts) ? data.savedProducts : [];
    setSavedProducts(list);
    return list;
  }, []);

  const value = useMemo(
    () => ({
      user,
      loading,
      authError,
      savedProducts,
      savedLoading,
      savedError,
      refreshUser,
      setUser,
      logout,
      refreshSaved,
      saveProduct,
      removeSavedProduct
    }),
    [user, loading, authError, savedProducts, savedLoading, savedError, refreshUser, logout, refreshSaved, saveProduct, removeSavedProduct]
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
