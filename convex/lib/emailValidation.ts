import { z } from "zod";

/** Single mailbox only, no display names, lists, or mail header characters. */
export function optionalEmail(value: string): string | undefined {
  const email = value.trim();
  if (!email) return undefined;
  if (email.length > 254 || !z.email().safeParse(email).success) {
    throw new Error("Enter a valid email address");
  }
  return email;
}
