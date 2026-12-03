const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { setCollectionProvider } = require("../../server/services/mongo");
const { makeTestDatabase } = require("../support/fakeDatabase");

process.env.NODE_ENV = "test";
process.env.DB_NAME = "nutrisearch_test";
process.env.SESSION_SECRET = "test-session-secret-for-recommendation-api-tests";
delete process.env.MONGODB_URI;
delete process.env.MONGODB_DB;
delete process.env.DATABASE_URL;

const database = makeTestDatabase();
setCollectionProvider((name) => database.getCollection(name));
const app = require("../../server/server");
const server = app.listen(0, "127.0.0.1");
let baseUrl;

test.before(async function () {
    await new Promise((resolve) => server.once("listening", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(async function () {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

async function makeSessionCookie(profile) {
    const result = await database.getCollection("users").insertOne({
        name: "Recommendation Test User",
        email: `recommend-${crypto.randomUUID()}@example.test`,
        profile
    });
    const payload = Buffer.from(JSON.stringify({ sub: String(result.insertedId), exp: Date.now() + 60 * 60 * 1000 })).toString("base64url");
    const signature = crypto.createHmac("sha256", process.env.SESSION_SECRET).update(payload).digest("base64url");
    return `nutrisearch_session=${payload}.${signature}`;
}

async function request(path, cookie) {
    const headers = cookie ? { Cookie: cookie } : {};
    return fetch(baseUrl + path, { headers });
}

test("guest receives varied popular products with the documented safe response shape", async function () {
    const response = await request("/api/products/recommended?limit=6");
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control"), /no-store/);
    assert.match(response.headers.get("vary"), /Cookie/i);
    const body = await response.json();
    assert.equal(body.mode, "popular");
    assert.equal(body.reason, "");
    assert.equal(body.products.length, 6);
    assert.equal(new Set(body.products.map((item) => item.brand.toLowerCase())).size, body.products.length);
    for (const item of body.products) {
        assert.deepEqual(Object.keys(item).sort(), ["brand", "code", "estimated", "image", "name", "score", "size", "why"].sort());
        assert.deepEqual(item.why, []);
        assert.equal(typeof item.estimated, "boolean");
    }
    assert.equal(Object.hasOwn(body, "profile"), false);
});

test("a valid saved Low sugar profile gets personalized products without profile data in the response", async function () {
    const cookie = await makeSessionCookie({ focusOn: ["Low sugar"], foodPreferences: ["private-oat-note"] });
    const response = await request("/api/products/recommended?limit=6", cookie);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.mode, "personalised");
    assert.equal(body.products.length, 6);
    assert.match(body.reason, /low sugar/i);
    assert.doesNotMatch(JSON.stringify(body), /private-oat-note|Recommendation Test User|recommend-.*@example\.test/);
    const codeSet = new Set(body.products.map((item) => item.code));
    assert.equal(codeSet.size, 6);
    for (const code of codeSet) {
        const product = database.collections.products.items.find((item) => item.code === code);
        assert.ok(product);
        assert.ok(product.sugars_100g <= 10);
    }
});

test("an invalid cookie is treated as a guest instead of receiving 401", async function () {
    const response = await request("/api/products/recommended?limit=6", "nutrisearch_session=not-a-valid-token");
    assert.equal(response.status, 200);
    assert.equal((await response.json()).mode, "popular");
});

test("limit is capped, and malformed limit or barcode exclusions are rejected", async function () {
    const capped = await request("/api/products/recommended?limit=99");
    assert.equal(capped.status, 200);
    assert.equal((await capped.json()).products.length, 12);

    const badLimit = await request("/api/products/recommended?limit=six");
    assert.equal(badLimit.status, 400);
    const badExclude = await request("/api/products/recommended?exclude=not-a-barcode");
    assert.equal(badExclude.status, 400);
});

test("exclude barcodes are honored and profile allergen conflicts are hard-filtered", async function () {
    const excludedCode = "8902000000000";
    const excluded = await request(`/api/products/recommended?limit=12&exclude=${excludedCode}`);
    assert.equal(excluded.status, 200);
    assert.ok(!(await excluded.json()).products.some((item) => item.code === excludedCode));

    const conflictCode = "8902999999999";
    database.collections.products.items.push({
        code: conflictCode,
        product_name: "Peanut flour snack",
        brands: "Amul",
        quantity: "40 g",
        image_small_url: "https://images.example.test/peanut-snack.jpg",
        ingredients_text: "Rice flour, roasted peanuts, salt",
        allergens: "Peanuts",
        allergens_tags: ["en:peanuts"],
        traces: "",
        traces_tags: [],
        ingredients_analysis_tags: ["en:vegan"],
        "energy-kcal_100g": 190,
        sugars_100g: 3,
        salt_100g: 0.2,
        proteins_100g: 8,
        fat_100g: 4,
        fiber_100g: 4
    });
    const cookie = await makeSessionCookie({ allergies: ["Peanuts"] });
    const filtered = await request("/api/products/recommended?limit=12", cookie);
    assert.equal(filtered.status, 200);
    const body = await filtered.json();
    assert.ok(!body.products.some((item) => item.code === conflictCode));
    assert.doesNotMatch(JSON.stringify(body), /Peanuts|peanuts/);
});
