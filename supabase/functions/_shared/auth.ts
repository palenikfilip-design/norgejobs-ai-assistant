// Shared caller verification for edge functions. Every function decides who
// may call it through one of the require* helpers below.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

type Cors = Record<string, string>;
export interface SignedInUser { userId: string; client: SupabaseClient<any> }

const url = () => Deno.env.get("SUPABASE_URL")!;
const serviceKey = () => Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const anonKey = () => (Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY"))!;

export function serviceClient() {
  return createClient(url(), serviceKey(), { auth: { persistSession: false } });
}

function safeEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

const bearer = (req: Request) => (req.headers.get("Authorization") ?? "").match(/^Bearer\s+(.+)$/i)?.[1] ?? "";

const deny = (status: number, error: string, cors: Cors) =>
  new Response(JSON.stringify({ error }), { status, headers: { ...cors, "Content-Type": "application/json" } });

/** Scheduler (vault secret in x-cron-secret) or another server function (service key). */
export async function isSystemCaller(req: Request): Promise<boolean> {
  const token = bearer(req);
  if (token && safeEqual(token, serviceKey())) return true;
  const secret = req.headers.get("x-cron-secret");
  if (!secret) return false;
  const { data, error } = await serviceClient().rpc("verify_ingest_cron_secret", { _provided: secret });
  return !error && data === true;
}

/** The signed-in user behind the request, verified from their token. */
export async function getSignedInUser(req: Request): Promise<SignedInUser | null> {
  const token = bearer(req);
  if (!token) return null;
  const client = createClient(url(), anonKey(), {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false },
  });
  const { data, error } = await client.auth.getClaims(token);
  const sub = data?.claims?.sub;
  if (error || !sub || data?.claims?.role !== "authenticated") return null;
  return { userId: String(sub), client };
}

/** Role check runs as the caller, never with the service client. */
async function isAdmin(user: SignedInUser): Promise<boolean> {
  const { data, error } = await user.client.rpc("has_role", { _user_id: user.userId, _role: "admin" });
  return !error && data === true;
}

export async function requireAdmin(req: Request, cors: Cors): Promise<SignedInUser | Response> {
  const user = await getSignedInUser(req);
  if (!user) return deny(401, "unauthorized", cors);
  return (await isAdmin(user)) ? user : deny(403, "forbidden", cors);
}

/** Returns null when the caller is the scheduler, a server function or an administrator. */
export async function requireSystemOrAdmin(req: Request, cors: Cors): Promise<Response | null> {
  if (await isSystemCaller(req)) return null;
  const result = await requireAdmin(req, cors);
  return result instanceof Response ? result : null;
}

/** Returns null when the caller is any signed-in user or the system. */
export async function requireUserOrSystem(req: Request, cors: Cors): Promise<Response | null> {
  if (await isSystemCaller(req)) return null;
  return (await getSignedInUser(req)) ? null : deny(401, "unauthorized", cors);
}

/** Premium comes only from a valid subscription row; decided in the database. */
export async function isPremiumUser(userId: string): Promise<boolean> {
  const { data, error } = await serviceClient().rpc("user_is_premium", { _user_id: userId });
  return !error && data === true;
}
