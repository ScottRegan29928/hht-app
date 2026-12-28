import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { buildCalendarRows, calendarModes } from "../src/lib/searchCalendar";

const listings = [
  { propertyId: "available", weekNumber: 51, listingType: "both", isAnnual: true },
  { propertyId: "available", weekNumber: 52, listingType: "both", isAnnual: true },
  { propertyId: "booked", weekNumber: 51, listingType: "rent", isAnnual: true },
  { propertyId: "sale", weekNumber: 51, listingType: "sale", isAnnual: true },
];
const rent = calendarModes("heritage", ["rent"]);

describe("search calendar", () => {
  test("Heritage never presents sales, including dual-purpose inventory", () => {
    expect(rent).toEqual({ rent: true, buy: false });
    expect(calendarModes("heritage", ["rent", "buy"])).toEqual(rent);
    expect(calendarModes("mhht", ["buy"])).toEqual({ rent: false, buy: true });
    expect(calendarModes("spicebush")).toEqual({ rent: true, buy: true });
    expect(calendarModes("swallowtail", ["rent"])).toEqual(rent);
  });
  test("selected cross-year stay only shows overlapping official Friday weeks", () => {
    const rows = buildCalendarRows(listings, ["available", "sale"], 2026,
      { checkIn: "2026-12-29", checkOut: "2027-01-04" }, rent);
    expect(rows.map((r) => [r.year, r.weekNumber, r.startDate, r.endDate])).toEqual([
      [2026, 51, "2026-12-25", "2027-01-01"],
      [2026, 52, "2027-01-01", "2027-01-08"],
    ]);
    expect(rows.map((r) => r.listings.map((l) => l.propertyId))).toEqual([["available"], ["available"]]);
  });
  test("checkout boundary excludes following week; check-in excludes prior week", () => {
    const rows = buildCalendarRows(listings, ["available"], 2027,
      { checkIn: "2027-01-01", checkOut: "2027-01-08" }, rent);
    expect(rows.map((r) => r.weekNumber)).toEqual([52]);
  });
  test("year switch updates totals and includes 2027 week 53", () => {
    const specific = [
      { propertyId: "p", weekNumber: 53, listingType: "both", year: 2027 },
      { propertyId: "p", weekNumber: 1, listingType: "both", year: 2026 },
    ];
    const rows = buildCalendarRows(specific, ["p"], 2027, {}, rent);
    expect(rows).toHaveLength(53);
    expect(rows.flatMap((r) => r.listings)).toEqual([specific[0]]);
    expect(rows.at(-1)?.startDate).toBe("2028-01-07");
  });
  test("single-ended dates are bounded and invalid or empty availability stays empty", () => {
    const from = buildCalendarRows(listings, ["available"], 2026, { checkIn: "2026-12-29" }, rent);
    expect(from.map((r) => r.weekNumber)).toEqual([51]);
    const until = buildCalendarRows(listings, [], 2026, { checkOut: "2027-01-04" }, rent);
    expect(until.every((r) => r.listings.length === 0)).toBe(true);
    expect(buildCalendarRows(listings, ["available"], 2026,
      { checkIn: "2027-01-08", checkOut: "2027-01-01" }, rent)).toEqual([]);
  });
  test("week filter and annual/year-specific listings remain respected", () => {
    const rows = buildCalendarRows(listings, ["available"], 2026, { weekNumbers: [52] }, rent);
    expect(rows).toHaveLength(1);
    expect(rows[0].listings).toHaveLength(1);
  });
  test("UI uses filtered property IDs and gates every price and legend", () => {
    const page = readFileSync("src/pages/SearchPage.tsx", "utf8");
    const view = readFileSync("src/components/search/CalendarView.tsx", "utf8");
    expect(page).toContain("matchingPropertyIds={properties?.map");
    expect(view).toContain('{showBuy && <span');
    expect(view).toContain('{showRent && <span');
    expect(view).toContain('{modes.buy && <span');
    expect(view).not.toContain("weekToDateRange");
  });
});
