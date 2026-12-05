import { getAdminSettings, resolveEnvApiKey, jsonResponse, handleOptions } from "./_store.mjs";

export default async function handler(req) {
  if (req.method === "OPTIONS") return handleOptions();
  if (req.method !== "GET") return jsonResponse({ error: "Method not allowed" }, 405);

  const settings = await getAdminSettings();
  const hasKey = Boolean((settings.ai.apiKey || "").trim() || resolveEnvApiKey(settings.ai.provider));

  // Publicly safe config — NEVER expose the API key here
  return jsonResponse({
    ok: true,
    ai: {
      enabled: Boolean(settings.ai.enabled),
      configured: hasKey,
      provider: settings.ai.provider,
      model: settings.ai.model
    },
    announcement: settings.announcement,
    maintenance: settings.maintenance,
    defaults: settings.defaults
  });
}
