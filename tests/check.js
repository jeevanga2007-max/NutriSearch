const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const parse5 = require("parse5");

const root = path.resolve(__dirname, "..");
const frontendDir = path.join(root, "client");
const distDir = path.join(frontendDir, "dist");
const ignoredDirs = new Set([".git", "node_modules", "data", "_removed", "test-results", "playwright-report"]);
const errors = [];
const warnings = [];
const htmlDocs = new Map();
const htmlIds = new Set();

function walk(dir) {
    const result = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (ignoredDirs.has(entry.name) || entry.name.startsWith(".env")) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) result.push(...walk(full));
        else if (entry.isFile()) result.push(full);
    }
    return result;
}

function visit(node, callback) {
    callback(node);
    for (const child of node.childNodes || []) visit(child, callback);
    if (node.content) visit(node.content, callback);
}

const files = walk(root);
const jsFiles = files.filter((file) => /\.(?:c?js|mjs)$/.test(file));
const htmlFiles = files.filter((file) => file.endsWith(".html"));
const cssFiles = files.filter((file) => file.endsWith(".css"));

for (const file of jsFiles) {
    try {
        execFileSync(process.execPath, ["--check", file], { stdio: "pipe" });
    } catch (error) {
        errors.push("JavaScript syntax check failed: " + path.relative(root, file) + "\n" + String(error.stderr || error.stdout || error.message).trim());
    }
}

function attrs(node) {
    return Object.fromEntries((node.attrs || []).map((item) => [item.name, item.value]));
}

for (const file of htmlFiles) {
    const source = fs.readFileSync(file, "utf8");
    const doc = parse5.parse(source);
    const ids = new Set();
    const duplicates = new Set();
    visit(doc, (node) => {
        if (!node.tagName) return;
        const a = attrs(node);
        if (a.id) {
            if (ids.has(a.id)) duplicates.add(a.id);
            ids.add(a.id);
            htmlIds.add(a.id);
        }
    });
    if (duplicates.size) errors.push("Duplicate HTML id(s) in " + path.relative(root, file) + ": " + [...duplicates].join(", "));
    htmlDocs.set(file, { doc, ids });
}

const routeAliases = new Map([
    ["/", "/index.html"], ["/results", "/results.html"], ["/product", "/product.html"],
    ["/profile", "/profile.html"], ["/saved", "/saved.html"], ["/login", "/login.html"],
    ["/signup", "/signup.html"], ["/forgot-password", "/forgot-password.html"],
    ["/reset-password", "/reset-password.html"], ["/add-product", "/add-product.html"],
    ["/admin", "/admin.html"], ["/inventory", "/inventory.html"]
]);

function resolveLocalTarget(raw, sourceFile) {
    if (!raw || /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(raw)) return null;
    let url;
    try { url = new URL(raw, "http://nutrisearch.test" + (sourceFile ? "/" + path.relative(distDir, sourceFile).split(path.sep).join("/") : "/")); }
    catch (_) { return null; }
    let pathname = decodeURIComponent(url.pathname || "/");
    if (sourceFile === path.join(frontendDir, "index.html")) {
        return { path: path.resolve(frontendDir, "." + pathname), fragment: url.hash.slice(1) };
    }
    if (routeAliases.has(pathname)) pathname = routeAliases.get(pathname);
    if (!path.extname(pathname) && pathname !== "/") pathname += ".html";
    const target = path.resolve(distDir, "." + pathname);
    if (!target.startsWith(distDir + path.sep) && target !== distDir) return { path: target, ids: new Set() };
    return { path: target, fragment: url.hash.slice(1) };
}

for (const [file, record] of htmlDocs) {
    visit(record.doc, (node) => {
        const a = attrs(node);
        const targets = [];
        if (node.tagName === "script" && a.src) targets.push(["script", a.src]);
        if (node.tagName === "link" && a.href) targets.push(["link", a.href]);
        if (node.tagName === "img" && a.src) targets.push(["img", a.src]);
        if (node.tagName === "a" && a.href && !a.href.startsWith("#")) targets.push(["a", a.href]);
        for (const [kind, raw] of targets) {
            const target = resolveLocalTarget(raw, file);
            if (!target) continue;
            if (!fs.existsSync(target.path)) {
                errors.push("Missing local " + kind + " target in " + path.relative(root, file) + ": " + raw);
            } else if (target.fragment) {
                const targetDoc = htmlDocs.get(target.path);
                if (targetDoc && !targetDoc.ids.has(target.fragment)) {
                    warnings.push("Page-specific or generated fragment not statically verified: " + raw);
                }
            }
        }
    });
}

const projectIds = new Set(htmlIds);
const projectSource = [];
for (const file of files.filter((item) => /\.(?:[cm]?js|jsx|html)$/.test(item))) {
    const source = fs.readFileSync(file, "utf8");
    projectSource.push(source);
    for (const match of source.matchAll(/\bid\s*=\s*["']([\w:-]+)["']/g)) projectIds.add(match[1]);
}
const allSource = projectSource.join("\n");
for (const match of allSource.matchAll(/getElementById\(\s*["']([^"']+)["']\s*\)|querySelector(?:All)?\(\s*["']#([\w-]+)/g)) {
    const id = match[1] || match[2];
    if (!projectIds.has(id)) errors.push("JavaScript references missing id: #" + id);
}

const cssClasses = new Set();
for (const file of cssFiles) {
    const css = fs.readFileSync(file, "utf8");
    for (const match of css.matchAll(/\.([_a-zA-Z][\w-]*)/g)) cssClasses.add(match[1]);
    for (const match of css.matchAll(/url\((?:"|')?([^"')]+)(?:"|')?\)/g)) {
        const raw = match[1].trim();
        if (!raw || /^(?:data:|https?:|\/\/)/i.test(raw)) continue;
        const target = path.resolve(path.dirname(file), raw.split(/[?#]/)[0]);
        if (!fs.existsSync(target)) errors.push("Missing CSS asset in " + path.relative(root, file) + ": " + raw);
    }
}
const usedClasses = new Set();
const classAllowList = new Set([
    "fsi-scanner-frame", "fsi-barcode", "footer-inner", "skeleton-line", "skeleton-thumb",
    "pfa-block", "thumb-fallback", "product-size"
]);
for (const file of htmlFiles) {
    for (const match of fs.readFileSync(file, "utf8").matchAll(/\bclass\s*=\s*["']([^"']*)["']/g)) {
        for (const name of match[1].split(/\s+/).filter(Boolean)) usedClasses.add(name);
    }
}
for (const file of files.filter((item) => /\.(?:jsx?|html)$/.test(item))) {
    const source = fs.readFileSync(file, "utf8");
    for (const match of source.matchAll(/\bclassName\s*=\s*["'`]([^"'`$]*)/g)) {
        for (const name of match[1].split(/\s+/).filter(Boolean)) usedClasses.add(name);
    }
}
for (const name of usedClasses) {
    if (classAllowList.has(name) || cssClasses.has(name) || [...cssClasses].some((candidate) => name.endsWith("-") && candidate.startsWith(name))) continue;
    errors.push("Class used in HTML/JS has no CSS selector: ." + name);
}

const secretPatterns = [
    /mongodb(?:\+srv)?:\/\/[^\s"'<>@/:]+:[^\s"'<>@/]+@/i,
    /\bAIza[0-9A-Za-z_-]{30,}\b/,
    /\bgh[pousr]_[A-Za-z0-9]{20,}\b/,
    /\bsk-[A-Za-z0-9]{20,}\b/
];
for (const file of files) {
    if (path.basename(file).startsWith(".env")) continue;
    const stat = fs.statSync(file);
    if (stat.size > 5_000_000) continue;
    const source = fs.readFileSync(file, "utf8");
    for (const pattern of secretPatterns) {
        if (pattern.test(source)) {
            errors.push("Possible credential found outside environment files: " + path.relative(root, file));
            break;
        }
    }
}

if (warnings.length) console.log("Static review notes (not failures): " + warnings.length + " page-specific reference(s) need runtime context.");
if (errors.length) {
    console.error(errors.join("\n"));
    process.exitCode = 1;
} else {
    console.log("Static checks passed: " + jsFiles.length + " JavaScript files, " + htmlFiles.length + " HTML pages, and " + cssFiles.length + " stylesheets checked.");
}
