require("dotenv").config();
const { Client } = require("pg");
const { MongoClient } = require("mongodb");
const { ensureSchema } = require("../services/neonDb");

async function migrate() {
    const connStr = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
    if (!connStr) {
        throw new Error("DATABASE_URL_UNPOOLED / DATABASE_URL is not set.");
    }

    const pg = new Client({ connectionString: connStr });
    await pg.connect();
    await ensureSchema(pg);
    console.log("Neon Postgres schema verified.");

    if (!process.env.MONGODB_URI) {
        console.log("No MONGODB_URI set; skipping MongoDB data import.");
        await pg.end();
        return;
    }

    const mongo = new MongoClient(process.env.MONGODB_URI);
    await mongo.connect();
    const db = mongo.db(process.env.MONGODB_DB || "nutriscan");

    // 1. Products
    const prodCol = db.collection("products");
    const prodCount = await prodCol.countDocuments({});
    console.log(`Migrating ${prodCount} products from MongoDB to Neon Postgres...`);
    let migratedProducts = 0;
    const cursor = prodCol.find({});
    let batch = [];
    while (await cursor.hasNext()) {
        const doc = await cursor.next();
        if (!doc || !doc.code) continue;
        const { _id, ...rest } = doc;
        batch.push(rest);
        if (batch.length >= 250) {
            await insertProductBatch(pg, batch);
            migratedProducts += batch.length;
            batch = [];
            if (migratedProducts % 2500 === 0) {
                console.log(`  migrated ${migratedProducts}/${prodCount} products...`);
            }
        }
    }
    if (batch.length > 0) {
        await insertProductBatch(pg, batch);
        migratedProducts += batch.length;
    }
    console.log(`Products migrated: ${migratedProducts}`);

    // 2. Users
    const users = await db.collection("users").find({}).toArray();
    for (const u of users) {
        const id = String(u._id);
        const doc = { ...u, _id: id };
        await pg.query(
            `INSERT INTO users (id, name, email, google_id, is_admin, doc)
             VALUES ($1, $2, $3, $4, $5, $6::jsonb)
             ON CONFLICT (id) DO NOTHING`,
            [id, String(u.name || ""), String(u.email || "").toLowerCase(), u.googleId || null, Boolean(u.isAdmin), JSON.stringify(doc)]
        );
    }
    console.log(`Users migrated: ${users.length}`);

    // 3. Suggestions
    const suggestions = await db.collection("product_suggestions").find({}).toArray();
    for (const s of suggestions) {
        const id = String(s._id);
        const doc = { ...s, _id: id };
        await pg.query(
            `INSERT INTO product_suggestions (id, code, status, submitted_at, doc)
             VALUES ($1, $2, $3, $4, $5::jsonb)
             ON CONFLICT (id) DO NOTHING`,
            [id, String(s.code || ""), String(s.status || "pending"), s.submittedAt ? new Date(s.submittedAt) : new Date(), JSON.stringify(doc)]
        );
    }
    console.log(`Suggestions migrated: ${suggestions.length}`);

    await mongo.close();
    await pg.end();
    console.log("Migration complete.");
}

async function insertProductBatch(pg, batch) {
    const codes = [];
    const names = [];
    const brands = [];
    const quantities = [];
    const grades = [];
    const docs = [];
    for (const p of batch) {
        codes.push(String(p.code));
        names.push(String(p.product_name || ""));
        brands.push(String(p.brands || ""));
        quantities.push(String(p.quantity || ""));
        grades.push(p.nutriscore_grade || null);
        docs.push(JSON.stringify(p));
    }
    await pg.query(
        `INSERT INTO products (code, product_name, brands, quantity, nutriscore_grade, doc)
         SELECT * FROM UNNEST($1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::jsonb[])
         ON CONFLICT (code) DO NOTHING`,
        [codes, names, brands, quantities, grades, docs]
    );
}

migrate().catch(function (err) {
    console.error("Migration failed:", err);
    process.exit(1);
});
