import Link from "next/link";
import type { ReactNode } from "react";
import type { ReadinessState, Semester } from "@/lib/timetable";

/**
 * What Home asks you to do next (Task 037c; HOME-01 "surface guided
 * onboarding progress"). One card per thing that needs you, and nothing
 * when your setup is done, so a finished account sees a quiet Home.
 */

type Step = {
  id: string;
  tone: "coral" | "blue" | "lavender";
  text: ReactNode;
  action: ReactNode;
};

const ACTION =
  "home-step-action focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

export function NextSteps({
  timetable,
  semester,
  readiness,
  examPeriods,
  requests,
}: {
  /** "failed" when the timetable couldn't be loaded. */
  timetable: "ok" | "failed";
  semester: Semester | null;
  readiness: ReadinessState;
  examPeriods: number;
  requests: number;
}) {
  const steps: Step[] = [];
  if (timetable === "failed") {
    steps.push({
      id: "setup-timetable",
      tone: "coral",
      text: <>Timetable: we couldn&apos;t load it.</>,
      action: (
        <a href="/home" className={ACTION}>
          Try again
        </a>
      ),
    });
  } else if (readiness !== "confirmed" && readiness !== "not_confirmed") {
    steps.push({
      id: "setup-timetable",
      tone: "coral",
      text: (
        <>Timetable not started. Friends can&apos;t find times with you yet.</>
      ),
      action: (
        <Link href="/timetable" className={ACTION}>
          Add your timetable
        </Link>
      ),
    });
  } else if (readiness === "not_confirmed") {
    steps.push({
      id: "setup-timetable",
      tone: "coral",
      text: (
        <>
          Semester {semester?.number}, not confirmed yet. Until you confirm it,
          your free time shows as unknown.
        </>
      ),
      action: (
        <Link href="/timetable" className={ACTION}>
          Finish and confirm your timetable
        </Link>
      ),
    });
  }
  if (examPeriods > 0) {
    steps.push({
      id: "setup-exams",
      tone: "lavender",
      text: (
        <>
          {examPeriods === 1 ? "An exam period" : `${examPeriods} exam periods`}{" "}
          not confirmed yet.
        </>
      ),
      action: (
        <Link href="/timetable/exams" className={ACTION}>
          Add and confirm your exams
        </Link>
      ),
    });
  }
  if (requests > 0) {
    steps.push({
      id: "setup-requests",
      tone: "blue",
      text: <>Someone wants to be friends.</>,
      action: (
        <Link href="/people#requests-heading" className={ACTION}>
          {`${requests} friend ${requests === 1 ? "request" : "requests"} waiting`}
        </Link>
      ),
    });
  }
  if (steps.length === 0) return null;
  return (
    <section aria-labelledby="steps-heading" className="home-steps">
      <h2 id="steps-heading" className="sr-only">
        Needs you
      </h2>
      <ul>
        {steps.map((step, i) => (
          <li
            key={step.id}
            data-testid={step.id}
            data-tone={step.tone}
            className="home-step"
            style={{ "--i": i } as React.CSSProperties}
          >
            <p>{step.text}</p>
            {step.action}
          </li>
        ))}
      </ul>
    </section>
  );
}
