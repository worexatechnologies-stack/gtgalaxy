import { z } from "zod";

const EMAIL_OR_STAFF_ID =
  /^(?:[^\s@]+@[^\s@]+|[A-Za-z]{2,10}-\d{1,6})$/;

export const loginSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(3, "Enter a valid email or employee ID")
    .refine(
      (value) => EMAIL_OR_STAFF_ID.test(value),
      "Enter a valid email (e.g. gr@gtgalaxy.com) or employee ID (e.g. GR-001)"
    ),
  password: z
    .string()
    .min(1, "Enter your password"),
});

export type LoginFormValues = z.infer<typeof loginSchema>;

export const forgotPasswordSchema = z.object({
  identifier: z
    .string()
    .trim()
    .refine(
      (value) => /^[^\s@]+@[^\s@]+$/.test(value),
      "Enter a valid staff login email"
    ),
});

export type ForgotPasswordValues = z.infer<typeof forgotPasswordSchema>;

export const memberKycSchema = z.object({
  fullName: z.string().trim().min(2, "Enter your full name"),
  email: z.string().trim().email("Enter a valid email address"),
  panNumber: z.string().optional(),
});

export type MemberKycFormValues = z.infer<typeof memberKycSchema>;

export const memberMobileSchema = z
  .string()
  .trim()
  .regex(/^(?:\+91[\s-]?)?[6-9][0-9]{9}$/, "Enter a valid Indian mobile number");
