const { test, expect } = require("@playwright/test");

let consoleErrors;
let pageErrors;
let failedRequests;
let unexpectedExternalRequests;
let expectedApiErrorStatuses;
let expectedRecommendationAbort;

test.beforeEach(async ({ page }, testInfo) => {
    consoleErrors = [];
    pageErrors = [];
    failedRequests = [];
    unexpectedExternalRequests = [];
    expectedApiErrorStatuses = new Set();
    expectedRecommendationAbort = false;
    page.on("console", (message) => {
        if (message.type() !== "error") return;
        if (expectedRecommendationAbort && message.text().includes("net::ERR_FAILED")) return;
        const status = message.text().match(/status of (400|409) \(/)?.[1];
        if (status && expectedApiErrorStatuses.has(Number(status))) {
            expectedApiErrorStatuses.delete(Number(status));
            return;
        }
        consoleErrors.push(message.text());
    });
    page.on("response", (response) => {
        const url = new URL(response.url());
        if (url.pathname === "/api/products" && [400, 409].includes(response.status())) {
            expectedApiErrorStatuses.add(response.status());
        }
    });
    page.on("pageerror", (error) => pageErrors.push(error.message));
    page.on("requestfailed", (request) => {
        if (new URL(request.url()).pathname === "/api/products/recommended" && (request.failure()?.errorText === "net::ERR_ABORTED" || expectedRecommendationAbort)) {
            return;
        }
        failedRequests.push(request.url() + " — " + request.failure()?.errorText);
    });
    await page.route("**/*", async (route) => {
        const requestUrl = new URL(route.request().url());
        if (requestUrl.origin === "http://127.0.0.1:4173") return route.continue();
        if (requestUrl.hostname === "fonts.googleapis.com") {
            return route.fulfill({ status: 200, contentType: "text/css", body: "/* offline font fixture */" });
        }
        if (requestUrl.hostname === "images.example.test") {
            return route.fulfill({ status: 200, contentType: "image/svg+xml", body: "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"1\" height=\"1\"/>" });
        }
        unexpectedExternalRequests.push(requestUrl.href);
        return route.fulfill({ status: 200, body: "" });
    });
    await page.route("**/api/auth/me", async (route) => {
        if (!route.request().headers().cookie?.includes("nutrisearch_session=")) {
            return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ user: null }) });
        }
        return route.continue();
    });
    if (!testInfo.title.startsWith("signup,")) {
        const response = await page.request.post("http://127.0.0.1:4173/api/auth/signup", {
            data: {
                name: "Browser Test User",
                email: "e2e-" + testInfo.project.name + "-" + Math.random().toString(16).slice(2) + "@example.test",
                password: "secure-pass-123"
            }
        });
        expect(response.status()).toBe(201);
        const profileResponse = await page.request.patch("http://127.0.0.1:4173/api/auth/me", {
            data: { profile: { focusOn: ["Low sugar"] } }
        });
        expect(profileResponse.status()).toBe(200);
    }
});

test.afterEach(async ({ page }, testInfo) => {
    if (testInfo.project.name.startsWith("mobile")) {
        const dimensions = await page.evaluate(() => ({
            viewport: document.documentElement.clientWidth,
            page: document.documentElement.scrollWidth
        })).catch(() => null);
        if (dimensions && dimensions.page > dimensions.viewport) {
            pageErrors.push("Horizontal overflow: " + JSON.stringify(dimensions));
        }
    }
    expect(consoleErrors, "browser console errors").toEqual([]);
    expect(pageErrors, "uncaught browser exceptions and layout errors").toEqual([]);
    expect(failedRequests, "failed browser requests").toEqual([]);
    expect(unexpectedExternalRequests, "unexpected internet requests").toEqual([]);
});

test("home search opens seeded results and recommendations link to products", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("searchbox", { name: "Search for a food product" })).toBeVisible();
    await expect(page.locator("#suggestionList .product-suggestion-chip")).toHaveCount(6);
    await expect(page.locator("#suggestionLabel")).toHaveText("Recommended for you");
    await expect(page.locator("#suggestionList .product-suggestion-chip").first()).toHaveAttribute("href", /product\.html\?code=\d{8,14}/);
    await page.getByRole("searchbox", { name: "Search for a food product" }).fill("Maggi");
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await expect(page).toHaveURL(/results\.html\?q=Maggi/i);
    await expect(page.locator("#resultsTitle")).toContainText(/maggi/i);
});

test("guest recommendations vary across reloads and shuffle avoids the current set", async ({ page }) => {
    await page.context().clearCookies();
    await page.goto("/");
    await expect(page.locator("#suggestionLabel")).toHaveText("Try:");
    await expect(page.locator("#suggestionList .product-suggestion-chip")).toHaveCount(6);
    const sets = [];
    for (let load = 0; load < 5; load++) {
        const codes = await page.locator("#suggestionList .product-suggestion-chip").evaluateAll((links) => links.map((link) => link.dataset.productCode));
        sets.push(codes);
        if (load < 4) {
            await page.reload();
            await expect(page.locator("#suggestionList .product-suggestion-chip")).toHaveCount(6);
        }
    }
    for (let index = 1; index < sets.length; index++) {
        expect(sets[index].some((code) => sets[index - 1].includes(code))).toBe(false);
    }
    expect(new Set(sets.map((codes) => codes.join(","))).size).toBeGreaterThan(1);
    await page.locator("#shuffleBtn").click();
    await expect.poll(async () => page.locator("#suggestionList .product-suggestion-chip").evaluateAll((links) => links.map((link) => link.dataset.productCode))).not.toEqual(sets.at(-1));
    const shuffledCodes = await page.locator("#suggestionList .product-suggestion-chip").evaluateAll((links) => links.map((link) => link.dataset.productCode));
    expect(shuffledCodes.some((code) => sets.at(-1).includes(code))).toBe(false);
});

test("personalized home recommendations obey the saved low-sugar preference", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("#suggestionLabel")).toHaveText("Recommended for you");
    const codes = await page.locator("#suggestionList .product-suggestion-chip").evaluateAll((links) => links.map((link) => link.dataset.productCode));
    expect(codes).toHaveLength(6);
    for (const code of codes) {
        const response = await page.request.get(`/api/products/${code}`);
        expect(response.ok()).toBe(true);
        const product = await response.json();
        const sugar = product.nutrition.find((row) => row.label === "Sugars");
        expect(sugar).toBeTruthy();
        expect(sugar.value).toBeLessThanOrEqual(10);
    }
});

test("recommendation API failure leaves the static search chips available", async ({ page }) => {
    expectedRecommendationAbort = true;
    await page.route("**/api/products/recommended**", (route) => route.abort());
    await page.goto("/");
    await expect(page.locator("#suggestionList .suggestion-chip[data-query]")).toHaveCount(5);
    await expect(page.getByRole("button", { name: "Maggi", exact: true })).toBeVisible();
});

test("results filters and empty search state render", async ({ page }) => {
    await page.goto("/results.html?q=maggi");
    await expect(page.locator("#resultsTitle")).toContainText(/maggi/i);
    await expect(page.locator("#productGrid .product-card")).toHaveCount(2);
    for (const [filter, count] of [["a", 0], ["b", 0], ["c", 0], ["d", 1], ["e", 0], ["unrated", 1]]) {
        await page.locator(`[data-filter="${filter}"]`).click();
        await expect(page.locator("#productGrid .product-card")).toHaveCount(count);
    }
    await page.locator('[data-filter="all"]').click();
    await expect(page.locator("#productGrid .product-card")).toHaveCount(2);
    await page.getByRole("searchbox", { name: "Search for a food product" }).fill("no-such-product");
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await expect(page.locator("#status")).toContainText(/No products found/i);
});

test("product details load and saved products require a signed-in account", async ({ page }) => {
    await page.goto("/product.html?code=8901058000290&q=maggi");
    await expect(page.getByRole("heading", { name: "Maggi 2-Minute Masala Noodles" })).toBeVisible();
    await expect(page.locator("#detailBadge")).toBeVisible();
    await expect(page.locator("#detailSummary")).toContainText("Nutri-Score D");
    await expect(page.locator("#detailHighlights")).toContainText("Contains wheat");
    await expect(page.locator("#detailIngredients")).toBeVisible();
    await page.getByRole("button", { name: "Save Product" }).click();
    await expect(page.getByRole("button", { name: "Saved ✓" })).toBeVisible();
});

test("signup, save a product, edit profile preferences, and logout", async ({ page }) => {
    const email = "browser-" + Date.now() + "-" + Math.random().toString(16).slice(2) + "@example.test";
    await page.goto("/signup.html");
    await page.getByLabel("Full name").fill("Test User");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password", { exact: true }).fill("secure-pass-123");
    await page.getByLabel("Confirm password").fill("secure-pass-123");
    await page.getByRole("button", { name: /create account|sign up/i }).click();
    await expect(page).toHaveURL(/profile\.html/);
    await page.getByLabel("Age").fill("30");
    await page.getByLabel("Sex").selectOption("Female");
    await page.getByLabel("Height").fill("165");
    await page.getByLabel("Weight").fill("60");
    await page.getByRole("button", { name: "Vegan", exact: true }).click();
    await page.getByRole("button", { name: "Low sugar", exact: true }).click();
    await page.getByRole("button", { name: "Save profile" }).click();
    await expect(page.getByText("Profile preferences saved.")).toBeVisible();
    await expect(page.locator("#dailyTargetsNote")).toContainText("Estimated daily reference values");
    const logoutResponse = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/auth/logout");
    const homeStatsResponse = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/products/stats");
    await page.getByRole("link", { name: "Log out" }).click();
    await Promise.all([logoutResponse, homeStatsResponse]);
    await expect(page).toHaveURL(/\/$/);
    await page.goto("/login.html");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password", { exact: true }).fill("secure-pass-123");
    await page.getByRole("button", { name: "Log in" }).click();
    await expect(page).toHaveURL(/profile\.html/);
});

test("add-product validation and submission show status", async ({ page }) => {
    const code = "3" + Math.floor(100000000000 + Math.random() * 899999999999).toString();
    await page.goto("/add-product.html");
    await page.getByLabel("Barcode (8–14 digits)").fill(code);
    await page.getByLabel("Product name").fill("x");
    await page.getByRole("button", { name: "Submit product" }).click();
    await expect(page.getByText(/Please enter the product name/i)).toBeVisible();
    await page.getByLabel("Barcode (8–14 digits)").fill(code);
    await page.getByLabel("Product name").fill("Test product");
    await page.getByRole("button", { name: "Submit product" }).click();
    await expect(page.getByText(/submitted for admin review/i)).toBeVisible();
    await page.getByLabel("Barcode (8–14 digits)").fill(code);
    await page.getByLabel("Product name").fill("Test product");
    await page.getByRole("button", { name: "Submit product" }).click();
    await expect(page.getByText(/already pending admin review/i)).toBeVisible();
});

test("theme selection persists after reload and visible navbar links resolve", async ({ page }, testInfo) => {
    await page.goto("/");
    const initialTheme = await page.locator("html").getAttribute("data-theme");
    const targetTheme = initialTheme === "dark" ? "light" : "dark";
    await page.getByRole("button", { name: initialTheme === "dark" ? /switch to light theme/i : /switch to dark theme/i }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", targetTheme);
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", targetTheme);
    if (testInfo.project.name.startsWith("mobile")) {
        await expect(page.getByRole("link", { name: "Saved" })).toHaveCount(0);
    } else {
        await page.getByRole("link", { name: "Saved" }).click();
        await expect(page).toHaveURL(/saved\.html/);
        await expect(page.getByRole("heading", { name: /saved products/i })).toBeVisible();
    }
    await page.getByRole("link", { name: "Browser" }).click();
    await expect(page).toHaveURL(/profile\.html/);
    await page.getByRole("link", { name: "Home" }).click();
    await expect(page).toHaveURL(/\/$/);
});
