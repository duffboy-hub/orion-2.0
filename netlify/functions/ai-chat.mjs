import { getAdminSettings, resolveEnvApiKey, readData, writeData, appendLog, jsonResponse, handleOptions } from "./_store.mjs";

const ENDPOINTS = {
  groq: "https://api.groq.com/openai/v1/chat/completions",
  openrouter: "https://openrouter.ai/api/v1/chat/completions",
  openai: "https://api.openai.com/v1/chat/completions"
};

export default async function handler(req) {
  if (req.method === "OPTIONS") return handleOptions();
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  const settings = await getAdminSettings();
  if (!settings.ai.enabled) {
    return jsonResponse({ error: "ORION AI is temporarily disabled by Admin." }, 503);
  }

  let body = {};
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON payload" }, 400);
  }

  const provider = settings.ai.provider || "gemini";
  const model = settings.ai.model || "gemini-3.5-flash-lite";
  const apiKey = (settings.ai.apiKey || "").trim() || resolveEnvApiKey(provider);

  if (!apiKey) {
    return jsonResponse({
      error: `Backend AI API key is not configured for ${provider}. Admin must add it in Admin Panel.`
    }, 503);
  }

  const userName = String(body.userName || "Trader").slice(0, 40);
  const clientSystem = String(body.systemPrompt || "");
  const adminExtra = (settings.ai.systemPrompt || "").trim();
  const mergedSystem = adminExtra
    ? `${clientSystem}\n\nADMIN SYSTEM INSTRUCTIONS:\n${adminExtra}`
    : clientSystem;

  const temp = typeof settings.ai.temperature === "number" ? settings.ai.temperature : 0.45;

  // Increment usage stats
  const stats = (await readData("stats", { totalAiRequests: 0 })) || { totalAiRequests: 0 };
  stats.totalAiRequests = (stats.totalAiRequests || 0) + 1;
  stats.lastAiRequestAt = new Date().toISOString();
  await writeData("stats", stats);

  try {
    if (provider === "gemini") {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const payload = {
        systemInstruction: { parts: [{ text: mergedSystem }] },
        contents: body.contents || [],
        generationConfig: { temperature: temp }
      };
      if (Array.isArray(body.tools) && body.tools.length) {
        payload.tools = body.tools;
      }

      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey
        },
        body: JSON.stringify(payload)
      });
      const data = await res.json().catch(() => ({}));
      await appendLog({
        type: "ai_chat",
        userName,
        provider,
        model,
        status: res.ok ? "ok" : "error",
        preview: String(body.preview || "").slice(0, 80)
      });
      return jsonResponse(data, res.status);
    }

    // OpenAI-compatible (Groq, OpenRouter, OpenAI)
    const endpoint = ENDPOINTS[provider] || ENDPOINTS.openai;
    const headers = {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${apiKey}`
    };
    if (provider === "openrouter") {
      headers["HTTP-Referer"] = req.headers.get("origin") || "https://orion-forex.netlify.app";
      headers["X-Title"] = "ORION Forex Clock";
    }

    const messages = Array.isArray(body.messages) ? [...body.messages] : [];
    if (messages.length && messages[0].role === "system") {
      messages[0] = { role: "system", content: mergedSystem };
    } else if (mergedSystem) {
      messages.unshift({ role: "system", content: mergedSystem });
    }

    const payload = {
      model,
      messages,
      temperature: temp
    };
    if (Array.isArray(body.tools) && body.tools.length) {
      payload.tools = body.tools;
      payload.tool_choice = "auto";
    }

    const res = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    await appendLog({
      type: "ai_chat",
      userName,
      provider,
      model,
      status: res.ok ? "ok" : "error",
      preview: String(body.preview || "").slice(0, 80)
    });
    return jsonResponse(data, res.status);
  } catch (err) {
    await appendLog({
      type: "ai_chat",
      userName,
      provider,
      model,
      status: "exception",
      preview: String(err?.message || "Network error").slice(0, 80)
    });
    return jsonResponse({ error: err?.message || "AI proxy request failed" }, 502);
  }
}
