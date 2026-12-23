import { z } from "zod";

// Same rules as the API DTOs (SendOtpRequest, VerifyOtpRequest, WorkerRegistrationRequest).
export const mobileSchema = z
  .string()
  .trim()
  .regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit Indian mobile number.");

export const otpSchema = z.string().trim().regex(/^\d{6}$/, "OTP must contain exactly 6 digits.");

export const mobileFormSchema = z.object({ mobileNumber: mobileSchema });
export type MobileForm = z.infer<typeof mobileFormSchema>;

export const otpFormSchema = z.object({ otp: otpSchema });
export type OtpForm = z.infer<typeof otpFormSchema>;

export const workerRegisterSchema = z.object({
  fullName: z.string().trim().min(2, "Enter your full name (at least 2 letters).").max(150, "Name is too long."),
  mobileNumber: mobileSchema,
  experienceYears: z
    .string()
    .trim()
    .refine((v) => v === "" || (/^\d{1,2}(\.\d)?$/.test(v) && Number(v) <= 60), "Years of experience must be 0–60.")
    .optional(),
  about: z.string().trim().max(1000, "At most 1000 characters.").optional()
});
export type WorkerRegisterForm = z.infer<typeof workerRegisterSchema>;

/** Registration form after the OTP (mobile number is already verified). */
export const workerDetailsSchema = z.object({
  fullName: z.string().trim().min(2, "Enter your full name (at least 2 letters).").max(150, "Name is too long."),
  experienceYears: z
    .string()
    .trim()
    .refine((v) => v === "" || (/^\d{1,2}(\.\d)?$/.test(v) && Number(v) <= 60), "Years of experience must be 0–60.")
    .optional(),
  about: z.string().trim().max(1000, "At most 1000 characters.").optional()
});
export type WorkerDetailsForm = z.infer<typeof workerDetailsSchema>;

export const nameFormSchema = z.object({
  fullName: z.string().trim().min(2, "Enter your name (at least 2 letters).").max(150, "Name is too long.")
});
export type NameForm = z.infer<typeof nameFormSchema>;
