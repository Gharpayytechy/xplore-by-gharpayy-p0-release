import { RequestIcon } from "@/features/stay-request/components/request-icon";
import type { Scenario } from "@/features/stay-request/domain/wizard-scenarios";
import { ArrowRight } from "lucide-react";

/** Scenario card that opens the wizard preselected (no external navigation). */
export function ScenarioCard({
  scenario,
  onOpen,
}: {
  scenario: Scenario;
  onOpen: (id: string) => void;
}) {
  return (
    <button type="button" className="xw-card" onClick={() => onOpen(scenario.id)}>
      <RequestIcon name={scenario.icon} />
      <span>
        <strong>{scenario.title}</strong>
        <small>{scenario.helper}</small>
      </span>
      <ArrowRight aria-hidden className="xw-arrow" />
    </button>
  );
}
