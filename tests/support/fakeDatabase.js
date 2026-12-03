const { ObjectId } = require("mongodb");

function matches(item, query) {
    return Object.entries(query || {}).every(([key, value]) => {
        if (key === "$or") return Array.isArray(value) && value.some((clause) => matches(item, clause));
        if (key === "$and") return Array.isArray(value) && value.every((clause) => matches(item, clause));
        if (key === "$nor") return Array.isArray(value) && !value.some((clause) => matches(item, clause));
        if (key === "$text") {
            const words = String(value && value.$search || "").toLowerCase().split(/\s+/).filter(Boolean);
            const corpus = (String(item.product_name || "") + " " + String(item.brands || "")).toLowerCase();
            return words.every((word) => corpus.includes(word));
        }
        if (value instanceof RegExp) return value.test(String(item[key] || ""));
        if (value && typeof value === "object" && !Array.isArray(value)) {
            const values = Array.isArray(item[key]) ? item[key] : [item[key]];
            if (value.$ne !== undefined && values.some((candidate) => String(candidate) === String(value.$ne))) return false;
            if (Array.isArray(value.$in) && !value.$in.some((candidate) => values.includes(candidate))) return false;
            if (Array.isArray(value.$nin) && value.$nin.some((candidate) => values.includes(candidate))) return false;
            if (value.$gt !== undefined && !(item[key] > value.$gt)) return false;
            if (value.$gte !== undefined && !(item[key] >= value.$gte)) return false;
            if (value.$lt !== undefined && !(item[key] < value.$lt)) return false;
            if (value.$lte !== undefined && !(item[key] <= value.$lte)) return false;
            if (value.$type === "string" && !values.some((candidate) => typeof candidate === "string")) return false;
            if (value.$type === "number" && !values.some((candidate) => typeof candidate === "number")) return false;
            if (value.$regex && !values.some((candidate) => value.$regex.test(String(candidate || "")))) return false;
            if (Object.hasOwn(value, "$exists") && (item[key] !== undefined) !== Boolean(value.$exists)) return false;
            if (Object.keys(value).every((operator) => ["$ne", "$in", "$nin", "$gt", "$gte", "$lt", "$lte", "$type", "$regex", "$exists"].includes(operator))) return true;
        }
        if (key === "_id") return String(item._id) === String(value);
        return item[key] === value;
    });
}

function project(doc, projection) {
    if (!projection || !Object.values(projection).some(Boolean)) return { ...doc };
    const includes = Object.entries(projection).filter(([key, flag]) => key !== "_id" && flag === 1);
    if (includes.length) {
        const result = {};
        if (projection._id !== 0 && doc._id !== undefined) result._id = doc._id;
        for (const [key] of includes) if (doc[key] !== undefined) result[key] = doc[key];
        return result;
    }
    const result = { ...doc };
    for (const [key, flag] of Object.entries(projection)) if (flag === 0) delete result[key];
    return result;
}

function createCollection(uniqueFields = []) {
    const items = [];
    return {
        items,
        async createIndex() {},
        aggregate(pipeline = []) {
            let rows = items.map((item) => ({ ...item }));
            for (const stage of pipeline) {
                if (stage.$match) {
                    rows = rows.filter((item) => matches(item, stage.$match));
                } else if (stage.$set && stage.$set._recommendationBrand) {
                    rows = rows.map((item) => ({
                        ...item,
                        _recommendationBrand: String(item.brands || "").split(",")[0].trim().toLowerCase()
                    }));
                } else if (stage.$sample) {
                    for (let index = rows.length - 1; index > 0; index--) {
                        const target = Math.floor(Math.random() * (index + 1));
                        [rows[index], rows[target]] = [rows[target], rows[index]];
                    }
                    rows = rows.slice(0, stage.$sample.size);
                }
            }
            return { async toArray() { return rows.map((item) => ({ ...item })); } };
        },
        find(query = {}, options = {}) {
            let rows = items.filter((item) => !item.__recommendationFixture && matches(item, query)).map((item) => project(item, options.projection));
            const cursor = {
                sort(sortBy) {
                    const [[key, direction]] = Object.entries(sortBy || {});
                    if (key) rows.sort((a, b) => (a[key] > b[key] ? 1 : a[key] < b[key] ? -1 : 0) * Number(direction || 1));
                    return cursor;
                },
                skip(n) { rows = rows.slice(Number(n) || 0); return cursor; },
                limit(n) { rows = rows.slice(0, Number(n) || rows.length); return cursor; },
                async toArray() { return rows.map((item) => ({ ...item })); }
            };
            return cursor;
        },
        async findOne(query = {}, options = {}) {
            const item = items.find((candidate) => matches(candidate, query));
            return item ? project(item, options.projection) : null;
        },
        async countDocuments(query = {}) { return items.filter((item) => matches(item, query)).length; },
        async insertOne(doc) {
            for (const field of uniqueFields) {
                if (doc[field] !== undefined && items.some((item) => item[field] === doc[field])) {
                    const error = new Error("Duplicate key");
                    error.code = 11000;
                    throw error;
                }
            }
            const _id = doc._id || new ObjectId();
            items.push({ ...doc, _id });
            return { insertedId: _id };
        },
        async updateOne(filter, update) {
            const item = items.find((candidate) => matches(candidate, filter));
            if (!item) return { matchedCount: 0 };
            if (update.$set) Object.assign(item, update.$set);
            if (update.$unset) for (const key of Object.keys(update.$unset)) delete item[key];
            if (update.$addToSet) {
                for (const [key, raw] of Object.entries(update.$addToSet)) {
                    const values = raw && Array.isArray(raw.$each) ? raw.$each : [raw];
                    const current = Array.isArray(item[key]) ? item[key] : [];
                    item[key] = Array.from(new Set([...current, ...values]));
                }
            }
            return { matchedCount: 1, modifiedCount: 1 };
        },
        async deleteOne(filter) {
            const index = items.findIndex((candidate) => matches(candidate, filter));
            if (index < 0) return { deletedCount: 0 };
            items.splice(index, 1);
            return { deletedCount: 1 };
        }
    };
}

function makeTestDatabase() {
    const collections = {
        products: createCollection(["code"]),
        users: createCollection(["email"]),
        product_suggestions: createCollection([])
    };
    const products = [
        ["8901058000290", "Maggi 2-Minute Masala Noodles", "Maggi", "d"],
        ["8901058851458", "Maggi Oats Noodles", "Maggi", "not-applicable"],
        ["8901234567892", "Plain rice crackers", "Catalog Brand", "b"],
        ["8901234567893", "Rice crackers with less salt", "Catalog Brand", "a"],
        ["8900000000004", "Tomato soup", "Kitchen", "c"],
        ["8900000000005", "Oat cereal", "Morning", "a"],
        ["8900000000006", "Fruit bar", "Orchard", "b"],
        ["8900000000007", "Cheese biscuits", "Bakehouse", "e"],
        ["8900000000008", "Peanut snack mix", "Snack Co", "d"],
        ["8900000000009", "Lentil crisps", "Green Pantry", "c"]
    ];
    for (const [code, product_name, brands, nutriscore_grade] of products) {
        collections.products.items.push({
            _id: new ObjectId(), code, product_name, brands, nutriscore_grade,
            quantity: "70 g", categories_en: "Noodles", categories_tags: ["en:noodles"],
            ingredients_text: "Wheat flour (59%), Palm oil, Salt, Spices (turmeric, cumin), Sugar",
            allergens: code === "8901058000290" ? "en:wheat" : "",
            allergens_tags: code === "8901058000290" ? ["en:wheat"] : [],
            additives_tags: code === "8901058000290" ? ["en:e621", "en:e330"] : [],
            traces: "May contain soy", traces_tags: ["en:soy"],
            ingredients_analysis_tags: ["en:vegan"], nova_group: code === "8901058000290" ? 4 : 1,
            "energy-kcal_100g": 427, "fat_100g": 16.54, "saturated-fat_100g": 7.4,
            "carbohydrates_100g": 60, "sugars_100g": 3.2, "proteins_100g": 9.3, "salt_100g": 2.8,
            source: "fixture"
        });
    }
    const { POPULAR_BRANDS } = require("../../server/config/popularBrands");
    for (let index = 0; index < 42; index++) {
        const brand = POPULAR_BRANDS[index % POPULAR_BRANDS.length];
        const code = String(8902000000000 + index);
        collections.products.items.push({
            _id: new ObjectId(),
            code,
            __recommendationFixture: true,
            product_name: `${brand} Grain Snack ${index + 1}`,
            brands: brand,
            quantity: "50 g",
            image_small_url: `https://images.example.test/product-${index + 1}.jpg`,
            ingredients_text: "Rice flour, oats, salt",
            allergens: "",
            allergens_tags: [],
            traces: "",
            traces_tags: [],
            labels_tags: ["en:vegan"],
            ingredients_analysis_tags: ["en:vegan"],
            nutriscore_grade: ["a", "b", "c", "d", "e"][index % 5],
            nova_group: index % 6 === 0 ? 4 : 1,
            "energy-kcal_100g": 150 + (index % 30) * 5,
            sugars_100g: index % 3 === 2 ? 12 : index % 3 === 1 ? 8 : 3,
            salt_100g: 0.2 + (index % 4) * 0.2,
            proteins_100g: 6 + (index % 6),
            fat_100g: 2 + (index % 5) * 2,
            fiber_100g: 3 + (index % 5),
            source: "fixture"
        });
    }
    return { collections, getCollection(name) { return collections[name] || (collections[name] = createCollection()); } };
}

module.exports = { makeTestDatabase };
