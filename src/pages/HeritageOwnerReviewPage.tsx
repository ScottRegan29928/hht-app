import { useEffect, useRef, useState, type FormEvent } from "react";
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

/** Presentation only: deliberately no endpoint, field names, or persistence. */
export function OwnerReviewContent() {
  const [sent, setSent] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (sent) resultRef.current?.focus();
  }, [sent]);

  function showConfirmation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    event.currentTarget.reset();
    setSent(true);
  }

  function focusInquiry() {
    requestAnimationFrame(() => {
      if (sent) resultRef.current?.focus({ preventScroll: true });
      else formRef.current?.querySelector("input")?.focus({ preventScroll: true });
    });
  }

  function resetPreview() {
    setSent(false);
    requestAnimationFrame(() => formRef.current?.querySelector("input")?.focus());
  }

  return (
    <div className="heritage-owner-review">
      <section className="owner-hero owner-wrap" aria-labelledby="owner-title">
        <div className="owner-hero-copy">
          <p className="owner-eyebrow">Sea Pines vacation rental management</p>
          <h1 id="owner-title">A local team for the home you love in Sea Pines</h1>
          <p className="owner-hero-intro">Rent your Hilton Head Island home with a team that knows the neighborhood. Heritage Vacations works with The Club Group, which has managed properties in Sea Pines for more than 25 years. Let’s talk about what your home could earn, how it would be cared for, and how to keep the dates you want for yourself.</p>
          <a className="owner-button" href="#owner-inquiry" onClick={focusInquiry}>Request a rental review <span aria-hidden="true">↗</span></a>
          <a className="owner-text-link" href="#owner-approach">Explore the Heritage approach <span aria-hidden="true">↓</span></a>
        </div>
        <div className="owner-collage">
          <img className="owner-villa" src="/hero/hv/slide6-villa.webp" alt="A bright villa living room opening onto a balcony" width="720" height="820" fetchPriority="high" />
          <figure className="owner-beach">
            <img src="/hero/hv/slide3-beach.webp" alt="The beach on Hilton Head Island" width="460" height="340" />
            <figcaption>Room for your time here, too.</figcaption>
          </figure>
          <p className="owner-place">Sea Pines <span>Hilton Head Island</span></p>
        </div>
      </section>

      <section id="owner-approach" className="owner-mosaic owner-wrap" aria-labelledby="owner-approach-title">
        <div className="owner-mosaic-intro">
          <p className="owner-eyebrow">Made for your home</p>
          <h2 id="owner-approach-title">There’s more than one side to a good rental plan.</h2>
          <p className="owner-body">Whether you’re renting for the first time or thinking about changing managers, tell us what you want from your property. We’ll help you understand the options.</p>
        </div>
        <figure className="owner-neighborhood">
          <img src="/hero/hv/slide1-lighthouse.webp" alt="Harbour Town Lighthouse and the marina in Sea Pines" width="640" height="520" loading="lazy" />
          <figcaption>A conversation grounded in Sea Pines.</figcaption>
        </figure>
        <article className="owner-care">
          <img src="/hero/hv/slide2-bedroom.webp" alt="A light-filled vacation villa bedroom" width="640" height="480" loading="lazy" />
          <div>
            <p className="owner-eyebrow">The home itself</p>
            <h3>Property care between stays</h3>
            <p className="owner-body">Find out how housekeeping and maintenance are coordinated, who handles issues between guests, and when you’ll be asked to approve work.</p>
          </div>
        </article>
        <article className="owner-rental">
          <p className="owner-eyebrow">The rental picture</p>
          <h3>A rental plan for your property</h3>
          <p className="owner-body">A villa near Harbour Town and a home by the beach may draw different guests at different times of year. We’ll talk through where your property fits, which dates you want to rent, and what those choices could mean for revenue and expenses.</p>
        </article>
        <article className="owner-communication">
          <p className="owner-eyebrow">The people behind it</p>
          <h3>Communication you can count on</h3>
          <p className="owner-body">Know who to call with questions. Before you decide, we’ll discuss how guest questions, property updates, and decisions that need your input would be handled.</p>
        </article>
      </section>

      <section className="owner-questions owner-wrap" aria-labelledby="owner-questions-title">
        <div>
          <p className="owner-eyebrow">On your mind</p>
          <h2 id="owner-questions-title">Your home.<br />Your questions.</h2>
          <a className="owner-text-link" href="#owner-inquiry" onClick={focusInquiry}>Let’s talk it through <span aria-hidden="true">↗</span></a>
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

      <section id="owner-inquiry" className="owner-inquiry owner-wrap" aria-labelledby="owner-inquiry-title">
        <div className="owner-next">
          <p className="owner-eyebrow">A place to begin</p>
          <h2 id="owner-inquiry-title">Let’s talk about your Sea Pines home.</h2>
          <p className="owner-body">A rental review is a conversation, not a commitment. Here’s how we’ll find out if we’re a fit.</p>
          <ol className="owner-steps">
            <li><h3>Tell us about your property</h3><p className="owner-body">Send the address, a few details about your home, and any questions you’d like us to answer.</p></li>
            <li><h3>Talk through the possibilities</h3><p className="owner-body">We’ll discuss your rental goals, the dates you’d like to keep, and what kind of management support you need.</p></li>
            <li><h3>Review the details</h3><p className="owner-body">We’ll explain the services, fees, and terms that would apply to your property so you can decide what makes sense.</p></li>
          </ol>
        </div>
        <div className="owner-form-card">
          <h3>Request a rental review</h3>
          <p className="owner-form-intro">Tell us a little about your property. We’ll follow up to discuss your goals and whether our rental management program is a fit.</p>
          <p className="owner-preview-note" id="owner-preview-note">Review preview. Nothing entered here is saved or sent.</p>
          <form ref={formRef} hidden={sent} onSubmit={showConfirmation} aria-label="Request a rental review" aria-describedby="owner-preview-note owner-form-note">
            <div className="owner-fields">
              <label>First name *<input type="text" autoComplete="given-name" required maxLength={100} /></label>
              <label>Last name *<input type="text" autoComplete="family-name" required maxLength={100} /></label>
              <label>Email *<input type="email" autoComplete="email" required maxLength={254} /></label>
              <label>Phone <small>(optional)</small><input type="tel" autoComplete="tel" maxLength={40} /></label>
              <label className="owner-wide">Property address *<input type="text" autoComplete="street-address" required maxLength={300} /></label>
              <label>Bedrooms <small>(optional)</small><input type="number" min="0" max="30" step="1" /></label>
              <label>Bathrooms <small>(optional)</small><input type="number" min="0" max="30" step="0.5" /></label>
              <label className="owner-wide">How did you hear about us? <small>(optional)</small><input type="text" maxLength={200} /></label>
              <label className="owner-wide">Anything else you’d like us to know? <small>(optional)</small><textarea rows={2} maxLength={1000} /></label>
            </div>
            <button className="owner-button" type="submit">Request a rental review <span aria-hidden="true">↗</span></button>
            <p id="owner-form-note" className="owner-form-note">Your details are used to respond to your inquiry. This is not a management agreement.</p>
          </form>
          <div className="owner-result" hidden={!sent} tabIndex={-1} ref={resultRef} role="status">
            <h4>Preview complete</h4>
            <p>No request was sent. Nothing entered here was saved.</p>
            <button type="button" className="owner-button" onClick={resetPreview}>Reset preview form</button>
          </div>
        </div>
      </section>
    </div>
  );
}

export default function HeritageOwnerReviewPage() {
  useSeo({
    title: "Sea Pines Vacation Rental Management | Heritage Vacations",
    description: "Own a home or villa in Sea Pines? Talk with Heritage Vacations about rental potential, property care, and a management plan that fits how you use your home.",
    noindex: true,
  });
  return <OwnerReviewContent />;
}
