import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync, existsSync } from "node:fs";
import { OwnerReviewContent } from "../src/pages/HeritageOwnerReviewPage";

const source = readFileSync("src/pages/HeritageOwnerReviewPage.tsx", "utf8");
const app = readFileSync("src/App.tsx", "utf8");
const css = readFileSync("src/pages/heritage-owner-review.css", "utf8");
const html = renderToStaticMarkup(createElement(OwnerReviewContent, { submitReview: async () => "fixture-inquiry" }));

describe("Heritage restrained owner review", () => {
  test("returns the form to the hero and follows the original section sequence", () => {
    expect(html.indexOf('id="owner-inquiry"')).toBeLessThan(html.indexOf('id="owner-approach"'));
    expect(html.indexOf('id="owner-approach"')).toBeLessThan(html.indexOf('class="owner-getting-started"'));
    expect(html.indexOf('class="owner-getting-started"')).toBeLessThan(html.indexOf('class="owner-questions owner-wrap"'));
    expect(html.match(/<form /g)).toHaveLength(1);
    expect(html.match(/<h1 /g)).toHaveLength(1);
  });
  test("retains the factual positioning, all three topics, and the six owner questions", () => {
    for (const text of ["more than 25 years", "Property care between stays", "A rental plan for your property", "Communication you can count on", "estimate is a projection, not a guarantee"]) {
      expect(html).toContain(text);
    }
    expect(html.match(/<details>/g)).toHaveLength(6);
    expect(html.match(/<summary>/g)).toHaveLength(6);
    expect(html.match(/<li>/g)).toHaveLength(3);
    expect(html).not.toContain("Host &amp; Home");
    expect(html).not.toContain("Island Getaway");
  });
  test("has one rectangular photo, no collage, and no new remote dependencies", () => {
    const images = [...html.matchAll(/<img [^>]*src="([^"]+)"/g)].map(m => m[1]);
    expect(images).toHaveLength(1);
    for (const path of images) {
      expect(path).toEndWith(".webp");
      expect(existsSync(`public${path}`)).toBe(true);
    }
    expect(html).not.toContain("https://");
    expect(html).not.toMatch(/owner-collage|owner-beach|owner-neighborhood|owner-mosaic/);
    expect(css).toContain("*::after { border-radius: 0; }");
    expect(css).not.toMatch(/border-radius:\s*[1-9]|position:\s*absolute.*owner-villa|rotate\(-/);
  });
  test("has a named, validated form with saved-only confirmation and keyboard focus handling", () => {
    expect(html).not.toContain("Nothing entered here is saved or sent.");
    expect(html).toContain('aria-describedby="owner-form-note"');
    expect(html.match(/ required=""/g)).toHaveLength(4);
    expect(html.match(/<input /g)).toHaveLength(8);
    expect(html.match(/<textarea /g)).toHaveLength(1);
    for (const name of ["firstName", "lastName", "email", "phone", "propertyAddress", "bedrooms", "bathrooms", "referralSource", "notes"]) {
      expect(html).toContain(`name="${name}"`);
    }
    expect(source.indexOf("await submitReview(")).toBeLessThan(source.indexOf("form.reset()"));
    expect(source).toContain("Your request could not be saved.");
    expect(source).toContain("Your rental review request has been saved.");
    expect(source).toContain("resultRef.current?.focus()");
    expect(source).toContain("if (submitting.current) return");
    expect(source).toContain("disabled={pending}");
    expect(source).toContain("api.ownerRentalReviews.submit");
    expect(source).not.toContain("api.inquiries.submit)");
    expect(css).toContain("[hidden] { display: none !important; }");
  });
  test("the route is Heritage-only, lazy, data-linked, and noindex", () => {
    expect(app).toContain('const HeritageOwnerReviewPage = lazy(');
    expect(app).toContain('{siteSlug === "heritage" && <Route path="/for-owners"');
    expect(app.indexOf('path="/for-owners"')).toBeLessThan(app.indexOf('path="/:slug"'));
    expect(source).toContain("noindex: true");
    expect(readFileSync("src/components/layout/Header.tsx", "utf8")).not.toContain("/for-owners");
  });
  test("styles remain scoped and include narrower layouts, reduced motion, and visible focus", () => {
    expect(css).toContain("@media (max-width: 800px)");
    expect(css).toContain("@media (max-width: 520px)");
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
    expect(css).toContain(":focus-visible");
    expect(css).toContain("var(--muted-foreground)");
    expect(css).not.toContain("@import");
    expect(source).not.toContain("—");
  });
});
