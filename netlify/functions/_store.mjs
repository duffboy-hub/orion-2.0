import { getStore } from "@netlify/blobs";
import crypto from "node:crypto";

const memoryFallback = new Map();

const DEFAULT_SETTINGS = {
  ai: {
    enabled: true,
    provider: "gemini",
    model: "gemini-3.5-flash-lite",
    apiKey: "",
    systemPrompt: "",
    temperature: 0.45,
    dailyUserLimit: 50
  },
  announcement: {
    enabled: false,
    title: "Market Notice",
    message: "",
    type: "info"
  },
  maintenance: {
    enabled: false,
    message: "ORION is undergoing scheduled maintenance. Back shortly!"
  },
  defaults: {
    mode: "est",
    showCalculator: true
  }
};

export function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Content-Type": "application/json; charset=utf-8"
  };
}

export function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: corsHeaders()
  });
}

export function handleOptions() {
  return new Response(null, { status: 204, headers: corsHeaders() });
}

function getBlobStore() {
  try {
    return getStore("orion-data");
  } catch {
    return null;
  }
}

export async function readData(key, fallback = null) {
  const store = getBlobStore();
  if (store) {
    try {
      const val = await store.get(key, { type: "json" });
      if (val !== null && val !== undefined) return val;
    } catch (e) {
      console.warn("Blob read fallback:", e?.message);
    }
  }
  return memoryFallback.has(key) ? memoryFallback.get(key) : fallback;
}

export async function writeData(key, value) {
  memoryFallback.set(key, value);
  const store = getBlobStore();
  if (store) {
    try {
      await store.setJSON(key, value);
    } catch (e) {
      console.warn("Blob write warning:", e?.message);
    }
  }
}

export async function getAdminSettings() {
  const saved = await readData("settings", {});
  return {
    ai: { ...DEFAULT_SETTINGS.ai, ...(saved.ai || {}) },
    announcement: { ...DEFAULT_SETTINGS.announcement, ...(saved.announcement || {}) },
    maintenance: { ...DEFAULT_SETTINGS.maintenance, ...(saved.maintenance || {}) },
    defaults: { ...DEFAULT_SETTINGS.defaults, ...(saved.defaults || {}) }
  };
}

export function resolveEnvApiKey(provider) {
  if (provider === "gemini") return process.env.GEMINI_API_KEY || "";
  if (provider === "groq") return process.env.GROQ_API_KEY || "";
  if (provider === "openrouter") return process.env.OPENROUTER_API_KEY || "";
  if (provider === "openai") return process.env.OPENAI_API_KEY || "";
  return "";
}

function getSigningSecret() {
  return process.env.ADMIN_TOKEN_SECRET || process.env.ADMIN_PASSWORD || "orion-default-secret-change-in-netlify";
}

export function getAdminPassword() {
  return process.env.ADMIN_PASSWORD || "orion-admin-2026";
}

export function signAdminToken(ttlHours = 24) {
  const exp = Date.now() + ttlHours * 3600 * 1000;
  const payload = Buffer.from(JSON.stringify({ role: "admin", exp })).toString("base64url");
  const sig = crypto.createHmac("sha256", getSigningSecret()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyAdminToken(authHeader) {
  if (!authHeader || !authHeader.startsWith("Bearer ")) return false;
  const token = authHeader.slice(7).trim();
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac("sha256", getSigningSecret()).update(payload).digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return false;
  try {
    const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return decoded.role === "admin" && Number(decoded.exp) > Date.now();
  } catch {
    return false;
  }
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(String(password), salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  const parts = String(storedHash || "").split(":");
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(String(password), salt, 64);
  const keyBuf = Buffer.from(keyHex, "hex");
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function signUserToken(userId, email, ttlDays = 30) {
  const exp = Date.now() + ttlDays * 24 * 3600 * 1000;
  const payload = Buffer.from(JSON.stringify({ role: "user", userId, email, exp })).toString("base64url");
  const sig = crypto.createHmac("sha256", getSigningSecret()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyUserToken(authHeader) {
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7).trim();
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac("sha256", getSigningSecret()).update(payload).digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (decoded.role !== "user" || Number(decoded.exp) <= Date.now()) return null;
    return decoded;
  } catch {
    return null;
  }
}

export async function appendLog(entry) {
  const logs = (await readData("ai_logs", [])) || [];
  logs.unshift({
    id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    ...entry
  });
  await writeData("ai_logs", logs.slice(0, 100));
}
