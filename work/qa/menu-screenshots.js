"use strict";

// Screenshots of the collapsible laptop side menu for the design notes: Home with the menu folded and open (by mouse
// hover), in light and dark, and the staff review queue folded and open. They go to
// design/v2-handoff/screenshots/collapsible-menu/. Needs the local web server and API (npm run start:web,
// npm run start:api, npm run qa:seed); use fresh seeded data. Usage: node work/qa/menu-screenshots.js [width]
const path = require("path");
const fs = require("fs");
const { root, API, APP, launchBrowser } = require("./common");

const width = Number(process.argv.find((arg) => /^\d+$/.test(arg)) || 1440);
const out = path.join(root, "design", "v2-handoff", "screenshots", "collapsible-menu");
fs.mkdirSync(out, { recursive: true });
const APP_URL = `${APP}?api=${encodeURIComponent(API)}`;
const STAFF_URL = `${APP.replace("fixnow-ghana.html", "staff.html")}?api=${encodeURIComponent(API)}`;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

(async () => {
  const browser = await launchBrowser();
  for (const scheme of ["light", "dark"]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: scheme, serviceWorkers: "block" });
    const page = await context.newPage();
    await page.goto(APP_URL, { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    await page.click("#welcomeStartBtn");
    for (const id of ["#consentPrivacy", "#consentTerms", "#consentEmergency"]) await page.check(id);
    await page.click("#welcomeAcceptBtn");
    await page.mouse.move(width - 40, 500);
    await wait(4500); // the "You're all set" message has gone
    await page.screenshot({ path: path.join(out, `home-${scheme}-${width}-folded.png`) });
    await page.mouse.move(48, 230); // resting on the Nearby icon
    await wait(700);
    await page.screenshot({ path: path.join(out, `home-${scheme}-${width}-open.png`) });
    await context.close();

    const staffContext = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: scheme, serviceWorkers: "block" });
    const staff = await staffContext.newPage();
    await staff.goto(STAFF_URL, { waitUntil: "load" });
    await staff.fill("#signInUsername", "moderator");
    await staff.fill("#signInPassword", "moderator-sample");
    await staff.click("#signInForm button[type=submit]");
    await staff.waitForSelector("#staffView:not([hidden]) h1");
    await staff.mouse.move(width - 40, 500);
    await wait(900);
    await staff.screenshot({ path: path.join(out, `staff-${scheme}-${width}-folded.png`) });
    await staff.mouse.move(48, 200);
    await wait(700);
    await staff.screenshot({ path: path.join(out, `staff-${scheme}-${width}-open.png`) });
    await staffContext.close();
    console.log(`${scheme}: saved`);
  }
  await browser.close();
  console.log(`Screenshots in ${path.relative(root, out)}`);
})().catch((error) => { console.error("Menu screenshots failed:", error.message.split("\n")[0]); process.exit(1); });
