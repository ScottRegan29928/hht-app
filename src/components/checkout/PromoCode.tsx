import { useEffect, useRef, useState } from "react";
import { useAction } from "convex/react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";

export type PromoQuote = {
  code: string;
  totalCents: number;
  components: { title: string; type: string; total: number }[];
};

/** The parent keys this control by stay, so changed guests/dates discard approval. */
export function PromoCode({ propertyId, checkIn, checkOut, guests, disabled, onChange }: {
  propertyId: string; checkIn: string; checkOut: string; guests: number; disabled: boolean;
  onChange: (quote: PromoQuote | null, blocked: boolean) => void;
}) {
  const quoteStay = useAction(api.rentalCheckout.quoteStay);
  const [code, setCode] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "applied" | "error">("idle");
  const [message, setMessage] = useState("");
  const request = useRef(0);
  useEffect(() => () => { request.current++; }, []);

  const remove = () => {
    request.current++;
    setCode(""); setStatus("idle"); setMessage("Promo code removed.");
    onChange(null, false);
  };
  const apply = async () => {
    const id = ++request.current;
    setStatus("loading"); setMessage("Checking promo code…");
    onChange(null, true);
    try {
      const result = await quoteStay({
        propertyId: propertyId as Id<"properties">, siteSlug: "heritage",
        checkIn, checkOut, guests, couponCode: code.trim(),
      });
      if (id !== request.current) return;
      if (!result?.ok) throw new Error();
      setStatus("applied"); setMessage(`Promo code ${code.trim()} applied.`);
      onChange({ code: code.trim(), totalCents: result.totalCents, components: result.components }, false);
    } catch {
      if (id !== request.current) return;
      setStatus("error");
      setMessage("This promo code could not be applied. Check the code or remove it to continue.");
      onChange(null, true);
    }
  };
  return (
    <div className="bg-background border rounded-xl p-5">
      <label htmlFor="checkout-promo" className="block text-sm font-medium mb-2">Promo code</label>
      <div className="flex flex-wrap gap-2">
        <input id="checkout-promo" type="text" autoComplete="off" maxLength={100}
          disabled={disabled || status === "loading"} value={code}
          aria-describedby="checkout-promo-status" aria-invalid={status === "error"}
          onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); if (code.trim() && !disabled) void apply(); } }}
          onChange={e => {
            request.current++;
            setCode(e.target.value); setStatus("idle"); setMessage("");
            onChange(null, !!e.target.value.trim());
          }}
          className="min-w-0 flex-1 px-3 py-2.5 border rounded-lg text-sm focus:ring-2 focus:ring-primary" />
        <button type="button" disabled={disabled || !code.trim() || status === "loading" || status === "applied"}
          onClick={() => void apply()} className="px-4 py-2 border rounded-lg disabled:opacity-50">
          {status === "loading" ? "Checking…" : "Apply"}
        </button>
        {code && <button type="button" disabled={disabled} onClick={remove}
          className="px-4 py-2 underline disabled:opacity-50">Remove</button>}
      </div>
      <p id="checkout-promo-status" role="status" aria-live="polite" aria-atomic="true"
        className="text-sm mt-2">{message || "Apply your code before continuing to payment."}</p>
    </div>
  );
}
