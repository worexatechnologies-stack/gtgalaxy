import { z } from "zod";

export const loginSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(3, "Enter a valid email or login ID")
    .refine(
      (value) => /^[^\s@]+@[^\s@]+$/.test(value),
      "Enter a valid email or login ID"
    ),
  password: z
    .string()
    .min(3, "Enter your password"),
});

export type LoginFormValues = z.infer<typeof loginSchema>;

export const forgotPasswordSchema = z.object({
  identifier: z
    .string()
    .trim()
    .email("Enter a valid email address"),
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
