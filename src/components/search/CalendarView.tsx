import { useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { Link } from "react-router-dom";
import { Calendar } from "lucide-react";
import { cn } from "@/lib/utils";
import { useMemo, useState } from "react";
import { useSiteFlags } from "@/lib/siteContext";
import { buildCalendarRows, calendarModes } from "@/lib/searchCalendar";

interface CalendarViewProps {
  searchArgs: Record<string, unknown>;
  matchingPropertyIds: string[] | undefined;
}

function formatDate(iso: string): string {
  return new Date(iso + "T12:00:00").toLocaleDateString("en-US", {
    month: "short", day: "numeric", year: "numeric",
  });
}

// Whitelist query arguments. Dates are applied to official calendar rows below;
// matchingPropertyIds also applies live stay availability from properties.search.
const CALENDAR_ARG_KEYS = [
  "communitySlugs", "weekNumbers", "bedroomValues", "listingTypes",
  "amenities", "amenityMode", "q", "minSleeps",
] as const;

export function CalendarView({ searchArgs, matchingPropertyIds }: CalendarViewProps) {
  const { siteSlug } = useSiteFlags();
  const calendarArgs: Record<string, unknown> = { siteSlug };
  for (const k of CALENDAR_ARG_KEYS) {
    if (searchArgs[k] !== undefined) calendarArgs[k] = searchArgs[k];
  }
  const calendarWeeks = useQuery(api.properties.searchWeeksForCalendar, calendarArgs as any);
  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const checkIn = searchArgs.checkIn as string | undefined;
  const checkOut = searchArgs.checkOut as string | undefined;
  const hasDates = !!(checkIn || checkOut);
  const modes = calendarModes(siteSlug, searchArgs.listingTypes as string[] | undefined);
  const rows = useMemo(() => buildCalendarRows(
    calendarWeeks ?? [], matchingPropertyIds ?? [], selectedYear,
    { checkIn, checkOut, weekNumbers: searchArgs.weekNumbers as number[] | undefined }, modes,
  ), [calendarWeeks, matchingPropertyIds, selectedYear, checkIn, checkOut,
    searchArgs.weekNumbers, modes.rent, modes.buy]);

  if (calendarWeeks === undefined || matchingPropertyIds === undefined) {
    return (
      <div className="space-y-3" aria-label="Loading calendar">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="h-16 bg-muted rounded-xl animate-pulse" />
        ))}
      </div>
    );
  }

  const totalListings = rows.reduce((total, row) => total + row.listings.length, 0);
  const weeksWithListings = rows.filter((row) => row.listings.length > 0).length;

  return (
    <div className="space-y-5" data-testid="search-calendar">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {hasDates ? (
          <p className="text-sm font-medium">Selected travel dates</p>
        ) : (
          <div className="flex items-center gap-2 bg-muted rounded-lg p-1">
            {[currentYear, currentYear + 1].map((y) => (
              <button key={y} onClick={() => setSelectedYear(y)}
                aria-pressed={selectedYear === y}
                className={cn("px-3 py-1.5 rounded-md text-sm font-medium transition-colors",
                  selectedYear === y ? "bg-background shadow text-foreground" : "text-muted-foreground hover:text-foreground")}>
                {y}
              </button>
            ))}
          </div>
        )}
        <p className="text-sm text-muted-foreground" data-testid="calendar-count">
          {totalListings} {totalListings === 1 ? "listing" : "listings"} across{" "}
          {weeksWithListings} {weeksWithListings === 1 ? "week" : "weeks"}
        </p>
      </div>

      <div className="flex items-center gap-4 text-xs text-muted-foreground">
        {modes.rent && <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-blue-500/20 border border-blue-500/30" />Rent
        </span>}
        {modes.buy && <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-purple-500/20 border border-purple-500/30" />Sale
        </span>}
        {modes.rent && modes.buy && <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-teal-500/20 border border-teal-500/30" />Rent &amp; Sale
        </span>}
      </div>

      {totalListings > 0 && <div className="space-y-0">
        {rows.map((row, i) => {
          const month = row.startDate.slice(0, 7);
          const firstOfMonth = i === 0 || rows[i - 1].startDate.slice(0, 7) !== month;
          return (
            <div key={`${row.year}-${row.weekNumber}`} data-calendar-week={row.startDate}
              data-calendar-end={row.endDate}>
              {firstOfMonth && <div className="flex items-center gap-3 pt-4 pb-2">
                <h3 className="text-sm font-bold text-foreground uppercase tracking-wider">
                  {new Date(row.startDate + "T12:00:00").toLocaleDateString("en-US", { month: "long", year: "numeric" })}
                </h3>
                <div className="flex-1 h-px bg-border" />
              </div>}
              <div className="border-b border-border/50">
                <div className="flex items-center gap-3 py-3 pr-4">
                  <span className={cn("w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold",
                    row.listings.length ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground")}>
                    {row.weekNumber}
                  </span>
                  <div className="text-xs text-muted-foreground">{formatDate(row.startDate)} – {formatDate(row.endDate)}</div>
                </div>
                <div className="min-w-0 pb-3 space-y-2">
                  {row.listings.map((l, idx) => {
                    const showRent = modes.rent && l.listingType !== "sale";
                    const showBuy = modes.buy && l.listingType !== "rent";
                    return (
                      <Link key={`${l.propertyId}-${idx}`} to={`/property/${l.propertySlug}`}
                        className={cn("flex w-full items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all hover:shadow-sm",
                          showRent && showBuy
                            ? "bg-teal-50 border-teal-200 text-teal-800 dark:bg-teal-950/40 dark:border-teal-800 dark:text-teal-300"
                            : showBuy
                              ? "bg-purple-50 border-purple-200 text-purple-800 dark:bg-purple-950/40 dark:border-purple-800 dark:text-purple-300"
                              : "bg-blue-50 border-blue-200 text-blue-800 dark:bg-blue-950/40 dark:border-blue-800 dark:text-blue-300")}>
                        {l.photoUrl && <img src={l.photoUrl} alt="" className="w-6 h-6 rounded object-cover" />}
                        <span className="truncate">{l.propertyAddress}</span>
                        <span className="text-[10px] opacity-70 ml-auto hidden sm:inline">{l.communityName}</span>
                        {showBuy && <span className="font-bold shrink-0" data-price-kind="sale">
                          {l.price ? `$${l.price.toLocaleString()}` : "Contact for pricing"}
                        </span>}
                        {showRent && <span className="font-bold shrink-0" data-price-kind="rent">
                          {l.rentPrice ? `$${l.rentPrice.toLocaleString()}/wk` : "Contact for pricing"}
                        </span>}
                      </Link>
                    );
                  })}
                  {row.listings.length === 0 && <span className="text-xs text-muted-foreground/50">No listings this week</span>}
                </div>
              </div>
            </div>
          );
        })}
      </div>}

      {totalListings === 0 && <div className="text-center py-16">
        <Calendar className="w-12 h-12 text-muted-foreground/30 mx-auto mb-4" />
        <h3 className="text-lg font-semibold">No weeks available</h3>
        <p className="mt-2 text-sm text-muted-foreground max-w-sm mx-auto">
          No available weeks match your current filters. Try adjusting your search.
        </p>
      </div>}
    </div>
  );
}
