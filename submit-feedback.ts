// Supabase Edge Function: submit-feedback
// Deploy as a new function, with Verify JWT disabled; Turnstile is verified server-side.
// Do not replace the existing rapid-processor or notification functions.
const origin = "https://sacredgracecoloring.github.io";
const hostname = "sacredgracecoloring.github.io";
const categories = new Set([
  "image_problem", "download_problem", "website_problem", "artwork_request",
  "feature_request", "experience", "other",
]);
const names: Record<string, string> = {
  image_problem: "Picture won't open or color",
  download_problem: "Download or printing problem",
  website_problem: "Website problem",
  artwork_request: "Request a saint or Bible story",
  feature_request: "Suggest a feature",
  experience: "Share an experience",
  other: "Other",
};
const cors = {
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info",
  "Vary": "Origin",
  "Cache-Control": "no-store",
};
function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status, headers: { ...cors, "Content-Type": "application/json" },
  });
}
function env(...keys: string[]): string | undefined {
  for (const key of keys) {
    const value = Deno.env.get(key);
    if (value) return value;
  }
}
function clean(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}
async function boundedJson(req: Request) {
  if (!req.body) throw new Error("Missing body");
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 16000) {
        await reader.cancel();
        throw new Error("Body too large");
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return JSON.parse(new TextDecoder().decode(bytes));
}

Deno.serve(async (req) => {
  if (req.headers.get("origin") !== origin) return json(403, { success: false });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return json(405, { success: false });
  if (!req.headers.get("content-type")?.includes("application/json")) {
    return json(400, { success: false });
  }
  let input;
  try { input = await boundedJson(req); }
  catch { return json(400, { success: false }); }
  if (!input || typeof input !== "object" || Array.isArray(input)) return json(400, { success: false });

  const category = clean(input.category);
  const message = clean(input.message);
  const email = clean(input.email) || null;
  const pageName = clean(input.page_name) || null;
  const pageId = input.page_id ?? null;
  const rating = input.rating ?? null;
  const token = clean(input.token);
  if (!categories.has(category) || message.length < 5 || message.length > 2000 ||
      (email !== null && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) ||
      (pageName !== null && pageName.length > 160) ||
      (pageId !== null && (!Number.isInteger(pageId) || pageId < 1 || pageId > 1000000)) ||
      (rating !== null && (!Number.isInteger(rating) || rating < 1 || rating > 5)) ||
      !token || token.length > 2048) {
    return json(400, { success: false });
  }
  const turnstileSecret = env("TURNSTILE_SECRET_KEY", "TURNSTILE_SECRET", "CLOUDFLARE_TURNSTILE_SECRET", "CLOUDFLARE_TURNSTILE_SECRET_KEY", "CF_TURNSTILE_SECRET_KEY");
  const supabaseUrl = env("SUPABASE_URL");
  const serviceKey = env("SUPABASE_SERVICE_ROLE_KEY");
  if (!turnstileSecret || !supabaseUrl || !serviceKey) {
    console.error("Feedback function is missing required secrets.");
    return json(503, { success: false });
  }
  try {
    const verification = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: new URLSearchParams({ secret: turnstileSecret, response: token }),
      signal: AbortSignal.timeout(10000),
    });
    if (!verification.ok) return json(503, { success: false });
    const result = await verification.json();
    if (!result.success || result.action !== "site_feedback" || result.hostname !== hostname) {
      return json(403, { success: false });
    }

    const row = { category, message, email, rating, page_id: pageId, page_name: pageName };
    const insert = await fetch(supabaseUrl + "/rest/v1/site_feedback", {
      method: "POST",
      headers: {
        "apikey": serviceKey, "Authorization": "Bearer " + serviceKey,
        "Content-Type": "application/json", "Prefer": "return=minimal",
      },
      body: JSON.stringify(row),
      signal: AbortSignal.timeout(10000),
    });
    if (!insert.ok) {
      console.error("Feedback insert failed:", insert.status);
      return json(503, { success: false });
    }

    // A notification failure never erases feedback already saved in Supabase.
    const resendKey = env("RESEND_API_KEY");
    if (resendKey) {
      try {
        const notification = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { "Authorization": "Bearer " + resendKey, "Content-Type": "application/json" },
          body: JSON.stringify({
            from: "Sacred Grace Coloring <onboarding@resend.dev>",
            to: ["sacredgracecoloring@gmail.com"],
            subject: "New Sacred Grace feedback: " + names[category],
            text: [
              "A visitor submitted private feedback.", "",
              "Topic: " + names[category],
              "Rating: " + (rating === null ? "Not provided" : rating + "/5"),
              "Picture: " + (pageName || "Not specified") + (pageId ? " (#" + pageId + ")" : ""),
              "Reply email: " + (email || "Not provided"),
              "", "Feedback:", message,
              "", "Stored in Supabase → site_feedback.",
            ].join("\n"),
          }),
          signal: AbortSignal.timeout(8000),
        });
        if (!notification.ok) console.error("Feedback email notification failed:", notification.status);
      } catch { console.warn("Feedback email notification could not be sent."); }
    }
    return json(201, { success: true });
  } catch {
    console.error("Feedback service temporarily unavailable.");
    return json(503, { success: false });
  }
});
