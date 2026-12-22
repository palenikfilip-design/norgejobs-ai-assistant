// Per-user daily AI limits and one-request-at-a-time protection.
// The decision is made atomically in the database (ai_user_begin / ai_user_end);
// limits are configurable in app_limits. The global daily budget still applies.
export type AiKind = "chat" | "match" | "cover_letter" | "cv_polish" | "preferences";
type Cors = Record<string, string>;
type Db = { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }> };

/** A 2xx response carrying this header made no AI call, so the request is not counted. */
export const AI_UNUSED_HEADER = "x-ai-unused";

const json = (status: number, body: unknown, cors: Cors) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

/** Reserves one request. Returns a refusal response, or null when the request may run. Fails closed. */
export async function beginAi(db: Db, userId: string, kind: AiKind, cors: Cors): Promise<Response | null> {
  type Decision = { ok?: boolean; reason?: string; used?: number; limit?: number; tier?: string; retry_after?: number };
  const r: Decision | null = await (async () => {
    try {
      const { data, error } = await db.rpc("ai_user_begin", { _user: userId, _kind: kind });
      return error ? null : (data as Decision | null);
    } catch { return null; }
  })();
  if (r?.ok === true) return null;
  if (r?.reason === "busy") {
    return json(429, { error: "ai_busy", message: "Předchozí požadavek se ještě zpracovává. Počkej chvíli a zkus to znovu.", retry_after: r.retry_after ?? null }, cors);
  }
  if (r?.reason === "limit") {
    return json(429, { error: "ai_user_limit", message: "Dnešní limit pro tuto funkci je vyčerpaný. Zkus to prosím zítra.", used: r.used, limit: r.limit, tier: r.tier }, cors);
  }
  return json(503, { error: "ai_limit_check_failed", message: "Limit se nepodařilo ověřit. Zkus to prosím za chvíli." }, cors);
}

export async function endAi(db: Db, userId: string, kind: AiKind, refund: boolean): Promise<void> {
  try { await db.rpc("ai_user_end", { _user: userId, _kind: kind, _refund: refund }); } catch { /* lease expires on its own */ }
}

/** Runs one AI request under the user's limit; failed or unused requests are given back. */
export async function withAiLimit(db: Db, userId: string, kind: AiKind, cors: Cors, run: () => Promise<Response>): Promise<Response> {
  const refused = await beginAi(db, userId, kind, cors);
  if (refused) return refused;
  let refund = true;
  try {
    const res = await run();
    refund = res.status >= 400 || res.headers.get(AI_UNUSED_HEADER) === "1";
    return res;
  } finally {
    await endAi(db, userId, kind, refund);
  }
}
