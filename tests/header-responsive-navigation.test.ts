import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const header = readFileSync("src/components/layout/Header.tsx", "utf8");

test("Heritage uses the expanded menu at lg and the menu button below it", () => {
  expect(header).toContain('spicebush ? "xl:flex" : heritage ? "lg:flex" : "md:flex"');
  expect(header.match(/spicebush \? "xl:hidden" : heritage \? "lg:hidden" : "md:hidden"/g)).toHaveLength(2);
});

test("the Heritage logo cannot shrink to make room for navigation", () => {
  expect(header).toContain('heritage && "shrink-0"');
});

test("both menus keep using the same persisted site-scoped page links", () => {
  expect(header).toContain("useQuery(api.content.listNavPages, { siteSlug })");
  expect(header.match(/navLinks\.map\(/g)).toHaveLength(2);
  expect(header).not.toContain('href: "/for-owners"');
});
