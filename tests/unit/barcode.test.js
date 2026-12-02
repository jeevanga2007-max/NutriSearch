const test = require("node:test");
const assert = require("node:assert/strict");

async function loadBarcodeHelpers() {
  return import("../../client/src/lib/barcode.js");
}

test("normalizeBarcode accepts 8 to 14 digit product codes and trims separators", async function () {
  const { normalizeBarcode, isValidBarcode } = await loadBarcodeHelpers();

  assert.equal(normalizeBarcode("8901058000290"), "8901058000290");
  assert.equal(normalizeBarcode("  12345678  "), "12345678");
  assert.equal(normalizeBarcode("8901 0580-00290"), "8901058000290");
  assert.equal(normalizeBarcode("12345678901234"), "12345678901234");
  assert.equal(isValidBarcode("3017624010701"), true);
});

test("normalizeBarcode rejects invalid lengths, letters, and empty values", async function () {
  const { normalizeBarcode, isValidBarcode } = await loadBarcodeHelpers();

  for (const bad of ["", "   ", null, undefined, "1234567", "123456789012345", "8901058abc123", "maggi 2024"]) {
    assert.equal(normalizeBarcode(bad), "", `expected empty for ${String(bad)}`);
    assert.equal(isValidBarcode(bad), false, `expected false for ${String(bad)}`);
  }
});

test("extractBarcodeFromQuery returns barcode for digit queries and null for text queries", async function () {
  const { extractBarcodeFromQuery } = await loadBarcodeHelpers();

  assert.equal(extractBarcodeFromQuery("8901058000290"), "8901058000290");
  assert.equal(extractBarcodeFromQuery(" 3017624010701 "), "3017624010701");
  assert.equal(extractBarcodeFromQuery("Maggi"), null);
  assert.equal(extractBarcodeFromQuery("1234"), null);
});
