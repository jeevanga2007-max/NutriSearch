const { MongoClient } = require("mongodb");

let clientPromise = null;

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
                return client.db(process.env.MONGODB_DB || "nutriscan");
            })
            .catch(function (error) {
                clientPromise = null;
                throw error;
            });
    }
    return clientPromise;
}

function getCollection(name) {
    return getDb().then(function (db) {
        return db.collection(name);
    });
}

module.exports = { getDb, getCollection };
