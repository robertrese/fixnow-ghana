"use strict";

// Staff area (staff.html): moderator review queue, responder cases and case pages, all scoped by the server.
const assert = require("assert");
const fs = require("fs");
const path = require("path");

const staffHtml = fs.readFileSync(path.join(__dirname, "staff.html"), "utf8");
const staff = fs.readFileSync(path.join(__dirname, "staff.js"), "utf8");
const css = fs.readFileSync(path.join(__dirname, "staff.css"), "utf8");
const maps = fs.readFileSync(path.join(__dirname, "map-foundation.js"), "utf8");
const worker = fs.readFileSync(path.join(__dirname, "service-worker.js"), "utf8");
const backend = fs.readFileSync(path.join(__dirname, "..", "work", "fixnow-backend", "server.js"), "utf8");

// Screens and roles.
for (const id of ["signInView", "staffTabs", "staffView", "staffPage", "pageBack", "dialogBackdrop", "dialogTitle"]) assert(staffHtml.includes(`id="${id}"`), `staff control ${id} should exist`);
assert(staff.includes('if (canModerate()) tabs.push({ id: "review"') && staff.includes('if (isAdmin()) tabs.push({ id: "routing"'), "tabs depend on the signed-in role");
for (const queue of ['["institutional", canModerate() ? "All cases" : "My office"]', '["assigned", "Assigned to me"]', '["overdue", "Overdue"]', '["escalated", "Escalated"]']) assert(staff.includes(queue), `case list needs the ${queue} filter`);
assert(staff.includes('id="caseSearch"') && staff.includes('id="caseCategory"') && staff.includes('id="caseStatus"'), "cases need search, type and status filters");

// Moderator review: urgent first, waiting time, verify, reject, escalate, hide, public preview, routing preview.
assert(staff.includes('api("/api/reports?queue=review")') && staff.includes("Reports with immediate danger or Critical severity are at the top"), "the review queue comes from the server, urgent first");
assert(staff.includes("function waited(") && staff.includes('esc(waited(report.createdAt))'), "review items show how long each report has waited");
for (const label of ["Verify and publish", '"Reject report"', '"Hide report"', 'data-act="escalate-review"', "What residents will see", "Where it goes after verification"]) assert(staff.includes(label), `review page needs ${label}`);
assert(staff.includes('if (!$("#verifyPrivacy").checked)') && staff.includes("privacyChecked: true"), "verifying needs the privacy confirmation");
assert(staff.includes('need("#moderationReason", "Add a reason.")'), "reject, hide and escalate need a reason");

// Private details only on the case page, never in lists.
assert(staff.includes('api("/api/reports/" + encodeURIComponent(id) + "/case")') && staff.includes("Private details, staff only"), "contact and exact location come from the case endpoint");
const itemSource = staff.slice(staff.indexOf("function itemHtml"), staff.indexOf("function bindItems"));
assert(!/contact|exactLatitude|coordinates|digitalAddress/.test(itemSource), "list items must never show contact details or exact locations");
assert(staff.includes("Only moderators and the responder assigned to this case can see contact details."), "staff without contact access are told why");
assert(staff.includes("Opening this page is recorded in the audit log."), "case views are audited and staff are told so");

// Field actions.
for (const action of ['data-act="accept"', 'data-act="update"', 'data-act="assign"', 'data-act="escalate"', 'data-act="photo"', 'data-act="routing"']) assert(staff.includes(action), `case page needs ${action}`);
assert(staff.includes("const NEXT_STATUSES") && staff.includes("Choose a checked photo or explain how the fix was confirmed"), "status changes follow the server's allowed transitions and resolution proof");
assert(/no outside office has been contacted by FixNow/i.test(staff) && /does not contact (any office|anyone) by itself/.test(staff), "escalation must not claim an unrecorded delivery");
assert(staff.includes("Back") || staffHtml.includes(">Back</button>"), "case pages have a Back button");
assert(staff.includes('history.pushState({ staffPage: true }, "")') && staff.includes('window.addEventListener("popstate"'), "browser and Android Back close a case page");

// Design rules on staff screens.
assert(!/text-transform:\s*uppercase/.test(css), "no ALL-CAPS labels");
assert(!/ · | &middot; /.test(staff + staffHtml), "no dot-joined meta text");
assert(/@media \(hover:hover\)/.test(css) && !/^[^@]*:hover/m.test(css.split("@media (hover:hover)")[0]), "hover effects only on devices that hover");
assert(css.includes(':root[data-theme="dark"]') && css.includes("--primary-bg:#fcd116; --primary-ink:#0d2a22"), "dark mode uses gold main actions with deep green text");
assert(!/\binset\s*:/.test(css), "spell out top/right/bottom/left for older browsers");
assert(css.split("100vh").length === css.split("100dvh").length, "every 100vh has a 100dvh line after it");

// Strict content security policy: only the page's own scripts and styles, connections only to the FixNow server.
const csp = (staffHtml.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/) || [])[1] || "";
assert(csp.includes("default-src 'none'") && csp.includes("script-src 'self';") && csp.includes("style-src 'self';"), "staff.html needs a strict content security policy");
assert(!/unsafe-inline|unsafe-eval|\*/.test(csp), "the staff policy must not allow inline code, eval or wildcards");
assert(/connect-src 'self' https:\/\/api\.fixnowghana\.org http:\/\/localhost:4180 http:\/\/127\.0\.0\.1:4180;/.test(csp), "staff pages may connect only to the FixNow server (and the local development server)");
assert(!/<script(?![^>]*\bsrc=)[^>]*>/.test(staffHtml), "staff.html must have no inline scripts");
assert(!/style="/.test(staffHtml + staff), "staff screens must not use inline style attributes, which the policy blocks");
assert(staffHtml.indexOf('<script src="staff-boot.js"></script>') < staffHtml.indexOf('<link rel="stylesheet" href="staff.css"'), "the theme is set before the first paint");

// Sign-out leaves nothing private on a shared phone.
const endSession = staff.slice(staff.indexOf("function endSession"), staff.indexOf("function removeLegacyStaffData"));
assert(endSession.includes("session = { server: session.server }") && endSession.includes("localStorage.removeItem(OUTBOX_KEY)"), "sign-out removes the staff session and unsent updates");
assert(endSession.includes('["#staffView", "#pageBody", "#dialogBody", "#tabButtons", "#sideWho"]'), "sign-out removes the last account's screens from the page");
assert(staff.includes('localStorage.removeItem(space + "-responder-reports")') && staff.includes('indexedDB.deleteDatabase("fixnow-responder-update-queue")'), "staff data kept by older versions is removed");
assert(staff.includes("saveJson(OUTBOX_KEY, outbox().filter((item) => item.actorId === Number(data.user.id)))"), "a new account never inherits another account's unsent updates");
for (const file of ["./staff-boot.js"]) assert(worker.includes(`"${file}"`), `${file} must be cached for offline use`);

// Map and server rules that stay from the original responder phase.
assert(maps.includes("initializeResponder") && maps.includes("exact authorised field location"), "responder map should use genuine exact authorised coordinates");
assert(maps.includes("!report?._responderAuthorized") && maps.includes("!token"), "responder map must refuse unauthenticated or unauthorised report data");
assert(backend.includes("20260810_07_responder_field_operations"), "responder operations need a versioned migration");
for (const table of ["responder_evidence", "report_assignments", "report_escalations", "responder_action_keys"]) assert(backend.includes(`CREATE TABLE IF NOT EXISTS ${table}`), `${table} should be durable`);
assert(backend.includes("function responderFieldAction") && backend.includes("function createResponderEvidence"), "field actions and evidence must be enforced by the backend");
assert(backend.includes("validateResponderTransition") && backend.includes("Status cannot move from"), "backend status transitions must be explicit");
assert(backend.includes("Resolution requires clean field evidence or a documented exception"), "resolution should require proof or a documented exception");
assert(backend.includes("Report is outside your permitted area") && backend.includes("reportInActorScope"), "responder scope enforcement must remain server-side");
assert(backend.includes("const PRIVATE_REPORT_KEYS") && backend.includes(".map(responderListReport)"), "staff lists must strip contact details and exact locations on the server");
assert(backend.includes("function canSeeReporterContact") && backend.includes('logAudit(actor, "case_viewed"'), "contact access is limited and case views are audited");
// Responders see only what a moderator has released and routed to their own office (or what is assigned to them).
const visibility = backend.slice(backend.indexOf("function reportVisibleToActor"), backend.indexOf("function canAssignCases"));
assert(visibility.includes("if (canModerate(actor)) return true;") && visibility.includes("Number(row.hidden) || row.status === \"Rejected\""), "moderators see everything; hidden and rejected reports stay with them");
assert(visibility.includes("Number(row.assignment_user_id || 0) === Number(actor.id)") && visibility.includes("canonicalScopeLabel(office) === canonicalScopeLabel(actor.agency)"), "responders see assigned cases and cases routed to their own office only");
assert(backend.includes(".filter((row) => reportVisibleToActor(actor, row))") && backend.split("reportVisibleToActor(actor, ").length - 1 >= 12, "every responder read and action uses the visibility rule");
assert(backend.includes('action === "approve" || action === "escalate" ? routeAfterModeration(reportId, actor, req)'), "verifying or escalating routes the report to its office at once");
assert(staff.includes("No office can see this") && staff.includes("No office will see this report."), "moderators are warned when a released report has no office");
assert(backend.includes('A reason is required to reject a report') && backend.includes('A reason is required to hide a report'), "reject and hide need reasons on the server");
assert(Number((worker.match(/fixnow-ghana-static-v(\d+)/) || [])[1]) >= 44, "the staff page needs the cache version that added it");

// Staff passwords (owner's review of pull request 7): one minimum length, 12 characters, wherever a staff password is
// set, and an account marked "must change password" can do nothing else until its owner has chosen a new password.
assert(backend.includes("const STAFF_PASSWORD_MIN_LENGTH = 12;") && /function insertUser\(input\) \{[\s\S]{0,300}staffPasswordProblem\(input\.password\)/.test(backend) && /pathname === "\/api\/change-password"\) \{[\s\S]{0,900}staffPasswordProblem\(body\.newPassword\)/.test(backend), "every staff password (new account, approved request, invitation, change) needs at least 12 characters");
assert(!/password\)\.length < (8|10)\b|newPassword\)\.length < (8|10)\b/.test(backend), "no older, shorter staff password minimum is left");
assert(backend.includes('const passwordChangeAllowed = new Set(["/api/me", "/api/change-password", "/api/logout"]);') && backend.includes("if (Number(actor.must_change_password) && !passwordChangeAllowed.has(pathname))") && backend.includes("passwordChangeRequired: true"), "the server refuses everything but a password change while the account must change its password");
assert(/pathname === "\/api\/change-password"\)[\s\S]{0,1600}logAudit\(actor, "password_changed"/.test(backend), "a password change is audited");
assert(backend.includes("mustChangePassword: !SEED_DEMO_ACCOUNTS") && backend.includes('if (SEED_DEMO_ACCOUNTS) throw new Error("SEED_DEMO_ACCOUNTS must be disabled in production");'), "the first admin must change the password at first sign-in, except with the local sample accounts, which production refuses");
for (const [username, password] of (backend.match(/\["(assembly|nadmo|utility|moderator)", "([^"]+)"/g) || []).map((row) => row.match(/"([^"]+)", "([^"]+)"/).slice(1))) assert(password.length >= 12, `the sample account ${username} also meets the 12-character rule`);
assert(staffHtml.includes('<section id="passwordView" aria-labelledby="passwordTitle" hidden>') && staffHtml.includes('<h1 id="passwordTitle" tabindex="-1">Change your password</h1>') && staffHtml.includes('autocomplete="current-password"') && (staffHtml.match(/autocomplete="new-password"/g) || []).length === 2, "the staff area has a Change password screen with the right password fields");
assert(/<div class="s-topbar-actions">\s*<button class="btn btn-icon" type="button" data-change-password aria-label="Change password"/.test(staffHtml) && /<div class="s-side-foot">[\s\S]*?<button class="btn" type="button" data-change-password>Change password<\/button>/.test(staffHtml), "Change password is in the phone top bar and the laptop side menu");
assert(staff.includes("const PASSWORD_MIN_LENGTH = 12;") && staff.includes("if (session.user.mustChangePassword) return showPasswordView(true);") && staff.includes("if (response.status === 403 && data.passwordChangeRequired && session.user)") && /\$\("#staffTabs"\)\.hidden = passwordForced;/.test(staff), "after signing in with a temporary password, the staff area shows only the Change password screen");
assert(staff.includes('if (password.length < 12) { $("#userPassword").focus(); throw new Error("Use at least 12 characters for the temporary password."); }'), "an admin creating an account also uses 12 characters");
assert(!/style=/.test(staffHtml) && !/<script>/.test(staffHtml), "the Change password screen keeps the strict content security policy (no inline styles or scripts)");

// Office lead: the one role besides moderators and admins that assigns cases, only within its own office and area.
assert(/const ROLES = \[[^\]]*"Office lead"[^\]]*\];/.test(staff), "admins can choose the Office lead role");
assert(backend.includes('const OFFICE_LEAD_ROLE = "office lead";') && /function canAssignCases\(actor\) \{\s*return canModerate\(actor\) \|\| isOfficeLead\(actor\);\s*\}/.test(backend), "only office leads, moderators and admins can assign cases");
assert(!/coordinator|supervisor/i.test(backend) && !/coordinator|supervisor|manager/i.test(staff), "the assign rule names only roles that exist (no coordinator, supervisor or manager)");
assert(/!canModerate\(actor\) && canonicalScopeLabel\(assignee\.agency\) !== canonicalScopeLabel\(actor\.agency\)/.test(backend) && /canModerate\(actor\) \|\| canonicalScopeLabel\(candidate\.agency\) === canonicalScopeLabel\(actor\.agency\)/.test(backend), "an office lead assigns and is offered only staff of its own office");
assert(/function overrideRoute\([^)]*\) \{[\s\S]{0,300}if \(!canModerate\(actor\)\) throw/.test(backend) && staff.includes('if (rec && canModerate()) actions.push({ label: "Choose a different office"'), "moving a case to a different office stays with moderators and admins");
assert(staff.includes("function canAssign() { return canModerate() || isOfficeLead(); }"), "the staff area shows Assign and Reassign only to office leads, moderators and admins");

// A taken username (checked first, and again if the database's unique rule refuses it) is a plain 409 message.
assert(backend.includes('const usernameTaken = () => Object.assign(new Error("That username is already taken"), { statusCode: 409 });') && backend.includes('if (db.prepare("SELECT id FROM users WHERE username = ?").get(username)) throw usernameTaken();') && backend.includes("throw usernameTaken();\n    throw error;"), "a taken staff username gives a clear 409 message, never a server error");

console.log("Staff area test passed");
