"use client";
import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Atlas } from "../atlas";
import { useGround } from "../shell";
const titles = [
  "Welcome.",
  "Sign in.",
  "Your profile.",
  "A little more.",
  "Your day awaits.",
];
export function Journey({ symbol }: { symbol: ReactNode }) {
  const [step, go] = useState(0),
    [name, setName] = useState(""),
    [handle, setHandle] = useState(""),
    [uni, setUni] = useState(""),
    [other, setOther] = useState(""),
    [degree, setDegree] = useState(""),
    [method, setMethod] = useState(""),
    [error, setError] = useState(""),
    [skip, setSkip] = useState(false);
  const router = useRouter(),
    g = useGround();
  function advance(n: number) {
    setError("");
    go(n);
  }
  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (step === 2) {
      if (
        !name.trim() ||
        !/^\w{3,24}$/.test(handle) ||
        ["aditi", "reva", "maya", "admin"].includes(handle.toLowerCase()) ||
        !(uni === "Other" ? other.trim() : uni.trim())
      ) {
        setError(
          "Enter a name, an available 3–24 character username and your university.",
        );
        return;
      }
      g.finishProfile(name.trim());
    }
    advance(step + 1);
  }
  return (
    <div className="journey" data-step={step} data-skip={skip}>
      <div className="journey-art" aria-hidden="true">
        <div className="plate-rings" />
        <div className="plate-form first" />
        <div className="plate-form second" />
        <Atlas phase={step} />
        <div className="plate-mark">{symbol}</div>
        <div className="plate-index">
          {Array.from({ length: 5 }, (_, i) => (
            <i key={i} data-active={i === step} />
          ))}
        </div>
      </div>
      <section className="journey-copy" key={step}>
        <p className="cg-eyebrow">
          SlotSync ·{" "}
          {
            [
              "Welcome",
              "Demo account",
              "Required details",
              "Optional details",
              "Ready",
            ][step]
          }
        </p>
        <h1 tabIndex={-1}>{titles[step]}</h1>
        {step === 0 ? (
          <>
            <p>
              Start with your profile. Add your timetable when you’re ready.
            </p>
            <button className="cg-primary" onClick={() => advance(1)}>
              Get started →
            </button>
            <button
              onClick={() => {
                setSkip(true);
                advance(1);
              }}
            >
              Skip introduction
            </button>
          </>
        ) : step === 1 ? (
          <>
            <p>Choose a simulated sign-in. No credentials are needed.</p>
            {["Google", "Email"].map((m) => (
              <button
                className={m === "Google" ? "cg-primary" : ""}
                key={m}
                onClick={() => {
                  g.startProfile();
                  setMethod(m);
                  advance(2);
                }}
              >
                Continue with {m}
              </button>
            ))}
          </>
        ) : step === 4 ? (
          <>
            <p>
              {name}, your profile is ready. Explore first, or start entering
              classes.
            </p>
            <button className="cg-primary" onClick={() => router.push("/v2")}>
              Enter Home →
            </button>
            <button onClick={() => router.push("/v2/timetable")}>
              Set up timetable
            </button>
          </>
        ) : (
          <form onSubmit={submit}>
            <div className="cg-fields">
              {step === 2 ? (
                <>
                  <p>{method} demo account</p>
                  <label>
                    Display name
                    <input
                      autoFocus
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </label>
                  <label>
                    Unique username
                    <input
                      required
                      value={handle}
                      onChange={(e) => setHandle(e.target.value)}
                      autoCapitalize="none"
                    />
                  </label>
                  <label>
                    University
                    <input
                      required
                      list="universities"
                      placeholder="Search or enter a university"
                      value={uni}
                      onChange={(e) => setUni(e.target.value)}
                    />
                    <datalist id="universities">
                      <option>Delhi University</option>
                      <option>University of Mumbai</option>
                      <option>Other</option>
                    </datalist>
                  </label>
                  {uni === "Other" && (
                    <label>
                      Custom university
                      <input
                        required
                        value={other}
                        onChange={(e) => setOther(e.target.value)}
                      />
                    </label>
                  )}
                  <p>
                    Friends and authorized group members can see academic
                    subjects and classrooms by default. Availability-only
                    visibility hides those details. Personal busy-block details
                    stay private.
                  </p>
                </>
              ) : (
                <label>
                  Degree or programme
                  <input
                    autoFocus
                    value={degree}
                    onChange={(e) => setDegree(e.target.value)}
                  />
                </label>
              )}
            </div>
            <p role="alert">{error}</p>
            <button className="cg-primary">Continue →</button>
            {step === 3 && (
              <button type="button" onClick={() => advance(4)}>
                Skip optional details
              </button>
            )}
          </form>
        )}
        {step > 0 && (
          <button className="journey-back" onClick={() => advance(step - 1)}>
            ← Back
          </button>
        )}
      </section>
    </div>
  );
}
