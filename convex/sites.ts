import { v } from "convex/values";
import { optionalEmail } from "./lib/emailValidation";
import { query, mutation, internalMutation, type MutationCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { getAuthUserId } from "@convex-dev/auth/server";

/** Match the site SEO settings guard in content.ts and its existing admin roles. */
async function requireAdmin(ctx: MutationCtx): Promise<void> {
  const userId = await getAuthUserId(ctx);
  if (!userId) throw new Error("Not signed in");
  const profile = await ctx.db
    .query("userProfiles")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .first();
  const adminRoles = ["admin", "admin_user", "admin_rental", "admin_sales"];
  if (!profile || !adminRoles.includes(profile.role)) {
    throw new Error("Admin access required");
  }
}

/**
 * Multi-site foundation.
 *
 * One deployment serves four hostnames. Everything about "which site am I?"
 * resolves through here so no page has to know about domains.
 *
 * Scoping rule: a site's inventory is defined by COMMUNITY, never by tagging
 * individual properties. Adding a property to Spicebush community automatically
 * puts it on the Spicebush site.
 */

/** Strip port, lowercase, drop a leading www. so previews resolve too. */
function normalizeHost(hostname: string): string {
  return hostname.toLowerCase().split(":")[0].replace(/^www\./, "");
}

/** Default site used when a hostname doesn't match (local dev, previews). */
const FALLBACK_SITE_SLUG = "mhht";

export const getByHostname = query({
  args: { hostname: v.string() },
  handler: async (ctx, { hostname }) => {
    const host = normalizeHost(hostname);
    const all = await ctx.db.query("sites").collect();

    const exact = all.find(
      (s) => s.isActive && normalizeHost(s.domain) === host
    );
    if (exact) return exact;

    const alt = all.find(
      (s) =>
        s.isActive &&
        (s.altDomains ?? []).some((d) => normalizeHost(d) === host)
    );
    if (alt) return alt;

    return all.find((s) => s.slug === FALLBACK_SITE_SLUG) ?? null;
  },
});

export const getBySlug = query({
  args: { slug: v.string() },
  handler: async (ctx, { slug }) =>
    await ctx.db
      .query("sites")
      .withIndex("by_slug", (q) => q.eq("slug", slug))
      .unique(),
});

export const listSites = query({
  args: {},
  handler: async (ctx) => {
    const sites = await ctx.db.query("sites").collect();
    return sites.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  },
});

/**
 * Resolve a site to the set of community IDs whose properties it may show.
 * Returns null only when the site shows everything without exclusions.
 */
export async function communityIdsForSite(
  ctx: { db: any },
  site: Doc<"sites"> | null
): Promise<string[] | null> {
  if (!site) return null;
  const excluded = new Set(site.excludedCommunitySlugs ?? []);
  if (site.scopeMode === "all" && excluded.size === 0) return null;
  const slugs = new Set(site.communitySlugs ?? []);
  const communities = await ctx.db.query("communities").collect();
  return communities
    .filter((c: Doc<"communities">) =>
      (site.scopeMode === "all" || slugs.has(c.slug)) && !excluded.has(c.slug))
    .map((c: Doc<"communities">) => c._id as string);
}

/** Query helper used by pages: which communities does this hostname show? */
export const scopeForHostname = query({
  args: { hostname: v.string() },
  handler: async (ctx, { hostname }) => {
    const host = normalizeHost(hostname);
    const all = await ctx.db.query("sites").collect();
    const site =
      all.find((s) => s.isActive && normalizeHost(s.domain) === host) ??
      all.find(
        (s) =>
          s.isActive &&
          (s.altDomains ?? []).some((d) => normalizeHost(d) === host)
      ) ??
      all.find((s) => s.slug === FALLBACK_SITE_SLUG) ??
      null;

    if (!site) return null;
    const communityIds = await communityIdsForSite(ctx, site);
    return { site, communityIds };
  },
});

export const updateSite = mutation({
  args: {
    id: v.id("sites"),
    patch: v.object({
      name: v.optional(v.string()),
      domain: v.optional(v.string()),
      altDomains: v.optional(v.array(v.string())),
      tagline: v.optional(v.string()),
      ownerInquiryEmail: v.optional(v.string()),
      isActive: v.optional(v.boolean()),
      ownerPortalEnabled: v.optional(v.boolean()),
      marketplaceEnabled: v.optional(v.boolean()),
      rentalsEnabled: v.optional(v.boolean()),
      excludedCommunitySlugs: v.optional(v.array(v.string())),
    }),
  },
  handler: async (ctx, { id, patch }) => {
    await requireAdmin(ctx);
    if (patch.ownerInquiryEmail !== undefined) {
      const site = await ctx.db.get(id);
      if (!site || site.slug !== "heritage") {
        throw new Error("Owner rental review settings are Heritage only");
      }
      patch.ownerInquiryEmail = optionalEmail(patch.ownerInquiryEmail);
    }
    if (patch.excludedCommunitySlugs !== undefined) {
      if (!await ctx.db.get(id)) throw new Error("Site not found");
      await validateCommunityExclusions(ctx, patch.excludedCommunitySlugs);
    }
    await ctx.db.patch(id, { ...patch, updatedAt: Date.now() });
  },
});

/** Reject typos rather than silently hiding the wrong (or no) community. */
async function validateCommunityExclusions(
  ctx: Pick<MutationCtx, "db">,
  slugs: string[],
): Promise<void> {
  if (new Set(slugs).size !== slugs.length ||
      slugs.some((slug) => !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))) {
    throw new Error("Community exclusions must be unique, exact lowercase slugs");
  }
  const communities = await ctx.db.query("communities").collect();
  const known = new Set(communities.map((c) => c.slug));
  if (slugs.some((slug) => !known.has(slug))) {
    throw new Error("Unknown community slug in exclusions");
  }
}

/** Idempotent seed of the four sister sites. */
export const seedSites = internalMutation({
  args: { dryRun: v.optional(v.boolean()) },
  handler: async (ctx, { dryRun }) => {
    const now = Date.now();
    const defs = [
      {
        slug: "heritage",
        name: "Heritage Vacations",
        domain: "heritagevacations.com",
        altDomains: ["hv.lead-works.com", "hv.hht.lead-works.com", "portal.heritagevacations.com"],
        scopeMode: "all" as const,
        communitySlugs: undefined,
        ownerPortalEnabled: false,
        marketplaceEnabled: false,
        rentalsEnabled: true,
        marketplacePool: undefined,
        sortOrder: 1,
      },
      {
        slug: "mhht",
        name: "My Hilton Head Timeshare",
        domain: "myhiltonheadtimeshare.com",
        altDomains: ["hht.lead-works.com"],
        scopeMode: "all" as const,
        communitySlugs: undefined,
        ownerPortalEnabled: false,
        marketplaceEnabled: false,
        // Sales only [scott, 2026-09-15]; rentals live on Heritage. The UI
        // gates on src/lib/siteCapabilities.ts (synchronous, no flash) — this
        // flag is kept in step so the two can't disagree.
        rentalsEnabled: false,
        marketplacePool: undefined,
        sortOrder: 2,
      },
      {
        slug: "swallowtail",
        name: "Swallowtail at Sea Pines",
        domain: "swallowtailatseapines.com",
        altDomains: ["swallowtail.lead-works.com", "swallowtail.hht.lead-works.com"],
        scopeMode: "communities" as const,
        communitySlugs: ["swallowtail-at-sea-pines"],
        ownerPortalEnabled: true,
        marketplaceEnabled: true,
        rentalsEnabled: true,
        marketplacePool: "seapines-joint",
        // Swallowtail does not take payments on the website [scott, 2026-09-08].
        paymentMode: "external" as const,
        paymentUrl: "https://secure2.irm1.net/owner/#/login?resort=f4",
        sortOrder: 3,
      },
      {
        slug: "spicebush",
        name: "Spicebush at Sea Pines",
        domain: "spicebushatseapines.com",
        altDomains: ["spicebush.lead-works.com", "spicebush.hht.lead-works.com"],
        scopeMode: "communities" as const,
        communitySlugs: ["spicebush"],
        ownerPortalEnabled: true,
        marketplaceEnabled: true,
        rentalsEnabled: true,
        marketplacePool: "seapines-joint",
        // Spicebush collects on site via Square [scott, 2026-09-08].
        // paymentUrl stays empty until the client's Square link is supplied;
        // the page then tells owners to call rather than showing a dead button.
        paymentMode: "square_link" as const,
        sortOrder: 4,
      },
    ];

    // Fallback share/meta copy per site, applied ONLY when a site has no
    // seoDefaults yet. Re-seeding must never clobber what an admin typed
    // into the SEO screen.
    const seedSeo: Record<string, string> = {
      
      "heritage": "Villa rentals and timeshare resales across Sea Pines and Hilton Head Island, South Carolina. Browse availability, compare weeks and book direct.",
      "mhht": "Hilton Head Island timeshare rentals and resales. Search villas by community, bedrooms and week, view live availability and book direct.",
      "swallowtail": "Swallowtail villa rentals and owner resales in Sea Pines, Hilton Head Island. Search weeks, view availability and contact the owner services team.",
      "spicebush": "Spicebush villa rentals and owner resales in Sea Pines, Hilton Head Island. Search weeks, view availability and contact the owner services team."
};

    // Validate community slugs exist before writing anything.
    const communities = await ctx.db.query("communities").collect();
    const known = new Set(communities.map((c) => c.slug));
    const bad: string[] = [];
    for (const d of defs) {
      for (const s of d.communitySlugs ?? []) {
        if (!known.has(s)) bad.push(`${d.slug} -> ${s}`);
      }
    }
    if (bad.length) {
      throw new Error(`Unknown community slugs: ${bad.join(", ")}`);
    }

    const results: string[] = [];
    for (const d of defs) {
      const existing = await ctx.db
        .query("sites")
        .withIndex("by_slug", (q) => q.eq("slug", d.slug))
        .unique();
      const seoDefaults = {
        titleSuffix: ` | ${d.name}`,
        metaDescription: seedSeo[d.slug],
      };
      if (existing) {
        if (!dryRun) {
          // Only seed seoDefaults if the site has none — an admin's edits win.
          // Deliberately omit excludedCommunitySlugs: portal visibility edits
          // must survive every reseed, including an intentionally empty list.
          const patch: Record<string, unknown> = { ...d, updatedAt: now };
          if (!existing.seoDefaults) patch.seoDefaults = seoDefaults;
          await ctx.db.patch(existing._id, patch);
        }
        results.push(
          `update ${d.slug}${existing.seoDefaults ? "" : " (+seoDefaults)"}`
        );
      } else {
        if (!dryRun) {
          await ctx.db.insert("sites", {
            ...d,
            seoDefaults,
            isActive: true,
            createdAt: now,
          });
        }
        results.push(`insert ${d.slug}`);
      }
    }
    return { dryRun: !!dryRun, results };
  },
});

/**
 * Server-side scoping primitive shared by every public listing query.
 *
 * Returns the set of community IDs a site may show, or null for "all".
 * Callers must treat null and empty-set differently: null means unscoped,
 * an empty set means the site is scoped to nothing and should return no rows.
 */
export async function allowedCommunityIds(
  ctx: { db: any },
  siteSlug?: string
): Promise<Set<string> | null> {
  if (!siteSlug) return null;
  const site = await ctx.db
    .query("sites")
    .withIndex("by_slug", (q: any) => q.eq("slug", siteSlug))
    .unique();
  const ids = await communityIdsForSite(ctx, site);
  return ids === null ? null : new Set(ids);
}
