"use client";
import { useState } from "react";
import Link from "next/link";
import { groups, nameOf } from "../../home/fixtures";
import { useGround } from "../shell";
import { Atlas } from "../atlas";
export function People({ initial }: { initial: string }) {
  const g = useGround(),
    [view, setView] = useState(initial),
    [query, setQuery] = useState(""),
    [search, setSearch] = useState(false),
    [invite, setInvite] = useState(""),
    [reply, setReply] = useState("");
  const username = query.trim().replace(/^@/, "").toLowerCase(),
    discovered = username === "maya.iyer",
    changed = (key: string, v: string) =>
      g.setRequests((old) => ({ ...old, [key]: v }));
  return (
    <>
      <div className="cg-heading">
        <div>
          <p className="cg-eyebrow">Your connections</p>
          <h1 tabIndex={-1}>
            People<span>.</span>
          </h1>
        </div>
      </div>
      <div className="people-layout">
        <div className="people-body">
          <div className="people-controls">
            <div className="cg-segment">
              {["Friends", "Groups", "Requests"].map((v) => (
                <button
                  key={v}
                  aria-pressed={view === v}
                  onClick={() => setView(v)}
                >
                  {v}
                </button>
              ))}
            </div>
            <button aria-expanded={search} onClick={() => setSearch(!search)}>
              ⌕ Discover
            </button>
          </div>
          {search && (
            <div className="cg-editor">
              <label>
                Exact username
                <input
                  autoFocus
                  placeholder="Try maya.iyer"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>
              {username && (
                <p role="status">
                  {discovered ? (
                    <>
                      <strong>Maya Iyer</strong> · @maya.iyer{" "}
                      <button
                        disabled={!!g.requests.maya}
                        onClick={() => changed("maya", "Request sent")}
                      >
                        {g.requests.maya || "Send friend request"}
                      </button>
                    </>
                  ) : (
                    "No matching public username."
                  )}
                </p>
              )}
            </div>
          )}
          <section key={view} className="people-page">
            <h2>{view}</h2>
            {view === "Friends" ? (
              <ul className="people-list">
                {g.snapshot.friends.map((f) => (
                  <li key={f.id}>
                    <span className="cg-initial">
                      {nameOf(f.id)
                        .split(" ")
                        .map((s) => s[0])
                        .join("")}
                    </span>
                    <strong>{nameOf(f.id)}</strong>
                    <button
                      aria-pressed={g.selected.includes(f.id)}
                      onClick={() => g.select(f.id)}
                    >
                      {g.selected.includes(f.id) ? "✓ Selected" : "+ Select"}
                    </button>
                  </li>
                ))}

                {!g.snapshot.friends.length && (
                  <li>No mutual friends in this sample.</li>
                )}
              </ul>
            ) : view === "Groups" ? (
              groups.map((group) => (
                <details className="cg-details" key={group.title}>
                  <summary>
                    {group.title} <small>{group.detail}</small>
                  </summary>
                  <p>
                    {group.members
                      .filter((id) => g.snapshot.eligibleIds.includes(id))
                      .map(nameOf)
                      .join(" · ")}
                  </p>
                  <Link
                    href="/v2/find"
                    onClick={() => g.include(group.members)}
                  >
                    Select group for Find a Slot ↗
                  </Link>
                </details>
              ))
            ) : (
              <>
                <p>
                  Neel Sethi · {g.requests.neel || "Incoming friend request"}
                </p>
                {!g.requests.neel && (
                  <div className="cg-actions">
                    <button onClick={() => changed("neel", "Accepted")}>
                      Accept
                    </button>
                    <button onClick={() => changed("neel", "Declined")}>
                      Decline
                    </button>
                  </div>
                )}
                {g.requests.maya && <p>Maya Iyer · Outgoing request</p>}
              </>
            )}
          </section>
        </div>
        <aside className="people-invite">
          <Atlas phase={view === "Groups" ? 2 : view === "Friends" ? 0 : 4} />
          <h2>Private invitations</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setReply(
                invite.trim() === "studio-demo"
                  ? "Design Studio · invitation preview. Full academic timetable is the default. Private busy details stay private."
                  : "Invitation unavailable or expired.",
              );
            }}
          >
            <label>
              Invitation code
              <input
                required
                placeholder="Try studio-demo"
                value={invite}
                onChange={(e) => {
                  setInvite(e.target.value);
                  setReply("");
                }}
              />
            </label>
            <button>Preview invitation ↗</button>
          </form>
          <p role="status">{reply}</p>
        </aside>
      </div>
    </>
  );
}
