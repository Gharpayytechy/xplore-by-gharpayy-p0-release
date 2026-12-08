import { personas } from "@/features/explore/data/personas";
import { extraPurposes } from "@/features/stay-request/domain/requirement";

export const requestPurposes: { slug: string; label: string }[] = [
  ...personas.map((p) => ({ slug: p.slug, label: p.name })),
  ...extraPurposes.map(([slug, label]) => ({ slug, label })),
  { slug: "other", label: "Something else" },
];
