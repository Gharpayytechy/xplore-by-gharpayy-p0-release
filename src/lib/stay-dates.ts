import { addDays, differenceInCalendarDays, format, isValid, parseISO, startOfDay } from "date-fns";
export const stayConfig = {
  minimumNights: 5,
  maximumNights: 28,
  presets: [5, 7, 14, 21, 28],
} as const;

export function addNights(from: string, count: number) {
  const start = parseISO(from);
  return isValid(start) && Number.isInteger(count) ? iso(addDays(start, count)) : "";
}

export const iso = (d: Date) => format(d, "yyyy-MM-dd");

export function nights(from: string, to: string) {
  const a = parseISO(from),
    b = parseISO(to);
  return isValid(a) && isValid(b) ? differenceInCalendarDays(b, a) : 0;
}

export function dateError(
  from: string,
  to: string,
  minimum: number = stayConfig.minimumNights,
  today = iso(new Date()),
) {
  if (!from && !to) return "Choose a check-in date.";
  if (!from || !to) return "Choose both check-in and check-out dates.";
  const a = parseISO(from),
    b = parseISO(to);
  if (!isValid(a) || !isValid(b) || iso(a) !== from || iso(b) !== to) return "Enter valid dates.";
  if (a < startOfDay(parseISO(today))) return "Check-in cannot be in the past.";
  if (b <= a) return "Check-out must be after check-in.";
  const count = nights(from, to);
  if (count < minimum)
    return `Extended stays start at ${minimum} nights. Add ${minimum - count} more nights.`;
  if (count > stayConfig.maximumNights)
    return `Extended stays run to ${stayConfig.maximumNights} nights. ${count} nights is too long.`;
  return "";
}

export const today = () => format(new Date(), "yyyy-MM-dd");

export function days(from: string, to: string): string[] {
  if (
    !isValid(parseISO(from)) ||
    !isValid(parseISO(to)) ||
    nights(from, to) < 1 ||
    nights(from, to) > 366
  )
    return [];
  return Array.from({ length: nights(from, to) }, (_, i) => addNights(from, i));
}

export function validDate(value: string) {
  const d = parseISO(value);
  return isValid(d) && format(d, "yyyy-MM-dd") === value;
}
