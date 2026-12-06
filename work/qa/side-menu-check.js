"use strict";

// The collapsible laptop side menu, in the resident app and the staff area (owner's brief of 30 November 2026).
//   - Folded by default: a 76 px rail, 14 px from the edge; the page starts at 110 px. Every icon keeps its name for
//     screen readers; the current page keeps its paper pill; staff counts are a small badge on the icon; the resident
//     "In danger?" card is a round flag-red "Call 112" button that still asks to confirm.
//   - With a mouse: passing quickly across does not open it; resting on it opens the full 244 px menu over the page
//     (with a shadow), and the page does not move; leaving closes it after a short delay.
//   - Keyboard only: Tab into it opens it, Tab out closes it, Escape closes it and returns focus to "Menu".
//   - The logo tile ("Menu") opens it on touch screens without hover; a tap outside, or choosing a page, closes it.
//   - "Keep menu open" pins the full menu, saved with the other settings; the page then starts after it (278 px).
//   - Large text, light and dark, 1280, 1440 and 1920 px; reduced motion turns the width animation off; phones keep
//     the bottom bar. No page errors, no sideways scrolling, and (staff) no content security policy reports.
// Needs the local web server and API (npm run start:web, npm run start:api, npm run qa:seed). --engine=webkit|firefox.
const path = require("path");
const fs = require("fs");
const { API, APP, ENGINE, launchBrowser, waitForStill } = require("./common");
const axeSource = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");

const APP_URL = `${APP}?api=${encodeURIComponent(API)}`;
const STAFF_URL = `${APP.replace("fixnow-ghana.html", "staff.html")}?api=${encodeURIComponent(API)}`;
let failures = 0;
const check = (ok, label) => { console.log(`${ok ? "PASS" : "FAIL"}: ${label}`); if (!ok) failures++; };
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
setTimeout(() => { console.error("Timed out after 10 minutes"); process.exit(1); }, 10 * 60 * 1000).unref();
const LARGE = JSON.stringify({ language: "en", appearance: "system", largeText: true, highContrast: false, simpleMode: true, fieldMode: false, oneHand: false });

// Generic measurements of a side menu: its box, whether it is open, and where the page content starts.
function measure(page, menu, main, marker) {
  return page.evaluate(([menuSel, mainSel, markerSel]) => {
    const m = document.querySelector(menuSel);
    const r = m.getBoundingClientRect();
    const content = document.querySelector(mainSel);
    const markerBox = document.querySelector(markerSel).getBoundingClientRect();
    return {
      left: Math.round(r.left), width: Math.round(r.width), open: m.classList.contains("is-open"),
      contentLeft: Math.round(content.getBoundingClientRect().left + parseFloat(getComputedStyle(content).paddingLeft)),
      markerLeft: Math.round(markerBox.left), shadow: getComputedStyle(m).boxShadow,
      // Where each menu row sits from the top: opening the menu must never move a row under the pointer.
      rowTops: [...m.querySelectorAll(".nav button[data-app-view], .nav button[data-open-notifications], #tabButtons button")].filter((b) => b.getClientRects().length).map((b) => Math.round(b.getBoundingClientRect().top)).join(",")
    };
  }, [menu, main, marker]);
}

async function menuChecks(page, { label, width, menu, main, marker, toggle, pin, outsideSpot, kind }) {
  const geo = () => measure(page, menu, main, marker);
  // Widths are measured only once the menu has stopped moving: on GitHub's slower machines a fixed wait sometimes
  // landed at the end of the 200 ms fold, where the rail is still 81 px on its way to 76 px.
  const settled = async () => { await waitForStill(page); return geo(); };
  await page.mouse.move(width - 40, 500);
  await page.waitForFunction((sel) => !document.querySelector(sel).classList.contains("is-open"), menu, { timeout: 3000 }).catch(() => {});
  const folded = await settled();
  check(folded.width === 76 && folded.left === 14 && !folded.open && folded.contentLeft === 110, `${label}: folded by default, a 76 px rail 14 px from the edge, the page from 110 px (${folded.width} px, page ${folded.contentLeft} px)`);
  // Passing quickly across does not open it; resting opens it over the page; leaving closes it.
  await page.mouse.move(40, 320);
  await wait(70);
  await page.mouse.move(width - 40, 320);
  await wait(400);
  check(!(await geo()).open, `${label}: the pointer passing quickly across does not open it`);
  await page.mouse.move(40, 320);
  await wait(60);
  const early = await geo();
  // Wait for the menu to finish opening (the 150 ms hover delay, then the 200 ms widening) instead of a fixed wait:
  // on GitHub's slower WebKit machines 500 ms was sometimes not enough. Up to 3 s, then measure once still.
  await page.waitForFunction((sel) => {
    const m = document.querySelector(sel);
    return m.classList.contains("is-open") && Math.round(m.getBoundingClientRect().width) === 244;
  }, menu, { timeout: 3000 }).catch(() => {});
  const opened = await settled();
  // The open menu, once still, passes axe's WCAG 2.1 A/AA checks (contrast included).
  await page.evaluate(axeSource);
  const menuViolations = await page.evaluate(async (sel) => (await window.axe.run(document.querySelector(sel), { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] } })).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 2).join(", ")}`), menu);
  check(menuViolations.length === 0, `${label}: the open menu has no WCAG violations ${menuViolations.join(" | ")}`);
  check(!early.open && opened.open && opened.width === 244 && opened.contentLeft === 110 && opened.markerLeft === folded.markerLeft && opened.shadow !== "none", `${label}: resting on it opens the 244 px menu after a short delay, over the page with a shadow; the page does not move (open after 60 ms: ${early.open}; then open: ${opened.open}, ${opened.width} px, page ${opened.contentLeft} px, marker ${folded.markerLeft} then ${opened.markerLeft} px)`);
  // The rows stay where they were, so the row under the pointer is still the one the person was aiming at (WebKit
  // caught this: the pin, and in the staff area who is signed in and Sign out, used to push the rows down when it opened).
  check(folded.rowTops.length > 0 && opened.rowTops === folded.rowTops, `${label}: opening it does not move the menu rows (${folded.rowTops} then ${opened.rowTops})`);
  await page.mouse.move(width - 40, 320);
  await wait(120);
  const stillOpen = (await geo()).open;
  await wait(500);
  check(stillOpen && !(await geo()).open, `${label}: leaving it closes it after a short delay`);
  // Keyboard only. Resident: from the skip link at the top of the page, Tab reaches the Menu button. Staff: from the
  // page heading, Shift+Tab reaches the end of the menu. Either way the menu opens.
  if (kind === "resident") { await page.focus(".skip-link"); await page.keyboard.press("Tab"); }
  else { await page.focus("#staffView h1"); await page.keyboard.press("Shift+Tab"); }
  await wait(250);
  const kb = await geo();
  const inside = await page.evaluate((sel) => document.querySelector(sel).contains(document.activeElement), menu);
  check(kb.open && inside, `${label}: keyboard focus entering the menu opens it`);
  await page.keyboard.press("Escape");
  await wait(250);
  check(!(await geo()).open && await page.evaluate((sel) => document.activeElement === document.querySelector(sel), toggle), `${label}: Escape closes it and leaves focus on Menu`);
  await page.keyboard.press("Tab");
  await wait(250);
  const reopened = (await geo()).open;
  let presses = 0;
  while (presses < 20 && await page.evaluate((sel) => document.querySelector(sel).contains(document.activeElement), menu)) { await page.keyboard.press("Tab"); presses++; }
  await wait(250);
  check(reopened && !(await geo()).open, `${label}: Tab through the menu keeps it open, and Tab out of it closes it`);
  // The logo tile toggles it (touch screens without hover); a tap outside closes it.
  await page.evaluate((sel) => document.querySelector(sel).click(), toggle);
  await wait(250);
  const tapOpen = (await geo()).open;
  const spot = await page.evaluate((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return { x: r.right - 30, y: r.top + 8 }; }, outsideSpot);
  await page.mouse.click(spot.x, spot.y);
  await wait(250);
  check(tapOpen && !(await geo()).open, `${label}: the logo tile opens it, and a tap outside closes it`);
  // With a mouse, the menu is already open from resting on the logo tile when the person clicks it: the click must keep
  // it open (WebKit caught it closing under the pointer); a second click closes it.
  const tile = await page.evaluate((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, toggle);
  await page.mouse.move(tile.x, tile.y);
  await wait(500);
  const hoverOpen = (await geo()).open;
  await page.mouse.click(tile.x, tile.y);
  await wait(250);
  const keptOpen = (await geo()).open;
  await page.mouse.click(tile.x, tile.y);
  await wait(250);
  const closedAgain = !(await geo()).open;
  await page.mouse.move(width - 40, 320);
  await wait(600);
  check(hoverOpen && keptOpen && closedAgain, `${label}: clicking Menu while it is open from hovering keeps it open; a second click closes it`);
  if (pin) {
    await page.mouse.move(40, 320);
    await wait(500);
    await page.click(pin);
    await page.mouse.move(width - 40, 320);
    await wait(500);
    const pinned = await settled();
    const saved = await page.evaluate(() => { try { return JSON.parse(localStorage.getItem("fixnow-gh-v3-settings") || "{}").menuPinned; } catch (e) { return null; } });
    check(pinned.width === 244 && pinned.contentLeft === 278 && saved === true && await page.getAttribute(pin, "aria-pressed") === "true", `${label}: Keep menu open pins the full menu, saved with the settings, and the page starts after it (${pinned.contentLeft} px)`);
    await page.reload({ waitUntil: "load" });
    if (kind === "staff") await page.waitForSelector("#staffView:not([hidden]) h1");
    await wait(600);
    check((await settled()).contentLeft === 278, `${label}: still pinned after reloading`);
    await page.click(pin);
    await page.mouse.move(width - 40, 320);
    await wait(600);
    const unpinned = await settled();
    check(unpinned.width === 76 && unpinned.contentLeft === 110, `${label}: unpinning folds it to the rail again`);
  }
}

(async () => {
  const browser = await launchBrowser();
  const cases = [[1440, "light", false], [1440, "dark", false], [1280, "light", true], [1920, "light", false]];
  for (const [width, scheme, large] of cases) {
    const label = `${ENGINE} ${width} ${scheme}${large ? ", Large text" : ""}`;
    // ---------- resident ----------
    const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: scheme, serviceWorkers: "block" });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    if (large) await page.addInitScript((value) => { try { localStorage.setItem("fixnow-gh-v3-settings", value); } catch (e) {} }, LARGE);
    await page.goto(APP_URL, { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    await page.click("#welcomeStartBtn");
    for (const id of ["#consentPrivacy", "#consentTerms", "#consentEmergency"]) await page.check(id);
    await page.click("#welcomeAcceptBtn");
    await wait(4200); // the "You're all set" message has gone
    const names = await page.evaluate(() => [...document.querySelectorAll("#appRail .nav button")].filter((b) => b.getClientRects().length).map((b) => b.getAttribute("aria-label") || [...b.querySelectorAll("span")].map((s) => s.textContent).join(" ")));
    check(["Home", "Nearby", "My reports", "Notifications", "Profile"].every((n) => names.some((a) => a.indexOf(n) === 0)), `resident ${label}: the folded icons keep their names (${names.join(", ")})`);
    const call = await page.evaluate(() => { const c = document.querySelector(".rail-call"); const r = c.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), name: c.textContent.trim(), bg: getComputedStyle(c).backgroundColor }; });
    check(call.w === 48 && call.h === 48 && call.name === "Call 112" && /206, 17, 38/.test(call.bg), `resident ${label}: the folded rail has a round flag-red Call 112 button (${call.w} x ${call.h}, "${call.name}")`);
    check(/255, 253, 248/.test(await page.evaluate(() => getComputedStyle(document.querySelector("#appRail .nav button.active")).backgroundColor)), `resident ${label}: the current page keeps its paper pill`);
    await page.click(".rail-call");
    await wait(400);
    check(await page.evaluate(() => !document.querySelector("#modalBackdrop").hidden && /General emergency/.test(document.querySelector("#modalTitle").textContent) && /112/.test(document.querySelector("#modalBackdrop").textContent)), `resident ${label}: Call 112 in the rail still asks to confirm`);
    await page.evaluate(() => closeModal());
    await wait(300);
    await menuChecks(page, { label: `resident ${label}`, width, menu: "#appRail", main: "#main", marker: ".home-panel", toggle: "#railToggle", pin: width === 1440 && scheme === "light" ? "#railPin" : null, outsideSpot: ".home-copy h2", kind: "resident" });
    check(errors.length === 0 && !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)), `resident ${label}: no page errors and no sideways scrolling ${errors.join("; ")}`);
    await context.close();

    // ---------- staff ----------
    const staffContext = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: scheme, serviceWorkers: "block" });
    const staff = await staffContext.newPage();
    const staffErrors = [];
    staff.on("pageerror", (e) => staffErrors.push(e.message));
    await staff.addInitScript(() => { window.__csp = []; document.addEventListener("securitypolicyviolation", (e) => window.__csp.push(e.violatedDirective)); });
    if (large) await staff.addInitScript((value) => { try { localStorage.setItem("fixnow-gh-v3-settings", value); } catch (e) {} }, LARGE);
    await staff.goto(STAFF_URL, { waitUntil: "load" });
    await staff.fill("#signInUsername", "moderator");
    await staff.fill("#signInPassword", "moderator-sample");
    await staff.click("#signInForm button[type=submit]");
    await staff.waitForSelector("#staffView:not([hidden]) h1");
    await wait(700);
    const tabs = await staff.evaluate(() => [...document.querySelectorAll("#tabButtons button")].map((b) => { const c = b.querySelector(".count"); const r = c && c.getBoundingClientRect(); const br = b.getBoundingClientRect(); return { name: b.textContent.replace(/\s+/g, " ").trim(), badge: Boolean(r && r.left >= br.left && r.right <= br.right + 1 && r.top - br.top <= 6), current: b.getAttribute("aria-current") === "page", pill: getComputedStyle(b).backgroundColor }; }));
    check(tabs.length === 2 && /^Review \d+ waiting$/.test(tabs[0].name) && /^Cases \d+ cases$/.test(tabs[1].name), `staff ${label}: the folded icons keep their names (${tabs.map((t) => t.name).join(", ")})`);
    check(tabs.every((t) => t.badge) && /255, 253, 248/.test(tabs.find((t) => t.current).pill), `staff ${label}: counts are a small badge on the icon, and the current section keeps its paper pill`);
    await menuChecks(staff, { label: `staff ${label}`, width, menu: "#staffTabs", main: ".s-main", marker: "#staffView h1", toggle: "#menuToggle", pin: width === 1920 ? "#menuPin" : null, outsideSpot: "#staffView .s-head p", kind: "staff" });
    const csp = await staff.evaluate(() => window.__csp);
    check(staffErrors.length === 0 && csp.length === 0 && !(await staff.evaluate(() => document.documentElement.scrollWidth > innerWidth)), `staff ${label}: no page errors, no content security policy reports, no sideways scrolling ${staffErrors.join("; ")} ${csp.join(", ")}`);
    await staffContext.close();
  }

  // Reduced motion: no width animation. Phones: the bottom bar, no menu button or pin.
  const reduced = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce", serviceWorkers: "block" });
  const rp = await reduced.newPage();
  await rp.goto(APP_URL, { waitUntil: "load" });
  const duration = await rp.evaluate(() => getComputedStyle(document.querySelector("#appRail")).transitionDuration);
  check(duration.split(",").every((d) => parseFloat(d) < 0.01), `${ENGINE} reduced motion: the menu does not animate (${duration})`);
  await reduced.close();
  const phoneContext = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, ...(ENGINE === "firefox" ? {} : { isMobile: true }), serviceWorkers: "block" });
  const phone = await phoneContext.newPage();
  await phone.goto(APP_URL, { waitUntil: "load" });
  const bar = await phone.evaluate(() => ({ toggle: getComputedStyle(document.querySelector("#railToggle")).display, pin: getComputedStyle(document.querySelector("#railPin")).display, nav: getComputedStyle(document.querySelector(".nav")).position }));
  check(bar.toggle === "none" && bar.pin === "none" && bar.nav === "fixed", `${ENGINE} phone: the bottom bar is unchanged, with no menu button or pin`);
  await phoneContext.close();

  // A touch laptop without hover (Chromium and WebKit can emulate one): only the logo tile opens the menu.
  if (ENGINE !== "firefox") {
    const touch = await browser.newContext({ viewport: { width: 1280, height: 800 }, isMobile: true, hasTouch: true, serviceWorkers: "block" });
    const tp = await touch.newPage();
    await tp.goto(APP_URL, { waitUntil: "load" });
    await tp.tap("#welcomeStartBtn");
    for (const id of ["#consentPrivacy", "#consentTerms", "#consentEmergency"]) await tp.check(id);
    await tp.tap("#welcomeAcceptBtn");
    await wait(600);
    const hoverNone = await tp.evaluate(() => matchMedia("(hover: none)").matches);
    if (hoverNone) {
      const isOpen = () => tp.evaluate(() => document.querySelector("#appRail").classList.contains("is-open"));
      await tp.tap('#appRail .nav button[data-app-view="nearby"]');
      await wait(400);
      check(!(await isOpen()) && await tp.evaluate(() => document.body.dataset.view === "nearby"), `${ENGINE} touch laptop: tapping an icon goes to that page without opening the menu`);
      await tp.tap("#railToggle");
      await wait(300);
      const opened = await isOpen();
      await tp.tap('#appRail .nav button[data-app-view="home"]');
      await wait(400);
      check(opened && !(await isOpen()) && await tp.evaluate(() => document.body.dataset.view === "home"), `${ENGINE} touch laptop: the logo tile opens the menu, and choosing a page closes it`);
    } else console.log(`SKIP: ${ENGINE} cannot emulate a screen without hover here`);
    await touch.close();
  }

  await browser.close();
  console.log(failures ? `${failures} side menu check(s) failed` : `Side menu checks passed (${ENGINE})`);
  process.exit(failures ? 1 : 0);
})().catch((error) => { console.error("Side menu check failed:", error.message.split("\n")[0]); process.exit(1); });
