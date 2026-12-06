# FixNow Ghana: system plan

This is a plain-language description of the whole FixNow Ghana system as the code stands today: who uses it, every
screen, the rules and limits, how a report moves, how the parts fit together, and what is still missing. It is written
for someone seeing FixNow for the first time. Every number below comes from the code; the file it comes from is named
so it can be checked.

The public demo shows only the resident side, because the staff area needs a real server. The staff and admin screens
are real and are shown here and in the [screen gallery](screens/index.html#staff) (on the demo site:
[screens/#staff](https://robertrese.github.io/fixnow-ghana/screens/#staff)).

## 1. What FixNow is, and what it is not

**What it is.** FixNow Ghana is an app for reporting community problems in Ghana: flooding and drainage, roads and
bridges, waste, water supply, electricity, fire risk, clinic access, public safety, food or market prices, school
facilities, and anything else. A resident reports a problem from their phone, even without a connection. A moderator
checks it before anything becomes public. The report then goes to the staff of the office responsible for that area,
who update the resident as they work on it. Emergency numbers (112, Police 191, Fire 192, Ambulance 112 or 193) are one
tap away on Home, and every call asks for confirmation first.

It has four parts:

- a web app for residents (works offline, can be added to a phone's Home Screen);
- a staff area for moderators, office staff and admins (a separate web page);
- a Node.js server with an SQLite database;
- an Android app that wraps the web app.

**What it is not.**

- **It is a prototype, not a live service.** The server has not been deployed anywhere. The only thing online is the
  public demo, a static copy of the resident app with sample data that sends nothing.
- **It is not connected to any agency.** No District Assembly, NADMO office, utility or police service uses FixNow.
  Every office in the code and screenshots is a clearly named sample ("Sample District Assembly", "Sample Flood
  Response Desk", "Sample Water and Power Desk"). FixNow never sends a report to an outside agency; an admin can only
  record by hand that an office was told by some other route (section 5).
- **It is not pilot-ready.** Section 7 lists what is missing.

## 2. Users and roles

The server knows two kinds of people: residents, who need no account, and staff, who have an account made by an admin.
A staff account has a role, an office (called "agency" in the code), and for office staff a region and an MMDA
(district). The role decides what someone can do; the office and area decide which reports they can see.

The staff area offers seven roles when an admin creates an account (`ROLES` in `outputs/staff.js`): Moderator, District
Assembly, Disaster Response Desk, Utility Desk, Field Responder, Office lead and Admin. The server treats "Admin" and
"Moderator" as special (`isAdmin`, `canModerate` in `work/fixnow-backend/server.js`), and "Office lead" can also
assign its own office's cases (`isOfficeLead`, `canAssignCases`); every other active account is an office responder.

### Resident (no account)

- **Sign-in:** none. A resident opens the app, accepts the privacy notice, terms and emergency notice once, and can
  report straight away. They never have to give their name or phone number.
- **Can see:** the Home screen with the emergency numbers, the public feed of verified reports near them ("Nearby", at
  an approximate location only), their own reports saved on this phone and their progress, and the notifications for
  those reports.
- **Can do:** make a report (six steps), save it offline, follow it with its reference and private tracking secret,
  find a report from another phone with the same two codes, mark a verified public report as confirmed, getting
  worse, fixed or incorrect (one signal per phone per report; signals do not set priority), confirm that a resolved
  report is really fixed, or ask for it to be reopened (a reason is required), and change settings (Large text,
  Appearance, the side menu).
- **Can never see:** anyone's contact details, any exact location or GhanaPostGPS address, any report a moderator has
  not verified, photos a moderator has not cleared, staff notes, or the audit log.
- **Optional resident accounts** exist in the server (sign-in with a code sent by SMS, or a password) but are switched
  off: they need an SMS provider that has not been set up, and Google and Apple sign-in are not finished (section 7).

### Moderator

- **Sign-in:** username and password on the staff page (`staff.html`). A session lasts 12 hours. Sign-out removes the
  session, unsent updates and everything shown.
- **Can see:** every report, including reports waiting for review, hidden and rejected ones. On a report's case page:
  the exact location and the contact details the resident chose to give. Each opening of a case page is recorded in
  the audit log (`case_viewed`).
- **Can do:**
  - review new reports: **Verify and publish** (needs a note, a tick confirming the public text shows no contact
    details, exact address or other identifying information, and a safe public location), **Reject** (needs a
    reason), **Hide** (needs a reason), **Escalate**, flag and unflag;
  - review photos: mark a photo as checked and clean, show it publicly, reject it, or withdraw a public photo;
  - see which verified reports no office can see yet ("No office can see this");
  - assign and reassign cases, post updates, and change routing for a report;
  - review evidence photos uploaded by office staff.
- **Can never see:** the private tracking secret (the server keeps only a hash of it), a resident's network address
  (stored as a keyed hash), or staff passwords (stored with scrypt).

### Office responder (Assembly, Disaster Response Desk, Utility Desk, Field Responder and other offices)

- **Sign-in:** username and password on the staff page, made by an admin. A session lasts 12 hours.
- **Can see:** only reports inside their own region and MMDA, and only once a moderator has verified or escalated a
  report **and** the routing rules have sent it to their own office, or when it is assigned to them
  (`reportVisibleToActor` in `server.js`). Reports waiting for review, hidden or rejected stay with moderators. Lists
  never show contact details or exact locations. A case page shows the exact location; contact details only to the
  responder the case is assigned to.
- **Can do:** accept a case and then, once it is accepted or assigned to them, move it through the statuses allowed (section 4), post a public update with a separate
  internal note, escalate with a reason, and upload evidence photos (which a moderator then reviews).
- **Can never see:** reports outside their area or not routed to their office, contact details of cases not assigned
  to them, the review queue, routing rules, staff accounts or the audit log.

### Office lead

- **Sign-in and what they see:** the same as an office responder of their office: only their own office's cases in
  their own region and MMDA.
- **Can do:** everything an office responder can, plus **assign and reassign** their office's cases, but only to active
  staff of the same office whose area covers the case. The Assign dialog lists only those people, and the server
  refuses anyone else. Every assignment and reassignment is recorded in the audit log (`report_assign`,
  `report_reassign`).
- **Cannot:** move a case to a different office (a routing override). That stays with moderators and admins.

### Admin

- **Sign-in:** username and password on the staff page. On the local server the admin password is generated into a
  local settings file that is never committed.
- **Can see and do:** everything a moderator can, plus three extra tabs:
  - **Routing:** offices and settings, routing rules (which office gets which type of report in which area), a routing
    recommendation for a report and a manual override, and recording whether an office received a report by another
    route;
  - **Staff:** create staff accounts and invitation codes, and see the list of accounts;
  - **Audit log:** every recorded action (section 4).
  It also has a production readiness check and a data retention preview with "Run it now".
- **Can never see:** passwords, tracking secrets, or residents' raw network addresses.

## 3. Every page and screen

Screenshots are from `design/screens/` (light mode, phone for residents and laptop for staff; every screen also exists
in dark mode). They use sample data. The full set, with phone and laptop in light and dark, is in the
[screen gallery](screens/index.html).

### Resident app (`outputs/fixnow-ghana.html`): anyone can open it

| Screen | Purpose | Screenshot |
| --- | --- | --- |
| Welcome and consent | First screen: what FixNow does, then three points to accept (privacy, terms, emergency notice). | <img src="screens/img/light-phone-01-welcome.webp" width="150" alt="Welcome screen"> |
| Home | Report a problem, Call 112, the six common problem types, emergency hotlines, nearby activity. | <img src="screens/img/light-phone-02-home.webp" width="150" alt="Home screen"> |
| Report step 1: What happened? | Choose the problem type (11 types, one list shared with the server). | <img src="screens/img/light-phone-04-step-1.webp" width="150" alt="Report step 1"> |
| Report step 2: Where is it? | Community or landmark, region and MMDA; exact GPS only with consent. | <img src="screens/img/light-phone-05-step-2.webp" width="150" alt="Report step 2"> |
| Report step 3: Describe the problem | Description, severity, people affected, and three optional yes/no questions. | <img src="screens/img/light-phone-06-step-3.webp" width="150" alt="Report step 3"> |
| Report step 4: Add a photo | Up to 5 photos; required for three types, always with a way out (section 4). | <img src="screens/img/light-phone-07-step-4.webp" width="150" alt="Report step 4"> |
| Report step 5: Your contact | Optional phone number or a trusted contact, only with consent. | <img src="screens/img/light-phone-08-step-5.webp" width="150" alt="Report step 5"> |
| Similar report found | Shown when a similar report exists nearby; nothing is merged automatically. | <img src="screens/img/light-phone-09-similar.webp" width="150" alt="Similar report found"> |
| Report step 6: Review and submit | Everything entered, with "Not answered" for skipped questions. | <img src="screens/img/light-phone-10-step-6.webp" width="150" alt="Report step 6"> |
| Report submitted | Shown only once the server confirms: the reference and the private tracking secret. | <img src="screens/img/light-phone-11-success.webp" width="150" alt="Report submitted"> |
| My reports | Reports from this phone, with search and status. | <img src="screens/img/light-phone-12-my-reports.webp" width="150" alt="My reports"> |
| Report progress | The timeline of public updates for one report. | <img src="screens/img/light-phone-13-timeline.webp" width="150" alt="Report progress"> |
| Nearby | The public feed: verified reports only, at approximate locations, with filters. | <img src="screens/img/light-phone-14-nearby.webp" width="150" alt="Nearby"> |
| Report detail | One public report; approximate area only. | <img src="screens/img/light-phone-15-detail.webp" width="150" alt="Report detail"> |
| Profile | Account options, accessibility, appearance, the side menu, staff access, privacy. | <img src="screens/img/light-phone-16-profile.webp" width="150" alt="Profile"> |
| Find a report | Look up a report from another phone with its reference and secret. | <img src="screens/img/light-phone-17-find-report.webp" width="150" alt="Find a report"> |
| Call confirmation | Every emergency call is confirmed first; Android opens the dialler, never calls directly. | <img src="screens/img/light-phone-19-call-112.webp" width="150" alt="Call confirmation"> |
| Hotline choice | For services with two numbers (Fire: 192 or 112). | <img src="screens/img/light-phone-20-hotline-choice.webp" width="150" alt="Hotline choice"> |

States the resident can meet:

| State | What it means | Screenshot |
| --- | --- | --- |
| My reports, empty | Nothing sent from this phone yet. | <img src="screens/img/light-phone-03-my-reports-empty.webp" width="150" alt="My reports, empty"> |
| Saved and waiting to send | No connection: the report is safe on the phone. No reference or secret until the server confirms. | <img src="screens/img/light-phone-21-saved-waiting.webp" width="150" alt="Saved and waiting to send"> |
| Not sent yet | An unsent report in My reports. | <img src="screens/img/light-phone-22-not-sent-yet.webp" width="150" alt="Not sent yet"> |
| Offline | Home without a connection. | <img src="screens/img/light-phone-23-offline.webp" width="150" alt="Offline"> |
| Could not load | Nearby when the server cannot be reached. | <img src="screens/img/light-phone-24-nearby-error.webp" width="150" alt="Nearby could not load"> |
| Find a report: error | Wrong reference or secret. | <img src="screens/img/light-phone-18-find-report-error.webp" width="150" alt="Find a report error"> |

Other resident screens without their own screenshot: Notifications (the list of unread updates on this phone's
reports), Privacy and consent, the account options dialog, and the public policy pages in `outputs/` (privacy, terms,
support).

### Staff area (`outputs/staff.html`): moderators, office responders and admins

Each staff member sees only the tabs their role allows (`tabsForRole` in `staff.js`): moderators and admins see
**Review** and **Cases**; office responders and office leads see **Cases** only; admins also see **Routing**, **Staff** and
**Audit log**. From 1100 px wide, the list and the chosen report sit side by side; on smaller screens a report opens on
its own page.

| Screen | Purpose | Who can open it | Screenshot |
| --- | --- | --- | --- |
| Sign in | Username and password. In the public demo it explains that sign-in needs a real server. | Anyone; only staff accounts get in | <img src="screens/img/light-laptop-30-staff-sign-in.webp" width="220" alt="Staff sign in"> |
| Review queue | New reports waiting for a moderator: immediate danger and Critical first, then longest waiting. | Moderators, admins | <img src="screens/img/light-laptop-31-staff-review.webp" width="220" alt="Review queue"> |
| Review page | Private details, the public preview, and the office the report will be routed to. | Moderators, admins | <img src="screens/img/light-laptop-32-staff-review-page.webp" width="220" alt="Review page"> |
| Verify and publish | Needs a note and the privacy confirmation. | Moderators, admins | <img src="screens/img/light-laptop-33-staff-verify.webp" width="220" alt="Verify and publish"> |
| Reject | Needs a reason. | Moderators, admins | <img src="screens/img/light-laptop-34-staff-reject.webp" width="220" alt="Reject with a reason"> |
| All cases | Every released case, including those no office can see yet. | Moderators, admins | <img src="screens/img/light-laptop-35-staff-all-cases.webp" width="220" alt="All cases"> |
| Office cases | Only cases verified or escalated and routed to this office, in its area. | Office responders | <img src="screens/img/light-laptop-36-staff-desk-cases.webp" width="220" alt="Office cases"> |
| Case page | Exact location for staff whose area covers the report; contact details only for the assigned responder, moderators and admins. Each opening is audited. | Staff who can see the report | <img src="screens/img/light-laptop-37-staff-case-page.webp" width="220" alt="Case page"> |
| Post an update | A public update for the resident, kept apart from the internal note. | Staff who can act on the case | <img src="screens/img/light-laptop-38-staff-update.webp" width="220" alt="Post an update"> |
| Change password | Current password, then a new one of at least 12 characters, twice. Opened from the menu (a key button beside Sign out on phones). For an account that must change its password, the only screen after signing in, with Sign out. | Every signed-in staff member | Not in the gallery yet |

### Admin screens (inside the staff area)

| Screen | Purpose | Screenshot |
| --- | --- | --- |
| Routing | Offices, settings and routing rules (sample offices and rules in the screenshots). | <img src="screens/img/light-laptop-39-staff-routing.webp" width="220" alt="Routing"> |
| Staff accounts | Accounts and invitations; create an account with a temporary password. | <img src="screens/img/light-laptop-40-staff-accounts.webp" width="220" alt="Staff accounts"> |
| Audit log | Every recorded action. Network addresses are a keyed hash, except staff sign-ins. | <img src="screens/img/light-laptop-41-staff-audit.webp" width="220" alt="Audit log"> |

Admin dialogs without their own screenshot: Add an office or setting, Add a routing rule, Create an invitation,
Record a delivery outcome, Production readiness, and Data retention preview.

## 4. Rules and limits

### What a report needs

The server refuses a report without a **problem type** (one of the 11 in `REPORT_TYPES`), a **severity** (Low, Medium,
High or Critical; nothing is pre-selected), a **community** and a **description**, and it needs a **region and MMDA**
(typed in, or worked out from an exact location inside an official Ghana MMDA boundary). Everything else is optional.
"People affected" starts empty.

Text limits (`createPublicReport` in `server.js`): description 2,000 characters, title 120, community 160, contact 160.
"People affected" is kept between 0 and 1,000,000. A moderator's note is cut at 1,000 characters.

A report with contact details needs the resident's consent to their use. Exact GPS needs separate, explicit consent.

### Photo rule

- On every type, "Add a photo" is the first and largest control on step 4. A report can have up to **5 photos**.
- For **Flooding or drainage, Road or bridge, and Waste or sanitation** (`photoRequired` in `REPORT_TYPES`, read only
  by `photoRequiredFor()`), the app asks for a photo before Continue and Submit, but there is always a way out: "I
  can't add a photo". No reason is asked, and nothing about that choice is recorded or sent. The server accepts
  reports without photos.
- The app accepts JPEG, PNG or WebP up to **12 MB**, shrinks it to at most **1,600 px** on its longest side, saves it
  as JPEG at quality 0.78, and shrinks it again if it is still over 750 KB.
- The server accepts each image only if it really is a JPEG, PNG or WebP (it checks the content, not the name) and is
  at most **750,000 bytes**. New photos are held privately until a moderator reviews them.
- A photo never blocks a report: if the server refuses a photo, or fails on it **3 times**
  (`PHOTO_UPLOAD_ATTEMPTS`), the report is sent without it and the resident is told.
- At most **4 photos** per report can be public (`PUBLIC_IMAGES_PER_REPORT`), each only after a moderator marks it
  clean and confirms no faces, number plates or house numbers are visible. The server re-writes each public photo
  without its hidden metadata. Rejecting a photo withdraws it.
- Office staff evidence photos follow the same 750,000-byte, JPEG/PNG/WebP rule.

### The yes/no rule

Step 3 has three optional questions: immediate danger, way blocked, getting worse (`YN_QUESTIONS`). They start with
nothing selected. Each answer is stored as `"yes"`, `"no"` or `""`; a skipped question shows as **"Not answered"**
everywhere (review step, saved report, server, staff case page), never as "No".

### Request limits and sign-in lockouts

Request counters are kept in the server's memory per network address (`checkRateLimit`, `consumeSecurityRateLimit`);
they restart from zero when the server restarts.

| What | Limit |
| --- | --- |
| Any request to the server | 180 per minute per network address (`API_RATE_LIMIT_PER_MINUTE`) |
| Staff sign-in requests | 20 per minute per network address |
| New public reports | 5 per hour per network address (`PUBLIC_REPORT_LIMIT_PER_HOUR`, can be changed in settings) |
| Staff account lockout | 5 failed sign-ins within 15 minutes lock that username for 10 minutes (kept in the database) |
| Resident SMS codes (switched off) | 5 per phone, 8 per device and 20 per network address, each per hour; a code lasts 5 minutes (settable from 2 to 15), can be resent after 60 seconds (30 to 600), and allows 5 wrong tries (3 to 10) |
| Resident password sign-in (switched off) | 10 per phone and 30 per network address, each per 15 minutes |
| Staff password changes | 10 per account per 15 minutes |
| Request size | 2,000,000 bytes per request (`BODY_LIMIT_BYTES`) |

There is **no limit** on the number of reports per person overall (only the hourly limit per network address), on how
many reports a moderator or office can handle, or on the number of staff accounts.

### Sessions and passwords

- A staff session lasts **12 hours** (`SESSION_TTL_HOURS`). A resident account session would last 24 hours (settable
  from 1 to 168), but resident accounts are switched off.
- Staff passwords are stored with scrypt and must be at least **12 characters** everywhere: when an account is created,
  when a password is changed, and in the staff area (`STAFF_PASSWORD_MIN_LENGTH`). A new password must differ from the
  current one.
- An account marked "must change password" (new accounts, and the first admin except on a local demo server) can do
  nothing else until it is changed: the server refuses every request except `/api/me`, `/api/change-password` and
  `/api/logout`. A change is audited (`password_changed`) and signs the account out on other devices.
- An invitation code lasts **7 days** by default (1 to 30).
- There is no password reset for staff (section 7).

### Internal work targets (staff only)

Each report gets a "due" time for staff from its severity (`slaDueAt` in `server.js`): Critical 4 hours, High 24
hours, Medium 72 hours, Low 120 hours. Staff lists show "Due" or "Overdue". These are internal targets in the code,
not promises and not measured response times; residents never see them.

### Statuses

A report's status is one of Open, Acknowledged, Dispatched, In Progress, Blocked, Escalated, Resolved and Reopened
(`REPORT_STATUSES`), plus Rejected after a moderator rejects it. Office staff can only make these moves
(`validateResponderTransition`):

| From | Can move to |
| --- | --- |
| Open | Acknowledged, In Progress, Blocked, Escalated |
| Acknowledged | Dispatched, In Progress, Blocked, Escalated |
| Dispatched | In Progress, Blocked, Escalated |
| In Progress | Blocked, Resolved, Escalated |
| Blocked | In Progress, Escalated |
| Escalated | In Progress, Blocked, Resolved |
| Reopened | Acknowledged, In Progress, Escalated |
| Resolved | nothing (only the resident can reopen it, with a reason) |

### Public and private

| Public (after moderator verification) | Private (staff only, by role) | Never stored or never shown |
| --- | --- | --- |
| Problem type, severity, status and public updates | Exact GPS and GhanaPostGPS address (staff whose area covers the report) | Raw network addresses of residents (stored only as a keyed hash) |
| An approximate location for the area, never the exact spot | Contact details (assigned responder, moderators, admins) | Tracking secrets (stored only as a hash) |
| Description as checked by the moderator | Internal notes, unverified, hidden and rejected reports | Staff passwords (stored only as an scrypt hash) |
| Photos cleared by a moderator, without metadata | Photos waiting for review | Whether a resident tapped "I can't add a photo" |

The word "anonymous" is never used: staff can see the contact details people choose to give, and the server keeps a
hashed network address. The app says people do not have to give their name or number.

### What is audited

Every action below is written to the audit log with who did it, when, and what it was about (`logAudit`):

- **Sign-in and accounts:** sign-in, failed sign-in, sign-out, password changed, account created or updated,
  invitation created or accepted, office onboarding requested, approved or rejected.
- **Reports:** public report created, public report signals, report synced, report changed, every moderation action
  (verify, reject, hide, unhide, flag, unflag, escalate), assignment and status actions, and **each opening of a case
  page** (`case_viewed`, noting whether contact details were shown).
- **Photos:** resident photos and staff evidence held for review, approved, rejected, shown publicly or withdrawn.
- **Routing and settings:** routing recommended or overridden, delivery outcome recorded, routing rule and office
  created or updated, emergency numbers updated, and each retention run.

For residents' actions the log stores a keyed hash of the network address (`iphash:…`). Only staff sign-in attempts
(`login`, `login_failed`) keep the raw address, for security review. The server gives the staff area the latest 500 entries.

### Data retention

- **Contact details** on reports older than **90 days** (or the number of days in an admin's retention rule) are
  removed, along with expired sessions, used or expired sign-in codes and expired invitations, **but only when an admin
  runs it**: the admin sees a preview first and then chooses "Run it now". Nothing runs on a schedule.
- **Reports, public photos and the audit log** have no retention limit in the code: they are kept until deleted by
  hand.
- On the phone, a resident's reports stay in the browser's storage until they are removed. Safari can clear a web
  app's saved data after 7 days without a visit, so the app suggests adding it to the Home Screen.

## 5. How a report moves through the system

```mermaid
flowchart LR
  A[Resident fills in the six steps] --> B{Online?}
  B -->|no| C["Saved on the phone: Saved and waiting to send"]
  C -->|"connection returns, app open"| D[Sent to the server]
  B -->|yes| D
  D --> E["Report submitted: reference and private secret"]
  E --> F{Moderator review}
  F -->|"Reject or Hide, with a reason"| G[Stays private]
  F -->|"Verify and publish, or Escalate"| H[Routing rules pick an office]
  H -->|no rule matches| I["Moderators and admins only: No office can see this"]
  H --> J["Office staff in that area: accept, update, resolve"]
  F -->|Verify and publish| K[Public feed at an approximate location]
  J --> L[Resolved]
  L -->|resident confirms| M["Stays Resolved, confirmed by the resident"]
  L -->|"resident asks to reopen, with a reason"| N[Reopened] --> J
```

| Stage | What happens | What the resident sees |
| --- | --- | --- |
| 1. Saved on the phone | The six steps are filled in. A draft is kept on the phone while they work (in IndexedDB). | The report form; on Review, "Not answered" for skipped questions and "No photo added" if there is none. |
| 2. Queued | Without a connection, the report and its photos wait in a queue on the phone (IndexedDB). | "Saved and waiting to send". In My reports: "Not sent yet". No reference or secret yet. |
| 3. Sent | When the phone is online with the app open, the queue sends each report once (a submission key stops duplicates). If the server does not answer at all, the report waits and tries again. | "Report submitted", with the reference and the private tracking secret, only after the server confirms. If photos could not be sent, a message says so. |
| 4. Moderated | A moderator verifies and publishes, escalates, rejects or hides it, with the notes and checks in section 2. | Status in My reports and on Report progress. A verified report appears in Nearby at an approximate location. |
| 5. Routed | Verifying or escalating runs the routing rules, which choose an office by type and area. Admins can override. Nothing is sent outside FixNow. | Nothing new: routing is internal. |
| 6. Worked on | Office staff in that area accept the case and move it through the statuses, with public updates and internal notes. | Each public update and status, in Report progress and in Notifications. The app checks for updates at most once a minute while it is open and online, for up to 20 reports. |
| 7. Resolved | Staff mark it Resolved. | "Resolved". The resident can confirm the fix, or ask to reopen it with a reason (status Reopened). |

In the demo, reports have the `demo-local` state: they are never queued or sent, the demo has its own storage and
queue name, and the server refuses demo reports.

## 6. Architecture

```mermaid
flowchart TB
  subgraph device["Phone or computer"]
    R["Resident web app<br/>fixnow-ghana.html"]
    SW["Service worker<br/>offline cache"]
    Q[("Phone storage<br/>reports, drafts, queue")]
    S["Staff area<br/>staff.html, staff.js"]
  end
  subgraph android["Android app"]
    W["WebView wrapper<br/>com.fixnowghana.command"]
  end
  subgraph server["Server, not deployed yet"]
    API["Node.js 22 API<br/>work/fixnow-backend/server.js"]
    DB[("SQLite database<br/>node:sqlite")]
    F[("Photo files<br/>private and public folders")]
  end
  W -->|shows| R
  R <--> SW
  R <--> Q
  R -->|"public API: reports, photos, tracking, Nearby"| API
  S -->|"staff API, signed in"| API
  API <--> DB
  API <--> F
  API -.->|"optional, not set up"| X["SMS provider, upload scanner,<br/>monitoring, Google Maps"]
```

- **Resident web app** (`outputs/fixnow-ghana.html`): one page holding the HTML, CSS and JavaScript, about 0.5 MB.
  It must stay under 120 KiB gzipped and 600 KiB raw. Fonts, scripts and styles are bundled; nothing loads from the
  network at runtime.
- **Offline cache** (`outputs/service-worker.js`): keeps every file of the app on the phone, so the app opens without
  a connection. The cache name changes with every release.
- **Offline queue and storage**: drafts and the send queue live in the browser's IndexedDB; the list of the
  resident's reports and their settings in its local storage.
- **Server** (`work/fixnow-backend/server.js`): a Node.js 22 server with an SQLite database (`node:sqlite`). It
  checks every request (origin, size, rate limits), enforces the roles in section 2, stores photos in a private folder
  until a moderator clears them, and writes the audit log. In production mode it refuses to start without its
  secrets set and with an unrestricted allowed origin. Its integration test is `work/fixnow-backend/test-api.js`.
- **Staff area** (`outputs/staff.html`, `staff.js`, `staff.css`): a separate page, so resident pages never load staff
  code. It has a strict content security policy: no inline scripts or styles, and connections only to the FixNow
  server. Contact details and exact locations appear only on a case page, from `GET /api/reports/:id/case`.
- **Android app** (`work/fixnow-android/`): a WebView wrapper that ships the same web files. It opens the dialler for
  calls (never calls directly), draws edge to edge, follows the phone's dark mode, and, in debug builds only, talks to
  a server on the computer over USB.
- **iPhone and iPad**: the web app in Safari, added to the Home Screen. There is no App Store app.
- **Public demo** (`docs/`, built by `npm run build:demo`): a static copy of the resident app with sample data, the
  demo journey, and the screen gallery. It never contacts a server.

## 7. What is missing or planned

Honest list, from the code and the project notes:

- **Not deployed.** There is no live server, domain or HTTPS hosting. Checks on real iPhones (notch, keyboard, Add to
  Home Screen, offline, camera, location, calls) need the app online over HTTPS and have not been done.
- **No real agencies.** All offices are samples. No agency has agreed to use FixNow, and there is no connection to any
  agency system: an admin can only record by hand that an office was told by another route.
- **Staff password reset:** there is no "forgot password", and an admin cannot set a new temporary password for an
  existing account. Changing a password needs the current one.
- **Joining as staff:** admins can create invitation codes, but there is no screen to accept one. Offices can ask to
  join through the server (`/api/onboarding/request`), but no screen sends or reviews those requests.
- **Managing offices:** an admin adds or edits offices and settings in a basic dialog that takes settings as JSON.
  There is no proper office management screen, and no way to delete an office (only to make it inactive).
- **Emergency numbers:** they come from `outputs/emergency-contacts.js`. The server can update them, but there is no
  screen for it.
- **Resident accounts:** built in the server but switched off. Sign-in by SMS code needs an SMS provider; Google and
  Apple sign-in need server-side checks that are not written. Without an account, a resident's reports stay on one
  phone, and they move them by reference and secret.
- **Notifications:** only an in-app list, checked while the app is open. There are no push notifications, SMS or
  email.
- **Languages:** English only. Twi, Ga, Ewe, Hausa, Dagbani and Fante are labelled as planned in the app.
- **Photo scanning:** no virus or content scanner is connected, so every photo depends on a moderator's review.
- **Maps:** Google Maps is off until a key is set up.
- **Data retention** runs only when an admin starts it, and reports, photos and the audit log have no time limit.
- **Request limits** live in the server's memory, so they reset on restart and would not be shared across several
  servers.
- **Android:** the debug app was rebuilt with the V4 design on 1 December 2026 (from `main` after pull request 5) and
  passed the smoke, insets, theme, staff and motion checks on Android 11 and the smoke check on Android 16 (pull request
  6). It is a debug build only: there is no signed release on the Play Store, and every later change to the web files
  needs a rebuild and the smoke check before an APK is handed out.
- **Other devices:** basic phones would need SMS or USSD, which is a separate project. An App Store app would need a
  Mac, a paid Apple Developer account and Apple's approval, and is not planned without the owner's decision.
