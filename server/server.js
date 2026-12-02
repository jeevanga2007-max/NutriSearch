// NutriSearch backend (Node + Express)

const path = require("path");
if (process.env.NODE_ENV !== "test") {
    const dotenv = require("dotenv");
    dotenv.config({ path: path.join(__dirname, ".env") });
    dotenv.config({ path: path.join(__dirname, "..", ".env") });
}

const express = require("express");
const productRoutes = require("./routes/products");
const authRoutes = require("./routes/auth");
const adminRoutes = require("./routes/admin");

const app = express();
app.set("trust proxy", 1);

function isAllowedOrigin(origin) {
    if (!origin) return false;
    const configured = String(process.env.CORS_ORIGIN || process.env.CLIENT_URL || "")
        .split(",")
        .map(function (item) { return item.trim().replace(/\/+$/, ""); })
        .filter(Boolean);
    if (configured.length > 0) {
        return configured.includes("*") || configured.includes(origin);
    }
    try {
        const url = new URL(origin);
        if ((url.protocol === "http:" || url.protocol === "https:") &&
            (url.hostname === "localhost" || url.hostname === "127.0.0.1")) {
            return true;
        }
        if (url.protocol === "https:" && url.hostname.endsWith(".vercel.app")) {
            return true;
        }
    } catch (_) {
        return false;
    }
    return false;
}

app.use(function (req, res, next) {
    const origin = req.headers.origin;
    if (origin && isAllowedOrigin(origin)) {
        res.setHeader("Access-Control-Allow-Origin", origin);
        res.setHeader("Vary", "Origin");
        res.setHeader("Access-Control-Allow-Credentials", "true");
        res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
        res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization");
    }
    if (req.method === "OPTIONS") {
        return res.sendStatus(204);
    }
    next();
});

app.use(express.json({ limit: "16kb" }));
app.use(function (req, res, next) {
    req.cookies = {};
    const header = req.headers.cookie || "";
    header.split(";").forEach(function (part) {
        const index = part.indexOf("=");
        if (index < 0) return;
        const key = part.slice(0, index).trim();
        try { req.cookies[key] = decodeURIComponent(part.slice(index + 1).trim()); } catch (_) { /* Ignore malformed cookies. */ }
    });
    next();
});

app.get("/", function (req, res) {
    res.json({
        app: "NutriSearch API",
        status: "ok",
        endpoints: [
            "GET /api/products/stats",
            "GET /api/products/search?q=...",
            "GET /api/products/:code",
            "POST /api/products",
            "POST /api/products/:code/assessment",
            "GET /api/auth/me",
            "POST /api/auth/signup",
            "POST /api/auth/login",
            "POST /api/auth/logout"
        ]
    });
});

// API routes
app.use("/api/products", productRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/admin", adminRoutes);

// Unknown /api addresses
app.use("/api", function (req, res) {
    res.status(404).json({ error: "Not found." });
});

// One place that turns any error into a clean JSON answer
app.use(function (error, req, res, next) {
    const status = error.status || 500;
    const message = error.message === "Server is not configured."
        ? error.message
        : status === 500 ? "Something went wrong on the server." : error.message;

    if (status === 500) console.error(error);

    res.status(status).json({ error: message });
});

const PORT = process.env.PORT || 3000;

// Only start listening when run directly (so the tests can import "app")
if (require.main === module) {
    app.listen(PORT, function () {
        console.log("NutriSearch listening on port " + PORT);
    });
}

module.exports = app;
