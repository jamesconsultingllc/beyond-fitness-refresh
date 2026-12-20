import { z } from "zod";

export const contactLimits = { name: 120, email: 254, phone: 50, message: 5000 } as const;

const singleLine = (label: string, limit: number) =>
  z
    .string()
    .trim()
    .max(limit, `${label} must be ${limit} characters or fewer.`)
    .regex(/^[^\p{Cc}]*$/u, `${label} must be a single line.`);

export const contactSchema = z
  .object({
    name: singleLine("Name", contactLimits.name).min(1, "Enter your name."),
    email: singleLine("Email", contactLimits.email).pipe(z.email("Enter a valid email address.")),
    phone: singleLine("Phone", contactLimits.phone),
    message: z
      .string()
      .trim()
      .min(1, "Enter your message.")
      .max(contactLimits.message, `Message must be ${contactLimits.message} characters or fewer.`)
      .refine(
        (value) => !/\p{Cc}/u.test(value.replace(/[\t\r\n]/g, "")),
        "Remove unsupported characters from your message.",
      ),
  })
  .strict();

export type ContactSubmission = z.infer<typeof contactSchema>;
export type ContactErrors = Partial<Record<keyof ContactSubmission, string>>;

export function contactErrors(error: z.ZodError): ContactErrors {
  const errors: ContactErrors = {};
  for (const issue of error.issues) {
    const field = issue.path[0];
    if (field === "name" || field === "email" || field === "phone" || field === "message") {
      errors[field] ??= issue.message;
    }
  }
  return errors;
}
