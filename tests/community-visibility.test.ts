import { describe, expect, test } from "bun:test";
import { getFunctionName } from "convex/server";
import { allowedCommunityIds, communityIdsForSite, scopeForHostname, seedSites, updateSite } from "../convex/sites";
import * as properties from "../convex/properties";
import * as communities from "../convex/communities";
import { sitemapData } from "../convex/content";
import { metaForPath } from "../convex/prerender";
import { getCheckoutData, getRentalCheckoutData } from "../convex/booking";
import { checkoutConfig, loadContext, quoteStay, startCheckout } from "../convex/rentalCheckout";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CommunityVisibilityOptions } from "../src/components/admin/CommunityVisibility";

// Real registered handlers; synthetic in-memory DB only. IDs/names are fixtures,
// not exported client data. No network, reservations, or payment calls allowed.
function fixture(role: string | null = "admin") {
  const comms = [
    { _id: "c-hidden", slug: "twin-oaks", name: "Twin Oaks", isActive: true, latitude: 32, longitude: -80, amenities: ["shuffleboard"] },
    { _id: "c-visible", slug: "other-community", name: "Other Community", isActive: true, latitude: 32, longitude: -80 },
    { _id: "c-spice", slug: "spicebush", name: "Spicebush", isActive: true },
    { _id: "c-swallow", slug: "swallowtail-at-sea-pines", name: "Swallowtail", isActive: true },
  ];
  const sites = [
    { _id: "s-heritage", slug: "heritage", name: "Heritage", domain: "heritagevacations.com", scopeMode: "all", excludedCommunitySlugs: ["twin-oaks"], isActive: true },
    { _id: "s-mhht", slug: "mhht", name: "MHHT", domain: "myhiltonheadtimeshare.com", scopeMode: "all", isActive: true },
    { _id: "s-spice", slug: "spicebush", name: "Spicebush", scopeMode: "communities", communitySlugs: ["spicebush"], isActive: true },
    { _id: "s-swallow", slug: "swallowtail", name: "Swallowtail", scopeMode: "communities", communitySlugs: ["swallowtail-at-sea-pines"], isActive: true },
  ];
  const props = comms.map((c, i) => ({
    _id: `p-${i}`, _creationTime: 1, slug: `villa-${i}`, address: `Synthetic Villa ${i}`,
    communityId: c._id, isActive: true, bedrooms: 2, bathrooms: 2, sleeps: 6,
    hostawayId: `fixture-${i}`, photoUrls: [], isFeatured: true,
  }));
  const weeks = props.map((p, i) => ({
    _id: `w-${i}`, propertyId: p._id, weekNumber: 12, status: "available",
    listingType: "both", price: 100, rentPrice: 50, startDate: "2027-03-19", endDate: "2027-03-26",
  }));
  const tables: Record<string, any[]> = {
    sites, communities: comms, properties: props, weeks,
    userProfiles: role ? [{ _id: "profile", userId: "user", role }] : [],
    bookings: [{ _id: "existing-booking", propertyId: props[0]._id, status: "confirmed" }],
    calendarBookings: [{ _id: "existing-hold", propertyId: props[0]._id, source: "hostaway" }],
  };
  const writes: any[] = [];
  const ctx: any = {
    auth: { getUserIdentity: async () => role ? { subject: "user|session" } : null },
    storage: { getUrl: async () => null },
    db: {
      query(table: string) {
        let rows = [...(tables[table] ?? [])];
        const builder: any = {
          withIndex(_name: string, select?: any) {
            const eq: any = { eq(field: string, value: any) {
              rows = rows.filter((r) => r[field] === value); return eq;
            } };
            select?.(eq);
            return builder;
          },
          collect: async () => rows,
          first: async () => rows[0] ?? null,
          unique: async () => rows[0] ?? null,
          filter: () => builder,
        };
        return builder;
      },
      get: async (id: string) => Object.values(tables).flat().find((r) => r._id === id) ?? null,
      patch: async (id: string, patch: any) => {
        writes.push({ id, patch });
        const doc = Object.values(tables).flat().find((r) => r._id === id);
        if (!doc) throw new Error("Missing fixture row");
        Object.assign(doc, patch);
      },
      insert: async () => { throw new Error("Unexpected insert"); },
      delete: async () => { throw new Error("Unexpected delete"); },
    },
  };
  return { ctx, sites, comms, props, tables, writes };
}

const call = (fn: any, ctx: any, args: any) => fn._handler(ctx, args);
const ids = (rows: any[]) => rows.map((r) => r._id);

describe("site community exclusion rule", () => {
  test("all with exclusions is finite; both helper APIs agree", async () => {
    const { ctx, sites } = fixture();
    expect(await communityIdsForSite(ctx, sites[0] as any)).toEqual(["c-visible", "c-spice", "c-swallow"]);
    expect([...(await allowedCommunityIds(ctx, "heritage"))!]).toEqual(["c-visible", "c-spice", "c-swallow"]);
    expect(await call(scopeForHostname, ctx, { hostname: "www.heritagevacations.com" }))
      .toMatchObject({ communityIds: ["c-visible", "c-spice", "c-swallow"] });
  });
  test("missing optional scope and unaffected all-site remain unrestricted", async () => {
    const { ctx, sites } = fixture();
    expect(await allowedCommunityIds(ctx)).toBeNull();
    expect(await allowedCommunityIds(ctx, "mhht")).toBeNull();
    expect(await communityIdsForSite(ctx, null)).toBeNull();
    sites[0].excludedCommunitySlugs = [];
    expect(await allowedCommunityIds(ctx, "heritage")).toBeNull();
  });
  test("scoped sites keep their allowlist; exclusions can narrow, never widen", async () => {
    const { ctx, sites } = fixture();
    expect([...(await allowedCommunityIds(ctx, "spicebush"))!]).toEqual(["c-spice"]);
    expect([...(await allowedCommunityIds(ctx, "swallowtail"))!]).toEqual(["c-swallow"]);
    sites[2].excludedCommunitySlugs = ["twin-oaks"];
    expect([...(await allowedCommunityIds(ctx, "spicebush"))!]).toEqual(["c-spice"]);
    sites[2].excludedCommunitySlugs = ["spicebush"];
    expect([...(await allowedCommunityIds(ctx, "spicebush"))!]).toEqual([]);
    sites[2].communitySlugs = [];
    expect([...(await allowedCommunityIds(ctx, "spicebush"))!]).toEqual([]);
  });
});

describe("all public discovery and direct URL consumers", () => {
  for (const [name, fn] of [
    ["property list/featured", properties.list],
    ["search", properties.search],
    ["facet data", properties.listForFacets],
  ] as const) {
    test(`${name} hides Twin Oaks only on Heritage`, async () => {
      const { ctx } = fixture();
      expect(ids(await call(fn, ctx, { siteSlug: "heritage" }))).toEqual(["p-1", "p-2", "p-3"]);
      expect(ids(await call(fn, ctx, { siteSlug: "mhht" }))).toEqual(["p-0", "p-1", "p-2", "p-3"]);
    });
  }
  test("community grids/nav and calendar results exclude hidden inventory", async () => {
    const { ctx } = fixture();
    expect(ids(await call(communities.list, ctx, { siteSlug: "heritage" }))).toEqual(["c-visible", "c-spice", "c-swallow"]);
    const calendar = await call(properties.searchWeeksForCalendar, ctx, { siteSlug: "heritage" });
    expect(calendar.map((r: any) => r.propertyId)).toEqual(["p-1", "p-2", "p-3"]);
    expect(await call(properties.searchWeeksForCalendar, ctx, { siteSlug: "heritage", communitySlugs: ["twin-oaks"] })).toEqual([]);
    expect(await call(properties.allAmenities, ctx, { siteSlug: "heritage" })).not.toContain("shuffleboard");
    expect(await call(properties.allAmenities, ctx, { siteSlug: "mhht" })).toContain("shuffleboard");
  });
  test("requested search filters cannot widen visibility, including all excluded", async () => {
    const { ctx, sites } = fixture();
    for (const filter of [{ communitySlug: "twin-oaks" }, { communitySlugs: ["twin-oaks"] }, { communityId: "c-hidden" }]) {
      expect(await call(properties.search, ctx, { siteSlug: "heritage", ...filter })).toEqual([]);
    }
    expect(ids(await call(properties.search, ctx, { siteSlug: "heritage", communitySlugs: ["twin-oaks", "other-community"] }))).toEqual(["p-1"]);
    sites[0].excludedCommunitySlugs = ["twin-oaks", "other-community", "spicebush", "swallowtail-at-sea-pines"];
    expect(await call(properties.search, ctx, { siteSlug: "heritage" })).toEqual([]);
  });
  test("community and villa direct links return null only on the excluded site", async () => {
    const { ctx } = fixture();
    for (const [fn, slug] of [[communities.getBySlug, "twin-oaks"], [properties.getBySlug, "villa-0"]] as const) {
      expect(await call(fn, ctx, { slug, siteSlug: "heritage" })).toBeNull();
      expect(await call(fn, ctx, { slug, siteSlug: "mhht" })).not.toBeNull();
      expect(await call(fn, ctx, { slug })).not.toBeNull();
      expect(await call(fn, ctx, { slug, siteSlug: "spicebush" })).toBeNull();
    }
    expect(await call(properties.getBySlug, ctx, { slug: "villa-1", siteSlug: "heritage" })).not.toBeNull();
    expect(await call(communities.getBySlug, ctx, { slug: "other-community", siteSlug: "heritage" })).not.toBeNull();
  });
  test("sitemaps and crawler metadata share the public visibility rule", async () => {
    const { ctx } = fixture();
    const sitemap = await call(sitemapData, ctx, { siteSlug: "heritage" });
    expect(sitemap.communities.map((c: any) => c.slug)).not.toContain("twin-oaks");
    expect(sitemap.properties.map((p: any) => p.slug)).not.toContain("villa-0");
    expect(sitemap.properties).toHaveLength(3);
    expect((await call(sitemapData, ctx, { siteSlug: "mhht" })).properties).toHaveLength(4);
    for (const path of ["/community/twin-oaks", "/property/villa-0"]) {
      expect(await call(metaForPath, ctx, { path, siteSlug: "heritage" })).toMatchObject({ status: 404, noindex: true });
      expect(await call(metaForPath, ctx, { path, siteSlug: "mhht" })).toMatchObject({ status: 200 });
    }
    expect(await call(metaForPath, ctx, { path: "/property/villa-1", siteSlug: "heritage" })).toMatchObject({ status: 200 });
  });
});

describe("new checkout visibility, without touching existing bookings or sessions", () => {
  for (const [name, fn, args] of [
    ["week checkout", getCheckoutData, { weekId: "w-0" }],
    ["rental checkout", getRentalCheckoutData, { propertyId: "p-0", checkIn: "2027-03-19", checkOut: "2027-03-26" }],
    ["payment readiness", checkoutConfig, { propertyId: "p-0" }],
    ["internal checkout context", loadContext, { propertyId: "p-0" }],
  ] as const) {
    test(`${name} rejects an excluded direct property before loading extra data`, async () => {
      const { ctx, writes } = fixture();
      expect(await call(fn, ctx, { ...args, siteSlug: "heritage" })).toBeNull();
      expect(writes).toEqual([]);
    });
  }
  test("allowed and legacy checkout data reads are preserved", async () => {
    const { ctx } = fixture();
    expect(await call(getRentalCheckoutData, ctx, { propertyId: "p-1", checkIn: "2027-03-19", checkOut: "2027-03-26", siteSlug: "heritage" })).not.toBeNull();
    expect(await call(getCheckoutData, ctx, { weekId: "w-0", siteSlug: "mhht" })).not.toBeNull();
    expect(await call(getCheckoutData, ctx, { weekId: "w-0" })).not.toBeNull();
  });
  for (const [name, fn] of [["quote", quoteStay], ["start", startCheckout]] as const) {
    test(`${name} propagates site scope and stops before any external effect`, async () => {
      const { ctx } = fixture();
      const queries: any[] = [];
      ctx.runQuery = async (ref: any, args: any) => {
        expect(getFunctionName(ref)).toBe("rentalCheckout:loadContext");
        queries.push(args);
        return call(loadContext, ctx, args);
      };
      ctx.runMutation = async () => { throw new Error("Unexpected checkout mutation"); };
      const args = { propertyId: "p-0", siteSlug: "heritage", checkIn: "2027-03-19", checkOut: "2027-03-26", guests: 2,
        firstName: "Synthetic", lastName: "Guest", email: "guest@example.test", phone: "8435550100" };
      if (name === "quote") expect(await call(fn, ctx, args)).toMatchObject({ ok: false });
      else await expect(call(fn, ctx, args)).rejects.toThrow("Property not found");
      expect(queries).toEqual([{ propertyId: "p-0", siteSlug: "heritage" }]);
    });
  }
});

describe("portal persistence, validation, reversibility, and reseed", () => {
  test("authenticated save reopens as hidden, restores with [], and changes only the selected site", async () => {
    const { ctx, tables, writes } = fixture();
    tables.sites[0].excludedCommunitySlugs = [];
    const inventoryBefore = JSON.stringify({ properties: tables.properties, communities: tables.communities, weeks: tables.weeks,
      bookings: tables.bookings, holds: tables.calendarBookings, sisters: tables.sites.slice(1) });
    await call(updateSite, ctx, { id: "s-heritage", patch: { excludedCommunitySlugs: ["twin-oaks"] } });
    expect(await call(scopeForHostname, ctx, { hostname: "heritagevacations.com" })).toMatchObject({
      site: { excludedCommunitySlugs: ["twin-oaks"] }, communityIds: ["c-visible", "c-spice", "c-swallow"],
    });
    expect(await call(properties.getBySlug, ctx, { slug: "villa-0", siteSlug: "heritage" })).toBeNull();
    await call(updateSite, ctx, { id: "s-heritage", patch: { excludedCommunitySlugs: [] } });
    expect(await call(properties.getBySlug, ctx, { slug: "villa-0", siteSlug: "heritage" })).not.toBeNull();
    expect(JSON.stringify({ properties: tables.properties, communities: tables.communities, weeks: tables.weeks,
      bookings: tables.bookings, holds: tables.calendarBookings, sisters: tables.sites.slice(1) })).toBe(inventoryBefore);
    expect(writes).toHaveLength(2);
    for (const write of writes) {
      expect(write.id).toBe("s-heritage");
      expect(Object.keys(write.patch).sort()).toEqual(["excludedCommunitySlugs", "updatedAt"]);
    }
  });
  for (const slugs of [["unknown"], ["Twin-Oaks"], [" twin-oaks"], ["twin-oaks "], [""], ["twin-oaks", "twin-oaks"]]) {
    test(`rejects invalid exclusions ${JSON.stringify(slugs)} without writes`, async () => {
      const { ctx, writes } = fixture();
      await expect(call(updateSite, ctx, { id: "s-heritage", patch: { excludedCommunitySlugs: slugs } })).rejects.toThrow();
      expect(writes).toEqual([]);
    });
  }
  for (const role of [null, "owner", "user"]) {
    test(`rejects exclusion save by ${role ?? "signed-out"} caller`, async () => {
      const { ctx, writes } = fixture(role);
      await expect(call(updateSite, ctx, { id: "s-heritage", patch: { excludedCommunitySlugs: ["twin-oaks"] } })).rejects.toThrow();
      expect(writes).toEqual([]);
    });
  }
  test("rejects missing site without writes", async () => {
    const { ctx, writes } = fixture();
    await expect(call(updateSite, ctx, { id: "missing", patch: { excludedCommunitySlugs: [] } })).rejects.toThrow("Site not found");
    expect(writes).toEqual([]);
  });
  test("dry-run seed makes no writes; apply preserves portal exclusions and other content", async () => {
    const { ctx, sites, writes } = fixture();
    await call(seedSites, ctx, { dryRun: true });
    expect(writes).toEqual([]);
    await call(seedSites, ctx, {});
    expect(sites[0].excludedCommunitySlugs).toEqual(["twin-oaks"]);
    expect(writes.every((w) => !Object.hasOwn(w.patch, "excludedCommunitySlugs"))).toBe(true);
  });
  test("frontend detail and checkout consumers explicitly send the resolved site", () => {
    const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
    const property = read("src/pages/PropertyPage.tsx");
    expect(property).toContain('slug: slug ?? "", siteSlug');
    expect(property.indexOf("const { siteSlug }")).toBeLessThan(property.indexOf("api.properties.getBySlug"));
    const community = read("src/pages/CommunityPage.tsx");
    expect(community.indexOf("const { siteSlug }")).toBeLessThan(community.indexOf("api.communities.getBySlug"));
    expect(community).toMatch(/api.communities.getBySlug,[\s\S]*?siteSlug/);
    const checkout = read("src/pages/CheckoutPage.tsx");
    for (const api of ["api.booking.getCheckoutData", "api.booking.getRentalCheckoutData", "api.rentalCheckout.checkoutConfig", "await startCheckout"]) {
      const argumentList = checkout.slice(checkout.indexOf(api)).split(');')[0];
      expect(argumentList).toContain("siteSlug");
    }
    expect(read("src/lib/useStayQuote.ts")).toContain("checkOut, guests, siteSlug");
    const portal = read("src/components/admin/CommunityVisibility.tsx");
    expect(portal).toContain("patch: { excludedCommunitySlugs: excluded }");
    expect(portal).toContain("checked={!excluded.includes(community.slug)}");
    expect(read("src/pages/admin/SeoPage.tsx")).toContain("<CommunityVisibility site={site}");
  });
});


test("portal checkbox view renders persisted visibility and the restore state", () => {
  const { comms } = fixture();
  const render = (excluded: string[], disabled = false) => renderToStaticMarkup(createElement(
    CommunityVisibilityOptions, {
      siteName: "Heritage", communities: comms as any, excluded, disabled, onChange: () => {},
    },
  ));
  const saved = render(["twin-oaks"]);
  const restored = render([]);
  expect(saved).toContain("Visible communities on Heritage");
  expect(saved).toContain('<input type="checkbox"/>Twin Oaks');
  expect(saved).toContain('<input type="checkbox" checked=""/>Other Community');
  expect(restored).toContain('<input type="checkbox" checked=""/>Twin Oaks');
  expect(render(["twin-oaks"], true)).toContain('disabled=""');
});
