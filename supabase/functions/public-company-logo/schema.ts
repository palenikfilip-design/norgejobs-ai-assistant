import { z } from "npm:zod@4.6.6";

// Only a company slug is accepted, never a storage path.
export const Body = z.object({ slug: z.string().min(1).max(255).regex(/^[a-zA-Z0-9-]+$/) });
