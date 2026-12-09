import { usePublishedProperties } from "@/features/explore/data/live-catalogue";
import { Button } from "@/components/ui/button";
import { StayCard } from "@/features/explore/components/stay-card";
import {
  contactLink,
  filterStays,
  localities,
  searchDefaults,
} from "@/features/explore/domain/inventory";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Building2 } from "lucide-react";
import { useState } from "react";
import { api, submitEnquiry } from "@/features/auth/api";

export function CorporatePage() {
  const { properties } = usePublishedProperties();
  const [team, setTeam] = useState(4);
  const [locality, setLocality] = useState("Bellandur");
  const [show, setShow] = useState(false);
  const [status, setStatus] = useState("");
  const submit = async () => {
    setStatus("Submitting…");
    try {
      const session = await api<{ user: { role: string } }>("/auth/external/session");
      if (session.user.role !== "Customer")
        throw new Error("Sign in with a customer account first.");
      await submitEnquiry({
        kind: "Corporate",
        alias: "Corporate team stay",
        channel: "Web",
        consent: {
          state: "Recorded",
          recordedAt: new Date().toISOString(),
          noticeVersion: "xplore-web-v1",
        },
        preferences: { team, locality },
        intakeKeyDigest: `corporate-${team}-${locality}`,
      });
      setStatus("Enquiry submitted.");
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Submission failed.");
    }
  };
  const search = { ...searchDefaults, q: locality, guests: team };
  const results = filterStays(search, properties);
  return (
    <section className="page-width account-page">
      <span className="eyebrow">xplore for teams</span>
      <h1>One project. A place for everyone.</h1>
      <p className="muted-copy">
        Plan extended stays for your project team. Request a written quote and confirm rooms before
        commitment.
      </p>
      <div className="corporate-layout">
        <div className="corporate-copy">
          <Building2 size={42} className="text-primary" />
          <h2>A working base, not just a room.</h2>
          <p>
            Room allocation, team capacity, workspace and everyday requirements need confirmation
            with Gharpayy. No company account, approval or booking is created here.
          </p>
          <Button variant="link" asChild>
            <Link to="/companies">
              Plan company sponsorship <ArrowRight />
            </Link>
          </Button>
        </div>
        <div className="framed-tool">
          <h2>Find your team’s fit</h2>
          <label className="field-label">
            Team size
            <select value={team} onChange={(e) => setTeam(Number(e.target.value))}>
              {[2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>
                  {n} guests
                </option>
              ))}
            </select>
          </label>
          <label className="field-label">
            Preferred locality
            <select value={locality} onChange={(e) => setLocality(e.target.value)}>
              {localities.map((l) => (
                <option key={l}>{l}</option>
              ))}
            </select>
          </label>
          <Button className="w-full" asChild>
            <a
              href={contactLink(undefined, search, "Corporate team stay")}
              target="_blank"
              rel="noopener noreferrer"
            >
              Request team stays <ArrowRight />
            </a>
          </Button>
          <Button variant="outline" className="w-full mt-3" onClick={() => setShow(true)}>
            Explore team options <ArrowRight />
          </Button>
          <Button variant="outline" className="w-full mt-3" onClick={() => void submit()}>
            {status || "Submit enquiry after sign in"}
          </Button>
        </div>
      </div>
      {show && (
        <section className="mt-10">
          <h2 className="mb-5">Places to discuss with Gharpayy</h2>
          <p className="fine-print mb-5">Team size is a request, not confirmed room capacity.</p>
          <div className="stay-grid">
            {results.map((s) => (
              <StayCard key={s.id} stay={s} search={search} />
            ))}
          </div>
        </section>
      )}
    </section>
  );
}
