// Shared API & formatting helpers

export const THEME_STORAGE_KEY = "nutrisearch_theme";
export const API_BASE = String(import.meta.env.VITE_API_BASE || "").replace(/\/+$/, "");
export const FETCH_CREDENTIALS = API_BASE ? "include" : "same-origin";

export function apiUrl(path) {
  if (typeof path === "string" && path.startsWith("/")) {
    return API_BASE + path;
  }
  return path;
}

export function getPreferredTheme() {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === "light" || saved === "dark") return saved;
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  } catch {
    return "light";
  }
}

async function parseApiResponse(response, fallbackError) {
  const contentType = String(response.headers.get("content-type") || "").toLowerCase();
  if (!contentType.includes("application/json")) {
    if (response.ok) {
      const error = new Error(
        API_BASE
          ? "API server returned an unexpected non-JSON response. Check VITE_API_BASE and server deployment."
          : "API server is not reachable. Start the backend server or configure VITE_API_BASE."
      );
      error.status = response.status;
      throw error;
    }
    const error = new Error(fallbackError);
    error.status = response.status;
    throw error;
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || fallbackError);
    error.status = response.status;
    error.code = data.code;
    throw error;
  }
  return data;
}

export async function getFromServer(url, { timeoutMs = 12000 } = {}) {
  let response;
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timerId = controller && timeoutMs > 0 ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    response = await fetch(apiUrl(url), {
      credentials: FETCH_CREDENTIALS,
      signal: controller ? controller.signal : undefined
    });
  } catch (err) {
    if (err && err.name === "AbortError") {
      throw new Error("The request timed out. Please check your connection and try again.");
    }
    throw new Error(
      API_BASE
        ? "Could not reach the API server. Please try again."
        : "Could not reach the server. Start it with 'npm start' and open http://localhost:3000"
    );
  } finally {
    if (timerId) clearTimeout(timerId);
  }
  return parseApiResponse(response, "Something went wrong. Please try again.");
}

export async function postToServer(url, body) {
  let response;
  try {
    response = await fetch(apiUrl(url), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: FETCH_CREDENTIALS,
      body: JSON.stringify(body || {})
    });
  } catch {
    throw new Error("Could not reach the server. Please try again.");
  }
  return parseApiResponse(response, "Something went wrong. Please try again.");
}

export async function authRequest(url, body, method = "POST") {
  let response;
  try {
    response = await fetch(apiUrl(url), {
      method,
      headers: { "Content-Type": "application/json" },
      credentials: FETCH_CREDENTIALS,
      body: JSON.stringify(body)
    });
  } catch {
    throw new Error(
      API_BASE
        ? "Could not reach the API server. Please try again."
        : "Could not reach the server. Start it with 'npm start' and open http://localhost:3000"
    );
  }
  return parseApiResponse(response, "Authentication failed. Please try again.");
}

export function isSafeImage(url) {
  return typeof url === "string" && url.startsWith("https://");
}

const preloadedImageUrls = new Set();

/**
 * Derive the likely full-size (400px) Open Food Facts image URL from a 200px thumbnail
 * so we can speculatively preload it in parallel with the product detail API call.
 */
export function toDetailImageCandidate(url) {
  if (!isSafeImage(url)) return "";
  return url.replace(/\.200\.jpg(\?.*)?$/i, ".400.jpg$1");
}

/**
 * Preload an image URL once per session so the browser caches it before ProductPage mounts.
 */
export function preloadImage(url) {
  if (!isSafeImage(url) || typeof Image === "undefined") return;
  if (preloadedImageUrls.has(url)) return;
  preloadedImageUrls.add(url);
  const img = new Image();
  img.decoding = "async";
  img.src = url;
}

// Frontend-only visual maximums per 100g for nutrition progress bars & traffic-light coloring
export const NUTRITION_VISUAL_RULES = {
  Energy:          { max: 900, high: 450, low: 120 },
  Fat:             { max: 100, high: 17.5, low: 3.0 },
  "Saturated fat": { max: 100, high: 5.0, low: 1.5 },
  Carbohydrates:   { max: 100, high: 60, low: 15 },
  Sugars:          { max: 100, high: 22.5, low: 5.0 },
  Fibre:           { max: 40,  high: null, low: null, goodMin: 6 },
  Protein:         { max: 60,  high: null, low: null, goodMin: 10 },
  Salt:            { max: 10,  high: 1.5, low: 0.3 }
};

export function getNutritionLevel(label, value) {
  const rule = NUTRITION_VISUAL_RULES[label];
  if (!rule || typeof value !== "number") return { pct: Math.min(100, Math.max(4, Number(value) || 0)), tone: "neutral" };
  const pct = Math.min(100, Math.max(4, Math.round((value / rule.max) * 100)));
  if (rule.goodMin !== undefined) {
    return { pct, tone: value >= rule.goodMin ? "good" : "neutral" };
  }
  if (rule.high !== null && value > rule.high) return { pct, tone: "warn" };
  if (rule.low !== null && value <= rule.low) return { pct, tone: "good" };
  return { pct, tone: "moderate" };
}
