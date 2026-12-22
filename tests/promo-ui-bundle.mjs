// Synthetic browser proof: actual checkout + promo components, mocked external services.
// Run: node tests/promo-ui-bundle.mjs; load output in a browser with promoFixture config.
import { build } from "esbuild";
import { resolve } from "node:path";
await build({
  entryPoints: ["tests/fixtures/promo-ui-entry.tsx"],
  bundle: true, outfile: `${process.env.PROMO_UI_OUT ?? "/tmp/promo-ui"}/bundle.js`, format: "iife", jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  alias: {
    "convex/react": resolve("tests/fixtures/promo-ui-mocks.tsx"),
    "@/lib/siteContext": resolve("tests/fixtures/promo-ui-mocks.tsx"),
    "@/components/checkout/StripePayment": resolve("tests/fixtures/promo-ui-mocks.tsx"),
    "@/lib/stripeJs": resolve("tests/fixtures/promo-ui-mocks.tsx"),
  },
  plugins: [{
    name: "fixture-site-context",
    setup(build) {
      if (process.env.PROMO_CHECKOUT_SOURCE)
        build.onResolve({ filter: /^\.\.\/\.\.\/src\/pages\/CheckoutPage$/ }, () => ({
          path: resolve(process.env.PROMO_CHECKOUT_SOURCE),
        }));
      build.onResolve({ filter: /^\.\/siteContext$/ }, () => ({
        path: resolve("tests/fixtures/promo-ui-mocks.tsx"),
      }));
    },
  }],
});
