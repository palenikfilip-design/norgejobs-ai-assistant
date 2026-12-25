// Atomic, request-bound daily reservations. The database owns the decision.
export type AiKind = "chat" | "match" | "cover_letter" | "cv_polish" | "preferences";
type Cors = Record<string, string>;
type Db = { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }> };
export interface AiReservation { requestId: string; usageDate: string }
export const AI_UNUSED_HEADER = "x-ai-unused";
const json = (status: number, body: unknown, cors: Cors) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

/** A refusal, or the exact reservation to finish. Never infer the day at completion. */
export async function beginAi(db: Db, userId: string, kind: AiKind, cors: Cors): Promise<Response | AiReservation> {
  type Decision = { ok?: boolean; request_id?: string; usage_date?: string; reason?: string; used?: number; limit?: number; tier?: string; retry_after?: number };
  const requestId = crypto.randomUUID();
  let r: Decision | null = null;
  try {
    const { data, error } = await db.rpc("ai_user_reserve", { _user: userId, _kind: kind, _request: requestId });
    if (!error) r = data as Decision | null;
  } catch { /* fail closed */ }
  if (r?.ok === true && r.request_id === requestId && /^\d{4}-\d{2}-\d{2}$/.test(r.usage_date ?? "")) {
    return { requestId, usageDate: r.usage_date! };
  }
  if (r?.reason === "busy" || r?.reason === "duplicate") {
    return json(429, { error: "ai_busy", message: "Předchozí požadavek se ještě zpracovává. Počkej chvíli a zkus to znovu.", retry_after: r.retry_after ?? null }, cors);
  }
  if (r?.reason === "limit") {
    return json(429, { error: "ai_user_limit", message: "Dnešní limit pro tuto funkci je vyčerpaný. Zkus to prosím zítra.", used: r.used, limit: r.limit, tier: r.tier }, cors);
  }
  return json(503, { error: "ai_limit_check_failed", message: "Limit se nepodařilo ověřit. Zkus to prosím za chvíli." }, cors);
}

export async function endAi(db: Db, userId: string, kind: AiKind, reservation: AiReservation, refund: boolean): Promise<void> {
  try {
    await db.rpc("ai_user_release", { _user: userId, _kind: kind, _request: reservation.requestId, _day: reservation.usageDate, _refund: refund });
  } catch { /* An uncompleted reservation stays counted; lease expires without unsafe refund. */ }
}

export async function withAiLimit(db: Db, userId: string, kind: AiKind, cors: Cors, run: () => Promise<Response>): Promise<Response> {
  const reservation = await beginAi(db, userId, kind, cors);
  if (reservation instanceof Response) return reservation;
  let refund = true;
  try {
    const res = await run();
    refund = res.status >= 400 || res.headers.get(AI_UNUSED_HEADER) === "1";
    return res;
  } finally { await endAi(db, userId, kind, reservation, refund); }
}
