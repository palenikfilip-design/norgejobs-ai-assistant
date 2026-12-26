import { z } from "npm:zod@4.6.6";

// z.guid() accepts exactly what z.string().uuid() accepted in Zod 3 (any 8-4-4-4-12 hex id).
export const Body = z.object({ application_id: z.guid() });

// The recipient comes from the company record or the owner's account, never from the request.
export const isEmail = (value: unknown) => z.string().email().safeParse(value).success;
