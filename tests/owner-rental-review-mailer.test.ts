import { describe, expect, test } from "bun:test";
import { notify } from "../convex/ownerRentalReviews";
import { readFileSync } from "node:fs";

describe("owner review mailer, network stub only", () => {
  test("is internal only", () => {
    expect((notify as any).isInternal).toBe(true);
    expect((notify as any).isPublic).toBeUndefined();
  });
  test("uses snapshotted owner recipient, visitor reply-to, escaped HTML, and existing hold", async () => {
    const originalFetch = globalThis.fetch;
    const originalKey = process.env.RESEND_API_KEY;
    const requests: any[] = [];
    globalThis.fetch = (async (_url: any, options: any) => {
      requests.push(JSON.parse(options.body));
      return { ok: true };
    }) as any;
    process.env.RESEND_API_KEY = "synthetic-test-key-not-a-credential";
    const args = {
      inquiryId: "synthetic", routedTo: "owner-team@example.com", type: "rental_review",
      siteSlug: "heritage", name: '<img src=x onerror="bad()">',
      email: "visitor@example.com", phone: "<script>phone</script>",
      message: 'Property: <script>alert("x")</script> & details',
    };
    try {
      await (notify as any)._handler({}, args);
      expect(requests).toHaveLength(1);
      expect(requests[0].to).toEqual(["owner-team@example.com"]);
      expect(requests[0].reply_to).toBe("visitor@example.com");
      expect(requests[0].html).not.toContain("<script>");
      expect(requests[0].html).not.toContain("<img");
      expect(requests[0].html).toContain("&lt;script&gt;");
      expect(requests[0].html).toContain("&amp; details");
      expect(requests[0].html).toContain("Owner rental review");
      // Handler-level defense remains the same central gate, even though the
      // registered job validator only admits literal Heritage scope.
      await (notify as any)._handler({}, { ...args, siteSlug: "spicebush" });
      expect(requests).toHaveLength(1);
    } finally {
      globalThis.fetch = originalFetch;
      if (originalKey === undefined) delete process.env.RESEND_API_KEY;
      else process.env.RESEND_API_KEY = originalKey;
    }
  });
  test("legacy submit still has its own type validator and no owner config reads", () => {
    const legacy = readFileSync("convex/inquiries.ts", "utf8");
    expect(legacy).not.toContain("rental_review");
    expect(legacy).not.toContain("ownerInquiryEmail");
    expect(legacy).not.toContain("ownerRentalReviews");
  });
});
