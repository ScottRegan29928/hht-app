import { v } from "convex/values";
import { mutation, internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { optionalEmail } from "./lib/emailValidation";
import { isEmailHeld, heldEmailNote } from "./goLive";

/**
 * Isolated public /for-owners intake. Never falls back to sales/front-desk
 * routing, and snapshots the recipient for both the record and scheduled job.
 * Legacy submit and every existing form retain their original routing.
 */
export const submit = mutation({
  args: {
    siteSlug: v.string(),
    firstName: v.string(),
    lastName: v.string(),
    email: v.string(),
    phone: v.optional(v.string()),
    propertyAddress: v.string(),
    bedrooms: v.optional(v.number()),
    bathrooms: v.optional(v.number()),
    referralSource: v.optional(v.string()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    if (args.siteSlug !== "heritage") {
      throw new Error("Owner rental reviews are Heritage only");
    }
    const requiredText = (value: string, label: string, max: number) => {
      const text = value.trim();
      if (!text || text.length > max) throw new Error(`Enter a valid ${label}`);
      return text;
    };
    const optionalText = (value: string | undefined, label: string, max: number) => {
      if (value === undefined || !value.trim()) return undefined;
      return requiredText(value, label, max);
    };
    const firstName = requiredText(args.firstName, "first name", 100);
    const lastName = requiredText(args.lastName, "last name", 100);
    const email = optionalEmail(args.email);
    if (!email) throw new Error("Enter a valid email address");
    const propertyAddress = requiredText(args.propertyAddress, "property address", 300);
    const phone = optionalText(args.phone, "phone number", 40);
    const referral = optionalText(args.referralSource, "referral source", 200);
    const notes = optionalText(args.notes, "message", 1000);
    for (const [label, value, step] of [
      ["bedrooms", args.bedrooms, 1],
      ["bathrooms", args.bathrooms, 0.5],
    ] as const) {
      if (value !== undefined && (!Number.isFinite(value) ||
          value < 0 || value > 30 || value % step !== 0)) {
        throw new Error(`Enter valid ${label}`);
      }
    }
    const site = await ctx.db.query("sites")
      .withIndex("by_slug", (q) => q.eq("slug", "heritage")).unique();
    const routedTo = optionalEmail(site?.ownerInquiryEmail ?? "");
    if (!routedTo) {
      throw new Error("Rental review requests are temporarily unavailable. Please try again later.");
    }
    const name = `${firstName} ${lastName}`;
    const message = [
      `Property address: ${propertyAddress}`,
      args.bedrooms !== undefined ? `Bedrooms: ${args.bedrooms}` : undefined,
      args.bathrooms !== undefined ? `Bathrooms: ${args.bathrooms}` : undefined,
      referral ? `How did you hear about us: ${referral}` : undefined,
      notes ? `Additional details: ${notes}` : undefined,
    ].filter((line) => line !== undefined).join("\n");
    const id = await ctx.db.insert("inquiries", {
      type: "rental_review", siteSlug: "heritage", name, email, phone,
      message, routedTo, status: "new", createdAt: Date.now(),
    });
    await ctx.scheduler.runAfter(0, internal.ownerRentalReviews.notify, {
      inquiryId: String(id), routedTo, type: "rental_review",
      siteSlug: "heritage", name, email, phone, message,
    });
    return id;
  },
});

/**
 * Dedicated mailer: no changes to the legacy inquiry sender. The saved job's
 * recipient is authoritative, so later settings edits cannot reroute old mail.
 */
export const notify = internalAction({
  args: {
    inquiryId: v.string(), routedTo: v.string(), type: v.literal("rental_review"),
    siteSlug: v.literal("heritage"), name: v.string(), email: v.string(),
    phone: v.optional(v.string()), message: v.string(),
  },
  handler: async (_ctx, args) => {
    if (isEmailHeld("inquiry", args.siteSlug)) {
      console.info(heldEmailNote("inquiry", args.routedTo));
      return;
    }
    const apiKey = (globalThis as any).process?.env?.RESEND_API_KEY as string | undefined;
    if (!apiKey) {
      console.warn("RESEND_API_KEY not set; owner rental review email skipped");
      return;
    }
    const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    }[char]!));
    const html = `<h2>Owner rental review</h2>
      <p><strong>Name:</strong> ${escapeHtml(args.name)}</p>
      <p><strong>Email:</strong> ${escapeHtml(args.email)}</p>
      ${args.phone ? `<p><strong>Phone:</strong> ${escapeHtml(args.phone)}</p>` : ""}
      <p style="white-space:pre-wrap">${escapeHtml(args.message)}</p>`;
    const resp = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: "Hilton Head Timeshares <noreply@lead-works.com>",
        to: [args.routedTo], reply_to: args.email,
        subject: `Owner rental review from ${args.name}`, html,
      }),
    });
    if (!resp.ok) throw new Error(`Resend error: ${await resp.text()}`);
  },
});
