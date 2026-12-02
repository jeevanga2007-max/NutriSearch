/**
 * Barcode normalization and validation helpers for 8–14 digit product codes
 * (EAN-8, UPC-A, EAN-13, ITF-14 / GTIN-14).
 */

export const BARCODE_PATTERN = /^\d{8,14}$/;

/**
 * Normalize a raw barcode string by trimming and removing spaces or hyphens.
 * Returns the 8–14 digit string if valid, or "" otherwise.
 */
export function normalizeBarcode(value) {
  if (value === null || value === undefined) return "";
  const cleaned = String(value).trim().replace(/[\s-]+/g, "");
  return BARCODE_PATTERN.test(cleaned) ? cleaned : "";
}

/**
 * Return true when value normalizes to a valid 8–14 digit product barcode.
 */
export function isValidBarcode(value) {
  return normalizeBarcode(value) !== "";
}

/**
 * Extract a direct barcode from a search input when the user enters
 * an 8–14 digit product code; returns null for normal text queries.
 */
export function extractBarcodeFromQuery(query) {
  const normalized = normalizeBarcode(query);
  return normalized || null;
}
