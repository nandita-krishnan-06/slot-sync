# Product design

## Purpose and scope

College students across Indian universities coordinate around timetables spread across screenshots, PDFs, and calendars. SlotSync is a web-first, person-centric availability tool. Groups simplify friend-circle management and provide an additional authorization relationship. People are the primary unit of discovery. Build responsive, mobile-friendly web flows from the start. A native mobile application is outside initial implementation. A personal dashboard brings availability across groups into one place.

Students make plans elsewhere. Excluded features include meeting creation, confirmation, RSVPs, attendance tracking, voting, cancellation, rescheduling, recurring meeting management, chat, comments, and in-app meeting coordination. SlotSync has no general-purpose social networking features.

## Accounts, relationships, and privacy

Registration is unrestricted. Google OAuth and email/password are supported, and university email verification is not mandatory. Users discover friends via unique usernames, personal invitation links, and QR codes, and can establish mutual friendships independently of groups.

Users can belong to multiple private, invitation-only groups. Naming a new group generates its invitation link. Members can see the full roster, have equal routine permissions, and can browse before completing their timetable. Leaving removes group access and preserves the member's personal timetable.

A mutual friendship or shared group membership can grant access under the applicable privacy settings. The two levels are availability only and full academic timetable, including subject and classroom. Full timetable visibility is the global default, with per-friend and per-group overrides. Personal busy blocks affect their owner's availability and their details remain private at every level. FastAPI verifies the relationship first and applies the effective permission consistently across API endpoints and screens. See decision 016 for the accepted override order.

## Common availability

Choose individual friends, a whole group, or selected people across groups. Deduplicate by identity when selections overlap. Include every selected person, including members with incomplete timetables.

Search a day, week, or custom date range using a minimum continuous duration. Include all seven days by default. Preferred daily windows filter results and carry no busy commitment. A returned interval requires every selected person to be known Free throughout it. Unknown prevents confirmation wherever it applies. Never silently drop a selected participant. Distinguish a genuine absence of common free time from a result limited by Unknown data.

Show the selected people covered by each slot, with list and calendar/week views and user-selectable sorting. Earliest-first is the proposed default. Participant-count thresholds, partial attendance, and count-based sorting are superseded.

## Timetables and exceptions

Each user has one active semester at a time and one recurring weekly timetable per semester. Users can copy a prior timetable, edit it, and activate a new semester. A semester archives automatically at its end. Alternating weeks are out of scope. Manual input supports a weekly grid and individual entries with subject and classroom or location. Flag and resolve overlapping classes before saving or activating a timetable.

Date-specific exceptions include one-day class cancellations that preserve recurring rules. Holiday support includes manual, group-added, and imported holidays. Exam mode replaces the academic timetable with a separate exam schedule for that search. Private busy blocks still contribute to availability.

## Sharing and future capabilities

Share availability results as text, an image, a link, or via a one-click WhatsApp action. Anyone holding a valid public results link can open it until the chosen expiry. Disclosure rules, expiry choices, and revocation remain to be decided.

Future image/PDF extraction must show a preview, allow corrections, and require review before saving. Calendar import is limited to academic classes. Customisable notification preferences are in scope, with triggers and delivery channels open.

The [decision register](DECISIONS.md) tracks unresolved behaviour, including requester inclusion, readiness, relationship lifecycle, and public sharing disclosure.
