const { Pool } = require("pg");
const { ObjectId } = require("mongodb");

let pool = null;
let schemaReadyPromise = null;

function useNeonPostgres() {
    return Boolean(
        process.env.DATABASE_URL &&
        process.env.MONGODB_URI !== "mongodb://127.0.0.1:27017"
    );
}

function getPool() {
    if (!process.env.DATABASE_URL) {
        throw new Error("DATABASE_URL is not configured.");
    }
    if (!pool) {
        pool = new Pool({
            connectionString: process.env.DATABASE_URL,
            max: 10,
            idleTimeoutMillis: 30000
        });
    }
    return pool;
}

async function ensureSchema(clientOrPool) {
    const db = clientOrPool || getPool();
    await db.query(`
        CREATE TABLE IF NOT EXISTS products (
            code TEXT PRIMARY KEY,
            product_name TEXT NOT NULL,
            brands TEXT DEFAULT '',
            quantity TEXT DEFAULT '',
            nutriscore_grade TEXT,
            added_at TIMESTAMPTZ DEFAULT NOW(),
            updated_at TIMESTAMPTZ DEFAULT NOW(),
            doc JSONB NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_products_name_search
            ON products USING GIN (
                to_tsvector('english', COALESCE(product_name, '') || ' ' || COALESCE(brands, ''))
            );
        CREATE INDEX IF NOT EXISTS idx_products_grade
            ON products (LOWER(COALESCE(nutriscore_grade, '')));
        CREATE INDEX IF NOT EXISTS idx_products_added_at
            ON products (added_at DESC);

        CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            email TEXT UNIQUE NOT NULL,
            google_id TEXT UNIQUE,
            is_admin BOOLEAN NOT NULL DEFAULT FALSE,
            doc JSONB NOT NULL,
            created_at TIMESTAMPTZ DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_users_email ON users (email);

        CREATE TABLE IF NOT EXISTS product_suggestions (
            id TEXT PRIMARY KEY,
            code TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'pending',
            submitted_at TIMESTAMPTZ DEFAULT NOW(),
            doc JSONB NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_suggestions_submitted
            ON product_suggestions (submitted_at DESC);
    `);
}

function ensureNeonReady() {
    if (!schemaReadyPromise) {
        schemaReadyPromise = ensureSchema(getPool()).catch(function (err) {
            schemaReadyPromise = null;
            throw err;
        });
    }
    return schemaReadyPromise;
}

async function pingNeon() {
    await ensureNeonReady();
    const res = await getPool().query("SELECT 1 AS ok, current_database() AS db");
    return res.rows[0];
}

function buildWhereClause(table, query, params) {
    const clauses = [];
    for (const [k, v] of Object.entries(query || {})) {
        if (k === "$text" && v && v.$search) {
            params.push(String(v.$search));
            clauses.push(
                `to_tsvector('english', COALESCE(product_name, '') || ' ' || COALESCE(brands, '')) @@ plainto_tsquery('english', $${params.length})`
            );
        } else if (k === "$or" && Array.isArray(v)) {
            const orParts = [];
            for (const sub of v) {
                const subWhere = buildWhereClause(table, sub, params);
                if (subWhere !== "TRUE") orParts.push(`(${subWhere})`);
            }
            if (orParts.length) clauses.push(`(${orParts.join(" OR ")})`);
        } else if (k === "_id") {
            const col = table === "products" ? "code" : "id";
            params.push(String(v));
            clauses.push(`${col} = $${params.length}`);
        } else if (k === "code" && table === "products") {
            if (v instanceof RegExp) {
                params.push(v.source);
                clauses.push(`code ~* $${params.length}`);
            } else if (v && typeof v === "object" && Array.isArray(v.$in)) {
                if (v.$in.length === 0) {
                    clauses.push("FALSE");
                } else {
                    params.push(v.$in.map(function (x) { return String(x); }));
                    clauses.push(`code = ANY($${params.length})`);
                }
            } else {
                params.push(String(v));
                clauses.push(`code = $${params.length}`);
            }
        } else if (k === "email" && table === "users") {
            params.push(String(v));
            clauses.push(`email = $${params.length}`);
        } else if (k === "googleId" && table === "users") {
            params.push(String(v));
            clauses.push(`google_id = $${params.length}`);
        } else if (k === "resetTokenExpiresAt" && v && v.$gt) {
            params.push(new Date(v.$gt).toISOString());
            clauses.push(`(doc->>'resetTokenExpiresAt')::timestamptz > $${params.length}::timestamptz`);
        } else if (v && typeof v === "object" && v.$ne !== undefined) {
            params.push(String(v.$ne));
            clauses.push(`COALESCE(doc->>'${k.replace(/'/g, "")}', '') <> $${params.length}`);
        } else if (v && typeof v === "object" && Array.isArray(v.$in)) {
            if (v.$in.length === 0) {
                clauses.push("FALSE");
            } else {
                const vals = v.$in.map(function (x) { return String(x); });
                params.push(vals);
                clauses.push(`(doc->>'${k.replace(/'/g, "")}' = ANY($${params.length}))`);
            }
        } else if (v instanceof RegExp) {
            params.push(v.source);
            clauses.push(`COALESCE(doc->>'${k.replace(/'/g, "")}', '') ~* $${params.length}`);
        } else if (v !== undefined) {
            params.push(String(v));
            clauses.push(`doc->>'${k.replace(/'/g, "")}' = $${params.length}`);
        }
    }
    return clauses.length ? clauses.join(" AND ") : "TRUE";
}

function hydrateDoc(row) {
    if (!row || !row.doc) return null;
    const doc = { ...row.doc };
    if (row.id && !doc._id) {
        doc._id = ObjectId.isValid(row.id) ? new ObjectId(row.id) : row.id;
    }
    return doc;
}

function applyUpdate(doc, update) {
    const next = { ...doc };
    if (update.$set) {
        Object.assign(next, update.$set);
    }
    if (update.$unset) {
        for (const key of Object.keys(update.$unset)) {
            delete next[key];
        }
    }
    if (update.$addToSet) {
        for (const [key, val] of Object.entries(update.$addToSet)) {
            const arr = Array.isArray(next[key]) ? next[key].slice() : [];
            if (!arr.includes(val)) arr.push(val);
            next[key] = arr;
        }
    }
    return next;
}

function makeNeonCollection(table) {
    function makeCursor(query) {
        let sortObj = null;
        let skipNum = 0;
        let limitNum = 0;

        const cursor = {
            sort(s) { sortObj = s; return cursor; },
            skip(n) { skipNum = Math.max(0, Number(n) || 0); return cursor; },
            limit(n) { limitNum = Math.max(0, Number(n) || 0); return cursor; },
            async toArray() {
                await ensureNeonReady();
                const params = [];
                const where = buildWhereClause(table, query, params);

                let orderSql = "";
                if (sortObj && typeof sortObj === "object") {
                    const parts = [];
                    for (const [k, dir] of Object.entries(sortObj)) {
                        if (k === "score" && dir && dir.$meta === "textScore" && query.$text && query.$text.$search) {
                            params.push(String(query.$text.$search));
                            parts.push(
                                `ts_rank(to_tsvector('english', COALESCE(product_name, '') || ' ' || COALESCE(brands, '')), plainto_tsquery('english', $${params.length})) DESC`
                            );
                        } else if (k === "addedAt" && table === "products") {
                            parts.push(`added_at ${dir < 0 ? "DESC" : "ASC"} NULLS LAST`);
                        } else if (k === "submittedAt" && table === "product_suggestions") {
                            parts.push(`submitted_at ${dir < 0 ? "DESC" : "ASC"} NULLS LAST`);
                        } else if (k === "_id") {
                            const col = table === "products" ? "code" : "id";
                            parts.push(`${col} ${dir < 0 ? "DESC" : "ASC"}`);
                        } else {
                            parts.push(`doc->>'${k.replace(/'/g, "")}' ${dir < 0 ? "DESC" : "ASC"}`);
                        }
                    }
                    if (parts.length) orderSql = " ORDER BY " + parts.join(", ");
                }

                let limitSql = "";
                if (limitNum > 0) {
                    params.push(limitNum);
                    limitSql = ` LIMIT $${params.length}`;
                }
                let offsetSql = "";
                if (skipNum > 0) {
                    params.push(skipNum);
                    offsetSql = ` OFFSET $${params.length}`;
                }

                const idCol = table === "products" ? "code AS id" : "id";
                const sql = `SELECT ${idCol}, doc FROM ${table} WHERE ${where}${orderSql}${limitSql}${offsetSql}`;
                const res = await getPool().query(sql, params);
                return res.rows.map(hydrateDoc);
            }
        };
        return cursor;
    }

    return {
        async createIndex() {},
        find(query) {
            return makeCursor(query || {});
        },
        async findOne(query) {
            const rows = await makeCursor(query || {}).limit(1).toArray();
            return rows[0] || null;
        },
        async countDocuments(query) {
            await ensureNeonReady();
            const params = [];
            const where = buildWhereClause(table, query || {}, params);
            const res = await getPool().query(`SELECT COUNT(*)::int AS cnt FROM ${table} WHERE ${where}`, params);
            return res.rows[0].cnt;
        },
        async insertOne(doc) {
            await ensureNeonReady();
            const clean = { ...doc };
            if (table === "products") {
                const code = String(clean.code || "");
                await getPool().query(
                    `INSERT INTO products (code, product_name, brands, quantity, nutriscore_grade, added_at, updated_at, doc)
                     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
                    [
                        code,
                        String(clean.product_name || ""),
                        String(clean.brands || ""),
                        String(clean.quantity || ""),
                        clean.nutriscore_grade || null,
                        clean.addedAt ? new Date(clean.addedAt) : new Date(),
                        clean.updatedAt ? new Date(clean.updatedAt) : new Date(),
                        JSON.stringify(clean)
                    ]
                );
                return { insertedId: code };
            }

            const id = clean._id ? String(clean._id) : new ObjectId().toHexString();
            clean._id = id;

            if (table === "users") {
                try {
                    await getPool().query(
                        `INSERT INTO users (id, name, email, google_id, is_admin, doc)
                         VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
                        [
                            id,
                            String(clean.name || ""),
                            String(clean.email || "").toLowerCase(),
                            clean.googleId || null,
                            Boolean(clean.isAdmin),
                            JSON.stringify(clean)
                        ]
                    );
                } catch (err) {
                    if (err && err.code === "23505") {
                        const dup = new Error("Duplicate key");
                        dup.code = 11000;
                        throw dup;
                    }
                    throw err;
                }
                return { insertedId: new ObjectId(id) };
            }

            await getPool().query(
                `INSERT INTO product_suggestions (id, code, status, submitted_at, doc)
                 VALUES ($1, $2, $3, $4, $5::jsonb)`,
                [
                    id,
                    String(clean.code || ""),
                    String(clean.status || "pending"),
                    clean.submittedAt ? new Date(clean.submittedAt) : new Date(),
                    JSON.stringify(clean)
                ]
            );
            return { insertedId: new ObjectId(id) };
        },
        async updateOne(query, update) {
            const existing = await this.findOne(query);
            if (!existing) return { matchedCount: 0, modifiedCount: 0 };
            const updated = applyUpdate(existing, update);
            if (table === "products") {
                await getPool().query(
                    `UPDATE products
                     SET product_name = $2, brands = $3, quantity = $4, nutriscore_grade = $5, updated_at = $6, doc = $7::jsonb
                     WHERE code = $1`,
                    [
                        String(existing.code),
                        String(updated.product_name || ""),
                        String(updated.brands || ""),
                        String(updated.quantity || ""),
                        updated.nutriscore_grade || null,
                        updated.updatedAt ? new Date(updated.updatedAt) : new Date(),
                        JSON.stringify(updated)
                    ]
                );
            } else if (table === "users") {
                const id = String(existing._id);
                await getPool().query(
                    `UPDATE users
                     SET name = $2, email = $3, google_id = $4, is_admin = $5, doc = $6::jsonb
                     WHERE id = $1`,
                    [
                        id,
                        String(updated.name || ""),
                        String(updated.email || "").toLowerCase(),
                        updated.googleId || null,
                        Boolean(updated.isAdmin),
                        JSON.stringify({ ...updated, _id: id })
                    ]
                );
            } else {
                const id = String(existing._id);
                await getPool().query(
                    `UPDATE product_suggestions
                     SET status = $2, doc = $3::jsonb
                     WHERE id = $1`,
                    [
                        id,
                        String(updated.status || "pending"),
                        JSON.stringify({ ...updated, _id: id })
                    ]
                );
            }
            return { matchedCount: 1, modifiedCount: 1 };
        },
        async deleteOne(query) {
            await ensureNeonReady();
            const existing = await this.findOne(query);
            if (!existing) return { deletedCount: 0 };
            if (table === "products") {
                const res = await getPool().query("DELETE FROM products WHERE code = $1", [String(existing.code)]);
                return { deletedCount: res.rowCount };
            }
            const res = await getPool().query(`DELETE FROM ${table} WHERE id = $1`, [String(existing._id)]);
            return { deletedCount: res.rowCount };
        }
    };
}

module.exports = {
    useNeonPostgres,
    getPool,
    ensureSchema,
    ensureNeonReady,
    pingNeon,
    getNeonProductsCollection: () => makeNeonCollection("products"),
    getNeonUsersCollection: () => makeNeonCollection("users"),
    getNeonSuggestionsCollection: () => makeNeonCollection("product_suggestions")
};
