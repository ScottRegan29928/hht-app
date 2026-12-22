import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { getFunctionName } from "convex/server";
import { quoteStay, startCheckout, finalizeCheckout, createHostawayReservation } from "../convex/rentalCheckout";
import { promoCodesEnabled, normalizeCoupon, quoteWithCoupon, assertPromoPriceFresh, PROMO_QUOTE_MAX_AGE_MS } from "../convex/promoPricing";
import { DEFAULT_SCHEDULE } from "../convex/paymentConfig";

const realFetch = globalThis.fetch;
const savedEnv = { ...process.env };
beforeEach(() => {
  process.env.HERITAGE_PROMO_CODES_ENABLED = "true";
  process.env.STRIPE_HERITAGE_SECRET_KEY = "sk_test_fixture";
  process.env.STRIPE_HERITAGE_PUBLISHABLE_KEY = "pk_test_fixture";
});
afterEach(() => {
  globalThis.fetch = realFetch;
  for (const key of ["HERITAGE_PROMO_CODES_ENABLED", "STRIPE_HERITAGE_SECRET_KEY", "STRIPE_HERITAGE_PUBLISHABLE_KEY"]) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
});

const component = (name: string, type: string, total: number, included = 1) => ({
  id: null, listingFeeSettingId: null, name, type, title: name, alias: null,
  quantity: null, value: total, total, isIncludedInTotalPrice: included,
  isOverriddenByUser: 0, isQuantitySelectable: 0, isMandatory: null, isDeleted: 0,
});
const financeField = [
  component("baseRate", "price", 100), component("couponDiscount", "discount", -20),
  component("cleaningFee", "fee", 10), component("tax", "tax", 9),
  component("optional", "fee", 4, 0), component("zero", "fee", 0),
];
const args = {
  propertyId: "p", siteSlug: "heritage", checkIn: "2028-01-07", checkOut: "2028-01-08",
  guests: 2, firstName: "Test", lastName: "Guest", email: "test@example.com",
  phone: "(843) 555-0100", couponCode: "SAVE20", expectedTotalCents: 9900,
};

function harness(options: { total?: number; fields?: any; invalid?: boolean; shape?: string; unavailable?: boolean;
  ordinaryTotal?: number; ordinaryFields?: any } = {}) {
  const calls: { url: string; method: string; body: any }[] = [];
  const mutations: { name: string; args: any }[] = [];
  const session: any = {
    ...args, status: "awaiting_payment", account: "heritage", chargeMode: "card_on_file",
    stripeMode: "live", stripeIntentId: "seti_fixture", stripeCustomerId: "cus_fixture",
    totalCents: 9900, dueNowCents: 5445, financeField, promoQuotedAt: Date.now(),
  };
  globalThis.fetch = (async (url: any, init: any) => {
    const path = String(url);
    const body = init?.body ? JSON.parse(init.body.startsWith("{") ? init.body : "{}") : null;
    calls.push({ url: path, method: init?.method ?? "GET", body });
    if (path.includes("/reservationCoupons"))
      return options.invalid ? Response.json({ status: "fail", message: "private provider detail" }, { status: 400 }) :
        Response.json({ status: "success", result: options.shape === "object" ? { reservationCouponId: 12 } :
          options.shape === "bad" ? {} : [{ reservationCouponId: 12 }] });
    if (path.includes("/priceDetails")) return Response.json({
      status: "success", result: body?.reservationCouponId
        ? { totalPrice: options.total ?? 99, components: options.fields ?? financeField }
        : { totalPrice: options.ordinaryTotal ?? 121, components: options.ordinaryFields ??
          [component("baseRate", "price", 100), component("cleaningFee", "fee", 10), component("tax", "tax", 11)] },
    });
    if (path.includes("/calendar?")) return Response.json({ result: [{ date: args.checkIn, isAvailable: options.unavailable ? 0 : 1 }] });
    if (path.includes("/listings/")) return Response.json({ result: { cancellationPolicyId: 614465 } });
    if (path.endsWith("/customers")) return Response.json({ id: "cus_fixture" });
    if (path.endsWith("/setup_intents")) return Response.json({ id: "seti_fixture", client_secret: "fixture" });
    if (path.endsWith("/setup_intents/seti_fixture")) return Response.json({ status: "succeeded", payment_method: "pm_fixture" });
    if (path.includes("/reservations?")) return Response.json({ status: "success", result: { id: 123 } });
    if (path.includes("/paymentCards/")) return Response.json({ status: "success" });
    throw new Error("Unexpected mock transport: " + path);
  }) as typeof fetch;
  const ctx: any = {
    runQuery: async (ref: any) => {
      const name = getFunctionName(ref);
      if (name === "rentalCheckout:loadContext") return {
        property: { hostawayId: "392457", address: "Fixture Villa", sleeps: 8 },
        account: "heritage", settings: { schedule: DEFAULT_SCHEDULE, scheduleConfirmed: true, chargeMode: "card_on_file" },
      };
      if (name === "hostawayApi:readState") return { value: "fixture", expiresAt: Date.now() + 864000000 };
      if (name === "rentalCheckout:hasLocalConflict") return false;
      if (name === "rentalCheckout:getSession") return session;
      throw new Error(name);
    },
    runMutation: async (ref: any, a: any) => {
      const name = getFunctionName(ref);
      mutations.push({ name, args: a });
      if (name === "rentalCheckout:insertSession") return "s";
      if (name === "rentalCheckout:patchSession") Object.assign(session, a.patch);
      if (name === "rentalCheckout:claimDates") return { ok: true, bookingId: "b" };
    },
  };
  return { ctx, calls, mutations, session };
}

describe("Server-owned Heritage promo codes", () => {
  test("default flag and all other sites are off; only exact true enables", () => {
    delete process.env.HERITAGE_PROMO_CODES_ENABLED;
    expect(promoCodesEnabled("heritage")).toBe(false);
    for (const value of ["false", "TRUE", "1", ""]) {
      process.env.HERITAGE_PROMO_CODES_ENABLED = value;
      expect(promoCodesEnabled("heritage")).toBe(false);
    }
    process.env.HERITAGE_PROMO_CODES_ENABLED = "true";
    for (const slug of [undefined, "mhht", "swallowtail", "spicebush"]) expect(promoCodesEnabled(slug)).toBe(false);
    expect(promoCodesEnabled("heritage")).toBe(true);
  });
  for (const action of [quoteStay, startCheckout]) {
    for (const slug of [undefined, "mhht", "swallowtail", "spicebush", "heritage"]) {
      test(`direct ${action === quoteStay ? "quote" : "start"} API cannot bypass disabled gate (${slug})`, async () => {
        const h = harness();
        if (slug === "heritage") delete process.env.HERITAGE_PROMO_CODES_ENABLED;
        await expect((action as any)._handler(h.ctx, { ...args, siteSlug: slug })).rejects.toThrow("not available");
        expect(h.calls).toHaveLength(0);
        expect(h.mutations).toHaveLength(0);
      });
    }
  }
  test("trim only, preserve case; invalid codes do not reach the provider", () => {
    expect(normalizeCoupon("  Save-20  ")).toBe("Save-20");
    expect(normalizeCoupon(" ")).toBeUndefined();
    expect(() => normalizeCoupon("a\nb")).toThrow();
    expect(() => normalizeCoupon("a".repeat(101))).toThrow();
    for (const code of [...Array.from({ length: 32 }, (_, i) => i), 127])
      expect(() => normalizeCoupon(`A${String.fromCharCode(code)}B`)).toThrow();
    expect(normalizeCoupon("SAVE20")).toBe("SAVE20");
  });
  for (const shape of ["array", "object"]) {
    test(`provider ${shape} ID is used in version 2 pricing; raw finance retained`, async () => {
      const h = harness({ shape });
      const q = await quoteWithCoupon("fixture", "392457", args.checkIn, args.checkOut, 3, "SAVE20");
      expect(h.calls[0].body).toEqual({
        couponName: "SAVE20", listingMapId: "392457", startingDate: args.checkIn, endingDate: args.checkOut,
      });
      expect(h.calls[1].body).toEqual({
        startingDate: args.checkIn, endingDate: args.checkOut, numberOfGuests: 3, version: 2, reservationCouponId: "12",
      });
      expect(h.calls[2].body).toEqual({
        startingDate: args.checkIn, endingDate: args.checkOut, numberOfGuests: 3, version: 2,
      });
      expect(q.totalCents).toBe(9900);
      expect(q.financeField).toEqual(financeField);
      expect(q.components).toHaveLength(4);
      expect(h.calls.some(c => c.url.includes("/reservations?"))).toBe(false);
    });
  }
  for (const [name, options] of [
    ["no actual savings", { ordinaryTotal: 99, ordinaryFields: financeField }],
    ["inconsistent coupon total", { total: 98 }],
    ["inconsistent ordinary total", { ordinaryTotal: 122 }],
    ["no canonical coupon component", { fields: [component("baseRate", "price", 99)] }],
    ["weekly discount is not a coupon", { fields: financeField.map(c => c.name === "couponDiscount" ? { ...c, name: "weeklyDiscount" } : c) }],
    ["alias alone is not coupon evidence", { fields: financeField.map(c => c.name === "couponDiscount" ? { ...c, name: "unknown", alias: "couponDiscount" } : c) }],
    ["excluded coupon component", { fields: [component("baseRate", "price", 99), component("couponDiscount", "discount", -20, 0)] }],
    ["zero coupon component", { fields: [component("baseRate", "price", 99), component("couponDiscount", "discount", 0)] }],
  ] as const) {
    test(`provider success fails closed with ${name}`, async () => {
      const h = harness(options);
      const q = await (quoteStay as any)._handler(h.ctx, args);
      expect(q.ok).toBe(false);
      await expect((startCheckout as any)._handler(h.ctx, args)).rejects.toThrow();
      expect(h.mutations).toHaveLength(0);
      expect(h.calls.some(c => c.url.includes("stripe.com"))).toBe(false);
    });
  }
  for (const options of [{ invalid: true }, { shape: "bad" }, { total: NaN }, { total: Infinity },
      { total: Number.MAX_SAFE_INTEGER }, { fields: [] }, { fields: [null] },
      { fields: [{ ...financeField[0], value: null }] }]) {
    test(`invalid provider result fails closed ${JSON.stringify(options)}`, async () => {
      const h = harness(options);
      const q = await (quoteStay as any)._handler(h.ctx, args);
      expect(q.ok).toBe(false);
      expect(q.reason).not.toContain("private provider detail");
      expect(h.mutations).toHaveLength(0);
    });
  }
  test("start reprices before Stripe/session and requires accepted provider total", async () => {
    const h = harness();
    await expect((startCheckout as any)._handler(h.ctx, { ...args, expectedTotalCents: 10000 })).rejects.toThrow("price changed");
    expect(h.mutations).toHaveLength(0);
    expect(h.calls.some(c => c.url.includes("stripe.com"))).toBe(false);
  });
  test("promo checkout cannot use legacy website-capture mode", async () => {
    const h = harness();
    const query = h.ctx.runQuery;
    h.ctx.runQuery = async (ref: any) => {
      const r = await query(ref);
      if (getFunctionName(ref) === "rentalCheckout:loadContext") r.settings.chargeMode = "card_capture";
      return r;
    };
    await expect((startCheckout as any)._handler(h.ctx, args)).rejects.toThrow("card-on-file");
    h.session.chargeMode = "card_capture";
    expect((await (finalizeCheckout as any)._handler(h.ctx, { sessionId: "s" })).status).toBe("failed");
    expect(h.calls).toHaveLength(0);
  });
  for (const guests of [0, 9, 1.5]) {
    test(`invalid promo guest count ${guests} cannot create a session`, async () => {
      const h = harness();
      await expect((startCheckout as any)._handler(h.ctx, { ...args, guests })).rejects.toThrow();
      expect(h.mutations).toHaveLength(0);
    });
  }
  test("discounted start stores coupon and finance, plans provider total, and only saves card", async () => {
    const h = harness();
    const r = await (startCheckout as any)._handler(h.ctx, args);
    const doc = h.mutations.find(m => m.name.endsWith(":insertSession"))!.args.doc;
    expect(doc).toMatchObject({ couponCode: "SAVE20", siteSlug: "heritage", totalCents: 9900, financeField, chargeMode: "card_on_file" });
    expect(r.intentType).toBe("setup");
    expect(r.charges.reduce((n: number, c: any) => n + c.amountCents, 0)).toBe(9900);
    expect(r.dueNowCents).toBe(5445);
    expect(h.calls.some(c => c.url.includes("payment_intents"))).toBe(false);
  });
  test("ordinary checkout/removal keeps original pricing path and no coupon finance writes", async () => {
    const h = harness();
    const r = await (startCheckout as any)._handler(h.ctx, { ...args, couponCode: undefined, expectedTotalCents: undefined });
    expect(r.totalCents).toBe(12100);
    expect(h.calls.some(c => c.url.includes("/reservationCoupons"))).toBe(false);
    const doc = h.mutations.find(m => m.name.endsWith(":insertSession"))!.args.doc;
    expect(doc.couponCode).toBeUndefined();
    expect(doc.financeField).toBeUndefined();
  });
  for (const guests of [1, 4, 8]) {
    test(`guest changes use authoritative provider pricing for ${guests}`, async () => {
      const h = harness();
      await (quoteStay as any)._handler(h.ctx, { ...args, guests });
      expect(h.calls.find(c => c.url.endsWith("/priceDetails"))!.body.numberOfGuests).toBe(guests);
    });
  }
  test("flag revoked after card verification blocks discounted finalization without any provider call", async () => {
    const h = harness();
    delete process.env.HERITAGE_PROMO_CODES_ENABLED;
    const r = await (finalizeCheckout as any)._handler(h.ctx, { sessionId: "s" });
    expect(r.status).toBe("failed");
    expect(h.calls).toHaveLength(0);
    expect(h.mutations.some(m => m.name.endsWith(":claimDates"))).toBe(false);
  });
  for (const change of ["total", "finance", "expiry", "coupon", "unavailable"]) {
    test(`${change} change stops finalization before any hold/reservation/card handoff`, async () => {
      const h = harness(change === "total" ? { total: 100 } :
        change === "finance" ? { fields: [component("baseRate", "price", 99)] } :
        change === "coupon" ? { invalid: true } : change === "unavailable" ? { unavailable: true } : {});
      if (change === "expiry") h.session.promoQuotedAt = Date.now() - PROMO_QUOTE_MAX_AGE_MS - 1;
      const r = await (finalizeCheckout as any)._handler(h.ctx, { sessionId: "s" });
      expect(["failed", "dates_lost"]).toContain(r.status);
      expect(h.mutations.some(m => m.name.endsWith(":claimDates"))).toBe(false);
      expect(h.calls.some(c => c.url.includes("/reservations?") || c.url.includes("/paymentCards/"))).toBe(false);
    });
  }
  test("valid finalize sends exact provider finance and couponName then attaches saved card, never captures", async () => {
    const h = harness();
    const r = await (finalizeCheckout as any)._handler(h.ctx, { sessionId: "s" });
    expect(r.status).toBe("confirmed");
    const body = h.calls.find(c => c.url.includes("/reservations?"))!.body;
    expect(body).toMatchObject({ totalPrice: 99, couponName: "SAVE20", financeField, channelId: 2000, stripeGuestId: "cus_fixture" });
    expect(h.calls.find(c => c.url.includes("/paymentCards/"))!.body).toEqual({ paymentMethodId: "pm_fixture" });
    expect(h.calls.some(c => c.url.includes("/capture") || c.url.includes("payment_intents"))).toBe(false);
  });
  test("create transport itself refuses promo when gate is off", async () => {
    const h = harness();
    delete process.env.HERITAGE_PROMO_CODES_ENABLED;
    await expect(createHostawayReservation("fixture", h.session, "392457")).rejects.toThrow("not available");
    expect(h.calls).toHaveLength(0);
  });
  test("freshness comparison ignores key order but catches equal-total changed breakdown", () => {
    const session = { totalCents: 9900, promoQuotedAt: Date.now(), financeField: [{ a: 1, b: 2 }] };
    expect(() => assertPromoPriceFresh(session, { totalCents: 9900, financeField: [{ b: 2, a: 1 }] })).not.toThrow();
    expect(() => assertPromoPriceFresh(session, { totalCents: 9900, financeField: [{ b: 1, a: 2 }] })).toThrow();
  });
});
