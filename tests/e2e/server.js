process.env.NODE_ENV = "test";
process.env.SESSION_SECRET = "test-only-session-secret-never-used-outside-this-process";
process.env.DB_NAME = process.env.DB_NAME || "nutrisearch_test";
if (process.env.DB_NAME === "nutriscan") {
    throw new Error("Refusing to start browser tests against the production database name.");
}
delete process.env.MONGODB_URI;
delete process.env.MONGODB_DB;
delete process.env.DATABASE_URL;
delete process.env.NEON_DATABASE_URL;

const path = require("node:path");
const express = require("express");
const { setCollectionProvider } = require("../../server/services/mongo");
const { makeTestDatabase } = require("../support/fakeDatabase");
const database = makeTestDatabase();
setCollectionProvider((name) => database.getCollection(name));
const apiApp = require("../../server/server");
const app = express();
app.use(express.static(path.resolve(__dirname, "../../client/dist")));
app.use(apiApp);
const port = Number(process.env.PORT || 4173);
const server = app.listen(port, "127.0.0.1", () => {
    console.log("NutriSearch isolated test server listening on " + port);
});

function shutdown() {
    server.close(() => process.exit(0));
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
