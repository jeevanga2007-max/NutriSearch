// Run with: npm test
// Product API tests use an in-memory MongoDB collection.

const test = require("node:test");
const assert = require("node:assert/strict");
const { setCollectionProvider } = require("../../server/services/mongo");

process.env.NODE_ENV = "test";
process.env.DB_NAME = "nutrisearch_test";
delete process.env.MONGODB_URI;
delete process.env.MONGODB_DB;
delete process.env.DATABASE_URL;
process.env.SESSION_SECRET = "test-session-secret-with-more-than-32-characters";

const products = [
    {
        code: "8901058000290",
        product_name: " Maggi 2-Minute Masala Noodles ",
        brands: "Maggi,Nestle",
        quantity: "70 g",
        categories_en: "Noodles",
        categories_tags: ["en:noodles"],
        nutriscore_grade: "d",
        image_small_url: "https://img.example/maggi.jpg",
        ingredients_text: "Wheat flour (59%), Palm oil, Salt, Spices (turmeric, cumin), Sugar",
        allergens: "Wheat",
        allergens_tags: ["en:wheat"],
        traces: "May contain soy",
        traces_tags: ["en:soy"],
        ingredients_analysis_tags: ["en:vegan"],
        "energy-kcal_100g": 427,
        "fat_100g": 16.54,
        "saturated-fat_100g": 7.4,
        "carbohydrates_100g": 60,
        "sugars_100g": 3.2,
        "proteins_100g": 9.3,
        "salt_100g": 2.8
    },
    {
        code: "8901058851458",
        product_name: "Maggi Oats Noodles",
        brands: "Maggi",
        quantity: "72 g",
        categories_en: "Noodles",
        categories_tags: ["en:noodles"],
        nutriscore_grade: "not-applicable"
    },
    { code: "111", product_name: "", brands: "No name" }
];

let textIndexUnavailable = false;
let failFind = false;

function matches(doc, query) {
    if (!query) return true;
    if (query.$text) {
        const words = query.$text.$search.toLowerCase().split(/\s+/);
        const text = (doc.product_name + " " + (doc.brands || "")).toLowerCase();
        return words.every(function (word) { return new RegExp("\\b" + word.replace(/[.*+?^${}()|[\\]\\]/g, "\\$&") + "\\b", "i").test(text); });
    }
    if (query.$or) return query.$or.some(function (clause) { return matches(doc, clause); });
    return Object.entries(query).every(function ([key, value]) {
        if (key === "code" && value && value.$ne) return doc.code !== value.$ne;
        if (value instanceof RegExp) return value.test(String(doc[key] || ""));
        return doc[key] === value;
    });
}

function projected(doc, projection) {
    if (!projection) return { ...doc };
    if (!Object.values(projection).some(Boolean)) return { ...doc };
    const result = {};
    for (const [key, include] of Object.entries(projection)) {
        if (include && key !== "_id" && key !== "score" && doc[key] !== undefined) result[key] = doc[key];
    }
    return result;
}

const collection = {
    find(query, options) {
        if (failFind) throw new Error("internal database detail");
        if (query && query.$text && textIndexUnavailable) {
            const error = new Error("text index missing");
            error.code = 27;
            throw error;
        }
        let rows = products.filter(function (item) { return matches(item, query); })
            .map(function (item) { return projected(item, options && options.projection); });
        return {
            sort() { return this; },
            limit(count) { rows = rows.slice(0, count); return this; },
            async toArray() { return rows; }
        };
    },
    async findOne(query, options) {
        const doc = products.find(function (item) { return matches(item, query); });
        return doc ? projected(doc, options && options.projection) : null;
    }
};

const suggestionDocs = [];
const suggestions = {
    async findOne(query) {
        return suggestionDocs.find(function (item) {
            return Object.entries(query).every(function ([key, value]) { return item[key] === value; });
        }) || null;
    },
    async insertOne(doc) {
        const insertedId = "suggestion-" + (suggestionDocs.length + 1);
        suggestionDocs.push({ ...doc, _id: insertedId });
        return { insertedId };
    }
};
setCollectionProvider(function (name) {
    if (name === "products") return collection;
    if (name === "product_suggestions") return suggestions;
    throw new Error("Unexpected test collection: " + name);
});

const app = require("../../server/server");
let server;
let base;

test.before(async function () {
    await new Promise(function (resolve) {
        server = app.listen(0, resolve);
    });
    base = "http://localhost:" + server.address().port;
});

test.after(function () {
    server.close();
});

test("search returns normalized catalog products and skips products without a name", async function () {
    const res = await fetch(base + "/api/products/search?q=maggi");
    const body = await res.json();

    assert.strictEqual(res.status, 200);
    assert.strictEqual(body.count, 2);
    assert.strictEqual(body.products[0].name, "Maggi 2-Minute Masala Noodles");
    assert.strictEqual(body.products[0].brand, "Maggi");
    assert.strictEqual(body.products[0].assessmentFacts.category, "Noodles");
    assert.deepStrictEqual(body.products[0].assessmentFacts.nutrition.sugars, {
        value: 3.2,
        unit: "g",
        basis: "per 100 g"
    });
    assert.strictEqual(body.products[1].score, null);
});

test("search rejects empty or too-short words", async function () {
    const res = await fetch(base + "/api/products/search?q=a");
    assert.strictEqual(res.status, 400);

    const res2 = await fetch(base + "/api/products/search");
    assert.strictEqual(res2.status, 400);

    const res3 = await fetch(base + "/api/products/search?q=" + "a".repeat(61));
    assert.strictEqual(res3.status, 400);
});

test("search supports partial-word fallback and an empty result", async function () {
    const partial = await fetch(base + "/api/products/search?q=aggi");
    const partialBody = await partial.json();
    assert.equal(partial.status, 200);
    assert.ok(partialBody.products.some((product) => product.name.includes("Maggi")));

    const empty = await fetch(base + "/api/products/search?q=zzzzzz");
    assert.equal(empty.status, 200);
    assert.deepEqual(await empty.json(), { query: "zzzzzz", count: 0, products: [] });
});

test("search falls back when the Mongo text index is unavailable", async function () {
    textIndexUnavailable = true;
    try {
        const res = await fetch(base + "/api/products/search?q=maggi");
        const body = await res.json();
        assert.equal(res.status, 200);
        assert.equal(body.count, 2);
    } finally {
        textIndexUnavailable = false;
    }
});

test("product detail returns ingredients, nutrition, and assessment fields", async function () {
    const res = await fetch(base + "/api/products/8901058000290");
    const body = await res.json();

    assert.strictEqual(res.status, 200);
    assert.strictEqual(body.name, "Maggi 2-Minute Masala Noodles");
    assert.deepStrictEqual(body.ingredients,
        ["Wheat flour (59%)", "Palm oil", "Salt", "Spices (turmeric, cumin)", "Sugar"]);
    assert.deepStrictEqual(body.nutrition[1], { label: "Fat", value: 16.5, unit: "g" });
    assert.strictEqual(body.assessmentFacts.allergens, "Wheat");
    assert.deepStrictEqual(body.assessmentFacts.traceTags, ["en:soy"]);
    for (const field of ["code", "name", "brand", "size", "countries", "score", "image", "ingredients", "nutrition", "highlights", "summary"]) {
        assert.ok(Object.hasOwn(body, field), "detail response is missing " + field);
    }
    // The UI treats an absent estimate flag as false. There is no estimator in this codebase.
    assert.equal(Boolean(body.estimated), false);

    const texts = body.highlights.map(function (highlight) { return highlight.text; });
    assert.ok(texts.includes("High saturated fat"));
    assert.ok(texts.includes("High salt"));
    assert.ok(texts.includes("Low sugar"));
});

test("product assessment requires the existing signed-in session", async function () {
    const res = await fetch(base + "/api/products/8901058000290/assessment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}"
    });
    assert.strictEqual(res.status, 401);
});

test("an unknown barcode gives 404", async function () {
    const res = await fetch(base + "/api/products/99999999");
    assert.strictEqual(res.status, 404);
});

test("a barcode with letters is rejected", async function () {
    const res = await fetch(base + "/api/products/abc123");
    assert.strictEqual(res.status, 400);
});

test("add-product validates inputs, accepts a valid product, and rejects duplicates", async function () {
    const post = (body, ip) => fetch(base + "/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Forwarded-For": ip || "198.51.100.20" },
        body: JSON.stringify(body)
    });
    const valid = { code: "1000000000001", name: "Test Oats", energy: 120 };
    const created = await post(valid);
    assert.equal(created.status, 201);
    assert.equal((await created.json()).status, "pending");

    const duplicate = await post(valid);
    assert.equal(duplicate.status, 409);

    for (const input of [
        { ...valid, code: "barcode" },
        { ...valid, code: "1000000000002", name: "x" },
        { ...valid, code: "1000000000003", name: "x".repeat(101) },
        { ...valid, code: "1000000000004", salt: -1 },
        { ...valid, code: "1000000000005", energy: 901 },
        { ...valid, code: "1000000000006", fat: "not-a-number" },
        { ...valid, code: "1000000000007", name: { $gt: "" } }
    ]) {
        const invalid = await post(input, "198.51.100." + (30 + Math.floor(Math.random() * 150)));
        assert.equal(invalid.status, 400, JSON.stringify(input));
    }
});

test("the eleventh product submission from one IP is rate limited", async function () {
    const ip = "203.0.113.77";
    const responses = [];
    for (let i = 0; i < 11; i++) {
        responses.push(await fetch(base + "/api/products", {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-Forwarded-For": ip },
            body: JSON.stringify({ code: "200000000000" + i, name: "Rate Test " + i })
        }));
    }
    assert.equal(responses.slice(0, 10).every((response) => response.status === 201), true);
    assert.equal(responses[10].status, 429);
});

test("server errors return clean JSON without the internal stack", async function () {
    const originalError = console.error;
    console.error = function () {};
    failFind = true;
    try {
        const res = await fetch(base + "/api/products/search?q=maggi");
        const body = await res.json();
        assert.equal(res.status, 500);
        assert.deepEqual(body, { error: "Something went wrong on the server." });
        assert.equal(JSON.stringify(body).includes("internal database detail"), false);
    } finally {
        failFind = false;
        console.error = originalError;
    }
});

test("unknown API addresses give a JSON 404", async function () {
    const res = await fetch(base + "/api/nothing");
    assert.strictEqual(res.status, 404);
    assert.deepStrictEqual(await res.json(), { error: "Not found." });
});

test("API root returns JSON metadata and handles Vercel CORS preflight", async function () {
    const res = await fetch(base + "/", {
        headers: { Origin: "https://nutrisearch.vercel.app" }
    });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.headers.get("access-control-allow-origin"), "https://nutrisearch.vercel.app");
    assert.strictEqual(res.headers.get("access-control-allow-credentials"), "true");
    const body = await res.json();
    assert.strictEqual(body.app, "NutriSearch API");
    assert.strictEqual(body.status, "ok");
    assert.ok(Array.isArray(body.endpoints));

    const preflight = await fetch(base + "/api/products/stats", {
        method: "OPTIONS",
        headers: { Origin: "https://nutrisearch.vercel.app" }
    });
    assert.strictEqual(preflight.status, 204);
    assert.strictEqual(preflight.headers.get("access-control-allow-origin"), "https://nutrisearch.vercel.app");
});

test("search and detail responses expose estimated flag for FSA-computed Nutri-Score", async function () {
    products.push({
        code: "8901058999999",
        product_name: "Estimated Nutri Biscuit",
        brands: "TestBrand",
        nutriscore_grade: "c",
        nutriscore_methodology: "nutriscore-fsa-v1"
    });
    try {
        const searchRes = await fetch(base + "/api/products/search?q=Estimated");
        const searchBody = await searchRes.json();
        assert.strictEqual(searchRes.status, 200);
        assert.strictEqual(searchBody.products[0].estimated, true);

        const detailRes = await fetch(base + "/api/products/8901058999999");
        const detailBody = await detailRes.json();
        assert.strictEqual(detailRes.status, 200);
        assert.strictEqual(detailBody.estimated, true);

        const officialRes = await fetch(base + "/api/products/8901058000290");
        const officialBody = await officialRes.json();
        assert.strictEqual(officialBody.estimated, false);
    } finally {
        products.pop();
    }
});
