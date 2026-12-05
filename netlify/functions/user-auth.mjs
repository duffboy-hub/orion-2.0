import {
  readData,
  writeData,
  hashPassword,
  verifyPassword,
  signUserToken,
  verifyUserToken,
  appendLog,
  jsonResponse,
  handleOptions
} from "./_store.mjs";

function sanitizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

function publicUserView(u) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    status: u.status || "active",
    createdAt: u.createdAt,
    lastSeen: u.lastSeen
  };
}

export default async function handler(req) {
  if (req.method === "OPTIONS") return handleOptions();
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  let body = {};
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON body" }, 400);
  }

  const action = String(body.action || "").toLowerCase();
  const accounts = (await readData("registered_users", {})) || {};

  if (action === "signup") {
    const name = String(body.name || "").trim().slice(0, 40);
    const email = sanitizeEmail(body.email);
    const password = String(body.password || "");

    if (!name || name.length < 2) {
      return jsonResponse({ error: "Please enter a valid name (min 2 chars)." }, 400);
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return jsonResponse({ error: "Please enter a valid email address." }, 400);
    }
    if (password.length < 6) {
      return jsonResponse({ error: "Password must be at least 6 characters." }, 400);
    }
    if (accounts[email]) {
      return jsonResponse({ error: "An account with this email already exists. Please sign in." }, 409);
    }

    const userId = `u_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    const now = new Date().toISOString();
    const userRecord = {
      id: userId,
      name,
      email,
      passwordHash: hashPassword(password),
      status: "active",
      createdAt: now,
      lastSeen: now,
      cloudData: {
        profile: body.profile || null,
        journalConfig: body.journalConfig || null,
        journal: Array.isArray(body.journal) ? body.journal.slice(0, 500) : []
      }
    };

    accounts[email] = userRecord;
    await writeData("registered_users", accounts);
    await appendLog({
      type: "user_signup",
      userName: name,
      provider: "auth",
      model: email,
      status: "ok",
      preview: "New user registered"
    });

    const token = signUserToken(userId, email);
    return jsonResponse({
      ok: true,
      token,
      user: publicUserView(userRecord),
      cloudData: userRecord.cloudData
    }, 201);
  }

  if (action === "login") {
    const email = sanitizeEmail(body.email);
    const password = String(body.password || "");
    const userRecord = accounts[email];

    if (!userRecord || !verifyPassword(password, userRecord.passwordHash)) {
      return jsonResponse({ error: "Invalid email or password." }, 401);
    }
    if (userRecord.status === "blocked") {
      return jsonResponse({ error: "Your account has been suspended by Admin." }, 403);
    }

    userRecord.lastSeen = new Date().toISOString();
    accounts[email] = userRecord;
    await writeData("registered_users", accounts);

    const token = signUserToken(userRecord.id, email);
    return jsonResponse({
      ok: true,
      token,
      user: publicUserView(userRecord),
      cloudData: userRecord.cloudData || {}
    });
  }

  if (action === "me") {
    const auth = verifyUserToken(req.headers.get("authorization") || "");
    if (!auth) return jsonResponse({ error: "Session expired" }, 401);

    const userRecord = accounts[auth.email];
    if (!userRecord) return jsonResponse({ error: "Account not found" }, 404);
    if (userRecord.status === "blocked") {
      return jsonResponse({ error: "Account suspended by Admin" }, 403);
    }

    return jsonResponse({
      ok: true,
      user: publicUserView(userRecord),
      cloudData: userRecord.cloudData || {}
    });
  }

  return jsonResponse({ error: "Unsupported action" }, 400);
}
