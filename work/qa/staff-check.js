"use strict";

// Staff area check (outputs/staff.html). Signs in as each demo role on a phone (390 px and 320 px) and a laptop,
// opens every staff screen, page and main dialog, screenshots them into work/qa/screenshots/staff/<light|dark>/,
// and fails on axe WCAG 2.1 A/AA violations, sideways scrolling, buttons under 44 px, page errors, or private details
// (contact or exact coordinates) in a list, any content security policy violation, or private data left after sign-out. Pass --dark for dark mode and --engine=webkit for Safari's engine.
// Needs the local API and web server, and the demo seed (npm run qa:seed). Local demo data only.
const path = require("path");
const fs = require("fs");
const { launchBrowser, contextOptions, localSettings, root, COLOR_SCHEME, RUN_FOLDER, THEME_LABEL, API, waitForStill } = require("./common");
const out = path.join(root, "work/qa/screenshots/staff", RUN_FOLDER || "light");
fs.mkdirSync(out, { recursive: true });
const axeSource = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const STAFF_URL = `${(process.env.FIXNOW_APP || "http://localhost:4173/fixnow-ghana.html").replace("fixnow-ghana.html", "staff.html")}?api=${encodeURIComponent(API)}`;
setTimeout(() => { console.error("Timed out after 10 minutes"); process.exit(1); }, 10 * 60 * 1000).unref();
let failures = 0;
const fail = (message) => { failures++; console.log(`FAIL: ${message}`); };

// Demo seed: three reports wait for review; the others are routed to one desk each by the demo routing rules.
const WAITING = ["Live wire hanging over the footpath", "Drain overflowing into homes", "Loose planks on the footbridge"];
const NOT_MINE = {
  assembly: ["Blocked drain floods the road after rain", "Streetlights out along the junction"],
  nadmo: ["Refuse not collected for two weeks", "Streetlights out along the junction"],
  utility: ["Refuse not collected for two weeks", "Blocked drain floods the road after rain"]
};
const roles = [["moderator", "moderator-sample"], ["assembly", "assembly-sample"], ["nadmo", "nadmo-sample"], ["utility", "utility-sample"], ["admin", null]];
const devices = [["phone", 390, 844], ["small", 320, 640], ["laptop", 1280, 800]];

(async () => {
  const browser = await launchBrowser();
  for (const [username, demoPassword] of roles) {
    for (const [device, width, height] of devices) {
      const context = await browser.newContext(contextOptions(width, height));
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      // Any content security policy violation (a blocked script, style, image or connection) fails the run.
      await page.addInitScript(() => {
        window.__cspViolations = [];
        document.addEventListener("securitypolicyviolation", (event) => window.__cspViolations.push(event.violatedDirective + " " + (event.blockedURI || "inline")));
      });
      const label = `${username} ${device}`;
      const check = async (screen, shot) => {
        await page.waitForTimeout(250);
        // Laptop: clicking a section in the folded side menu leaves the mouse resting on it, which opens the menu. Scanning
        // in the first moment of that opening measured the menu's text, already shown but still clipped by the narrow
        // panel, against the page behind it (GitHub, December 2026). So the mouse moves off the menu and the scan waits
        // until it has folded and nothing is moving. (The open menu is scanned on its own in side-menu-check.js.)
        if (device === "laptop") {
          await page.mouse.move(width - 4, height - 4);
          await page.waitForFunction(() => { const m = document.querySelector("#staffTabs"); return !m || m.hidden || !m.classList.contains("is-open"); }, null, { timeout: 3000 }).catch(() => {});
        }
        await waitForStill(page);
        if (shot && device !== "small") {
          // Full-length screenshots: a full page is a fixed layer, so it is laid out in the normal flow just for the picture.
          const dialog = await page.evaluate(() => !document.querySelector("#dialogBackdrop").hidden);
          // (Set through element.style, which the page's content security policy allows, unlike an added <style> tag.)
          const unfix = await page.evaluate((isDialog) => {
            if (!isDialog && document.querySelector("#staffPage").hidden && window.innerWidth < 900) {
              // Phone lists: the fixed tab bar would land mid-picture, so it goes to the end of the page for the shot.
              document.body.style.setProperty("position", "relative");
              document.querySelector(".s-tabs").style.setProperty("position", "absolute", "important");
              return "tabs";
            }
            if (isDialog || document.querySelector("#staffPage").hidden) return false;
            document.querySelector("#staffPage").style.setProperty("position", "static", "important");
            document.querySelector("#staffPage").style.setProperty("overflow", "visible", "important");
            document.querySelector(".s-shell").style.setProperty("display", "none", "important");
            document.querySelector(".s-topbar").style.setProperty("display", "none", "important");
            document.body.style.setProperty("overflow", "visible", "important");
            return true;
          }, dialog);
          // In WebKit, Playwright's screenshot inserts a style of its own, which the policy reports; that is the test tool,
          // not the page, so reports made during the screenshot itself are set aside.
          const before = await page.evaluate(() => window.__cspViolations.length);
          await page.screenshot({ path: path.join(out, `${username}-${device}-${shot}.png`), fullPage: !dialog });
          await page.evaluate((count) => { window.__cspViolations.length = count; }, before);
          if (unfix === "tabs") await page.evaluate(() => { document.body.style.removeProperty("position"); document.querySelector(".s-tabs").removeAttribute("style"); });
          else if (unfix) await page.evaluate(() => {
            ["#staffPage", ".s-shell", ".s-topbar"].forEach((selector) => document.querySelector(selector).removeAttribute("style"));
            document.body.style.removeProperty("overflow");
            document.body.style.overflow = "hidden";
          });
        }
        const scrollWidth = await page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.querySelector("#staffPage").hidden ? 0 : document.querySelector("#staffPage").scrollWidth));
        if (scrollWidth > width) fail(`${label}, ${screen}: page is ${scrollWidth}px wide`);
        const small = await page.evaluate(() => [...document.querySelectorAll("button, a.btn, select, input:not([type=checkbox]):not([type=file])")]
          .filter((el) => el.getClientRects().length && getComputedStyle(el).visibility !== "hidden")
          .filter((el) => { const r = el.getBoundingClientRect(); return r.height < 44 && r.width > 0; })
          .map((el) => (el.textContent || el.id || el.tagName).trim().slice(0, 30)));
        if (small.length) fail(`${label}, ${screen}: targets under 44 px: ${small.join(", ")}`);
        if (device !== "small") {
          await page.evaluate(axeSource);
          const violations = await page.evaluate(async () => (await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] } })).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 2).join(", ")}`));
          if (violations.length) fail(`${label}, ${screen}: ${violations.join(" | ")}`);
        }
      };
      const closeDialog = () => page.click("#dialogActions button:last-child");

      await page.goto(STAFF_URL, { waitUntil: "load" });
      await page.evaluate(() => document.fonts.ready);
      await check("sign in", "0-sign-in");
      await page.fill("#signInUsername", username);
      await page.fill("#signInPassword", demoPassword || localSettings().adminPassword);
      await page.click("#signInForm button[type=submit]");
      await page.waitForSelector("#staffView:not([hidden]) h1");
      await page.waitForTimeout(600);

      const listText = async () => page.textContent("#staffView");
      const tabs = await page.$$eval("[data-tab]", (buttons) => buttons.map((b) => b.dataset.tab));
      for (const tab of tabs) {
        await page.click(`[data-tab="${tab}"]`);
        await page.waitForSelector("#staffView h1");
        await page.waitForTimeout(500);
        await check(tab, `1-${tab}`);
        if ((tab === "review" || tab === "cases") && /Demo contact|5\.55\d{3}/.test(await listText())) fail(`${label}, ${tab}: a list shows contact details or exact coordinates`);
        if (tab === "cases" && NOT_MINE[username]) {
          const text = await listText();
          for (const title of WAITING) if (text.includes(title)) fail(`${label}: a report still waiting for review is in a responder list (${title})`);
          for (const title of NOT_MINE[username]) if (text.includes(title)) fail(`${label}: a report routed to another desk is in this desk's list (${title})`);
        }
      }

      // Review page and its dialogs (moderators and admins).
      if (tabs.includes("review")) {
        await page.click('[data-tab="review"]');
        await page.waitForSelector("[data-open]");
        const first = await page.textContent("[data-open] h3");
        if (first !== "Live wire hanging over the footpath") fail(`${label}: the immediate-danger report should be first in the review queue, found "${first}"`);
        if (!/Waiting /.test(await page.textContent("[data-open]"))) fail(`${label}: review items should say how long they have been waiting`);
        // From 1100 px the list and the chosen report sit side by side (list rows without the reference number; arrow
        // keys move through the list, Enter opens the report beside it and focus moves to its heading). Below that, a
        // report opens on its own page.
        const split = await page.evaluate(() => Boolean(document.querySelector("#splitList")));
        if (split !== (width >= 1100)) fail(`${label}: the list and details should be side by side from 1100 px only`);
        if (split) {
          if (await page.$$eval("#splitList [data-open]", (rows) => rows.some((row) => /Reference/.test(row.textContent)))) fail(`${label}: side-by-side list rows should leave the reference number to the details`);
          if (await page.evaluate(() => !document.querySelector("#splitBody .s-split-empty"))) fail(`${label}: nothing should open by itself beside the list`);
          await page.focus("#splitList [data-open]");
          await page.keyboard.press("ArrowDown");
          await page.keyboard.press("ArrowUp");
          if (await page.evaluate(() => [...document.querySelectorAll("#splitList [data-open]")].indexOf(document.activeElement)) !== 0) fail(`${label}: the arrow keys should move through the list`);
          await page.keyboard.press("Enter");
        } else await page.click("[data-open]");
        await page.waitForSelector("#pageTitle:not(:empty)");
        await page.waitForFunction(() => document.querySelector("#pageTitle").textContent !== "Loading case");
        await page.waitForTimeout(500);
        const bodySel = split ? "#splitBody" : "#pageBody";
        if (split && await page.evaluate(() => document.activeElement !== document.querySelector("#splitBody #pageTitle") || !document.querySelector("#staffPage").hidden)) fail(`${label}: Enter should open the report beside the list and move focus to its heading`);
        if (!/Demo contact 024/.test(await page.textContent(bodySel))) fail(`${label}: moderators should see contact details on the review page`);
        if (!/Sample Water and Power Desk/.test(await page.textContent(bodySel))) fail(`${label}: the review page should show the office the live wire report will be routed to`);
        // The live wire report answered Yes to immediate danger and skipped the other two questions: a skipped
        // question is shown as "Not answered", never as "No".
        const facts = await page.$$eval(`${bodySel} dl div`, (rows) => Object.fromEntries(rows.map((row) => [row.querySelector("dt").textContent.trim(), row.querySelector("dd").textContent.trim()])));
        if (facts["Anyone in immediate danger"] !== "Yes" || facts["Road or access blocked"] !== "Not answered" || facts["Getting worse"] !== "Not answered") fail(`${label}: skipped yes/no questions should show "Not answered" on the case page, found ${facts["Anyone in immediate danger"]} / ${facts["Road or access blocked"]} / ${facts["Getting worse"]}`);
        await check("review page", "2-review-page");
        for (const [act, name] of [["verify", "3-verify-dialog"], ["reject", "4-reject-dialog"], ["escalate-review", "5-escalate-dialog"], ["hide", "6-hide-dialog"]]) {
          await page.click(`[data-act="${act}"]`);
          await page.waitForTimeout(250);
          if (act === "verify") {
            await page.click("#dialogActions .btn-primary");
            if (!(await page.textContent("#dialogStatus"))) fail(`${label}: Verify without the privacy check should explain what is missing`);
          }
          await check(`${act} dialog`, name);
          await closeDialog();
        }
        if (!split) {
          await page.goBack();
          await page.waitForTimeout(400);
          if (!(await page.evaluate(() => document.querySelector("#staffPage").hidden))) fail(`${label}: browser Back should close the review page`);
        }
      }

      // Case page (every role that has cases in its area).
      await page.click('[data-tab="cases"]');
      await page.waitForTimeout(800);
      // Prefer a case assigned to this account, so the update and photo dialogs are reachable.
      await page.click('[data-queue="assigned"]');
      await page.waitForTimeout(800);
      if (!(await page.$("[data-open]"))) { await page.click('[data-queue="institutional"]'); await page.waitForTimeout(800); }
      const caseButtons = await page.$$("[data-open]");
      if (caseButtons.length) {
        await page.click("[data-open]");
        await page.waitForSelector("#pageTitle:not(:empty)");
        await page.waitForTimeout(500);
        await check("case page", "7-case-page");
        if (await page.$('[data-act="update"]')) {
          await page.click('[data-act="update"]');
          await page.waitForTimeout(250);
          await check("update dialog", "8-update-dialog");
          await closeDialog();
        }
        if (await page.$("[data-photo]")) {
          await page.click("[data-photo]");
          await page.waitForSelector("#dialogBackdrop:not([hidden]) img", { timeout: 8000 }).catch(() => fail(`${label}: the private photo did not open`));
          await page.waitForTimeout(400);
          await check("photo dialog", "9-photo-dialog");
          await closeDialog();
        }
        // Side by side, the case stays open beside the list; a full page closes with Back.
        if (await page.evaluate(() => !document.querySelector("#staffPage").hidden)) {
          await page.click("#pageBack");
          await page.waitForTimeout(400);
        } else if (width < 1100) fail(`${label}: below 1100 px a case should open on its own page`);
      } else if (!NOT_MINE[username]) fail(`${label}: moderators and admins should see the demo cases`);

      // Sign out works for everyone and leaves nothing private behind: no token, no account, no unsent updates,
      // nothing from the last account in the page, and no staff data from older versions of the resident page.
      await page.evaluate(() => {
        localStorage.setItem("fixnow-gh-v3-staff-outbox", JSON.stringify([{ reportId: "FN-QA", actorId: 999, body: { status: "Open", updateKey: "qa" }, queuedAt: "" }]));
        localStorage.setItem("fixnow-gh-v3-responder-reports", JSON.stringify([{ id: "FN-OLD", contact: "old" }]));
        localStorage.setItem("fixnow-gh-v3-sync", JSON.stringify({ server: "x", token: "old-token", user: { id: 1 } }));
      });
      // On a laptop the side menu is folded to icons; Sign out is in the full menu, opened with the logo tile ("Menu").
      if (device === "laptop" && !(await page.isVisible(".s-side-foot [data-sign-out]"))) await page.click("#menuToggle");
      await page.click(device === "laptop" ? ".s-side-foot [data-sign-out]" : ".s-topbar [data-sign-out]");
      if (await page.evaluate(() => !document.querySelector("#dialogBackdrop").hidden)) {
        if (!/not sent yet/.test(await page.textContent("#dialogBody"))) fail(`${label}: sign-out should warn about unsent updates`);
        await page.click("#dialogActions .btn-danger");
      }
      await page.waitForSelector("#signInView:not([hidden])");
      const leftovers = await page.evaluate(() => {
        const found = [];
        const staff = JSON.parse(localStorage.getItem("fixnow-gh-v3-staff") || "{}");
        if (staff.token || staff.user) found.push("staff session");
        if (localStorage.getItem("fixnow-gh-v3-staff-outbox")) found.push("unsent updates");
        if (localStorage.getItem("fixnow-gh-v3-responder-reports")) found.push("old staff cases");
        const sync = JSON.parse(localStorage.getItem("fixnow-gh-v3-sync") || "{}");
        if (sync.token || sync.user) found.push("old staff session");
        const text = document.body.innerText;
        if (/FN-[0-9A-F]{8}/.test(text)) found.push("a report reference on screen");
        if (document.querySelector("#staffView").innerHTML || document.querySelector("#pageBody").innerHTML) found.push("hidden staff content in the page");
        return found;
      });
      if (leftovers.length) fail(`${label}: after sign-out the device still holds ${leftovers.join(", ")}`);
      const csp = await page.evaluate(() => window.__cspViolations);
      if (csp.length) fail(`${label}: content security policy blocked ${[...new Set(csp)].join(", ")}`);
      if (errors.length) fail(`${label}: page errors ${errors.join("; ")}`);
      await context.close();
    }
  }

  // Change password. An account an admin creates has a temporary password marked "must change password": straight after
  // signing in, the person sees only the Change password screen (no menu, nothing else) until they choose a new one of
  // at least 12 characters. Afterwards Change password stays in the menu, and Cancel goes back.
  const adminToken = (await (await fetch(`${API}/api/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: "admin", password: localSettings().adminPassword }) })).json()).token;
  for (const [device, width, height] of devices) {
    const username = `qa.password.${device}.${Date.now().toString(36)}`;
    const temporary = `Temporary-${Date.now().toString(36)}`;
    const created = await fetch(`${API}/api/users`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` }, body: JSON.stringify({ username, password: temporary, role: "Utility Desk", name: "QA Password Desk", agency: "Sample Water and Power Desk", region: "Greater Accra", district: "Accra Metropolitan", mustChangePassword: true }) });
    if (!created.ok) { fail(`password ${device}: could not create the test account (${created.status})`); continue; }
    const context = await browser.newContext(contextOptions(width, height));
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript(() => {
      window.__cspViolations = [];
      document.addEventListener("securitypolicyviolation", (event) => window.__cspViolations.push(event.violatedDirective + " " + (event.blockedURI || "inline")));
    });
    const label = `password ${device}`;
    const scan = async (screen, shot) => {
      await waitForStill(page);
      if (shot && device !== "small") {
        // As above: in WebKit, Playwright's screenshot inserts a style of its own, so reports made during it are set aside.
        const before = await page.evaluate(() => window.__cspViolations.length);
        await page.screenshot({ path: path.join(out, `password-${device}-${shot}.png`), fullPage: true });
        await page.evaluate((count) => { window.__cspViolations.length = count; }, before);
      }
      const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      if (scrollWidth > width) fail(`${label}, ${screen}: page is ${scrollWidth}px wide`);
      const small = await page.evaluate(() => [...document.querySelectorAll("button, a.btn, input")].filter((el) => el.getClientRects().length && getComputedStyle(el).visibility !== "hidden").filter((el) => el.getBoundingClientRect().height < 44).map((el) => (el.textContent || el.id).trim().slice(0, 30)));
      if (small.length) fail(`${label}, ${screen}: targets under 44 px: ${small.join(", ")}`);
      if (device !== "small") {
        await page.evaluate(axeSource);
        const violations = await page.evaluate(async () => (await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] } })).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 2).join(", ")}`));
        if (violations.length) fail(`${label}, ${screen}: ${violations.join(" | ")}`);
      }
    };
    await page.goto(STAFF_URL, { waitUntil: "load" });
    await page.fill("#signInUsername", username);
    await page.fill("#signInPassword", temporary);
    await page.click("#signInForm button[type=submit]");
    await page.waitForSelector("#passwordView:not([hidden])");
    const forced = await page.evaluate(() => ({
      focused: document.activeElement && document.activeElement.id,
      menu: !document.querySelector("#staffTabs").hidden, topbar: !document.querySelector("#staffTopbar").hidden,
      view: !document.querySelector("#staffView").hidden, cancel: !document.querySelector("#passwordCancel").hidden,
      signOut: !document.querySelector("#passwordSignOut").hidden
    }));
    if (forced.focused !== "passwordTitle" || forced.menu || forced.topbar || forced.view || forced.cancel || !forced.signOut) fail(`${label}: a temporary password should show only the Change password screen, focused, with Sign out and no Cancel (${JSON.stringify(forced)})`);
    await scan("must change password", "1-forced");
    await page.fill("#currentPassword", temporary);
    await page.fill("#newPassword", "Too-short-1");
    await page.fill("#repeatPassword", "Too-short-1");
    await page.click("#passwordForm button[type=submit]");
    if (!/at least 12 characters/.test(await page.textContent("#passwordStatus")) || await page.evaluate(() => document.activeElement.id) !== "newPassword") fail(`${label}: a password under 12 characters should be refused, with focus on New password`);
    await page.fill("#newPassword", "Kente-river-lantern-7");
    await page.fill("#repeatPassword", "Kente-river-lantern-8");
    await page.click("#passwordForm button[type=submit]");
    if (!/not the same/.test(await page.textContent("#passwordStatus"))) fail(`${label}: two different new passwords should be refused`);
    await page.fill("#repeatPassword", "Kente-river-lantern-7");
    await page.click("#passwordForm button[type=submit]");
    await page.waitForSelector("#staffView:not([hidden]) h1", { timeout: 8000 }).catch(() => fail(`${label}: after saving a new password the staff area should open`));
    if (!/password is changed/.test(await page.textContent("#toast"))) fail(`${label}: saving should say the password is changed`);
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("fixnow-gh-v3-staff") || "{}"));
    if (!stored.user || stored.user.mustChangePassword) fail(`${label}: the saved session should no longer ask for a new password`);
    // From the menu: the key button in the phone top bar, the full button in the laptop side menu.
    if (device === "laptop") { if (!(await page.isVisible(".s-side-foot [data-change-password]"))) await page.click("#menuToggle"); await page.click(".s-side-foot [data-change-password]"); }
    else await page.click(".s-topbar [data-change-password]");
    await page.waitForSelector("#passwordView:not([hidden])");
    const fromMenu = await page.evaluate(() => ({ focused: document.activeElement && document.activeElement.id, cancel: !document.querySelector("#passwordCancel").hidden, signOut: !document.querySelector("#passwordSignOut").hidden, menu: !document.querySelector("#staffTabs").hidden }));
    if (fromMenu.focused !== "passwordTitle" || !fromMenu.cancel || fromMenu.signOut || !fromMenu.menu) fail(`${label}: Change password from the menu should keep the menu and offer Cancel (${JSON.stringify(fromMenu)})`);
    if (device === "laptop") await page.mouse.move(width - 4, height - 4);
    await scan("change password", "2-from-menu");
    await page.fill("#currentPassword", "not-my-password");
    await page.fill("#newPassword", "Another-good-password-9");
    await page.fill("#repeatPassword", "Another-good-password-9");
    await page.click("#passwordForm button[type=submit]");
    await page.waitForFunction(() => /not right/.test(document.querySelector("#passwordStatus").textContent), null, { timeout: 5000 }).catch(() => fail(`${label}: a wrong current password should be refused plainly`));
    await page.click("#passwordCancel");
    await page.waitForSelector("#staffView:not([hidden]) h1");
    if (await page.isVisible("#passwordView")) fail(`${label}: Cancel should go back`);
    const csp = await page.evaluate(() => window.__cspViolations);
    if (csp.length) fail(`${label}: content security policy blocked ${[...new Set(csp)].join(", ")}`);
    if (errors.length) fail(`${label}: page errors ${errors.join("; ")}`);
    await context.close();
  }

  // Office lead: sees its own office's cases like the office's responders, can assign or reassign them only to staff of
  // the same office and area, and is never offered "Choose a different office" (that stays with moderators and admins).
  const leadUsername = `qa.lead.${Date.now().toString(36)}`;
  const leadPassword = `Lead-password-${Date.now().toString(36)}`;
  const leadCreated = await fetch(`${API}/api/users`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` }, body: JSON.stringify({ username: leadUsername, password: leadPassword, role: "Office lead", name: "QA Office Lead", agency: "Sample District Assembly", region: "Greater Accra", district: "Accra Metropolitan", mustChangePassword: false }) });
  if (!leadCreated.ok) fail(`office lead: could not create the test account (${leadCreated.status})`);
  else for (const [device, width, height] of devices.filter(([name]) => name !== "small")) {
    const context = await browser.newContext(contextOptions(width, height));
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript(() => {
      window.__cspViolations = [];
      document.addEventListener("securitypolicyviolation", (event) => window.__cspViolations.push(event.violatedDirective + " " + (event.blockedURI || "inline")));
    });
    const label = `office lead ${device}`;
    await page.goto(STAFF_URL, { waitUntil: "load" });
    await page.fill("#signInUsername", leadUsername);
    await page.fill("#signInPassword", leadPassword);
    await page.click("#signInForm button[type=submit]");
    await page.waitForSelector("#staffView:not([hidden]) h1");
    await page.click('[data-queue="institutional"]');
    await page.waitForTimeout(800);
    const titles = await page.$$eval("[data-open] h3", (rows) => rows.map((row) => row.textContent));
    if (!titles.length) { fail(`${label}: the lead should see its office's cases`); await context.close(); continue; }
    if (titles.some((title) => NOT_MINE.assembly.includes(title))) fail(`${label}: the lead sees another office's case`);
    await page.click("[data-open]");
    await page.waitForSelector('[data-act="assign"]', { timeout: 8000 }).catch(() => fail(`${label}: the lead should be offered Assign on its office's case`));
    await page.click('[data-act="routing"]');
    await page.waitForSelector("#dialogBackdrop:not([hidden])");
    await page.waitForTimeout(300);
    if (await page.$('#dialogActions button:text-is("Choose a different office")')) fail(`${label}: the lead must not be offered Choose a different office`);
    await page.click("#dialogActions button:last-child");
    await page.waitForSelector("#dialogBackdrop", { state: "hidden" });
    await page.click('[data-act="assign"]');
    await page.waitForSelector("#assignTo");
    const options = await page.$$eval("#assignTo option", (items) => items.slice(1).map((item) => item.textContent));
    if (!options.some((text) => /Sample Assembly Desk/.test(text)) || options.some((text) => /Water and Power|Flood Response|Moderation/.test(text))) fail(`${label}: the lead should be offered only staff of its own office (${options.join(" / ")})`);
    if (!/Sample District Assembly/.test(await page.textContent("#dialogBackdrop p"))) fail(`${label}: the assign dialog should say only the office's staff are listed`);
    await waitForStill(page);
    const before = await page.evaluate(() => window.__cspViolations.length);
    await page.screenshot({ path: path.join(out, `lead-${device}-assign.png`) });
    await page.evaluate((count) => { window.__cspViolations.length = count; }, before);
    await page.evaluate(axeSource);
    const violations = await page.evaluate(async () => (await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] } })).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 2).join(", ")}`));
    if (violations.length) fail(`${label}, assign dialog: ${violations.join(" | ")}`);
    const small = await page.evaluate(() => [...document.querySelectorAll("#dialogBackdrop button, #dialogBackdrop select")].filter((el) => el.getClientRects().length && el.getBoundingClientRect().height < 44).map((el) => (el.textContent || el.id).trim().slice(0, 30)));
    if (small.length) fail(`${label}, assign dialog: targets under 44 px: ${small.join(", ")}`);
    await page.selectOption("#assignTo", { label: options.find((text) => /Sample Assembly Desk/.test(text)) });
    await page.fill("#assignPublic", "A responder from the office has been given this case.");
    await page.click("#dialogActions .btn-primary");
    await page.waitForFunction(() => /Assigned to Sample Assembly Desk/.test(document.body.textContent) || /Sample Assembly Desk, Sample District Assembly/.test(document.body.textContent), null, { timeout: 8000 }).catch(() => fail(`${label}: the case should show the new assignee after saving`));
    const csp = await page.evaluate(() => window.__cspViolations);
    if (csp.length) fail(`${label}: content security policy blocked ${[...new Set(csp)].join(", ")}`);
    if (errors.length) fail(`${label}: page errors ${errors.join("; ")}`);
    await context.close();
  }
  await browser.close();
  console.log(failures ? `${failures} staff check(s) failed${THEME_LABEL}` : `Staff area: every role, phone, 320 px and laptop, 0 WCAG violations, no sideways scrolling, 44 px targets, private details only on case pages${THEME_LABEL}.`);
  process.exit(failures ? 1 : 0);
})().catch((error) => { console.error("Staff check failed:", error.message.split("\n")[0]); process.exit(1); });
