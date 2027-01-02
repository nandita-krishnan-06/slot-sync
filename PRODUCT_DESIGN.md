# SlotSync Product Requirements Document

## 1. Document status and purpose

**Approved.** The formal PRD and independent review are complete. Task 009 incorporated the owner-approved corrections, and Task 010 verified the final documentation. On 8 December 2026 the owner adopted functionality-first delivery ([decision 048](DECISIONS.md)) and moved reviewed timetable image extraction into the MVP ([decision 049](DECISIONS.md)). The database and authentication foundation (roadmap milestone 5) is complete. Profiles, onboarding and the protected Home are next. This document defines product behaviour and observable release criteria. The [decision register](DECISIONS.md) records approval history, the [technical design](TECHNICAL_DESIGN.md) defines engineering boundaries, and the [roadmap](ROADMAP.md) sequences delivery.

Numbered requirements are stable references. A requirement marked **Deferred** applies to a future release. **Recommended** behaviour is a candidate for design or implementation. Decisions under [Open decisions](#15-open-decisions) require resolution before the affected work.

## 2. Product vision and problem

SlotSync is a timetable-aware availability discovery platform for university students, initially across Indian universities. Academic schedules are often spread across screenshots, PDFs, and calendars. Students should be able to find when specific people are simultaneously free without manually comparing timetables.

The primary project objective is a strong engineering portfolio. Full-stack learning and real student usability are integral to that objective. The initial platform is a responsive website.

## 3. Target audience and representative personas

These representative personas describe expected use cases. Student testing will validate them.

| Persona | Need |
| --- | --- |
| Student with a regular weekly timetable | Enter a timetable on a laptop and find gaps with specific friends from a phone. |
| Student coordinating study across circles | Select people across private groups and friendships, including friends at other universities. |
| Student with changing commitments | Keep personal commitments private and account for cancelled classes, holidays, and exams. |
| Newly invited student | Join a group and find friends before finishing timetable setup, then confirm readiness when the schedule is accurate. |

## 4. Jobs to be done

- When coordinating with specific people, find the continuous windows in which everyone selected is known to be free.
- When there is an unexpected gap in the day, see which mutual friends are currently known free and how long their free time can be confirmed.
- When classes, exams, or personal commitments change, update availability while controlling which academic details others can see.
- When a useful window appears, share it with the people involved and make plans outside SlotSync.

## 5. Product principles and scope

| ID | Requirement |
| --- | --- |
| SCP-01 | People are the unit of discovery. Private groups organise people, provide an authorization relationship, and support participant selection. Every returned window must be continuously known free for every selected person. |
| SCP-02 | Availability discovery and sharing stop at the point where students can make their own plans. Product exclusions include meeting creation and management, recurring meetings, confirmations, RSVPs, attendance management, voting, meeting cancellation and rescheduling, chat, comments, in-app coordination conversations, general-purpose social networking, location tracking, online presence, and last-seen tracking. |

## 6. Information architecture

| ID | Requirement |
| --- | --- |
| NAV-01 | Order the four primary destinations as **Home**, **Timetable**, **Find a Slot**, and **People**. People contains **Friends**, **Groups**, and **Requests**. Use a desktop sidebar and persistent mobile bottom navigation. Profile, settings, privacy controls, and notifications use secondary navigation. |
| HOME-01 | Home is a minimal dashboard with a prominent common availability action, Free Right Now, today's personal schedule, and quick access to groups and relevant actions. Surface guided onboarding progress and adapt the schedule area and next actions to readiness. Omit dashboard statistics that serve no user task. |

## 7. Core user journeys

| Journey for Google Stitch exploration | End-to-end flow and required states |
| --- | --- |
| A. Invitation and onboarding | Open an invitation, sign in, complete required profile setup, and resume acceptance. Show expiry during registration, a pending personal friendship until mutual acceptance, and joining a private group before timetable completion. Explain the full academic timetable default during onboarding and group joining. |
| B. Timetable editing | Create, validate, and confirm a schedule, including a genuinely empty timetable. Show unconfirmed status, an overlap that prevents saving or activation, edits to a previously confirmed timetable, readiness invalidation and explicit reconfirmation, and separate exam readiness. Explore editing with a keyboard and on mobile. |
| C. Common availability discovery | Select people, configure a search, and show exact common windows consistently in list and calendar views. Explore confirmed windows alongside incomplete coverage, no possible matching windows, insufficient information, lost authorization with explicit selection revision, and retry after transient failure. Every result covers the entire selected set. |
| D. Free Right Now | Show no mutual friends, no friends currently known free, and currently free friends with known free-until endpoints. Explore coverage ending, refresh pending, stale or unavailable data, and access loss. |
| Manage access | Review requests, invitations, group membership, and visibility settings. Leave a group, revoke an invitation, or block a user as needed. |

## 8. Functional requirements

### Authentication and onboarding

| ID | Requirement |
| --- | --- |
| AUTH-01 | Use Supabase Auth for Google authentication and email/password. Registration does not require an institutional email address. |
| AUTH-02 | Required profile fields are display name, unique username, and university. Provide a searchable university list with custom entry for unlisted institutions. Degree, department, batch, and profile picture are optional. University affiliation does not restrict friendships or group membership. |
| AUTH-03 | Provide flexible guided onboarding. Required profile setup unlocks the application. Users can add friends, join and browse groups, and explore before completing their timetable. Show onboarding progress on Home. |
| AUTH-04 | A signed-in student can permanently delete their own account from Settings > Account after typing their username. Deletion is immediate, removes all their data and frees their username; groups they own pass to the longest-standing member, or are deleted when nobody else is in them. |

### Friendships, groups, and invitations

| ID | Requirement |
| --- | --- |
| REL-01 | Friendships are independent, mutual, and require acceptance. Discover people through unique username search, personal invitation links, personal QR codes, and shared groups. Group membership never creates an independent friendship automatically. Either friend may end the friendship without the other's approval. End friendship-derived access and preserve access through other valid relationships under current blocking and privacy rules. |
| REL-02 | Users can belong to multiple private, invitation-only groups. Creating a named group generates its initial invitation link. Authorized members have equal everyday permissions to view the authorized roster, invite people by sharing the group's active links, and initiate availability searches. Only the owner creates and withdraws links (decision 067). Members may leave subject to REL-03. Browsing a group does not require a completed timetable. Deny private roster access to unauthorized outsiders. |
| REL-03 | The creator is the initial group owner. Only the current owner may rename or delete the group, remove members, manage group links, or transfer ownership to another eligible member. The former owner becomes an ordinary member after transfer. An owner must transfer ownership or explicitly delete the group before leaving. A sole remaining member can explicitly delete the group. Ownership confers no additional access to private schedule information. |
| REL-04 | When a user leaves or is removed, revoke access obtained through that group. Preserve independent friendships, personal timetables, and access through other valid relationships. Evaluate any remaining access under current blocking and privacy settings. |
| INV-01 | Invitations support configurable expiration, configurable usage limits, and revocation. Require authentication and server-side validation at acceptance. Enforce validity and usage limits under concurrent acceptance, including expiry and revocation. Retries must not duplicate membership or friendship state. Limit previews to permitted fields and exclude private schedules and rosters. Personal invitations still require mutual friendship acceptance. |

### Blocking and schedule privacy

| ID | Requirement |
| --- | --- |
| PRIV-01 | Provide basic user blocking in the MVP. An active block prevents both participants from using ordinary relationship-derived access to each other's schedules or availability, including through shared groups. |
| PRIV-02 | Offer availability-only visibility and full academic timetable visibility including subject and classroom. Full timetable is the global default. Explain the default during onboarding and group joining and provide understandable effective visibility explanations and accessible controls. Availability-only responses and views omit academic subject and classroom. Private personal busy-block details stay private from other users at both levels. |
| PRIV-03 | FastAPI authorizes each protected operation by actor and action. An authenticated owner can read and manage their own schedule, exam timetable, private commitments, and privacy settings and include themselves in search without a relationship. Another person's schedule-derived information requires mutual friendship or shared membership and no applicable block. Those relationships only grant permitted reads. Check group administration independently against REL-03. For an authorized viewer apply an explicit per-person override first, otherwise the most restrictive effective shared-group visibility. Unconfigured groups inherit the schedule owner's global default. Mutual friends without shared groups use the global default. An override grants no access by itself. |
| PRIV-04 | When the client learns of access loss, clear affected protected data, invalidate affected discovery results, and retain the intended selection for explicit revision. Never keep denied data under a stale label. On a visibility downgrade, clear newly disallowed academic details. Older outstanding responses must not restore cleared information. A disconnected client may learn about a change only at revalidation. Apply the same disclosure boundary to APIs, rendered UI, notification opens, denial messages, logs, and errors. |

### Timetables and readiness

| ID | Requirement |
| --- | --- |
| TT-01 | Support one active academic semester at a time, named by its number (year and term, such as 1-1 for first year, first semester), with one recurring weekly academic timetable per semester. Store recurring classes by local weekday and time in the semester's time zone. The owner ends a semester by hand or by starting the next one, and ended semesters stay read-only until deleted ([decision 071](DECISIONS.md)). Alternating A/B-week schedules are outside initial scope. |
| TT-02 | Support manual individual class entry and a weekly grid, with subject and classroom information. Default to a weekly grid on desktop and a daily agenda on mobile. Allow users to switch views. Flag overlapping academic classes and require resolution before saving or activating the timetable. |
| TT-03 | Require explicit completeness confirmation, including for a genuinely empty timetable. An unfinished availability-affecting edit invalidates affected readiness. An unconfirmed revision cannot establish Free. Apply this independently to regular and exam timetables, preserving authoritative known-busy evidence where applicable. Allow an atomic save and explicit confirmation of a completed, validated revision. MVP uses no separate draft and published schedule versions. |
| TT-04 | Support date-specific class cancellations that preserve the recurring class rule, and personal academic holidays that remove regular classes on the applicable dates. Shared group holidays are deferred. |
| TT-05 | Allow users to maintain private personal busy blocks. They apply to the owner's availability in regular and exam periods. Keep their details private in API responses to other users, sharing, logs, and errors. |
| TT-06 | During each participant's applicable exam period, a separate exam schedule replaces regular academic classes. Require independent confirmation and apply the TT-03 edit rules. An incomplete exam schedule cannot establish Free. Valid known-busy evidence, including applicable personal busy blocks, still applies. |

**Recommended editor behaviour.** Preserve readiness for metadata-only corrections, including subject and classroom. Allow explicit date-specific cancellations, personal holidays, and private busy blocks without reconfirming otherwise complete recurring rules. Invalidate applicable coverage for unfinished recurring changes. Resolve the exact invalidation granularity, multi-weekday entry and editor interactions before schedule implementation.

### Timezone and interval rules

| ID | Requirement |
| --- | --- |
| TIME-01 | Use IANA timezone identifiers and default to `Asia/Kolkata` for Indian universities. Interpret recurring academic entries as local weekday and time. Represent date-specific commitments unambiguously. Resolve timezone storage semantics before implementing schedule schemas. |
| TIME-02 | Compare resolved intervals on a common timeline and display results in the requester's chosen timezone. Use half-open intervals `[start, end)`. Continuous free windows may cross midnight without splitting at the date change. The whole interval must remain within the search constraints and confirmed coverage for every selected participant. |

### Common availability discovery

| ID | Requirement |
| --- | --- |
| FIND-01 | Select individual friends and authorized shared-group members, including people across groups. Select the requester by default and allow explicit deselection. Selecting a whole group initially selects every eligible member, including members with incomplete timetables. Allow explicit individual deselection. Deduplicate by identity across relationships and retain the full intended selection when readiness or authorization changes. |
| FIND-02 | Search for a minimum continuous duration, with presets and a custom duration. Offer today to the end of next month, today, tomorrow, next seven days, and custom date ranges. Default to today through the end of next month (decision 125, Task 037b) and search the entire day, including all days in the selected range. Optional time-of-day filters constrain the search and create no busy commitments. |
| FIND-03 | Return maximal continuous common free windows within the search constraints that meet the minimum duration. Confirm a window only if every selected person is known free throughout. Exclude any portion affected by Unknown and retain valid windows elsewhere in the range. Avoid fixed-duration overlapping alternatives, minimum-participant thresholds, partial-attendance results, and participant-count ranking. |
| FIND-04 | Show the participants covered by results in list and calendar views with user-controlled sorting. Since Task 037b the calendar view is a day strip with per-person ribbons for the chosen day, and the list is folded under it. Earliest-first is recommended. Evaluate the minimum continuous duration within the search constraints. If even treating Unknown as potentially free leaves no qualifying window, report no possible match. If no window is confirmed and Unknown could allow a qualifying window, explain insufficient information. If confirmed windows coexist with incomplete coverage elsewhere, show the confirmed windows and explain the coverage limitation. Explain authorization failures separately, preserve the selection, and protect private commitment details. |

For an individual, valid known-busy evidence establishes **Busy**, including within incomplete coverage. **Free** requires confirmed coverage and absence of applicable busy commitments. All other time is **Unknown**. At each instant, common availability is unavailable if anyone selected is Busy, Free if everyone selected is Free, and Unknown otherwise. Treating Unknown as potentially free can inform explanations only. Unknown never establishes a returned window.

### Free Right Now

| ID | Requirement |
| --- | --- |
| NOW-01 | On Home, calculate and display currently known-free mutual friends, subject to current authorization and blocking. Use the same schedule rules as common availability search, including exam mode, cancellations, holidays, and private busy blocks. Unknown availability never qualifies. |
| NOW-02 | Free-until is the first instant at which continuous known-free status ceases, whether at a busy commitment or the end of confirmed coverage. Calculate remaining duration from the observation timestamp. When coverage ends, communicate the coverage boundary without implying that a commitment starts. Express schedule-derived availability without implying physical presence, willingness to meet, or online activity. |
| NOW-03 | Calculate when Home opens and automatically refresh while visible. Mark data stale or unavailable on transient refresh failure, subject to PRIV-04 for denial or downgrade. A current Free claim ends at its known endpoint unless successfully revalidated. Keep WebSockets out of initial scope unless a later technical decision establishes the need. |

**Recommended refresh behaviour.** Refresh on initial load, on return to focus, at relevant known schedule boundaries, and periodically while visible. Exact cadence remains open.

### Notifications

| ID | Requirement |
| --- | --- |
| NOTIF-01 | Provide an in-app notification centre, read/unread state, and notification preferences. Do not subsequently deliver an event through a disabled preference. Recheck protected information when opening a notification and restrict what can be shown after access changes. MVP product notifications are in-app only. Authentication email is a separate flow. Promotional notifications are excluded. |

**Initial events (decision 102).** Incoming and accepted friend requests, removal from a group, becoming a group's owner, and deletion of a group. Group invitations are unaddressed links, so they notify nobody, and the timetable setup reminder stays on Home. Friend-becomes-free alerts, common-availability alerts, class reminders, browser push, and additional product email channels are deferred.

### Sharing and reviewed inputs

| ID | Requirement |
| --- | --- |
| SHARE-01 | Provide copyable availability result text and a WhatsApp sharing action. Sharing creates no meeting or commitment. Keep private busy-block details out of every sharing format. |
| SHARE-02 | **Deferred.** Provide shareable result images. |
| SHARE-03 | **Deferred, with accepted policy.** Public links give holders access to a snapshot of common free windows, dates, timezone, and generation timestamp. Exclude participant identities and underlying timetable details. Clearly indicate that schedules may have changed. The user selects expiry and can revoke access. |
| INPUT-01 | Extract timetable entries from an uploaded timetable image, such as a screenshot or photograph, into an editable preview of weekdays, subjects, start and end times, and classrooms where available. Highlight uncertain or missing fields, flag invalid times, duplicates, and overlaps, and save only after correction, validation, and explicit approval. Extracted entries never establish readiness on their own. Implement and verify manual creation and validation first, then reuse that workflow for reviewed extraction. The extraction approach must pass the feasibility gate in decision 049. Implemented in milestone 10 ([decisions 077 to 081](DECISIONS.md)), including pasted timetable text. |
| INPUT-02 | **Deferred.** Support academic calendar import limited to academic classes. |
| INPUT-03 | **Deferred.** Support copying and editing a previous semester's timetable for a new semester. |

### Visual design and interaction

| ID | Requirement |
| --- | --- |
| UX-01 | Give SlotSync a recognizable visual identity with distinctive typography and hierarchy, thoughtful whitespace and information density, custom timetable and availability components, and a purposeful colour system. Build on accessible native HTML elements with shared Common Ground styles ([decision 115](DECISIONS.md) replaced shadcn/ui as the foundation). Avoid gratuitous gradients, unnecessary glassmorphism, excessive rounded cards, default library styling, and meaningless dashboard metrics. Since [decision 128](DECISIONS.md) (Task 037), something you can tap or open is a card, and a choice is a set of buttons rather than a dropdown; cards are not used as decoration. |
| UX-02 | Maintain a consistent, responsive desktop and mobile experience. Use semantic, keyboard-accessible controls, visible focus, readable contrast, and availability cues beyond colour. Use smooth transitions and meaningful micro-interactions with accessible reduced-motion alternatives. Decorative motion must not interfere with use. |

Design exploration is paused under decision 048, and the owner-selected Common Ground experiments are preserved for the visual finishing stage. The guidance in this paragraph applies when design work resumes. After PRD approval, use journeys A to D in [section 7](#7-core-user-journeys) to explore design directions in Google Stitch. Evaluate relevant third-party frontend design skills, plugins, visual testing tools, and animation libraries during design. A schedule-convergence interaction could show how selected people's free windows intersect. Final interaction, logo, typography, colours, and visual styling remain design-phase choices.

## 9. Non-functional requirements

| ID | Requirement and validation target |
| --- | --- |
| NFR-01 | Pass 100% of defined availability correctness cases, covering individual schedule resolution, all-participant intersection, and current availability. |
| NFR-02 | Enforce server-side authentication and authorization in FastAPI. Keep secrets out of source and browser bundles, and prevent private busy-block detail leakage through responses, sharing, logs, and errors. Use synthetic data for verification. |
| NFR-03 | Target WCAG 2.2 AA across core journeys. Verify keyboard access, focus, contrast, state communication, and responsive and reduced-motion behaviour. |
| NFR-04 | Target backend availability searches under one second for typical friend circles. Define the benchmark dataset, workload, environment, and measurement method before claiming the target has been met. |
| NFR-05 | Target completing a common availability search within 30 seconds after onboarding and timetable setup. Conduct initial usability validation with approximately 10 to 20 student testers. |
| NFR-06 | Provide explicit loading, empty, error, stale-data, and retry states where applicable. Explain missing coverage and offer a relevant next action. |
| NFR-07 | Keep implementation modular and understandable, preserve accepted architecture and trust boundaries, and verify the core with automated unit, integration, and end-to-end checks. |
| NFR-08 | Target zero recurring development cost. Evaluate hosting, storage, and other recurring dependencies against that target before committing to them. |

## 10. MVP and post-MVP prioritisation

| Release | Scope |
| --- | --- |
| MVP | Responsive interface and navigation, authentication, guided onboarding, profiles and university selection, friendships and requests, private groups and invitations, creator administration, blocking and privacy overrides, manual timetable and semester readiness, cancellations and personal holidays, private busy blocks and exam mode, Free Right Now, common availability with list and calendar views, text and WhatsApp sharing, in-app notifications and preferences, and reviewed timetable image extraction subject to the feasibility gate in decision 049. |
| Post-MVP | Academic calendar import, previous-semester copying, public snapshot links, shareable images, shared group holidays, friend availability and other deferred alerts, additional notification channels, PWA capabilities, and a potential native application. |

The [roadmap](ROADMAP.md) sequences delivery within those scope boundaries. Manual timetable creation and validation precede image extraction. Release placement for individual post-MVP increments remains open.

## 11. Acceptance criteria

These scenarios use synthetic schedules and identities. Where exact policy remains open, the test fixture should specify the condition without assuming an unresolved default.

| ID | Requirements | Given / When / Then |
| --- | --- | --- |
| AC-01 | AUTH-01, AUTH-02, AUTH-03, HOME-01, PRIV-02 | Given a new student without an institutional address, when they register using either supported method and complete required profile fields, then they enter Home and use People without a complete timetable. They can select a listed university or enter an unlisted one. Reject duplicate usernames. Home shows setup progress and a readiness-appropriate action. Onboarding explains the full timetable default and provides access to privacy controls. |
| AC-02 | REL-01, REL-02, INV-01, AUTH-03, PRIV-02 | Given students from different universities, when one discovers the other by username, personal link, QR code, or shared group, friendship requires acceptance. Given a private group invitation opened before sign-in, the student completes required profile setup and resumes it. A valid invitation admits the student before timetable completion, explains the full timetable default and effective visibility, and grants roster access without friendship. A link that expires during registration grants nothing. A valid personal link leaves friendship pending until mutual acceptance. |
| AC-03 | REL-02, REL-03, REL-04, PRIV-03 | Given the owner, a member and an outsider, the member can browse the authorized roster, invite, search and leave. Deny owner-only actions to the member and outsider and private roster reads to the outsider at the API and UI. The owner receives only schedule visibility allowed under ordinary privacy rules. Leaving or removal ends group-derived access and preserves the timetable and other valid relationships. |
| AC-04 | INV-01, NFR-02 | Given an expired, revoked or exhausted invitation, acceptance grants no access. A valid invitation requires authentication. Inspect the preview response and rendered preview and verify that both omit private schedules and roster data. |
| AC-05 | PRIV-01, PRIV-03, FIND-04, NOW-01 | Given two mutual friends who also share a group, when an active block is in effect, then both directions of direct and group-derived schedule access are denied. A blocked friend does not appear as known free on Home. A stale explicit search selection yields an authorization failure without returning results for fewer people. |
| AC-06 | PRIV-02, PRIV-03, NFR-02 | Given a viewer sharing an availability-only group and an unconfigured group with a schedule owner whose global default is full, the viewer receives availability-only data with no subject or classroom in the API response or UI. An explicit per-person full override grants academic details while authorized. Removing all qualifying relationships denies access despite the override. A mutual friend with no shared groups or individual override receives the global default. |
| AC-07 | TT-02, TT-03, FIND-03, NFR-01 | Given empty academic timetables with and without explicit confirmation, when they are searched within their active semester, then the unconfirmed timetable prevents confirmed windows in the affected period. With otherwise identical facts, a 09:00 to 10:00 search at a 30-minute minimum returns no window for the unconfirmed timetable and exactly 09:00 to 10:00 for the confirmed empty timetable with no busy commitments. |
| AC-08 | TT-01, TT-03, TIME-02, FIND-03, NFR-01 | Given a confirmed empty timetable in a semester started at 00:00 on 10 January and ended at 00:00 on 12 January in the fixture timezone and no other coverage or commitments, search from 23:00 on 9 January to 01:00 on 12 January at a 60-minute minimum. Return exactly 00:00 on 10 January to 00:00 on 12 January. Neither time before the start nor time after the end establishes Free. An ended semester is read-only and is no longer the active timetable. |
| AC-09 | TT-05, TT-06, FIND-03, NOW-01 | Given confirmed regular coverage through 13:00, no class before 11:00, a recurring class from 11:00 to 12:00, and exam mode starting at 11:00, search 10:00 to 13:00 at a 30-minute minimum. With unconfirmed exams and a private block from 12:00 to 12:30, only 10:00 to 11:00 is returned. During exams the block is Busy and the remaining time Unknown, under the same rules on Home. Confirm exam coverage from 11:00 to 13:00 with one exam from 11:30 to 12:00. The exact results become 10:00 to 11:30 and 12:30 to 13:00. The regular class does not apply after 11:00. |
| AC-10 | TT-04, NOW-01, NFR-01 | Given a recurring class cancelled on one date and a personal academic holiday on another, when those dates and an unaffected recurrence are searched or checked on Home, then regular classes are omitted only as applicable and the recurring schedule is unchanged. Other valid commitments still restrict free time. |
| AC-11 | TT-05, PRIV-02, SHARE-01, NFR-02 | Given overlapping private busy blocks, when availability is computed, then their combined busy span is unavailable for the owner. Other viewers and external recipients receive no block details, and logs and error messages do not disclose them. Verify this even when the viewer has full academic visibility. |
| AC-12 | TT-02, TIME-02, FIND-03, NFR-01 | Given classes that meet at 11:00, validation allows saving and activation, and the endpoint creates no positive-duration free window. For a genuinely overlapping pair, reject both save and activation, leaving the previous valid timetable intact. Adjacent known-free spans combine only when the entire selected set remains known free throughout. |
| AC-13 | TIME-01, TIME-02, FIND-03, NFR-01 | Given two participants in Asia/Kolkata and UTC whose resolved free intervals intersect exactly from 20:00 to 21:00 UTC on 10 January, show that window as 01:30 to 02:30 on 11 January for a requester displaying Asia/Kolkata. Use explicitly supplied instant bounds and verify the underlying window is unchanged. An Indian university receives the Asia/Kolkata default. |
| AC-14 | SCP-01, FIND-01 | Given the same person is selected through multiple groups and a friendship, when those sources are selected together, then that identity appears once. The requester starts selected and can be explicitly deselected. |
| AC-15 | SCP-01, FIND-01, FIND-03, FIND-04 | Given a whole group includes an eligible member with an incomplete timetable, when the group is selected and the search runs, then the member stays selected and prevents results wherever their availability is Unknown. Only an explicit deselection removes that person from the intended set. |
| AC-16 | PRIV-03, PRIV-04, REL-04, FIND-01, FIND-04, NFR-02 | Given a result is displayed for the full selection and another search is outstanding, revoke the last relationship before the server's authorization evaluation for that search. On the resulting denial clear the affected data and result, report the authorization issue, and retain the intended selection. A delayed successful response from an older request cannot restore the result. No search returns a reduced selection without explicit user revision. |
| AC-17 | SCP-01, FIND-03, FIND-04, NFR-01 | Search exactly 10:00 to 13:00 at a 30-minute minimum. Everyone is known free from 10:00 to 11:00 and 12:00 to 13:00. In between one selected participant is Unknown and all others are Free. Return exactly both stated maximal windows, with every selected identity covered and an incomplete-coverage explanation. |
| AC-18 | FIND-02, FIND-03, FIND-04 | Given a fresh search, when the requester inspects its controls, then today through the end of next month and the full day are selected and the other date and duration options are available. When a filter clips a confirmed window to exactly the minimum duration, then that one maximal window qualifies. A window shorter than the minimum does not qualify. Clearing the filter leaves the underlying schedule unchanged. List and calendar views show the same windows and sorting remains user-controlled. |
| AC-19 | FIND-03, FIND-04, NFR-06, NFR-01 | Search 10:00 to 11:00 for 45 continuous minutes with B Unknown throughout. If A is Busy from 10:20 to 10:40 and Free otherwise, return no windows and explain that no qualifying window is possible. If A is Free throughout, return no windows and explain insufficient information. If both schedules are fully known and have no qualifying overlap, report no match. Keep access denial distinct and omit private commitment details. |
| AC-20 | HOME-01, NOW-01, NOW-02, NOW-03 | Given a mutual friend Busy until 10:00, Free until a class starts at 10:15, and a group-only member also Free, a successful refresh at 10:00 shows only the mutual friend with free-until 10:15 and 15 minutes remaining. A successful refresh at 10:15 omits the now-Busy friend. In a separate fixture with coverage ending at 10:10 instead, show 10:10 and ten minutes at 10:00, identify it as a coverage boundary, and omit the Unknown friend at 10:10. After reconfirming coverage with no busy commitment, successful refresh shows the friend again. |
| AC-21 | NOW-02, NOW-03, PRIV-04, NFR-06 | Given Home showed a mutual friend free until 10:15, a transient refresh failure shows stale or unavailable data. At 10:15 the friend is no longer shown as currently Free if refresh is still pending or unavailable. A later successful refresh establishes the new state. If a refresh definitively denies the relationship instead, clear the friend's protected data immediately upon receipt and ignore older outstanding success responses. |
| AC-22 | NOTIF-01, NAV-01, PRIV-04, NFR-02 | Given an enabled fixture event, deliver it in-app and persist its read/unread state. Disable that event through its preference, trigger it again, and verify no new notification is delivered through that preference. After loss of access to a protected item referenced by an existing notification, opening it reveals no now-disallowed content in the response or UI. The denial message reveals no private details. |
| AC-23 | SHARE-01, SCP-02 | Given confirmed results, when the requester copies them or uses WhatsApp sharing, then they receive shareable availability without private busy-block details. The flow does not create a meeting, RSVP, or commitment. |
| AC-24 | SHARE-02, SHARE-03 | **Post-MVP.** Given a generated shareable image, when viewed by a recipient, then it contains no private busy-block details. Given a valid public link, when opened, then it displays the common free windows, dates, timezone, generation timestamp, and schedule-change notice, without participant identities or timetable details. After the user-selected expiry or revocation, the link denies access. |
| AC-25 | INPUT-01, INPUT-02, INPUT-03 | **MVP for INPUT-01, post-MVP for INPUT-02 and INPUT-03.** Given extraction output, when it is reviewed and corrected, then uncertain or missing fields are highlighted and it saves only after validation and explicit approval. Calendar import is limited to academic classes. Copying a previous timetable gives the user an editable timetable for the new semester. |
| AC-26 | NAV-01, HOME-01, TT-02, UX-01, UX-02, NFR-03, NFR-06 | Verify desktop and mobile navigation and timetable defaults and switches. With a keyboard alone, edit and save a valid class in the timetable and run a search, encounter a transient error, retry, and reach the results. In both workflows verify semantic controls, visible focus, readable contrast, availability cues independent of colour, and reduced-motion equivalents. Review the custom components against the approved design direction. |
| AC-27 | NFR-01, NFR-04, NFR-05, NFR-07, NFR-08 | Run release validation using agreed protocols. All defined correctness fixtures must pass. Record unit, integration, and end-to-end outcomes. Compare measured backend timing, student completion times and sample size, and recurring development cost with the PRD targets. For each target separately report met, missed, or not yet measured with evidence. Recording a value alone does not meet a target. |
| AC-28 | PRIV-03, FIND-01, TT-03, TT-05, TT-06, NFR-02 | An authenticated user with no relationships can read and change their own regular timetable, exam timetable, private blocks and privacy settings, and run a search including themselves. For each resource, attempts by an authorized friend, shared-group member or group owner to edit someone else's data are denied without changing it. |
| AC-29 | TT-03, TT-05, TT-06, FIND-03, NOW-01, NFR-01 | Run separately for a confirmed regular timetable and a confirmed exam timetable with a 10:00 to 11:00 class. The timetable owner is the only selected participant in search and is an authorized mutual friend of the Home viewer. Delete the class while its replacement is unfinished. Affected readiness is invalidated and the deleted interval produces no Free result in search or Home. An independently valid private block from 10:15 to 10:30 stays Busy. Atomically save and explicitly confirm a validated revision moving the class to 11:00 to noon. At a 15-minute minimum, a 10:00 to 11:00 search returns exactly 10:00 to 10:15 and 10:30 to 11:00. Editing one timetable does not change the other's readiness. |
| AC-30 | TT-03, NFR-01 | Recommended editor fixture. Given confirmed coverage with a saved class, change only its subject or classroom. With the recommended metadata policy, the saved label changes, readiness stays confirmed, and the exact availability windows are unchanged. |
| AC-31 | SCP-01, FIND-03, FIND-04, NFR-01 | Search exactly 10:00 to 13:00 for two selected participants, A Free only from 10:00 to 12:00 and B Free only from 11:00 to 13:00, with otherwise known Busy time. At a 60-minute minimum return exactly 11:00 to 12:00 and show both identities as covered. At 61 minutes return no window and report no possible match. |
| AC-32 | PRIV-02, PRIV-04, NFR-02 | Given a viewer with full timetable access and a delayed full-visibility response, downgrade that viewer to availability-only. After the client learns of the downgrade, previously shown subject and classroom disappear and the delayed full response cannot restore them. New availability-only responses and views omit both fields. |
| AC-33 | INV-01, REL-01, REL-02 | Two eligible authenticated users concurrently attempt a valid group link with one use left and no competing expiry or revocation. At most one receives a new grant and no more than one new membership exists. Any acceptance ordered after revocation or evaluated after expiry grants nothing. Retry a successful group acceptance and a personal invitation acceptance. No duplicate group membership, pending friendship, or accepted friendship is created, and personal invitation acceptance still needs mutual approval to create friendship. |
| AC-34 | REL-02, REL-03, REL-04, PRIV-03 | The current owner cannot leave while still owner. Transfer to another eligible member succeeds and gives that member administrative authority. The former owner is denied privileged actions, then can leave. A current owner can explicitly delete the group, including when the sole remaining member. Deletion ends group-derived access. |
| AC-35 | REL-01, REL-04, PRIV-01, PRIV-03 | Either friend ends the friendship without approval. With no other valid relationship, both lose schedule access. With a shared group, permitted group-derived access survives under the current privacy settings. A block overrides that remaining access in both directions. |
| AC-36 | TIME-02, TT-03, FIND-02, FIND-03, NFR-01 | Given explicit search bounds of 23:45 to 00:30 the next day with no time filter, all selected people are known free throughout. At a 45-minute minimum return exactly one window spanning those instants in both views. End one person's confirmed coverage at midnight with no replacement coverage. The same search returns no confirmed window. |
| AC-37 | AUTH-04, REL-03, PRIV-03 | A student who owns a group shared with others and a group with no other members opens Settings > Account, which names the heir of the shared group and says the other will be deleted. Typing anything other than their username deletes nothing. Typing it deletes the Auth account and all application data at once, hands the shared group to its longest-standing member with a notification, deletes the other group, frees the username and signs the student out; signing in again reports that no account uses the email, and an access token issued before the deletion cannot recreate the account. |

## 12. Edge cases and failure states

| Condition | Expected behaviour |
| --- | --- |
| Schedule coverage changes within a search | Keep confirmed results within known coverage, explain the limitation, and retain every selected participant. Coverage outside a confirmed semester or exam period is governed by applicable schedule facts and readiness. See AC-08, AC-09, and AC-17. |
| An authorization change invalidates a selected participant | Clear affected protected information and results once denial is known. Keep the selection until the requester revises it explicitly. Distinguish denial from transient failure. See AC-05, AC-06, AC-16, AC-21, and AC-32. |
| Cancellations or busy blocks touch other intervals | Apply exceptions to the correct occurrence and use half-open comparisons. Duration is continuous and a zero-length boundary provides no free window. See AC-10 through AC-12. |
| The search or homepage refresh fails | Convey failure or staleness and provide a path to retry. Never present an unverified refresh as current availability. See AC-19 and AC-21. |
| No known-free mutual friends or personal schedule is incomplete | Use a clear Home empty or readiness state. Distinguish confirmed absence of free friends from unavailable current data where authorized information supports that distinction. See AC-01, AC-20, and AC-21. |
| An invitation cannot be accepted | Explain the invalid invitation safely and create no resulting access. See AC-04. |
| A boundary or lifecycle rule is still open | Resolve the matching entry in section 15 before defining production semantics and boundary fixtures for the affected flow. |

## 13. Success metrics

These are validation targets. Measurements are pending.

| Metric | Target | Evidence |
| --- | --- | --- |
| Availability correctness | 100% of defined cases pass | Versioned domain fixtures, with integration and browser coverage for representative flows. |
| Search performance | Backend search under one second for a typical friend-circle workload | Benchmark results. Define dataset, workload, environment, and timing methodology during implementation. |
| Search usability | Complete a common availability search within 30 seconds after onboarding and timetable setup | Timed student tasks. Use approximately 10 to 20 testers for initial validation and define start and finish points and reporting before the study. |
| Accessibility | WCAG 2.2 AA target | Automated and manual accessibility review of core journeys. |
| Privacy and authorization | Zero private busy-block detail leakage in verification and denied access for disallowed relationships | Authorization tests and checks of responses, shared output, logs, and errors. |
| Recurring development cost | Zero | Record actual recurring development expenses and evaluate proposed services against the target. |

## 14. Dependencies and constraints

- Preserve the accepted Next.js App Router, React, TypeScript, Tailwind CSS, shadcn/ui, and Lucide frontend, Python/FastAPI modular backend, PostgreSQL application data, and Supabase Auth. Use REST with OpenAPI-generated TypeScript types and keep application authorization in FastAPI. The [architecture ADR](docs/adr/0001-core-application-architecture.md) and [technical design](TECHNICAL_DESIGN.md) govern implementation.
- Database and authentication foundations precede authenticated feature slices. Resolve timezone storage semantics before schedule schemas. Establish manual entry and validation before image extraction.
- Reliable common availability and Free Right Now depend on authorized, timezone-aware schedule resolution, including academic exceptions, exam readiness, and private busy blocks. Share and display results within the approved disclosure rules.
- Functional vertical slices precede visual finishing (decision 048). When design work resumes, use the preserved Common Ground direction to guide the design system and application shell.

## 15. Open decisions

| Deadline | Decisions still open | Register |
| --- | --- | --- |
| A. Before design exploration | No remaining policy blocker identified. Use the required journeys and state outcomes in section 7. Label assumptions and explore alternatives for unresolved interface details. Select the visual direction and tooling during exploration. | 037 |
| B. Before the affected database or API schema | Specify exam coverage boundaries and exam activation, search date interpretation, and empty-selection and input limits that affect the contract. Readiness granularity, semester coverage, timezone storage and changes, daylight-saving rules, filter timezone and overnight filters are resolved in 071 to 074 and 082 to 084. | 018, 020, 040, 043 |
| B. Before the affected database or API schema | Specify when server authorization is evaluated during an operation and how the client orders responses and applies revocation or downgrade. Define permitted notification payloads and preference granularity before freezing their contracts. | 024, 047 |
| C. Before the relevant implementation or validation | Choose applicable discovery and invitation abuse limits, timetable editor interactions and multi-weekday entry, and academic holiday interaction with exams. Define next-seven-days behaviour, remaining search limits and sorting. | 014, 018, 020, 046, 047 |
| C. Before the relevant implementation or validation | **Resolved.** The image extraction feasibility evaluation, extraction approach, supported upload formats, upload size and retention limits, and accuracy fixtures are recorded in 077 to 081. | 024, 025, 049, 077 to 081 |
| C. Before the relevant implementation or validation | Choose visible refresh cadence and maximum stale lifetime, MVP text and WhatsApp disclosure fields, notification events, timing and reminder behaviour, and benchmark and usability protocols. Resolve hosting, deployment, storage and dependency pins when first needed. Dynamic calculation is accepted in 086. | 014, 023, 024, 033, 036, 038, 047 |
| D. During post-MVP work | Decide public snapshot expiry, disclosure controls and whether later relationship changes affect issued links. Define image disclosure, calendar import mechanics and sequencing, and group holiday permissions and holiday import. | 019, 021, 022, 024, 025, 036 |

## 16. Repository references

- [README](README.md) for project status and local verification.
- [Decision register](DECISIONS.md) for accepted, proposed, open, and superseded decisions.
- [Technical design](TECHNICAL_DESIGN.md) and [architecture ADR](docs/adr/0001-core-application-architecture.md) for architecture and engineering boundaries.
- [Roadmap](ROADMAP.md) for milestones and release gates.
- [Contributor instructions](AGENTS.md) for the approval and implementation workflow.
- [Original handover](docs/reference/SlotSync_Project_Handover.md) for historical context.
