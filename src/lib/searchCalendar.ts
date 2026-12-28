import { capabilitiesFor } from "./siteCapabilities";
import { getAllWeekCalendar, getWeeksForYear } from "./weekCalendar";

export interface CalendarListing {
  propertyId: string;
  weekNumber: number;
  year?: number;
  isAnnual?: boolean;
  listingType: string;
}

/** Restrict presentation as well as inventory, including dual-purpose weeks. */
export function calendarModes(siteSlug: string, listingTypes?: string[]) {
  const caps = capabilitiesFor(siteSlug);
  const rent = !!listingTypes?.includes("rent");
  const buy = !!listingTypes?.includes("buy");
  return {
    rent: caps.rent && (!buy || rent),
    buy: caps.buy && (!rent || buy),
  };
}

/**
 * Use the official Friday calendar, not ISO Monday weeks. Stays are half-open:
 * a Friday checkout must not include the following Friday's week.
 * Availability comes from the same filtered property query as Grid and Map.
 */
export function buildCalendarRows<T extends CalendarListing>(
  listings: T[],
  propertyIds: readonly string[],
  selectedYear: number,
  filters: { checkIn?: string; checkOut?: string; weekNumbers?: number[] },
  modes: { rent: boolean; buy: boolean },
) {
  const { checkIn, checkOut, weekNumbers } = filters;
  const hasDates = !!(checkIn || checkOut);
  const anchorYear = Number((checkIn || checkOut)?.slice(0, 4));
  const lower = checkIn || `${anchorYear}-01-01`;
  const upper = checkOut || `${anchorYear + 1}-01-01`;
  const dates = hasDates
    ? getAllWeekCalendar().filter((w) => w.startDate < upper && w.endDate > lower && lower < upper)
    : getWeeksForYear(selectedYear);
  const ids = new Set(propertyIds);
  const eligible = listings.filter((l) =>
    ids.has(l.propertyId) &&
    ((modes.rent && l.listingType !== "sale") || (modes.buy && l.listingType !== "rent")),
  );
  return dates
    .filter((w) => !weekNumbers?.length || weekNumbers.includes(w.weekNumber))
    .sort((a, b) => a.startDate.localeCompare(b.startDate))
    .map((w) => ({
      ...w,
      listings: eligible.filter((l) =>
        l.weekNumber === w.weekNumber &&
        (l.isAnnual || (l.year ?? selectedYear) === w.year),
      ),
    }));
}
