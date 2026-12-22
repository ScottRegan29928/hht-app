import { useCallback } from "react";
import { getFunctionName } from "convex/server";
declare global { interface Window { promoFixture: any; promoCalls: any[]; } }
export const useSiteFlags = () => ({ siteSlug: window.promoFixture.siteSlug ?? "heritage" });
export function useQuery(ref: any, args: any) {
  if (args === "skip") return undefined;
  const name = getFunctionName(ref);
  if (name === "rentalCheckout:checkoutConfig")
    return { ready: true, mode: "test", maxGuests: 8, promoCodesEnabled: window.promoFixture.enabled !== false };
  if (name === "booking:getRentalCheckoutData")
    return { property: { name: "Fixture Villa", slug: "fixture-villa" }, community: { name: "Fixture Community" },
      nights: 1, checkIn: "2028-01-07", checkOut: "2028-01-08", totalPrice: 119 };
  return null;
}
export function useAction(ref: any) {
  const name = getFunctionName(ref);
  return useCallback(async (args: any) => {
    window.promoCalls.push({ name, args });
    if (name === "rentalCheckout:quoteStay") {
      if (args.couponCode === "SLOW") await new Promise(r => setTimeout(r, 700));
      if (args.couponCode && !["SAVE20", "SLOW"].includes(args.couponCode)) return { ok: false, reason: "Invalid" };
      const totalCents = (args.couponCode ? 9900 : 11900) + (args.guests - 2) * 1000;
      return { ok: true, totalCents, components: [{ title: "Provider stay total", type: "price", total: totalCents / 100 }] };
    }
    if (name === "rentalCheckout:startCheckout") {
      const totalCents = args.expectedTotalCents ?? 11900;
      return { sessionId: "fixture-session", clientSecret: "fixture", publishableKey: "fixture", intentType: "setup", mode: "test",
        totalCents, dueNowCents: Math.round(totalCents * .55),
        components: [{ title: "Provider stay total", type: "price", total: totalCents / 100 }],
        charges: [{ label: "Deposit", amountCents: Math.round(totalCents * .55), dueDate: null }], policy: ["Fixture policy"] };
    }
    if (name === "rentalCheckout:finalizeCheckout") return window.promoFixture.failFinal
      ? { status: "failed", error: "The promo price changed or expired. Apply the code again." }
      : { status: "confirmed", bookingId: "fixture-booking" };
    throw new Error("Unexpected fixture action");
  }, [name]);
}
export const useMutation = useAction;
export function StripePayment(props: any) {
  return <button type="button" onClick={async () => {
    props.onBusyChange?.(true);
    try { await props.onAuthorized(); } finally { props.onBusyChange?.(false); }
  }}>Save fixture card and reserve</button>;
}
export async function loadStripeJs() {
  return () => ({
    elements: () => ({
      create: () => ({
        on: (_name: string, fn: () => void) => fn(),
        mount: () => {}, destroy: () => {},
      }),
    }),
    confirmSetup: async () => {
      await new Promise(r => setTimeout(r, 100));
      if (window.promoFixture.stripeThrow) throw new Error("Fixture Stripe transport failure");
      if (window.promoFixture.stripeError) return { error: { message: "Fixture card declined" } };
      return {};
    },
  });
}
