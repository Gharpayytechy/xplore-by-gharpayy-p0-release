import { Button } from "@/components/ui/button";
import { contactLink, type SearchValues, type Stay } from "@/features/explore/domain/inventory";
import { ArrowRight } from "lucide-react";
import { api, saveEnquiryDraft, submitEnquiry } from "@/features/auth/api";
import { useState } from "react";

export function RequestAction({
  stay,
  search,
  error = "",
  onInvalid,
  className = "",
  purpose = "",
  funding = "",
  allowance,
}: {
  stay?: Stay;
  search?: SearchValues;
  error?: string;
  onInvalid?: () => void;
  className?: string;
  purpose?: string;
  funding?: string;
  allowance?: number;
}) {
  const [status, setStatus] = useState("");
  const tourKind = purpose.toLowerCase().includes("virtual")
    ? "VirtualTour"
    : purpose.toLowerCase().includes("tour")
      ? "InPersonTour"
      : undefined;
  const submit = async () => {
    if (!tourKind) return;
    setStatus("Submitting…");
    const draft = {
      kind: tourKind as "VirtualTour" | "InPersonTour",
      alias: purpose || "Tour enquiry",
      channel: "Web" as const,
      consent: {
        state: "Recorded" as const,
        recordedAt: new Date().toISOString(),
        noticeVersion: "xplore-web-v1",
      },
      preferences: { property: stay?.name, checkIn: search?.from, checkOut: search?.to },
      intakeKeyDigest: `tour-${tourKind}-${stay?.id ?? "general"}-${search?.from ?? ""}`,
    };
    try {
      const session = await api<{ user: { role: string } }>("/auth/external/session");
      if (session.user.role !== "Customer")
        throw new Error("Sign in with a customer account first.");
      await submitEnquiry(draft);
      setStatus("Enquiry submitted.");
    } catch (e) {
      saveEnquiryDraft(draft, window.location.pathname + window.location.search);
      window.location.assign(
        `/login?returnTo=${encodeURIComponent(window.location.pathname + window.location.search)}`,
      );
    }
  };
  return (
    <>
      <Button asChild className={className}>
        <a
          href={contactLink(stay, search, purpose, funding, allowance)}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(event) => {
            if (error) {
              event.preventDefault();
              onInvalid?.();
            }
          }}
        >
          Request this stay <ArrowRight />
        </a>
      </Button>
      {tourKind && (
        <Button type="button" variant="outline" onClick={() => void submit()}>
          {status || "Submit enquiry after sign in"}
        </Button>
      )}
    </>
  );
}
