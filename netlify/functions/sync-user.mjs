import { readData, writeData, verifyUserToken, jsonResponse, handleOptions } from "./_store.mjs";

export default async function handler(req) {
  if (req.method === "OPTIONS") return handleOptions();
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  let body = {};
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON" }, 400);
  }

  const auth = verifyUserToken(req.headers.get("authorization") || "");
  if (auth) {
    const accounts = (await readData("registered_users", {})) || {};
    const userRecord = accounts[auth.email];
    if (userRecord) {
      if (userRecord.status === "blocked") {
        return jsonResponse({ error: "Account suspended" }, 403);
      }
      userRecord.lastSeen = new Date().toISOString();
      userRecord.cloudData = {
        profile: body.profile || userRecord.cloudData?.profile || null,
        journalConfig: body.journalConfig || userRecord.cloudData?.journalConfig || null,
        journal: Array.isArray(body.journal) ? body.journal.slice(0, 500) : (userRecord.cloudData?.journal || []),
        stats: {
          tradesCount: Number(body.tradesCount || 0),
          winRate: Number(body.winRate || 0),
          netPnl: Number(body.netPnl || 0),
          disciplineScore: Number(body.disciplineScore || 100),
          zone: String(body.zone || "UTC").slice(0, 40)
        }
      };
      accounts[auth.email] = userRecord;
      await writeData("registered_users", accounts);
      return jsonResponse({ ok: true, synced: "account" });
    }
  }

  const clientId = String(body.clientId || "").trim();
  if (!clientId) return jsonResponse({ error: "clientId required" }, 400);

  const users = (await readData("users", {})) || {};
  users[clientId] = {
    clientId,
    displayName: String(body.displayName || "Orion").slice(0, 40),
    email: String(body.email || "").slice(0, 80),
    style: String(body.style || "Day Trader").slice(0, 30),
    zone: String(body.zone || "UTC").slice(0, 40),
    tradesCount: Number(body.tradesCount || 0),
    winRate: Number(body.winRate || 0),
    netPnl: Number(body.netPnl || 0),
    disciplineScore: Number(body.disciplineScore || 100),
    lastSeen: new Date().toISOString()
  };

  await writeData("users", users);
  return jsonResponse({ ok: true, synced: "guest" });
}
