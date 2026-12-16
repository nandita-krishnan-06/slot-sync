# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

University students, starting mainly at VIT and a few other universities so that friendships and groups across universities are tested from the start. Students are expected to set up their timetable on a laptop and check availability from a phone, often between classes. They want to know when specific friends are all free at the same time without comparing timetable screenshots, PDFs or calendars by hand.

The PRD describes four representative personas, still to be validated with student testers:
- a student with a regular weekly timetable
- a student coordinating study across groups and friendships, including friends at other universities
- a student whose commitments change and who keeps personal commitments private
- a newly invited student who joins a group before finishing timetable setup

## Product Purpose

SlotSync finds the continuous windows in which every selected person is known to be free, and shows which mutual friends are known free right now and until when. It stops once people can see when they are all free: they make their plans outside SlotSync.

SlotSync has two primary goals of equal weight:
- real use by students
- a strong engineering portfolio

Design and engineering work should hold up to scrutiny on both.

Success means correct availability (every defined correctness case passes), a common search completed within 30 seconds after setup, WCAG 2.2 AA in the core journeys, no leaks of private details, and zero recurring development cost. These are targets, not measured results (see Evidence on Hand).

## Positioning

A window appears only when every selected person is known free for the whole of it. Unknown time is never counted as free. Every selected person stays in the calculation, and results are never returned for fewer people than were selected. People are the unit of discovery. Groups only organise people and grant access.

SlotSync deliberately has no meetings, RSVPs, voting, chat, location, online presence or last-seen tracking.

## Operating Context

The source material is academic timetables: screenshots, photographs, PDFs and pasted text. Timetables are entered by hand or through a reviewed image or text extraction preview. Results are shared by copying text or through WhatsApp.

The app has four primary destinations: Home, Timetable, Find a Slot and People. People holds Friends, Groups and Requests. There is a sidebar on desktop and a bottom bar on phones. Times use IANA time zones and default to Asia/Kolkata.

## Capabilities and Constraints

The functional MVP is built, and visual finishing (Common Ground) is complete. It includes:
- email/password and Google sign-in
- guided onboarding and profiles
- mutual friendships, blocking and private groups with invitations
- per-relationship schedule visibility (availability-only or full timetable)
- one active semester with a weekly timetable, explicit confirmation of completeness, cancellations, personal holidays, private busy blocks and exam timetables
- Free Right Now on Home
- common availability search in list and calendar views
- text and WhatsApp sharing
- in-app notifications
- reviewed timetable extraction from images and text

The product uses these terms for availability:
- **Free** means confirmed coverage with no busy commitment.
- **Busy** means known busy evidence.
- **Unknown** means anything else.

Availability is schedule-derived only. It never implies physical presence, willingness to meet or online activity.

The authoritative scope is [PRODUCT_DESIGN.md](PRODUCT_DESIGN.md), and decisions are recorded in [DECISIONS.md](DECISIONS.md). Deferred features are public snapshot links, shareable images, calendar import, semester copying, extra alert channels and a native app. The remaining open decisions are listed in PRD section 15.

## Brand Commitments

- The product name is SlotSync.
- The visual direction is Common Ground, recorded in [DESIGN.md](DESIGN.md), including the Soft Join wordmark.
- Voice: between plain and friendly, with wit (owner decision, 16 December 2026). Copy is clear and direct first, with light warmth and a dry, understated wit where it fits, such as empty states, onboarding and small confirmations. The wit is a light touch: no slang, emoji or exclamation-heavy cheer, and the joke never replaces the information.
- Keep wit out of errors, access loss, privacy and anything uncertain. In those places, say plainly what happened and what to do next.
- Copy stays honest about uncertainty: it says when something is unknown or stale instead of guessing.

## Evidence on Hand

There are no real testimonials, user counts, student test results or press. The usability study with about 10 to 20 student testers has not run yet. Do not invent quotes, metrics, adoption figures or benchmarks.

Real assets in the repository:
- Common Ground tokens, fonts and brand marks (see [DESIGN.md](DESIGN.md))
- the acceptance traceability table at [docs/reference/acceptance-traceability.md](docs/reference/acceptance-traceability.md)
- the measured search timing in decision 096

## Product Principles

1. Correct before convenient: never present Unknown or unverified data as Free.
2. Everyone selected counts: no partial results and no silently dropping people.
3. Private by default: private busy-block details never appear to others, in sharing, in logs or in errors.
4. Stop at discovery: show when people are free and leave planning to them.
5. Say it in words: status and availability never rely on colour alone.

## Accessibility & Inclusion

WCAG 2.2 AA across core journeys is the target. This includes:
- semantic native controls that work with a keyboard, with visible focus
- availability cues that do not depend on colour
- reduced-motion and Pause motion equivalents
- light, dark and Match device themes
- forms that work without JavaScript where practical
