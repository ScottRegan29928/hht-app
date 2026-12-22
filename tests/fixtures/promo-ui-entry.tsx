import React from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { CheckoutPage } from "../../src/pages/CheckoutPage";
import { StripePayment } from "../../src/components/checkout/StripePayment";
function StripeHarness() {
  const [busy, setBusy] = React.useState(false);
  const [authorized, setAuthorized] = React.useState(false);
  return <div>
    <button disabled={busy}>Edit details</button>
    <p role="status">{authorized ? "Authorized fixture" : busy ? "Busy fixture" : "Idle fixture"}</p>
    <StripePayment publishableKey="fixture" clientSecret="fixture" intentType="setup"
      buttonLabel="Confirm fixture card" email="test@example.com" name="Test Guest"
      onBusyChange={setBusy} onAuthorized={async () => { setAuthorized(true); }} />
  </div>;
}
window.promoCalls = [];
createRoot(document.getElementById("root")!).render(
  window.promoFixture.testStripe ? <StripeHarness /> :
  <MemoryRouter initialEntries={["/checkout?propertyId=p&checkIn=2028-01-07&checkOut=2028-01-08"]}>
    <CheckoutPage />
  </MemoryRouter>,
);
