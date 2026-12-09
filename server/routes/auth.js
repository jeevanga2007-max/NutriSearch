const express = require("express");
const crypto = require("node:crypto");
const { getUsers, normalizeEmail, hashPassword, verifyPassword, hashResetToken, sendPasswordResetEmail, setSession, SESSION_COOKIE, sessionCookieOptions, verifyGoogleCredential, publicUser, currentUser } = require("../services/auth");
const { getCollection, toAdminProduct } = require("../services/productDb");

const router = express.Router();

router.use(function (req, res, next) {
    res.set("Cache-Control", "no-store");
    next();
});

function makeIpRateLimiter(maxAttempts, windowMs) {
    const attempts = new Map();
    return function tooMany(ip) {
        try {
            if (typeof ip !== "string" || !ip) return false;
            const now = Date.now();
            if (attempts.size > 5000) {
                for (const [key, entry] of attempts) {
                    if (entry.resetAt <= now) attempts.delete(key);
                }
                if (attempts.size > 5000) return false;
            }
            const entry = attempts.get(ip);
            if (!entry || entry.resetAt <= now) {
                attempts.set(ip, { count: 1, resetAt: now + windowMs });
                return false;
            }
            entry.count++;
            return entry.count > maxAttempts;
        } catch (_) {
            return false;
        }
    };
}

const tooManyLogins = makeIpRateLimiter(20, 15 * 60 * 1000);
const tooManyForgotPasswords = makeIpRateLimiter(10, 15 * 60 * 1000);

router.get("/config", function (req, res) {
    res.set("Cache-Control", "no-store");
    res.json({ googleClientId: process.env.GOOGLE_CLIENT_ID || null });
});

function isMongoConnectionError(error) {
    if (!error) return false;
    const mongoNames = new Set([
        "MongoServerSelectionError",
        "MongoNetworkError",
        "MongoNetworkTimeoutError",
        "MongoWaitQueueTimeoutError"
    ]);
    return mongoNames.has(error.name) || error.code === "ETIMEDOUT" || error.code === "ECONNREFUSED";
}

function authError(res, error) {
    if (error.code === 11000) return res.status(409).json({ error: "An account with that email already exists." });
    if (error.code === "EAUTH") return res.status(502).json({ error: "Email could not be sent: Gmail rejected SMTP_USER / SMTP_PASS. Use a 16-character Google App Password in .env." });
    if (error.message === "Google sign-in is not configured.") return res.status(503).json({ error: error.message });
    if (error.message === "Server is not configured." || error.message === "SESSION_SECRET must contain at least 32 characters.") {
        console.error("Authentication configuration error:", error.message);
        return res.status(500).json({ error: "Server is not configured." });
    }
    if (isMongoConnectionError(error)) {
        console.error("Database connection error in auth route:", error);
        return res.status(503).json({ error: "Database is temporarily unavailable. Please try again." });
    }
    console.error("Authentication error:", error);
    res.status(500).json({ error: "Authentication is temporarily unavailable. Check the server configuration." });
}

function validateName(name) {
    const clean = String(name || "").trim();
    if (clean.length < 2 || clean.length > 100) return { error: "Enter a name between 2 and 100 characters." };
    return { value: clean };
}

function validateEmail(rawEmail) {
    const email = normalizeEmail(rawEmail);
    if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 254) return { error: "Enter a valid email address." };
    return { value: email };
}

function validatePassword(rawPassword) {
    const password = String(rawPassword || "");
    if (password.length < 8 || password.length > 256) return { error: "Password must be between 8 and 256 characters." };
    return { value: password };
}

const PROFILE_ENUMS = {
    sex: ["Male", "Female", "Other"],
    activityLevel: ["Sedentary", "Lightly active", "Moderately active", "Very active"],
    goal: ["Lose weight", "Maintain", "Build muscle", "Eat healthier"],
    diet: ["Vegetarian", "Eggetarian", "Vegan", "Non-veg"],
    focusOn: ["Low sugar", "Low sodium", "High protein", "Low fat", "High fibre"]
};
const PROFILE_FIELDS = new Set([
    "age", "sex", "height", "weight", "activityLevel",
    "goal", "diet", "focusOn", "allergies",
    "restrictions", "foodPreferences"
]);

function optionalNumber(rawValue, label, min, max, integer) {
    if (rawValue === undefined || rawValue === null || rawValue === "" ||
        (typeof rawValue === "string" && rawValue.trim() === "")) return { value: null };
    if (typeof rawValue !== "number" && (typeof rawValue !== "string" || !/^\d+(?:\.\d+)?$/.test(rawValue.trim()))) {
        return { error: label + " must be a number from " + min + " to " + max + "." };
    }
    const value = Number(rawValue);
    if (!Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
        return { error: label + " must be " + (integer ? "a whole number" : "a number") + " from " + min + " to " + max + "." };
    }
    return { value };
}

function optionalEnum(rawValue, field) {
    if (rawValue === undefined || rawValue === null || rawValue === "") return { value: null };
    if (typeof rawValue !== "string") return { error: "Choose a valid " + field + "." };
    const value = rawValue.trim();
    if (!value) return { value: null };
    if (!PROFILE_ENUMS[field].includes(value)) {
        return { error: "Choose a valid " + field + "." };
    }
    return { value };
}

function cleanProfileList(rawValue, field, allowedValues, maxItems, maxLength) {
    if (rawValue === undefined || rawValue === null) return { value: [] };
    if (!Array.isArray(rawValue) || rawValue.length > maxItems) {
        return { error: field + " must be a list with no more than " + maxItems + " items." };
    }
    const values = [];
    const seen = new Set();
    for (const rawItem of rawValue) {
        if (typeof rawItem !== "string") return { error: "Each " + field + " item must be text." };
        const item = rawItem.trim();
        if (item.length > maxLength) return { error: "Each " + field + " item must be " + maxLength + " characters or fewer." };
        if (!item) continue;
        if (allowedValues && !allowedValues.includes(item)) return { error: "Choose valid " + field + " options." };
        const key = item.toLocaleLowerCase();
        if (!seen.has(key)) {
            values.push(item);
            seen.add(key);
        }
    }
    return { value: values };
}

function sanitizeProfile(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
        return { error: "Invalid profile data." };
    }
    if (Object.keys(raw).some(function (field) { return !PROFILE_FIELDS.has(field); })) {
        return { error: "Profile contains an unsupported field." };
    }

    const age = optionalNumber(raw.age, "Age", 1, 120, true);
    const height = optionalNumber(raw.height, "Height", 50, 260, false);
    const weight = optionalNumber(raw.weight, "Weight", 15, 350, false);
    const sex = optionalEnum(raw.sex, "sex");
    const activityLevel = optionalEnum(raw.activityLevel, "activityLevel");
    const goal = optionalEnum(raw.goal, "goal");
    const diet = optionalEnum(raw.diet, "diet");
    const focusOn = cleanProfileList(raw.focusOn, "focus areas", PROFILE_ENUMS.focusOn, 5, 30);
    const allergies = cleanProfileList(raw.allergies, "allergies", null, 20, 80);
    const restrictions = cleanProfileList(raw.restrictions, "dietary restrictions", null, 12, 50);
    const foodPreferences = cleanProfileList(raw.foodPreferences, "food preferences", null, 12, 50);

    for (const checked of [age, height, weight, sex, activityLevel, goal, diet, focusOn, allergies, restrictions, foodPreferences]) {
        if (checked.error) return checked;
    }

    const resultProfile = {
        age: age.value,
        sex: sex.value,
        height: height.value === null ? null : Math.round(height.value),
        weight: weight.value === null ? null : Math.round(weight.value * 10) / 10,
        activityLevel: activityLevel.value,
        goal: goal.value,
        diet: diet.value,
        focusOn: focusOn.value,
        allergies: allergies.value
    };
    if (restrictions.value.length > 0 || raw.restrictions !== undefined) {
        resultProfile.restrictions = restrictions.value;
    }
    if (foodPreferences.value.length > 0 || raw.foodPreferences !== undefined) {
        resultProfile.foodPreferences = foodPreferences.value;
    }

    return { value: resultProfile };
}

router.post("/signup", async function (req, res) {
    const nameCheck = validateName(req.body.name);
    if (nameCheck.error) return res.status(400).json({ error: nameCheck.error });
    const emailCheck = validateEmail(req.body.email);
    if (emailCheck.error) return res.status(400).json({ error: emailCheck.error });
    const passwordCheck = validatePassword(req.body.password);
    if (passwordCheck.error) return res.status(400).json({ error: passwordCheck.error });

    try {
        const users = await getUsers();
        const existing = await users.findOne({ email: emailCheck.value });
        if (existing) return res.status(409).json({ error: "An account with that email already exists." });
        const user = {
            name: nameCheck.value,
            email: emailCheck.value,
            passwordHash: await hashPassword(passwordCheck.value),
            createdAt: new Date(),
            authProviders: ["password"]
        };
        const result = await users.insertOne(user);
        setSession(res, result.insertedId);
        res.status(201).json({ user: await publicUser({ ...user, _id: result.insertedId }) });
    } catch (error) { authError(res, error); }
});

router.post("/login", async function (req, res) {
    if (tooManyLogins(req.ip)) {
        return res.status(429).json({ error: "Too many login attempts. Please wait a few minutes and try again." });
    }
    const email = normalizeEmail(req.body.email);
    const password = String(req.body.password || "");
    try {
        const user = await (await getUsers()).findOne({ email });
        if (!user) return res.status(401).json({ error: "Email or password is incorrect." });
        if (!user.passwordHash && Array.isArray(user.authProviders) && user.authProviders.includes("google")) {
            return res.status(401).json({ error: "This account uses Google sign-in. Click Continue with Google to log in." });
        }
        if (!await verifyPassword(password, user.passwordHash)) return res.status(401).json({ error: "Email or password is incorrect." });
        setSession(res, user._id);
        res.json({ user: await publicUser(user) });
    } catch (error) { authError(res, error); }
});

router.post("/google", async function (req, res) {
    try {
        const identity = await verifyGoogleCredential(req.body.credential);
        const users = await getUsers();
        let isNewUser = false;
        let user = await users.findOne({ googleId: identity.googleId });
        if (!user) {
            user = await users.findOne({ email: identity.email });
            if (user) {
                if (user.googleId && user.googleId !== identity.googleId) return res.status(409).json({ error: "This email is linked to another Google account." });
                await users.updateOne({ _id: user._id }, { $set: { googleId: identity.googleId }, $addToSet: { authProviders: "google" } });
                user.googleId = identity.googleId;
                user.authProviders = Array.from(new Set([...(user.authProviders || []), "google"]));
            } else {
                const newUser = { name: identity.name, email: identity.email, googleId: identity.googleId, authProviders: ["google"], createdAt: new Date() };
                const result = await users.insertOne(newUser);
                user = { ...newUser, _id: result.insertedId };
                isNewUser = true;
            }
        }
        setSession(res, user._id);
        res.status(isNewUser ? 201 : 200).json({ user: await publicUser(user), isNewUser });
    } catch (error) { authError(res, error); }
});

router.get("/me", async function (req, res) {
    res.set("Cache-Control", "no-store");
    try {
        const user = await currentUser(req);
        if (!user) return res.status(401).json({ error: "Please log in." });
        res.json({ user });
    } catch (error) { authError(res, error); }
});

router.patch("/me", async function (req, res) {
    res.set("Cache-Control", "no-store");
    try {
        const user = await currentUser(req);
        if (!user) return res.status(401).json({ error: "Please log in." });
        const body = req.body;
        if (!body || typeof body !== "object" || Array.isArray(body)) {
            return res.status(400).json({ error: "Invalid account update request." });
        }

        const updates = {};
        if (body.name !== undefined) {
            const nameCheck = validateName(body.name);
            if (nameCheck.error) return res.status(400).json({ error: nameCheck.error });
            updates.name = nameCheck.value;
        }
        if (body.email !== undefined) {
            const emailCheck = validateEmail(body.email);
            if (emailCheck.error) return res.status(400).json({ error: emailCheck.error });
            updates.email = emailCheck.value;
        }

        const addProviders = [];
        if (body.password) {
            const passwordCheck = validatePassword(body.password);
            if (passwordCheck.error) return res.status(400).json({ error: passwordCheck.error });
            updates.passwordHash = await hashPassword(passwordCheck.value);
            addProviders.push("password");
        }
        if (body.profile !== undefined) {
            const profileCheck = sanitizeProfile(body.profile);
            if (profileCheck.error) return res.status(400).json({ error: profileCheck.error });
            updates.profile = profileCheck.value;
        }

        if (Object.keys(updates).length === 0) {
            return res.status(400).json({ error: "No changes provided." });
        }

        const { ObjectId } = require("mongodb");
        const users = await getUsers();
        const updateDoc = { $set: updates };
        if (addProviders.length > 0) updateDoc.$addToSet = { authProviders: { $each: addProviders } };

        await users.updateOne({ _id: new ObjectId(user.id) }, updateDoc);
        const updated = await users.findOne({ _id: new ObjectId(user.id) }, { projection: { name: 1, email: 1, authProviders: 1, profile: 1 } });
        res.json({ user: await publicUser(updated) });
    } catch (error) { authError(res, error); }
});

router.post("/forgot-password", async function (req, res) {
    if (tooManyForgotPasswords(req.ip)) {
        return res.status(429).json({ error: "Too many reset requests. Please wait a few minutes and try again." });
    }
    const emailCheck = validateEmail(req.body.email);
    if (emailCheck.error) return res.status(400).json({ error: emailCheck.error });

    try {
        const users = await getUsers();
        const user = await users.findOne({ email: emailCheck.value });
        if (!user) {
            if (process.env.NODE_ENV === "production") {
                return res.json({ message: "If an account exists for that email, a reset link will be sent." });
            }
            return res.status(404).json({ error: "User Doesn't Exist,Create account" });
        }

        const token = crypto.randomBytes(32).toString("hex");
        const expiresAt = new Date(Date.now() + 15 * 60 * 1000);
        await users.updateOne(
            { _id: user._id },
            { $set: { resetTokenHash: hashResetToken(token), resetTokenExpiresAt: expiresAt } }
        );

        const baseUrl = String(process.env.BASE_URL || process.env.CLIENT_URL || (req.protocol + "://" + req.get("host"))).replace(/\/+$/, "");
        const resetUrl = baseUrl + "/reset-password.html?token=" + token;
        const delivery = await sendPasswordResetEmail(user.email, user.name, resetUrl);

        if (delivery.emailed) {
            if (process.env.NODE_ENV === "production") {
                return res.json({ message: "If an account exists for that email, a reset link will be sent." });
            }
            return res.json({ message: "Password reset link sent to your email." });
        }

        if (process.env.NODE_ENV === "production") {
            return res.json({ message: "If an account exists for that email, a reset link will be sent." });
        }

        const response = {
            message: delivery.smtpError
                ? "Email delivery failed (check Gmail App Password in .env), so use this reset link:"
                : "Reset link created. Click here to reset your password:"
        };
        if (process.env.NODE_ENV !== "production") {
            response.resetUrl = resetUrl;
        }
        res.json(response);
    } catch (error) { authError(res, error); }
});

router.post("/reset-password", async function (req, res) {
    const token = String(req.body.token || "").trim();
    if (!token) return res.status(400).json({ error: "Reset token is missing." });

    const passwordCheck = validatePassword(req.body.password);
    if (passwordCheck.error) return res.status(400).json({ error: passwordCheck.error });

    try {
        const users = await getUsers();
        const user = await users.findOne({
            resetTokenHash: hashResetToken(token),
            resetTokenExpiresAt: { $gt: new Date() }
        });

        if (!user) {
            return res.status(400).json({ error: "This reset link is invalid or has expired. Please request a new one." });
        }

        await users.updateOne(
            { _id: user._id },
            {
                $set: { passwordHash: await hashPassword(passwordCheck.value) },
                $addToSet: { authProviders: "password" },
                $unset: { resetTokenHash: "", resetTokenExpiresAt: "" }
            }
        );

        res.json({ message: "Password updated. You can now log in." });
    } catch (error) { authError(res, error); }
});

async function resolveSavedProducts(codes) {
    if (!Array.isArray(codes) || codes.length === 0) return [];
    const products = await getCollection();
    const docs = await products
        .find({ code: { $in: codes } })
        .toArray();
    const byCode = new Map(
        docs.map(function (doc) {
            const p = toAdminProduct(doc);
            return [p.code, {
                code: p.code,
                name: p.name,
                brand: p.brand,
                size: p.size,
                score: p.score,
                image: p.image
            }];
        })
    );
    return codes.map(function (c) { return byCode.get(c); }).filter(Boolean);
}

router.get("/saved", async function (req, res) {
    try {
        const user = await currentUser(req);
        if (!user) return res.status(401).json({ error: "Please log in to view saved products." });
        const { ObjectId } = require("mongodb");
        const doc = await (await getUsers()).findOne(
            { _id: new ObjectId(user.id) },
            { projection: { savedCodes: 1 } }
        );
        const codes = Array.isArray(doc && doc.savedCodes) ? doc.savedCodes : [];
        const savedProducts = await resolveSavedProducts(codes);
        res.set("Cache-Control", "no-store");
        res.json({ savedProducts: savedProducts });
    } catch (error) { authError(res, error); }
});

router.post("/saved", async function (req, res) {
    try {
        const user = await currentUser(req);
        if (!user) return res.status(401).json({ error: "Please log in to save products." });
        const code = String((req.body && req.body.code) || "").trim();
        if (!/^\d{8,14}$/.test(code)) {
            return res.status(400).json({ error: "That does not look like a valid barcode." });
        }

        const products = await getCollection();
        const existingProduct = await products.findOne({ code: code });
        if (!existingProduct) {
            return res.status(404).json({ error: "Product not found." });
        }

        const { ObjectId } = require("mongodb");
        const users = await getUsers();
        const userDoc = await users.findOne(
            { _id: new ObjectId(user.id) },
            { projection: { savedCodes: 1 } }
        );
        const current = Array.isArray(userDoc && userDoc.savedCodes) ? userDoc.savedCodes : [];
        const nextCodes = [code].concat(current.filter(function (c) { return c !== code; })).slice(0, 100);
        await users.updateOne(
            { _id: new ObjectId(user.id) },
            { $set: { savedCodes: nextCodes } }
        );

        const savedProducts = await resolveSavedProducts(nextCodes);
        res.set("Cache-Control", "no-store");
        res.json({ ok: true, saved: true, savedProducts: savedProducts });
    } catch (error) { authError(res, error); }
});

router.delete("/saved/:code", async function (req, res) {
    try {
        const user = await currentUser(req);
        if (!user) return res.status(401).json({ error: "Please log in to manage saved products." });
        const code = String(req.params.code || "").trim();
        if (!/^\d{8,14}$/.test(code)) {
            return res.status(400).json({ error: "That does not look like a valid barcode." });
        }

        const { ObjectId } = require("mongodb");
        const users = await getUsers();
        const userDoc = await users.findOne(
            { _id: new ObjectId(user.id) },
            { projection: { savedCodes: 1 } }
        );
        const current = Array.isArray(userDoc && userDoc.savedCodes) ? userDoc.savedCodes : [];
        const nextCodes = current.filter(function (c) { return c !== code; });
        await users.updateOne(
            { _id: new ObjectId(user.id) },
            { $set: { savedCodes: nextCodes } }
        );

        const savedProducts = await resolveSavedProducts(nextCodes);
        res.set("Cache-Control", "no-store");
        res.json({ ok: true, saved: false, savedProducts: savedProducts });
    } catch (error) { authError(res, error); }
});

router.post("/logout", function (req, res) {
    res.clearCookie(SESSION_COOKIE, { ...sessionCookieOptions(), maxAge: undefined });
    res.json({ ok: true });
});

module.exports = router;
