import type { Requirement } from "@/features/stay-request/domain/requirement";
import { addNights } from "@/lib/stay-dates";

/** Context-specific optional question; answers map onto existing requirement fields, never new sensitive ones. */
export type ConditionalField = "office" | "campus" | "workplace" | "group" | "family";

export const conditionalFields: Record<
  ConditionalField,
  { label: string; hint: string; target: "landmark" | "units" | "guests" }
> = {
  office: {
    label: "Interview office or area (optional)",
    hint: "Helps us suggest an easy commute.",
    target: "landmark",
  },
  campus: {
    label: "College, campus or exam centre (optional)",
    hint: "Name or area only.",
    target: "landmark",
  },
  workplace: {
    label: "Workplace or office (optional)",
    hint: "Company area or tech park.",
    target: "landmark",
  },
  group: { label: "Rooms / beds needed (optional)", hint: "A whole number.", target: "units" },
  family: {
    label: "How many family members will stay?",
    hint: "Include yourself.",
    target: "guests",
  },
};

export interface Scenario {
  id: string;
  group: "purpose" | "availability";
  title: string;
  helper: string;
  icon: string;
  purpose?: string;
  conditional?: ConditionalField;
  /** Static preset; dates are computed at open time (IST) and never imply availability. */
  preset?: Partial<Requirement>;
  dates?: "today" | "tomorrow";
}

export const scenarios: Scenario[] = [
  {
    id: "new-job",
    group: "purpose",
    title: "Joining a new job",
    helper: "Settle in near your office before your first day.",
    icon: "BriefcaseBusiness",
    purpose: "relocating-employee",
    conditional: "workplace",
    preset: { nights: 14 },
  },
  {
    id: "interview",
    group: "purpose",
    title: "Interview / job search",
    helper: "A short base while you meet companies.",
    icon: "Search",
    purpose: "job-search",
    conditional: "office",
    preset: { nights: 7 },
  },
  {
    id: "internship",
    group: "purpose",
    title: "Internship",
    helper: "Weeks-long stay close to your internship.",
    icon: "GraduationCap",
    purpose: "internship",
    conditional: "workplace",
  },
  {
    id: "student",
    group: "purpose",
    title: "Student / admission / exam",
    helper: "Near campus or your exam centre.",
    icon: "BookOpen",
    purpose: "student-exams",
    conditional: "campus",
  },
  {
    id: "business",
    group: "purpose",
    title: "Business visit",
    helper: "Meetings, clients or a founder trip.",
    icon: "Handshake",
    purpose: "business-travel",
    conditional: "workplace",
  },
  {
    id: "project",
    group: "purpose",
    title: "Project, training or conference",
    helper: "A stay sized to your assignment.",
    icon: "Presentation",
    purpose: "training-conference",
    conditional: "workplace",
  },
  {
    id: "remote",
    group: "purpose",
    title: "Remote work",
    helper: "Good Wi-Fi and a desk, preferences confirmed by the team.",
    icon: "Laptop",
    purpose: "remote-work",
  },
  {
    id: "relocation",
    group: "purpose",
    title: "Relocation / house hunting",
    helper: "A furnished base while you find a permanent home.",
    icon: "House",
    purpose: "house-hunting",
    conditional: "workplace",
    preset: { nights: 14 },
  },
  {
    id: "between-homes",
    group: "purpose",
    title: "Between homes",
    helper: "Renovating or waiting for a new lease.",
    icon: "ArrowLeftRight",
    purpose: "between-homes",
  },
  {
    id: "family-visit",
    group: "purpose",
    title: "Family visit",
    helper: "Space for the people visiting with you.",
    icon: "Users",
    purpose: "family-visit",
    conditional: "family",
  },
  {
    id: "caregiver",
    group: "purpose",
    title: "Caregiver / attendant",
    helper: "Staying near someone you support. No medical details needed.",
    icon: "HeartHandshake",
    purpose: "caregiver-visitor",
  },
  {
    id: "nri",
    group: "purpose",
    title: "Returning NRI",
    helper: "A soft landing back in Bengaluru.",
    icon: "Plane",
    purpose: "returning-expat",
  },
  {
    id: "leisure",
    group: "purpose",
    title: "Extended leisure",
    helper: "Weeks to explore the city at your pace.",
    icon: "TreePalm",
    purpose: "extended-leisure",
  },
  {
    id: "today",
    group: "availability",
    title: "Need a stay today",
    helper: "Check-in set to today (IST); availability isn’t guaranteed.",
    icon: "Zap",
    dates: "today",
  },
  {
    id: "tomorrow",
    group: "availability",
    title: "Arriving tomorrow",
    helper: "Check-in set to tomorrow (IST); availability isn’t guaranteed.",
    icon: "Sunrise",
    dates: "tomorrow",
  },
  {
    id: "this-week",
    group: "availability",
    title: "Arriving this week",
    helper: "Pick your date in the next step.",
    icon: "CalendarDays",
  },
  {
    id: "planned",
    group: "availability",
    title: "Planned future arrival",
    helper: "You know your dates.",
    icon: "CalendarCheck",
  },
  {
    id: "flexible",
    group: "availability",
    title: "Flexible dates",
    helper: "Tell us roughly how long.",
    icon: "CalendarRange",
    preset: { flexibleDates: true },
  },
  {
    id: "short",
    group: "availability",
    title: "5–7 nights",
    helper: "A short stay.",
    icon: "Moon",
    preset: { nights: 7 },
  },
  {
    id: "fortnight",
    group: "availability",
    title: "14-night relocation",
    helper: "Two weeks to settle in.",
    icon: "Luggage",
    preset: { nights: 14 },
  },
  {
    id: "month",
    group: "availability",
    title: "28-night month",
    helper: "1 month = 28 nights.",
    icon: "CalendarClock",
    preset: { nights: 28 },
  },
  {
    id: "group",
    group: "availability",
    title: "Multiple rooms / group",
    helper: "For teams, friends or cohorts.",
    icon: "UsersRound",
    conditional: "group",
  },
  {
    id: "low-deposit",
    group: "availability",
    title: "Low deposit",
    helper: "At selected properties; amount in your written quote.",
    icon: "Wallet",
    preset: { lowDeposit: true },
  },
  {
    id: "budget",
    group: "availability",
    title: "Budget stay",
    helper: "Tell us a comfortable daily budget.",
    icon: "PiggyBank",
  },
  {
    id: "girls",
    group: "availability",
    title: "Girls’ stay",
    helper: "Women-only options.",
    icon: "UserRound",
    preset: { category: "Girls / women-only" },
  },
  {
    id: "boys",
    group: "availability",
    title: "Boys’ stay",
    helper: "Men-only options.",
    icon: "UserRound",
    preset: { category: "Boys / men-only" },
  },
  {
    id: "coliving",
    group: "availability",
    title: "Co-living",
    helper: "Shared spaces, your own routine.",
    icon: "Sofa",
    preset: { category: "Co-living" },
  },
  {
    id: "studio",
    group: "availability",
    title: "Studio",
    helper: "A compact place of your own.",
    icon: "DoorOpen",
    preset: { accommodation: "Studio" },
  },
  {
    id: "1bhk",
    group: "availability",
    title: "1 BHK",
    helper: "Separate bedroom and living space.",
    icon: "Building",
    preset: { accommodation: "1 BHK" },
  },
  {
    id: "2bhk",
    group: "availability",
    title: "2 BHK",
    helper: "Room for two or a small family.",
    icon: "Building2",
    preset: { accommodation: "2 BHK" },
  },
  {
    id: "family-stay",
    group: "availability",
    title: "Family stay",
    helper: "Family-friendly is a preference we check.",
    icon: "Users",
    conditional: "family",
    preset: { accommodation: "2 BHK" },
  },
  {
    id: "private",
    group: "availability",
    title: "Private room",
    helper: "Your own room.",
    icon: "BedSingle",
    preset: { accommodation: "Private room" },
  },
  {
    id: "shared",
    group: "availability",
    title: "Shared room",
    helper: "Share a room, lower cost.",
    icon: "BedDouble",
    preset: { accommodation: "Shared room" },
  },
  {
    id: "food",
    group: "availability",
    title: "Kitchen / food preference",
    helper: "Meals or a kitchen — tell us which.",
    icon: "UtensilsCrossed",
    preset: { meal: "Meals included" },
  },
  {
    id: "unsure",
    group: "availability",
    title: "Unsure / need help",
    helper: "Answer what you can; the team helps with the rest.",
    icon: "CircleQuestionMark",
  },
];

export const scenarioById = (id?: string) => scenarios.find((s) => s.id === id);

/** Persona page slug → registry scenario. */
export const personaScenario: Record<string, string> = {
  "relocating-employee": "new-job",
  internship: "internship",
  "short-course": "student",
  "project-assignment": "project",
  "remote-worker": "remote",
  "business-visitor": "business",
  "house-hunting": "relocation",
  "between-homes": "between-homes",
  "family-visit": "family-visit",
  "caregiver-visitor": "caregiver",
  "returning-expat": "nri",
  "extended-leisure": "leisure",
};

export function istToday(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function applyScenario(
  base: Requirement,
  sc: Scenario | undefined,
  now = new Date(),
): Requirement {
  if (!sc) return base;
  const today = istToday(now);
  const from =
    sc.dates === "today" ? today : sc.dates === "tomorrow" ? addNights(today, 1) : base.from;
  return {
    ...base,
    ...sc.preset,
    ...(sc.purpose ? { purpose: sc.purpose } : {}),
    from,
    scenario: sc.title,
  };
}

export type StepId = "scenario" | "basics" | "stay" | "review";

export function stepsFor(scenarioId?: string): StepId[] {
  return scenarioById(scenarioId)
    ? ["basics", "stay", "review"]
    : ["scenario", "basics", "stay", "review"];
}
