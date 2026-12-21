import { z } from 'zod';
import { validatePasswordComplexity } from '../../../services/AuthSecurityService';

export const loginSchema = z.object({
    email: z.string().min(1, "Email atau username harus diisi"),
    password: z.string().min(1, "Password harus diisi"),
});

export const signupSchema = z.object({
    name: z.string().min(1, "Nama lengkap harus diisi"),
    email: z.string().email("Email tidak valid"),
    password: z.string().superRefine((password, ctx) => {
        const result = validatePasswordComplexity(password);
        if (!result.isValid) {
            result.errors.forEach((errorMessage) => {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    message: errorMessage,
                });
            });
        }
    }),
    confirmPassword: z.string().min(1, "Konfirmasi password harus diisi"),
}).refine((data) => data.password === data.confirmPassword, {
    message: "Password tidak cocok",
    path: ["confirmPassword"],
});

export type LoginFormValues = z.infer<typeof loginSchema>;
export type SignupFormValues = z.infer<typeof signupSchema>;
