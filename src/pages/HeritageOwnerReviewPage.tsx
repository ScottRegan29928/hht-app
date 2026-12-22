import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import { useSiteFlags } from "@/lib/siteContext";
import type { FunctionArgs } from "convex/server";
import { useSeo } from "@/lib/seo";
import "./heritage-owner-review.css";

const questions = [
  ["Can I still use my home?", "Tell us which dates you want to keep for yourself, family, or friends. We’ll discuss how to plan around those dates and what that means for rental availability."],
  ["What if I already have a property manager?", "You can still ask us for a review. Before making any changes, check the notice requirements in your current agreement. We can talk through timing and any reservations already on the books."],
  ["Who handles housekeeping and repairs?", "We’ll explain how housekeeping is coordinated, who responds when something needs attention, and which repairs would need your approval."],
  ["What does management cost?", "We’ll explain the management fee, what it covers, and any costs billed separately before you decide."],
  ["How much could my property earn?", "That depends on the home, the season, the dates it’s available, and its operating costs. Any estimate is a projection, not a guarantee of income."],
  ["Do I have to be ready to sign up?", "No. A rental review is a chance to ask questions and see whether the program fits. Sending an inquiry does not commit you to a management agreement."],
] as const;

type OwnerReviewArgs = FunctionArgs<typeof api.ownerRentalReviews.submit>;

export function OwnerReviewContent({ submitReview }: {
  submitReview: (args: Omit<OwnerReviewArgs, "siteSlug">) => Promise<unknown>;
}) {
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (sent) resultRef.current?.focus();
  }, [sent]);

  async function sendReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const data = new FormData(form);
    const text = (key: string) => String(data.get(key) ?? "").trim();
    const number = (key: string) => text(key) === "" ? undefined : Number(text(key));
    submitting.current = true;
    setPending(true);
    setError("");
    try {
      await submitReview({
        firstName: text("firstName"), lastName: text("lastName"),
        email: text("email"), phone: text("phone") || undefined,
        propertyAddress: text("propertyAddress"),
        bedrooms: number("bedrooms"), bathrooms: number("bathrooms"),
        referralSource: text("referralSource") || undefined,
        notes: text("notes") || undefined,
      });
      form.reset();
      setSent(true);
    } catch {
      setError("Your request could not be saved. Please try again. Your details are still here.");
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  function focusInquiry() {
    requestAnimationFrame(() => {
      if (sent) resultRef.current?.focus({ preventScroll: true });
      else formRef.current?.querySelector("input")?.focus({ preventScroll: true });
    });
  }

  function resetForm() {
    setSent(false);
    requestAnimationFrame(() => formRef.current?.querySelector("input")?.focus());
  }

  const inquiryCard = (
    <section id="owner-inquiry" className="owner-form-card" aria-labelledby="owner-inquiry-title">
      <p className="owner-eyebrow">Start with your property</p>
      <h2 id="owner-inquiry-title">Request a rental review</h2>
      <p className="owner-form-intro">Tell us a little about your property. We’ll follow up to discuss your goals and whether our rental management program is a fit.</p>
      <form ref={formRef} hidden={sent} onSubmit={sendReview} aria-label="Request a rental review" aria-describedby="owner-form-note" aria-busy={pending}>
        <fieldset disabled={pending} style={{ border: 0, padding: 0, margin: "18px 0 0", minWidth: 0 }}>
          <legend className="sr-only">Your contact and property details</legend>
          <div className="owner-fields">
          <label>First name *<input name="firstName" type="text" autoComplete="given-name" required maxLength={100} /></label>
          <label>Last name *<input name="lastName" type="text" autoComplete="family-name" required maxLength={100} /></label>
          <label>Email *<input name="email" type="email" autoComplete="email" required maxLength={254} /></label>
          <label>Phone <small>(optional)</small><input name="phone" type="tel" autoComplete="tel" maxLength={40} /></label>
          <label className="owner-wide">Property address *<input name="propertyAddress" type="text" autoComplete="street-address" required maxLength={300} /></label>
          <label>Bedrooms <small>(optional)</small><input name="bedrooms" type="number" min="0" max="30" step="1" /></label>
          <label>Bathrooms <small>(optional)</small><input name="bathrooms" type="number" min="0" max="30" step="0.5" /></label>
          <label className="owner-wide">How did you hear about us? <small>(optional)</small><input name="referralSource" type="text" maxLength={200} /></label>
          <label className="owner-wide">Anything else you’d like us to know? <small>(optional)</small><textarea name="notes" rows={2} maxLength={1000} /></label>
          </div>
        </fieldset>
        {error && <p role="alert">{error}</p>}
        <button className="owner-button" type="submit" disabled={pending}>{pending ? "Saving request…" : "Request a rental review"}</button>
        <p id="owner-form-note" className="owner-form-note">Your details are used to respond to your inquiry. This is not a management agreement.</p>
      </form>
      <div className="owner-result" hidden={!sent} tabIndex={-1} ref={resultRef} role="status">
        <h3>Request received</h3>
        <p>Your rental review request has been saved. Our team will follow up with you.</p>
        <button type="button" className="owner-button" onClick={resetForm}>Send another request</button>
      </div>
    </section>
  );

  return (
    <div className="heritage-owner-review">
      <section className="owner-hero owner-wrap" aria-labelledby="owner-title">
        <div className="owner-hero-copy">
          <p className="owner-eyebrow">Sea Pines vacation rental management</p>
          <h1 id="owner-title">A local team for the home you love in Sea Pines</h1>
          <p className="owner-hero-intro">Rent your Hilton Head Island home with a team that knows the neighborhood. Heritage Vacations works with The Club Group, which has managed properties in Sea Pines for more than 25 years. Let’s talk about what your home could earn, how it would be cared for, and how to keep the dates you want for yourself.</p>
          <img className="owner-villa" src="/hero/hv/slide6-villa.webp" alt="A bright villa living room opening onto a balcony" width="1200" height="650" fetchPriority="high" />
        </div>
        {inquiryCard}
      </section>

      <section id="owner-approach" className="owner-approach owner-wrap" aria-labelledby="owner-approach-title">
        <p className="owner-eyebrow">The Heritage approach</p>
        <h2 id="owner-approach-title">What we’ll talk through</h2>
        <div className="owner-benefits">
        <article className="owner-care">
            <h3>Property care between stays</h3>
            <p className="owner-body">Find out how housekeeping and maintenance are coordinated, who handles issues between guests, and when you’ll be asked to approve work.</p>
        </article>
        <article className="owner-rental">
          <h3>A rental plan for your property</h3>
          <p className="owner-body">A villa near Harbour Town and a home by the beach may draw different guests at different times of year. We’ll talk through where your property fits, which dates you want to rent, and what those choices could mean for revenue and expenses.</p>
        </article>
        <article className="owner-communication">
          <h3>Communication you can count on</h3>
          <p className="owner-body">Know who to call with questions. Before you decide, we’ll discuss how guest questions, property updates, and decisions that need your input would be handled.</p>
        </article>
        </div>
      </section>

      <section className="owner-getting-started" aria-labelledby="owner-next-title">
        <div className="owner-next owner-wrap">
          <div>
            <p className="owner-eyebrow">Getting started</p>
            <h2 id="owner-next-title">Find out if we’re a fit</h2>
          </div>
          <ol className="owner-steps">
            <li><h3>Tell us about your property</h3><p className="owner-body">Send the address, a few details about your home, and any questions you’d like us to answer.</p></li>
            <li><h3>Talk through the possibilities</h3><p className="owner-body">We’ll discuss your rental goals, the dates you’d like to keep, and what kind of management support you need.</p></li>
            <li><h3>Review the details</h3><p className="owner-body">We’ll explain the services, fees, and terms that would apply to your property so you can decide what makes sense.</p></li>
          </ol>
        </div>
      </section>

      <section className="owner-questions owner-wrap" aria-labelledby="owner-questions-title">
        <div>
          <p className="owner-eyebrow">Questions worth asking</p>
          <h2 id="owner-questions-title">Owner questions</h2>
        </div>
        <div className="owner-question-list">
          {questions.map(([question, answer]) => (
            <details key={question}>
              <summary>{question}<span aria-hidden="true" className="owner-plus" /></summary>
              <p className="owner-body">{answer}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="owner-close" aria-labelledby="owner-close-title">
        <div className="owner-wrap">
          <h2 id="owner-close-title">Let’s talk about your Sea Pines home</h2>
          <p className="owner-body">Whether you’re renting for the first time or thinking about changing managers, tell us what you want from your property. We’ll help you understand the options.</p>
          <a className="owner-button" href="#owner-inquiry" onClick={focusInquiry}>Request a rental review</a>
        </div>
      </section>
    </div>
  );
}

export default function HeritageOwnerReviewPage() {
  const submit = useMutation(api.ownerRentalReviews.submit);
  const { siteSlug } = useSiteFlags();
  useSeo({
    title: "Sea Pines Vacation Rental Management | Heritage Vacations",
    description: "Own a home or villa in Sea Pines? Talk with Heritage Vacations about rental potential, property care, and a management plan that fits how you use your home.",
    noindex: true,
  });
  return <OwnerReviewContent submitReview={(args) => submit({ ...args, siteSlug })} />;
}
