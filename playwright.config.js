const { defineConfig } = require("@playwright/test");

module.exports = defineConfig({
    testDir: "./tests/e2e",
    testMatch: "**/*.spec.js",
    fullyParallel: false,
    workers: 1,
    retries: 0,
    reporter: "list",
    use: {
        baseURL: "http://127.0.0.1:4173",
        trace: "retain-on-failure",
        reducedMotion: "reduce"
    },
    projects: [
        { name: "desktop-light", use: { viewport: { width: 1440, height: 900 }, colorScheme: "light", extraHTTPHeaders: { "X-Forwarded-For": "198.51.100.41" } } },
        { name: "desktop-dark", use: { viewport: { width: 1440, height: 900 }, colorScheme: "dark", extraHTTPHeaders: { "X-Forwarded-For": "198.51.100.42" } } },
        { name: "mobile-light", use: { viewport: { width: 390, height: 844 }, colorScheme: "light", extraHTTPHeaders: { "X-Forwarded-For": "198.51.100.43" } } },
        { name: "mobile-dark", use: { viewport: { width: 390, height: 844 }, colorScheme: "dark", extraHTTPHeaders: { "X-Forwarded-For": "198.51.100.44" } } }
    ],
    webServer: {
        command: "npm run build && node tests/e2e/server.js",
        url: "http://127.0.0.1:4173/",
        reuseExistingServer: false,
        timeout: 120000,
        env: { NODE_ENV: "test", DB_NAME: "nutrisearch_test", PORT: "4173" }
    }
});
