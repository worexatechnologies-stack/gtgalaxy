import { z } from "zod";

export const playerFormSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters"),
  mobileNumber: z
    .string()
    .trim()
    .min(7, "Enter a valid mobile number"),
  email: z
    .string()
    .trim()
    .email("Enter a valid email address"),
  dateOfBirth: z
    .string()
    .min(1, "Date of birth is required"),
  address: z
    .string()
    .trim()
    .min(5, "Enter full residential address"),
  documentType: z.enum([
    "PASSPORT",
    "DRIVERS_LICENSE",
    "NATIONAL_ID",
    "VOTER_ID",
  ]),
  documentNumber: z
    .string()
    .trim()
    .min(4, "Document number must be at least 4 characters"),
  playerStatus: z
    .enum(["ACTIVE", "INSIDE_CLUB", "SEATED", "VIP", "INACTIVE", "SUSPENDED"])
    .optional(),
  notes: z.string().optional(),
});

export type PlayerFormValues = z.infer<typeof playerFormSchema>;
