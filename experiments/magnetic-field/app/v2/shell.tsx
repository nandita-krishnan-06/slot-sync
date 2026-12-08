"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type CSSProperties,
} from "react";
import {
  readFixture,
  scenarios,
  viewer,
  type Scenario,
} from "../home/fixtures";
import { selection, toggle } from "../../field/fixtures";
import { bookFor } from "./model";
import { Icon } from "./symbols";
const routes = [
  ["Home", "/v2", "home"],
  ["Timetable", "/v2/timetable", "book"],
  ["Find a Slot", "/v2/find", "find"],
  ["People", "/v2/people", "people"],
] as const;
function useStore() {
  const [theme, setTheme] = useState<"light" | "dark">("light"),
    [scenario, setScenario] = useState<Scenario>("complete"),
    [minute, setMinute] = useState(745),
    [selected, setSelected] = useState([viewer]),
    [book, setBook] = useState(() => bookFor("complete")),
    [profile, setProfile] = useState("Reva Patil"),
    [setupRequired, setSetupRequired] = useState(false),
    [refreshed, setRefreshed] = useState(false),
    [requests, setRequests] = useState<Record<string, string>>({});
  const snapshot = readFixture(scenario, minute, refreshed);
  if (requests.neel === "Accepted") {
    snapshot.eligibleIds.push(9);
    snapshot.friends.push({ id: 9, state: "unknown", window: undefined });
  }
  function loadScenario(next: Scenario) {
    setScenario(next);
    setMinute(scenarios[next].now);
    setRefreshed(false);
    setBook(bookFor(next));
    setRequests({});
  }
  return {
    theme,
    setTheme,
    scenario,
    loadScenario,
    minute,
    setMinute,
    selected,
    select: (id: number) => setSelected((prev) => toggle(prev, id)),
    include: (ids: readonly number[]) =>
      setSelected((prev) => selection([...prev, ...ids])),
    book,
    setBook,
    profile,
    startProfile: () => setSetupRequired(true),
    setupRequired,
    finishProfile: (name: string) => {
      setProfile(name);
      setSelected([viewer]);
      loadScenario("unconfirmed");
      setBook({ entries: [], original: false, confirmed: false });
      setSetupRequired(false);
    },
    snapshot,
    refresh: () => setRefreshed(true),
    requests,
    setRequests,
  };
}
const Context = createContext<ReturnType<typeof useStore> | null>(null);
export function useGround() {
  const value = useContext(Context);
  if (!value) throw Error("Missing shell");
  return value;
}
export function Shell({
  children,
  brand,
}: {
  children: ReactNode;
  brand: ReactNode;
}) {
  const state = useStore(),
    path = usePathname(),
    router = useRouter(),
    active = routes.findIndex(([, href]) => href === path),
    main = useRef<HTMLElement>(null),
    previous = useRef(path);
  useEffect(() => {
    if (previous.current !== path) {
      main.current
        ?.querySelector<HTMLElement>("h1")
        ?.focus({ preventScroll: true });
      previous.current = path;
    }
  }, [path]);
  const locked = state.setupRequired && path !== "/v2/onboarding";
  useEffect(() => {
    if (locked) router.replace("/v2/onboarding");
  }, [locked, router]);
  return (
    <Context.Provider value={state}>
      <div className="cg" data-theme={state.theme}>
        <a href="#cg-main" className="cg-skip">
          Skip to content
        </a>
        <aside className="cg-rail">
          <Link
            prefetch={false}
            className="cg-brand"
            href="/v2"
            aria-label="SlotSync home"
          >
            {brand}
          </Link>
          <nav
            aria-label="Main navigation"
            style={{ "--place": Math.max(0, active) } as CSSProperties}
          >
            {active >= 0 && <i className="cg-spine" aria-hidden="true" />}
            {routes.map(([name, href, icon], idx) => (
              <Link
                prefetch={false}
                key={href}
                href={href}
                aria-current={active === idx ? "page" : undefined}
              >
                <Icon kind={icon} />
                <span>{name}</span>
              </Link>
            ))}
          </nav>
          <div className="rail-foot">
            <Icon kind="orbit" />
            <span>Common Ground</span>
          </div>
        </aside>
        <div className="cg-leaf">
          <header className="cg-top">
            <span className="mobile-brand" aria-hidden="true" />
            <span className="cg-date">
              <i /> Monday, 7 December <b>2026</b>
            </span>
            <div className="cg-tools">
              <button
                aria-label={
                  state.theme === "light" ? "Dark mode" : "Light mode"
                }
                onClick={() =>
                  state.setTheme(state.theme === "light" ? "dark" : "light")
                }
              >
                <Icon kind={state.theme === "light" ? "moon" : "sun"} />
              </button>
              <Link
                prefetch={false}
                href="/v2/onboarding"
                aria-label="Open profile setup"
              >
                {state.profile
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((s) => s[0])
                  .join("")}
              </Link>
            </div>
          </header>
          <main
            key={path}
            ref={main}
            id="cg-main"
            tabIndex={-1}
            className="cg-main"
          >
            {locked ? null : children}
          </main>
        </div>
      </div>
    </Context.Provider>
  );
}
