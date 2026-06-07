"use strict";
/**
 * server/middleware/cors.js
 * Configuration CORS pour autoriser Alice (:5173) et Eve (:5174)
 * à communiquer avec Bob (:3000)
 */

const corsMiddleware = require("cors");

const ALLOWED_ORIGINS = [
  "http://localhost:5173",  // Alice
  "http://localhost:5174",  // Eve
  "http://localhost:5175",  // Panneau démo (optionnel)
  "http://127.0.0.1:5173",
  "http://127.0.0.1:5174",
];

const cors = corsMiddleware({
  origin: (origin, callback) => {
    // Autoriser les requêtes sans origin (curl, Postman, tests)
    if (!origin) return callback(null, true);
    if (ALLOWED_ORIGINS.includes(origin)) return callback(null, true);
    console.warn(`[Bob][CORS] Origine refusée : ${origin}`);
    callback(new Error(`Origine non autorisée : ${origin}`));
  },
  methods: ["GET", "POST", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  credentials: false,
});

module.exports = cors;