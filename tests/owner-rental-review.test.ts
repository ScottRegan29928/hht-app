import { describe, expect, test } from "bun:test";
import { getFunctionName } from "convex/server";
import { readFileSync } from "node:fs";
import * as inquiries from "../convex/inquiries";
import * as ownerReviews from "../convex/ownerRentalReviews";
import { seedSites, updateSite } from "../convex/sites";

// Registered handlers, synthetic rows/jobs only, with no deployed calls/mail.
function fixture(role: string | null = "admin") {
  const tables: Record<string, any[]> = {
    sites: ["heritage", "mhht", "swallowtail", "spicebush"].map((slug) => ({
      _id: slug, slug, ownerInquiryEmail: "owner-team@example.com",
      seoDefaults: {}, excludedCommunitySlugs: ["twin-oaks"],
    })),
    communities: [{ slug: "swallowtail-at-sea-pines" }, { slug: "spicebush" }],
    userProfiles: role ? [{ userId: "user", role }] : [],
    ownerPortalSettings: ["heritage", "swallowtail"].map((siteSlug) => ({
      siteSlug, regimeEmail: "regime@example.com",
    })),
    inquiries: [{ _id: "old", routedTo: "original@example.com" }],
  };
  const jobs: any[] = [{ routedTo: "previous-job@example.com" }];
  const writes: any[] = [];
  const reads: string[] = [];
  const ctx: any = {
    auth: { getUserIdentity: async () => role ? { subject: "user|session" } : null },
    db: {
      query(table: string) {
        reads.push(table);
        let rows = [...(tables[table] ?? [])];
        const builder: any = {
          withIndex(_name: string, select: any) {
            const q: any = { eq(field: string, value: any) {
              rows = rows.filter((r) => r[field] === value); return q;
            } };
            select(q); return builder;
          },
          first: async () => rows[0] ?? null,
          unique: async () => rows[0] ?? null,
          collect: async () => rows,
        };
        return builder;
      },
      get: async (id: string) => tables.sites.find((s) => s._id === id) ?? null,
      patch: async (id: string, patch: any) => {
        writes.push({ id, patch });
        Object.assign(tables.sites.find((s) => s._id === id), patch);
      },
      insert: async (table: string, row: any) => {
        expect(table).toBe("inquiries");
        tables[table].push({ ...row, _id: "new" }); return "new";
      },
    },
    scheduler: { runAfter: async (delay: number, fn: any, args: any) => {
      expect(delay).toBe(0);
      expect(getFunctionName(fn)).toBe(args.type === "rental_review" ? "ownerRentalReviews:notify" : "inquiries:notify"); jobs.push(args);
    } },
  };
  return { ctx, tables, jobs, writes, reads };
}

const review = {
  siteSlug: "heritage", firstName: "  Sample ", lastName: " Owner ",
  email: " visitor@example.com ", phone: " +1 555 123 4567 ",
  propertyAddress: " 123 Fixture Lane ", bedrooms: 3, bathrooms: 2.5,
  referralSource: " A friend ", notes: " Keep summer for family. ",
};
const submitReview = (ctx: any, args: any = review) =>
  (ownerReviews.submit as any)._handler(ctx, args);

describe("original inquiry routes never use the new owner setting", () => {
  for (const siteSlug of ["heritage", "mhht", "swallowtail", "spicebush", "", undefined]) {
    for (const type of ["general", "rental", "purchase", "maintenance", "comment_card", "board_nomination"]) {
      test(`${String(siteSlug)} / ${type}: original saved/scheduled recipients`, async () => {
        const { ctx, tables, jobs } = fixture();
        const args = { type, siteSlug, name: "Fixture", email: "visitor@example.com" };
        const expected = type === "maintenance" ? "frontdesk@cglhhi.com"
          : type === "comment_card" && ["heritage", "swallowtail"].includes(siteSlug!)
            ? "regime@example.com" : "asutton@cglhhi.com";
        await (inquiries.submit as any)._handler(ctx, args);
        expect(tables.inquiries[1]).toMatchObject({ ...args, routedTo: expected });
        expect(jobs[1]).toMatchObject({ ...args, routedTo: expected });
      });
    }
  }
});

describe("isolated owner rental review", () => {
  test("persists all supplied fields and snapshots only the configured recipient", async () => {
    const { ctx, tables, jobs } = fixture();
    expect(await submitReview(ctx)).toBe("new");
    const row = tables.inquiries[1];
    expect(row).toMatchObject({
      name: "Sample Owner", email: "visitor@example.com", phone: "+1 555 123 4567",
      type: "rental_review", siteSlug: "heritage", routedTo: "owner-team@example.com", status: "new",
    });
    for (const value of ["123 Fixture Lane", "Bedrooms: 3", "Bathrooms: 2.5", "A friend", "Keep summer for family."]) {
      expect(row.message).toContain(value);
    }
    expect(jobs[1]).toMatchObject({
      inquiryId: "new", type: row.type, siteSlug: row.siteSlug,
      name: row.name, email: row.email, phone: row.phone, message: row.message, routedTo: row.routedTo,
    });
    await (updateSite as any)._handler(ctx, { id: "heritage", patch: { ownerInquiryEmail: "later@example.com" } });
    expect(jobs[1].routedTo).toBe("owner-team@example.com");
    expect(tables.inquiries[1].routedTo).toBe("owner-team@example.com");
    expect(tables.inquiries[0]).toEqual({ _id: "old", routedTo: "original@example.com" });
    expect(jobs[0]).toEqual({ routedTo: "previous-job@example.com" });
  });
  for (const siteSlug of ["mhht", "swallowtail", "spicebush", "Heritage", "heritagevacations.com", "unknown", ""]) {
    test(`rejects non-exact Heritage scope ${siteSlug} without saving/scheduling`, async () => {
      const { ctx, tables, jobs } = fixture();
      await expect(submitReview(ctx, { ...review, siteSlug })).rejects.toThrow("Heritage only");
      expect(tables.inquiries).toHaveLength(1);
      expect(jobs).toHaveLength(1);
    });
  }
  for (const config of [undefined, "", "  ", "not-an-email", "missing-site"]) {
    test(`fails closed without usable configuration: ${String(config)}`, async () => {
      const { ctx, tables, jobs } = fixture();
      if (config === "missing-site") tables.sites = [];
      else tables.sites[0].ownerInquiryEmail = config;
      await expect(submitReview(ctx)).rejects.toThrow();
      expect(tables.inquiries).toHaveLength(1);
      expect(jobs).toHaveLength(1);
    });
  }
  for (const patch of [
    { firstName: "" }, { lastName: " " }, { propertyAddress: "" }, { email: "" },
    { email: "no-at-sign" }, { email: "a@example.com\r\nBcc:b@example.com" },
    { bedrooms: -1 }, { bedrooms: 1.5 }, { bathrooms: 1.2 }, { bathrooms: 31 },
    { notes: "a".repeat(1001) }, { firstName: "a".repeat(101) },
  ]) {
    test(`server validation ${JSON.stringify(patch).slice(0, 65)}`, async () => {
      const { ctx, tables, jobs } = fixture();
      await expect(submitReview(ctx, { ...review, ...patch })).rejects.toThrow();
      expect(tables.inquiries).toHaveLength(1);
      expect(jobs).toHaveLength(1);
    });
  }
  test("accepts required-only fields and optional zero counts", async () => {
    const { ctx, tables } = fixture();
    await submitReview(ctx, {
      siteSlug: "heritage", firstName: "Test", lastName: "Owner",
      email: "test@example.com", propertyAddress: "Fixture", bedrooms: 0, bathrooms: 0,
    });
    expect(tables.inquiries[1].message).toContain("Bedrooms: 0");
    expect(tables.inquiries[1].message).not.toContain("undefined");
  });
});

describe("owner rental review setting is admin-gated and Heritage-only", () => {
  const update = (ctx: any, email: string, id = "heritage") =>
    (updateSite as any)._handler(ctx, { id, patch: { ownerInquiryEmail: email } });
  for (const role of ["admin", "admin_user", "admin_rental", "admin_sales"]) {
    test(`${role} saves trimmed email and clears to fail-closed`, async () => {
      const { ctx, tables } = fixture(role);
      await update(ctx, "  new-team@example.com ");
      expect(tables.sites[0].ownerInquiryEmail).toBe("new-team@example.com");
      expect(tables.sites[0].excludedCommunitySlugs).toEqual(["twin-oaks"]);
      await update(ctx, "   ");
      expect(tables.sites[0].ownerInquiryEmail).toBeUndefined();
      await expect(submitReview(ctx)).rejects.toThrow("temporarily unavailable");
    });
  }
  for (const email of ["missing-at", "a@", "@example.com", "a b@example.com", "a@example.com,b@example.com", "Name <a@example.com>", "a@example.com\r\nBcc:b@example.com"]) {
    test(`rejects malformed email ${JSON.stringify(email)}`, async () => {
      const { ctx, writes } = fixture();
      await expect(update(ctx, email)).rejects.toThrow("email");
      expect(writes).toEqual([]);
    });
  }
  for (const role of [null, "owner", "renter", "ADMIN", "super_admin"]) {
    test(`authorization remains first for ${role}`, async () => {
      const { ctx, writes, reads } = fixture(role);
      await expect(update(ctx, "bad")).rejects.toThrow(role ? "Admin access required" : "Not signed in");
      expect(writes).toEqual([]);
      expect(reads).toEqual(role ? ["userProfiles"] : []);
    });
  }
  test("rejects other sites and missing sites", async () => {
    const { ctx, writes } = fixture();
    for (const id of ["mhht", "spicebush", "swallowtail", "missing"]) {
      await expect(update(ctx, "owner@example.com", id)).rejects.toThrow("Heritage only");
    }
    expect(writes).toEqual([]);
  });
  test("unrelated settings and reseed preserve recipient", async () => {
    const { ctx, tables } = fixture();
    await (updateSite as any)._handler(ctx, { id: "heritage", patch: { tagline: "Updated" } });
    await (seedSites as any)._handler(ctx, {});
    expect(tables.sites[0].ownerInquiryEmail).toBe("owner-team@example.com");
  });
});

test("management authors only owner rental review email, without changing published contact", () => {
  const seo = readFileSync("src/pages/admin/SeoPage.tsx", "utf8");
  expect(seo).toContain('site.slug === "heritage" && <OwnerInquirySettings');
  const field = readFileSync("src/components/admin/OwnerInquirySettings.tsx", "utf8");
  expect(field).toContain("api.sites.updateSite");
  expect(field).toContain("Owner rental review email");
  expect(field).toContain('type="email"');
});
