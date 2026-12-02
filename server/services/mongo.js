const { MongoClient } = require("mongodb");

let clientPromise = null;
let collectionProvider = null;

function getDb() {
    const uri = process.env.MONGODB_URI;
    if (!uri) {
        const error = new Error("Server is not configured.");
        error.status = 500;
        console.error("Server configuration error: MONGODB_URI is missing.");
        throw error;
    }

    if (!clientPromise) {
        const client = new MongoClient(uri, {
            serverSelectionTimeoutMS: 5000,
            maxPoolSize: 5
        });
        clientPromise = client.connect()
            .then(function () {
                return client.db(process.env.DB_NAME || process.env.MONGODB_DB || "nutriscan");
            })
            .catch(function (error) {
                clientPromise = null;
                throw error;
            });
    }
    return clientPromise;
}

function getCollection(name) {
    if (collectionProvider) return Promise.resolve(collectionProvider(name));
    return getDb().then(function (db) {
        return db.collection(name);
    });
}

function setCollectionProvider(provider) {
    if (process.env.NODE_ENV !== "test") {
        throw new Error("Collection injection is only available in tests.");
    }
    if (provider !== null && typeof provider !== "function") {
        throw new TypeError("Collection provider must be a function or null.");
    }
    collectionProvider = provider;
}

module.exports = { getDb, getCollection, setCollectionProvider };
