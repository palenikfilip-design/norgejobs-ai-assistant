import { z } from "npm:zod@4.6.6";

// z.guid() accepts exactly what z.string().uuid() accepted in Zod 3 (any 8-4-4-4-12 hex id).
export const Body = z.object({
  event: z.enum(["job_approved", "job_rejected", "company_approved", "company_rejected"]),
  company_id: z.guid(),
  job_id: z.guid().optional(),
  note: z.string().max(2000).optional(),
});
