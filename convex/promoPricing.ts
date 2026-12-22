import { requireHostawayId, type HostawayId } from "./hostawayIds";

/** Server-only release gate. No VITE flag can enable discounted checkout. */
export function promoCodesEnabled(siteSlug?: string): boolean {
  return siteSlug === "heritage" &&
    (globalThis as any).process?.env?.HERITAGE_PROMO_CODES_ENABLED === "true";
}

export const PROMO_QUOTE_MAX_AGE_MS = 15 * 60 * 1000;

export function normalizeCoupon(code?: string): string | undefined {
  const value = code?.trim();
  if (!value) return undefined;
  // Preserve provider case and punctuation; reject control characters/oversize input.
  if (value.length > 100 || /[\u0000-\u001f\u007f]/.test(value))
    throw new Error("Enter a valid promo code.");
  return value;
}

export function requirePromoEnabled(siteSlug?: string) {
  if (!promoCodesEnabled(siteSlug))
    throw new Error("Promo codes are not available for this checkout.");
}

const API = "https://api.hostaway.com/v1";
const INVALID = "This promo code could not be applied to these dates. Check the code or remove it to continue.";

/**
 * Official contract: /documentation#create-reservation-coupon-object and
 * #calculate-reservation-price (version 2). Creates a coupon pricing object,
 * never a reservation. Do not use couponName alone to calculate a discount.
 */
export async function quoteWithCoupon(
  token: string, listingId: HostawayId, checkIn: string, checkOut: string,
  guests: number, couponCode: string,
) {
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const couponResponse = await fetch(`${API}/reservationCoupons`, {
    method: "POST", headers,
    body: JSON.stringify({
      couponName: couponCode, listingMapId: listingId,
      startingDate: checkIn, endingDate: checkOut,
    }),
  });
  const coupon = await couponResponse.json().catch(() => null);
  if (!couponResponse.ok || coupon?.status !== "success") throw new Error(INVALID);
  // Hostaway documents the result as an array containing reservationCouponId.
  const row = Array.isArray(coupon.result) ? coupon.result[0] : coupon.result;
  let reservationCouponId: string;
  try { reservationCouponId = requireHostawayId(row?.reservationCouponId); }
  catch { throw new Error(INVALID); }
  const response = await fetch(`${API}/listings/${listingId}/calendar/priceDetails`, {
    method: "POST", headers,
    body: JSON.stringify({
      startingDate: checkIn, endingDate: checkOut, numberOfGuests: guests,
      version: 2, reservationCouponId,
    }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || data?.status !== "success") throw new Error(INVALID);
  const r = data.result;
  const priced = verifiedPrice(r);
  // The finance schema documents couponDiscount as a canonical field name.
  // An alias/title or a normal weekly discount is not evidence of this coupon.
  // Stay fail-closed if this account returns a different name or convention;
  // verify that shape with live evidence before changing this acceptance rule.
  const appliedCoupon = r.components.some((c: any) =>
    c.name === "couponDiscount" && c.type === "discount" &&
    c.isIncludedInTotalPrice === 1 && c.isDeleted !== 1 && c.total !== 0);
  if (!appliedCoupon) throw new Error("Could not verify an applied promo discount. Remove the code or try again.");

  // Even a successful coupon response must not silently pass an ordinary quote.
  // Compare two provider calculations with identical stay/guest/version inputs.
  const ordinaryResponse = await fetch(`${API}/listings/${listingId}/calendar/priceDetails`, {
    method: "POST", headers,
    body: JSON.stringify({
      startingDate: checkIn, endingDate: checkOut, numberOfGuests: guests, version: 2,
    }),
  });
  const ordinaryData = await ordinaryResponse.json().catch(() => null);
  if (!ordinaryResponse.ok || ordinaryData?.status !== "success")
    throw new Error("Could not verify the promo savings. Please try again.");
  const ordinary = verifiedPrice(ordinaryData.result);
  if (priced.totalCents >= ordinary.totalCents)
    throw new Error("Could not verify an applied promo discount. Remove the code or try again.");
  return {
    ...priced,
    components: r.components
      .filter((c: any) => c.isIncludedInTotalPrice === 1 && c.isDeleted !== 1 && Number(c.total) !== 0)
      .map((c: any) => ({ title: c.title ?? c.name, type: c.type, total: Number(c.total) })),
    financeField: r.components,
    reservationCouponId,
  };
}

/** Validate the provider breakdown, never replace its total with our own math. */
function verifiedPrice(r: any) {
  const total = Number(r?.totalPrice);
  if (!Number.isFinite(total) || total <= 0 || !Number.isSafeInteger(Math.round(total * 100)) ||
      !Array.isArray(r?.components) || !r.components.length)
    throw new Error("Could not verify the promo price. Please try again.");
  // Keep the provider's full components, including excluded/zero components and
  // flags, for financeField. Never reconstruct taxes or discounts in the browser.
  for (const c of r.components) {
    if (!c || typeof c.name !== "string" || typeof c.type !== "string" ||
        !Number.isFinite(c.value) || !Number.isFinite(c.total) ||
        ![0, 1].includes(c.isIncludedInTotalPrice))
      throw new Error("Could not verify the promo price breakdown. Please try again.");
  }
  const totalCents = Math.round(total * 100);
  const componentsTotalCents = Math.round(r.components
    .filter((c: any) => c.isIncludedInTotalPrice === 1 && c.isDeleted !== 1)
    .reduce((sum: number, c: any) => sum + c.total, 0) * 100);
  // The component contract defines total as each included component's amount.
  // Do not infer unsigned discounts or repair mismatched provider accounting.
  if (componentsTotalCents !== totalCents)
    throw new Error("The provider price breakdown could not be reconciled. Please try again.");
  return { totalCents };
}

/** Canonical comparison ignores response object-key order, never price fields. */
export function financeSignature(value: any): string {
  const canonical = (x: any): any => Array.isArray(x) ? x.map(canonical) :
    x && typeof x === "object" ? Object.fromEntries(
      Object.keys(x).sort().map(k => [k, canonical(x[k])]),
    ) : x;
  return JSON.stringify(canonical(value));
}

export function assertPromoPriceFresh(session: any, quote: any, now = Date.now()) {
  if (!Number.isFinite(session.promoQuotedAt) || now - session.promoQuotedAt > PROMO_QUOTE_MAX_AGE_MS ||
      now < session.promoQuotedAt || quote.totalCents !== session.totalCents ||
      financeSignature(quote.financeField) !== financeSignature(session.financeField))
    throw new Error("The promo price has changed or expired. Review the price and start checkout again.");
}
