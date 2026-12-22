// Links in outgoing e-mails must point at this app only, so the request's
// Origin header is used just when it is one of the app's own addresses.
const PRIMARY = "https://career-compass-avatar.lovable.app";
const OWN = new Set([
  PRIMARY,
  "https://id-preview--aed69295-4e4e-4bd7-91c0-8c2613bbba6d.lovable.app",
  "https://aed69295-4e4e-4bd7-91c0-8c2613bbba6d.lovableproject.com",
]);

export function appOrigin(req: Request): string {
  const configured = Deno.env.get("APP_ORIGIN");
  if (configured && /^https:\/\/[a-z0-9.-]+$/i.test(configured)) return configured;
  const origin = req.headers.get("origin") ?? "";
  return OWN.has(origin) ? origin : PRIMARY;
}
