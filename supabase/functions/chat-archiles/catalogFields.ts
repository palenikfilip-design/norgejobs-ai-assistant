// Catalogue fields the admin assistant may filter by and return.
// Enforced on the server, whatever the model puts into its tool call.
export const WHITELIST_COLS = new Set([
  "title", "company", "country", "source_portal", "trust_score", "data_completeness",
  "needs_review", "is_active", "enriched_at", "salary_normalized_eur",
  "expat_openness", "skill_level", "category", "archiles_confidence",
]);
export const WHITELIST_OPS = new Set(["eq", "neq", "gt", "gte", "lt", "lte", "in", "is"]);
const SELECT_COLS = new Set([...WHITELIST_COLS, "id", "location", "region", "display_category", "job_type", "created_at"]);
export const DEFAULT_SELECT = "id,title,company,country,source_portal,trust_score";
export const EXPLAIN_COLS = "id,title,company,country,location,source_portal,category,display_category,skill_class,skill_level,trust_score,trust_signals,archiles_confidence,archiles_notes,needs_review,data_completeness,enriched_at,enrichment_version,salary,salary_normalized_eur,salary_is_estimated,expat_openness,language_requirements,accommodation,benefits,is_active,deactivation_reason,created_at";
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Keeps only allowed column names; anything else (joins, *, raw_data, casts) is dropped. */
export function safeSelect(value: unknown): string {
  if (typeof value !== "string") return DEFAULT_SELECT;
  const cols = value.split(",").map((c) => c.trim()).filter((c) => SELECT_COLS.has(c));
  return cols.length ? [...new Set(cols)].join(",") : DEFAULT_SELECT;
}

const scalar = (v: unknown) => v === null || ["string", "number", "boolean"].includes(typeof v);
export function safeFilterValue(op: string, value: unknown): boolean {
  return op === "in" ? Array.isArray(value) && value.length <= 50 && value.every(scalar) : scalar(value);
}
