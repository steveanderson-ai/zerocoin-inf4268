/**
 * client-alice/src/wallet.js
 * Gestion du wallet local via IndexedDB — VERSION MULTI-UTILISATEURS
 *
 * Les secrets (s, r, serial) sont stockés UNIQUEMENT dans IndexedDB.
 * Ils ne quittent JAMAIS le navigateur.
 *
 * Structure d'une pièce :
 * {
 *   id        : UUID
 *   owner     : string  ← identifiant du propriétaire (user.id)
 *   Chex      : hex(C) — engagement public
 *   s         : string (BigInt sérialisé) — SECRET LOCAL
 *   r         : string (BigInt sérialisé) — SECRET LOCAL
 *   serial    : SHA256(s) — nullifier
 *   montant   : number — valeur en FCFA
 *   label     : string
 *   rangeProof: object (données publiques)
 *   createdAt : timestamp
 *   spent     : boolean
 *   spentAt   : timestamp | null
 * }
 *
 * Structure d'un utilisateur :
 * {
 *   id        : string (identifiant unique)
 *   name      : string (nom affiché)
 *   avatar    : string (emoji)
 *   color     : string (couleur hex)
 *   createdAt : timestamp
 * }
 */

import { openDB } from "idb";

const DB_NAME     = "zerocoin-multiuser-wallet";
const DB_VERSION  = 1;
const COINS_STORE = "coins";
const USERS_STORE = "users";

let dbPromise = null;

export const AVATARS = ["🪙","🧑","👩","👨","🧒","👴","👵","🧑‍💻","👩‍💼","👨‍🎓","🧑‍🔬","🦸","🧙","🕵️","👮","🧑‍🎨","🧑‍🚀","🧑‍⚕️"];
export const COLORS  = [
  "#00aaff","#00cc66","#ff6622","#aa77ff","#ffaa00",
  "#ff4466","#00cccc","#ff88aa","#88ddff","#aaffcc",
  "#ff99cc","#99ffee","#ffdd88","#cc99ff","#88ffcc",
];

function getDB() {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        // Store des pièces
        const coinStore = db.createObjectStore(COINS_STORE, { keyPath: "id" });
        coinStore.createIndex("by_Chex",  "Chex",  { unique: true });
        coinStore.createIndex("by_owner", "owner", { unique: false });
        coinStore.createIndex("by_spent", "spent", { unique: false });

        // Store des utilisateurs
        const userStore = db.createObjectStore(USERS_STORE, { keyPath: "id" });
        userStore.createIndex("by_name", "name", { unique: true });

        console.log("[Wallet] IndexedDB multi-utilisateurs initialisé");
      },
    });
  }
  return dbPromise;
}

// ─────────────────────────────────────────────────────────────────────────────
// GESTION DES UTILISATEURS
// ─────────────────────────────────────────────────────────────────────────────

export async function getUsers() {
  const db    = await getDB();
  const users = await db.getAll(USERS_STORE);
  return users.sort((a, b) => a.createdAt - b.createdAt);
}

export async function addUser(name, avatar, color) {
  const db      = await getDB();
  const trimmed = name.trim();
  if (!trimmed) throw new Error("Le nom ne peut pas être vide");

  // Vérifier unicité du nom (insensible à la casse)
  const all = await db.getAll(USERS_STORE);
  if (all.some(u => u.name.toLowerCase() === trimmed.toLowerCase())) {
    throw new Error(`Un utilisateur nommé "${trimmed}" existe déjà`);
  }

  const idx  = all.length % AVATARS.length;
  const user = {
    id:        "user_" + trimmed.toLowerCase().replace(/[^a-z0-9]/g, "") + "_" + Date.now(),
    name:      trimmed,
    avatar:    avatar || AVATARS[idx],
    color:     color  || COLORS[idx % COLORS.length],
    createdAt: Date.now(),
  };

  await db.add(USERS_STORE, user);
  console.log(`[Wallet] Utilisateur créé : ${user.name} (${user.id})`);
  return user;
}

export async function removeUser(userId) {
  const db    = await getDB();
  const tx    = db.transaction([COINS_STORE, USERS_STORE], "readwrite");
  const coins = await tx.objectStore(COINS_STORE).getAll();
  for (const coin of coins) {
    if (coin.owner === userId) {
      await tx.objectStore(COINS_STORE).delete(coin.id);
    }
  }
  await tx.objectStore(USERS_STORE).delete(userId);
  await tx.done;
  console.log(`[Wallet] Utilisateur supprimé : ${userId}`);
}

/**
 * Initialise le système : crée Alice par défaut si aucun utilisateur n'existe.
 * À appeler au démarrage de l'app.
 * @returns {Promise<Array>} liste des utilisateurs
 */
export async function initUsers() {
  const users = await getUsers();
  if (users.length === 0) {
    const alice = await addUser("Alice", "🪙", "#00aaff");
    return [alice];
  }
  return users;
}

/**
 * Statistiques d'un utilisateur spécifique
 */
export async function getUserStats(ownerId) {
  const coins   = await getCoinsByOwner(ownerId);
  const unspent = coins.filter(c => !c.spent);
  return {
    totalCoins:   coins.length,
    unspentCoins: unspent.length,
    spentCoins:   coins.filter(c => c.spent).length,
    totalBalance: unspent.reduce((s, c) => s + (c.montant || 0), 0),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// GESTION DES PIÈCES
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Sauvegarde une nouvelle pièce mintée dans le wallet
 * Le champ `owner` est obligatoire — identifiant de l'utilisateur propriétaire
 */
export async function saveCoin({ id, owner, Chex, s, r, serial, montant, label, rangeProof }) {
  if (!owner) throw new Error("saveCoin : le champ owner est obligatoire");
  const db   = await getDB();
  const coin = {
    id,
    owner,
    Chex,
    s:         s.toString(),         // BigInt → string pour IndexedDB
    r:         r.toString(),
    serial,
    montant,
    label:     label || "",
    rangeProof,
    createdAt: Date.now(),
    spent:     false,
    spentAt:   null,
  };
  await db.put(COINS_STORE, coin);
  console.log(`[Wallet][${owner}] Pièce sauvegardée — ${Chex.slice(0, 16)}… | ${montant} FCFA`);
  return coin;
}

/**
 * Toutes les pièces d'un utilisateur donné
 */
export async function getCoinsByOwner(ownerId) {
  const db    = await getDB();
  const coins = await db.getAll(COINS_STORE);
  return coins
    .filter(c => c.owner === ownerId)
    .map(parseCoin)
    .sort((a, b) => b.createdAt - a.createdAt);
}

/**
 * Pièces non dépensées d'un utilisateur donné
 */
export async function getUnspentCoinsByOwner(ownerId) {
  const coins = await getCoinsByOwner(ownerId);
  return coins.filter(c => !c.spent);
}

/**
 * Toutes les pièces de tous les utilisateurs
 */
export async function getCoins() {
  const db    = await getDB();
  const coins = await db.getAll(COINS_STORE);
  return coins.map(parseCoin).sort((a, b) => b.createdAt - a.createdAt);
}

/**
 * Toutes les pièces non dépensées (tous utilisateurs confondus)
 */
export async function getUnspentCoins() {
  const coins = await getCoins();
  return coins.filter(c => !c.spent);
}

/**
 * Chercher une pièce par son engagement C
 */
export async function getCoinByChex(Chex) {
  const db    = await getDB();
  const index = db.transaction(COINS_STORE).store.index("by_Chex");
  const coin  = await index.get(Chex);
  return coin ? parseCoin(coin) : null;
}

/**
 * Marque une pièce comme dépensée dans IndexedDB
 */
export async function markCoinSpent(id) {
  const db   = await getDB();
  const tx   = db.transaction(COINS_STORE, "readwrite");
  const coin = await tx.store.get(id);
  if (coin) {
    coin.spent   = true;
    coin.spentAt = Date.now();
    await tx.store.put(coin);
    console.log(`[Wallet] Pièce marquée dépensée — ${coin.Chex.slice(0, 16)}…`);
  }
  await tx.done;
}

/**
 * Vide le wallet d'un utilisateur spécifique
 */
export async function clearWalletForOwner(ownerId) {
  const db    = await getDB();
  const coins = await db.getAll(COINS_STORE);
  const tx    = db.transaction(COINS_STORE, "readwrite");
  for (const coin of coins) {
    if (coin.owner === ownerId) {
      await tx.store.delete(coin.id);
    }
  }
  await tx.done;
  console.log(`[Wallet] Wallet vidé pour : ${ownerId}`);
}

/**
 * Vide TOUS les wallets (tous les utilisateurs)
 */
export async function clearWallet() {
  const db = await getDB();
  await db.clear(COINS_STORE);
  console.log("[Wallet] Tous les wallets vidés");
}

/**
 * Statistiques globales (tous les utilisateurs confondus)
 */
export async function getWalletStats() {
  const coins   = await getCoins();
  const unspent = coins.filter(c => !c.spent);
  return {
    totalCoins:   coins.length,
    unspentCoins: unspent.length,
    spentCoins:   coins.filter(c => c.spent).length,
    totalBalance: unspent.reduce((s, c) => s + (c.montant || 0), 0),
  };
}

/**
 * Nombre d'utilisateurs distincts ayant des pièces non dépensées.
 * Représente l'anonymity set réel côté client (indicatif).
 * Bob calcule le vrai anonymity set depuis son registre SQLite.
 */
export async function getActiveUserCount() {
  const coins  = await getCoins();
  const owners = new Set(coins.filter(c => !c.spent).map(c => c.owner));
  return owners.size;
}

// ─────────────────────────────────────────────────────────────────────────────
// INTERNE
// ─────────────────────────────────────────────────────────────────────────────

function parseCoin(coin) {
  return {
    ...coin,
    s: coin.s ? BigInt(coin.s) : null,
    r: coin.r ? BigInt(coin.r) : null,
  };
}