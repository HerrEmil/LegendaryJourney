import { test, expect } from "@playwright/test";
import { boot } from "./harness";

test("keyboard players can start and retry after defeat", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: /^start$/i })).toBeFocused();
  await page.keyboard.press("Space");
  await expect(page.locator("#healthBarBox")).toBeVisible();

  await page.evaluate(() => {
    const { hero, battleLog } = (window as any).lj;
    hero.stats.hurt(1e9);
    battleLog.heroKilled("Test Boss");
  });
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: /^try again!$/i })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#stay")).toHaveText("100/100");
  await expect(page.locator("#battleLog")).toBeEmpty();
});

test("keyboard players can replay after victory", async ({ page }) => {
  await boot(page);
  await page.evaluate(() => {
    const { hero, items } = (window as any).lj;
    for (const slot of Object.keys(hero.gear.equipped)) {
      hero.gear.equip(items.makeItem(1, slot, "legendary"));
    }
  });
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: /^play again!$/i })).toBeFocused();
  await page.keyboard.press("Space");
  await expect(page.locator("#battleLog")).toBeEmpty();
});

// Regression: the game swallowed every key press on the page.
//
// The bug: the keydown handler in lib/game.js called event.preventDefault()
// for EVERY key, not just the ones the game maps (arrows and space). That
// cancels the browser's own handling of everything else typed on the page:
// reload (F5 / Ctrl+R), find, zoom, Tab focus.
//
// The fix only cancels the keys the game handles. Proven FAIL pre-fix (Tab, r
// and F5 arrive default-prevented), PASS post-fix.

test("only the keys the game handles are default-prevented", async ({
  page,
}) => {
  page.on("dialog", (d) => d.dismiss()); // canvas onclick=alert(...)
  await boot(page);

  // window sees the event after the game's document-level handler has run.
  await page.evaluate(() => {
    (window as any).__keys = {};
    window.addEventListener("keydown", (e) => {
      (window as any).__keys[e.key] = e.defaultPrevented;
    });
  });

  // No real F5 press: that would reload the page once the fix is in.
  const f5Prevented = await page.evaluate(() => {
    const e = new KeyboardEvent("keydown", {
      key: "F5",
      keyCode: 116,
      bubbles: true,
      cancelable: true,
    } as KeyboardEventInit);
    document.dispatchEvent(e);
    return e.defaultPrevented;
  });
  expect(f5Prevented, "F5 belongs to the browser").toBe(false);

  for (const key of ["Tab", "r", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "]) {
    await page.keyboard.press(key);
  }
  const keys = await page.evaluate(() => (window as any).__keys);

  expect(keys["Tab"], "Tab belongs to the browser").toBe(false);
  expect(keys["r"], "letter keys belong to the browser").toBe(false);
  // The game's own keys still must not scroll the page.
  for (const key of ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "]) {
    expect(keys[key], `${JSON.stringify(key)} is a game key`).toBe(true);
  }
});
