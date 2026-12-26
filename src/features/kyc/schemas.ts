import { z } from "zod";

export const kycRejectionSchema = z.object({
  presetReason: z.string().min(1, "Select a rejection category"),
  details: z
    .string()
    .trim()
    .min(6, "Provide a clear rejection note (at least 6 characters)"),
});

export type KycRejectionValues = z.infer<typeof kycRejectionSchema>;
