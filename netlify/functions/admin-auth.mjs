import { getAdminPassword, signAdminToken, jsonResponse, handleOptions } from "./_store.mjs";

export default async function handler(req) {
  if (req.method === "OPTIONS") return handleOptions();
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  let body = {};
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON body" }, 400);
  }

  const expected = getAdminPassword();
  const provided = String(body.password || "");
  if (!provided || provided !== expected) {
    return jsonResponse({ error: "Invalid admin password" }, 401);
  }

  const token = signAdminToken(24);
  return jsonResponse({
    ok: true,
    token,
    usingDefaultPassword: !process.env.ADMIN_PASSWORD
  });
}
