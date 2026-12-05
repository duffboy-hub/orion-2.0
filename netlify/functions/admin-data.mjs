import {
  getAdminSettings,
  resolveEnvApiKey,
  readData,
  writeData,
  verifyAdminToken,
  appendLog,
  jsonResponse,
  handleOptions
} from "./_store.mjs";

export default async function handler(req) {
  if (req.method === "OPTIONS") return handleOptions();

  const auth = req.headers.get("authorization") || "";
  if (!verifyAdminToken(auth)) {
    return jsonResponse({ error: "Unauthorized — please login again." }, 401);
  }

  if (req.method === "GET") {
    const settings = await getAdminSettings();
    const guestUsersObj = (await readData("users", {})) || {};
    const regUsersObj = (await readData("registered_users", {})) || {};

    const registeredList = Object.values(regUsersObj).map(u => {
      const st = u.cloudData?.stats || {};
      const prof = u.cloudData?.profile || {};
      return {
        id: u.id,
        type: "registered",
        displayName: prof.displayName || u.name,
        email: u.email,
        style: prof.style || "Day Trader",
        zone: st.zone || "—",
        tradesCount: st.tradesCount ?? (u.cloudData?.journal?.length || 0),
        winRate: st.winRate ?? 0,
        netPnl: st.netPnl ?? 0,
        disciplineScore: st.disciplineScore ?? 100,
        status: u.status || "active",
        createdAt: u.createdAt,
        lastSeen: u.lastSeen
      };
    });

    const guestList = Object.values(guestUsersObj).map(g => ({
      id: g.clientId,
      type: "guest",
      displayName: g.displayName || "Orion Guest",
      email: g.email || g.clientId,
      style: g.style || "Day Trader",
      zone: g.zone || "—",
      tradesCount: g.tradesCount ?? 0,
      winRate: g.winRate ?? 0,
      netPnl: g.netPnl ?? 0,
      disciplineScore: g.disciplineScore ?? 100,
      status: "active",
      createdAt: null,
      lastSeen: g.lastSeen
    }));

    const users = [...registeredList, ...guestList].sort((a, b) =>
      String(b.lastSeen || "").localeCompare(String(a.lastSeen || ""))
    );

    const logs = (await readData("ai_logs", [])) || [];
    const stats = (await readData("stats", { totalAiRequests: 0 })) || { totalAiRequests: 0 };

    const rawKey = (settings.ai.apiKey || "").trim();
    const envKey = resolveEnvApiKey(settings.ai.provider);
    const maskedKey = rawKey
      ? `${rawKey.slice(0, 4)}••••${rawKey.slice(-4)}`
      : (envKey ? `ENV:${envKey.slice(0, 4)}••••` : "");

    return jsonResponse({
      ok: true,
      settings: {
        ...settings,
        ai: {
          ...settings.ai,
          apiKey: "",
          hasKey: Boolean(rawKey || envKey),
          maskedKey
        }
      },
      users,
      logs,
      stats: {
        totalUsers: users.length,
        registeredUsers: registeredList.length,
        totalTrades: users.reduce((s, u) => s + Number(u.tradesCount || 0), 0),
        totalAiRequests: stats.totalAiRequests || 0,
        lastAiRequestAt: stats.lastAiRequestAt || null
      }
    });
  }

  if (req.method === "POST") {
    let body = {};
    try {
      body = await req.json();
    } catch {
      return jsonResponse({ error: "Invalid JSON" }, 400);
    }

    if (body.action === "clear_logs") {
      await writeData("ai_logs", []);
      return jsonResponse({ ok: true, message: "Logs cleared" });
    }

    if (body.action === "toggle_user_status") {
      const email = String(body.email || "").trim().toLowerCase();
      const accounts = (await readData("registered_users", {})) || {};
      if (!accounts[email]) return jsonResponse({ error: "User not found" }, 404);
      accounts[email].status = accounts[email].status === "blocked" ? "active" : "blocked";
      await writeData("registered_users", accounts);
      return jsonResponse({ ok: true, status: accounts[email].status });
    }

    if (body.action === "delete_user") {
      const email = String(body.email || "").trim().toLowerCase();
      const userId = String(body.id || "").trim();
      if (body.type === "guest") {
        const guests = (await readData("users", {})) || {};
        delete guests[userId];
        await writeData("users", guests);
        return jsonResponse({ ok: true, message: "Guest removed" });
      }
      const accounts = (await readData("registered_users", {})) || {};
      delete accounts[email];
      await writeData("registered_users", accounts);
      return jsonResponse({ ok: true, message: "User deleted" });
    }

    const current = await getAdminSettings();
    const nextAi = { ...current.ai, ...(body.ai || {}) };
    if (body.clearApiKey) {
      nextAi.apiKey = "";
    } else if (!body.ai?.apiKey) {
      nextAi.apiKey = current.ai.apiKey;
    }

    const updated = {
      ai: nextAi,
      announcement: { ...current.announcement, ...(body.announcement || {}) },
      maintenance: { ...current.maintenance, ...(body.maintenance || {}) },
      defaults: { ...current.defaults, ...(body.defaults || {}) }
    };

    await writeData("settings", updated);
    await appendLog({
      type: "admin_update",
      userName: "Admin",
      provider: updated.ai.provider,
      model: updated.ai.model,
      status: "ok",
      preview: "Updated backend settings"
    });

    return jsonResponse({ ok: true, message: "Settings saved to backend" });
  }

  return jsonResponse({ error: "Method not allowed" }, 405);
}
