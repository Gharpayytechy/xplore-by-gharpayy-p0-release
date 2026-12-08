import { stayHereVariants } from "@/features/stay-request/domain/variants";
import { Link } from "@tanstack/react-router";
import { Check } from "lucide-react";

export function StayHereHub() {
  return (
    <div className="sr-page">
      <main className="page-width sh-hub">
        <span className="hero-kicker">CAMPAIGN VARIANTS</span>
        <h1>Stay Here landing versions</h1>
        <ul className="sh-hub-list">
          <li>
            <Link to="/stay-request">
              <strong>Original</strong>
              <span>/stay-request — full requirement form</span>
            </Link>
          </li>
          {stayHereVariants.map((v) => (
            <li key={v.id}>
              <Link to={v.path}>
                <strong>{v.name}</strong>
                <span>
                  {v.path} — {v.summary}
                </span>
              </Link>
            </li>
          ))}
        </ul>
        <p className="fine-print">
          <Check aria-hidden /> All versions are listing-free and open WhatsApp only when tapped.
        </p>
      </main>
    </div>
  );
}
