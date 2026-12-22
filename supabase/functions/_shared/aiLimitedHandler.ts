// Wraps a user-facing AI function: verifies the caller and applies their daily AI limit.
// The scheduler and other server functions pass through (the global budget covers them).
import { getSignedInUser, isSystemCaller, serviceClient } from "./auth.ts";
import { withAiLimit, type AiKind } from "./aiUserLimit.ts";

type Handler = (req: Request) => Promise<Response>;

export function aiLimited(kind: AiKind, cors: Record<string, string>, handler: Handler): Handler {
  return async (req) => {
    if (req.method === "OPTIONS") return handler(req);
    if (await isSystemCaller(req)) return handler(req);
    const user = await getSignedInUser(req);
    if (!user) {
      return new Response(JSON.stringify({ error: "unauthorized" }), { status: 401, headers: { ...cors, "Content-Type": "application/json" } });
    }
    return withAiLimit(serviceClient(), user.userId, kind, cors, () => handler(req));
  };
}
