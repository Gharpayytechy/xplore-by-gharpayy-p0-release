import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { WizardSteps } from "@/features/stay-request/components/wizard-steps";
import { requestPurposes } from "@/features/stay-request/data/request-purposes";
import {
  type Requirement,
  blankRequirement,
  buildRequirementUrl,
  optionalRequirementErrors,
} from "@/features/stay-request/domain/requirement";
import { type VariantId, buildChatUrl } from "@/features/stay-request/domain/variants";
import {
  type Scenario,
  type StepId,
  applyScenario,
  scenarioById,
  stepsFor,
} from "@/features/stay-request/domain/wizard-scenarios";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

export type Utm = Record<string, string>;

const stepKeys: Record<StepId, string[]> = {
  scenario: [],
  basics: ["nights", "from", "guests", "units"],
  stay: ["budget", "deposit"],
  review: [],
};

/** Reusable step-by-step request modal. Nothing leaves the page until the final, explicit WhatsApp action. */
export function XploreRequestWizard({
  open,
  onOpenChange,
  variant,
  utm = {},
  scenarioId,
  initial,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  variant: VariantId;
  utm?: Utm;
  scenarioId?: string;
  initial?: Partial<Requirement>;
}) {
  const build = (sc?: Scenario) => applyScenario({ ...blankRequirement(), ...initial }, sc);
  const [sc, setSc] = useState<Scenario | undefined>(scenarioById(scenarioId));
  const [r, setR] = useState<Requirement>(() => build(scenarioById(scenarioId)));
  const [steps] = useState<StepId[]>(() => stepsFor(scenarioId));
  const [i, setI] = useState(0);
  const [tried, setTried] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const step = steps[i] ?? "review";
  useEffect(() => {
    body.current?.scrollTo({ top: 0 });
    title.current?.focus({ preventScroll: true });
  }, [i]);
  const set = (n: Partial<Requirement>) => setR((prev) => ({ ...prev, ...n }));
  const errors = optionalRequirementErrors(r);
  const stepErr = stepKeys[step].filter((k) => errors[k]);
  const purposeLabel = requestPurposes.find((p) => p.slug === r.purpose)?.label ?? "";
  const url = useMemo(
    () => buildRequirementUrl(r, purposeLabel, utm, variant),
    [r, purposeLabel, utm, variant],
  );
  const next = () => {
    setTried(true);
    if (stepErr.length) return;
    setTried(false);
    setI((x) => Math.min(steps.length - 1, x + 1));
  };
  const back = () => setI((x) => Math.max(0, x - 1));
  const goTo = (s: StepId) => {
    const n = steps.indexOf(s);
    if (n >= 0) setI(n);
  };
  const heads: Record<StepId, [string, string]> = {
    scenario: [
      "What brings you to Bengaluru?",
      "Pick the closest fit — it shapes the next questions.",
    ],
    basics: [
      "Where and when?",
      "Area, dates and how many people. Skip anything you’re not sure about.",
    ],
    stay: [
      "How do you like to live?",
      "Stay type, daily budget and anything you need. All optional.",
    ],
    review: ["Your stay requirement", "Check your answers. Edit anything before sending."],
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="xw-dialog max-w-[900px] gap-0 p-0" aria-describedby="xw-sub">
        <div className="xw-progress" aria-hidden="true">
          <span style={{ width: `${((i + 1) / steps.length) * 100}%` }} />
        </div>
        <div className="xw-head">
          <p className="xw-kicker">
            Step {i + 1} of {steps.length}
          </p>
          <DialogTitle asChild>
            <h2 ref={title} tabIndex={-1} className="xw-title">
              {heads[step][0]}
            </h2>
          </DialogTitle>
          <DialogDescription id="xw-sub" className="xw-sub">
            {heads[step][1]}
          </DialogDescription>
        </div>
        <div className="xw-body" ref={body}>
          <WizardSteps
            step={step}
            steps={steps}
            sc={sc}
            r={r}
            set={set}
            errors={errors}
            tried={tried}
            purposeLabel={purposeLabel}
            url={url}
            goTo={goTo}
            selectScenario={(value) => {
              setSc(value);
              setR((prev) => applyScenario(prev, value));
              setI(1);
            }}
          />
        </div>
        <div className="xw-foot">
          <Button type="button" variant="ghost" onClick={back} disabled={i === 0}>
            <ArrowLeft />
            Back
          </Button>
          <a
            className="xw-skip"
            href={buildChatUrl(variant, utm)}
            target="_blank"
            rel="noopener noreferrer"
          >
            Skip all &amp; chat
          </a>
          {step !== "review" && step !== "scenario" && (
            <Button type="button" onClick={next}>
              Continue
              <ArrowRight />
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Trigger that owns its own wizard instance. */
export function RequestWizardButton({
  variant,
  utm,
  scenarioId,
  initial,
  children,
  className,
  buttonVariant = "default",
}: {
  variant: VariantId;
  utm?: Utm;
  scenarioId?: string | undefined;
  initial?: Partial<Requirement>;
  children: React.ReactNode;
  className?: string;
  buttonVariant?: "default" | "outline" | "secondary";
}) {
  const [open, setOpen] = useState(false);
  const [n, setN] = useState(0);
  return (
    <>
      <Button
        type="button"
        variant={buttonVariant}
        className={className}
        onClick={() => {
          setN((x) => x + 1);
          setOpen(true);
        }}
      >
        {children}
      </Button>
      {open && (
        <XploreRequestWizard
          key={n}
          open={open}
          onOpenChange={setOpen}
          variant={variant}
          {...(utm ? { utm } : {})}
          {...(scenarioId ? { scenarioId } : {})}
          {...(initial ? { initial } : {})}
        />
      )}
    </>
  );
}
