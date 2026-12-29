import { test, expect } from "@playwright/test";
import { boot, collectErrors } from "./harness";

// Regression: the WIN state was escapable.
//
// The bug: gear.legendary.add() (js/combat.js) defers paintWin() + hero.ascend()
// by 300ms, but hero.interact()'s Chest branch released isBusy synchronously
// right after the pickup that completed the legendary set. For those 300ms the
// hero could still walk — and a fight started in that window ended AFTER
// ascend(), so its outcome() cleared isBusy again and repainted the dungeon
// over the win screen. The log said "You completed the game!" while the game
// simply kept running. Holding an arrow key through a chest into a monster is
// enough to hit it.
//
// The fix keeps the hero busy when the chest pickup completed the set. This
// test opens the winning chest through the real Chest branch and steps on into
// a monster inside the window. Proven FAIL pre-fix (fight resolves, win screen
// painted over, hero walks and heals), PASS post-fix.

test("completing the legendary set locks the hero until the win screen", async ({
  page,
}) => {
  const errors = collectErrors(page);
  page.on("dialog", (d) => d.dismiss()); // canvas onclick=alert(...)
  await boot(page);

  const setup = await page.evaluate(() => {
    const lj: any = (window as any).lj;
    // [5,8] (the tile above the spawn) can carry a pillar offshoot; re-roll the
    // realm until it is open floor. [5,7] is odd/odd, so it is always floor.
    let roomNo = lj.realm.getCurrentRoom();
    for (let i = 0; i < 200 && lj.realm.getRoom(roomNo)[5][8] !== " "; i++) {
      lj.scene.reset();
      roomNo = lj.realm.getCurrentRoom();
    }
    if (lj.realm.getRoom(roomNo)[5][8] !== " ") return null;

    // Wear 8 of the 9 legendary slots, wounded so a later heal would show.
    const slots = Object.keys(lj.hero.gear.equipped);
    const last = slots.pop();
    for (const slot of slots) {
      lj.hero.gear.equip(lj.items.makeItem(1, slot, "legendary"));
    }
    lj.hero.stats.heal(1e9);
    lj.hero.stats.hurt(40);

    // The next chest holds the missing legendary...
    const makeItem = lj.items.makeItem;
    lj.items.makeItem = () => makeItem.call(lj.items, 1, last, "legendary");

    // ...and it sits one step up, with a monster right behind it. The inner
    // rows of getChestsAndMonsters are live, so hero.js sees these tiles.
    const items = lj.realm.getChestsAndMonsters(roomNo);
    items[5][8] = "C";
    items[5][7] = "a";

    // Two steps in the same tick: open the chest, then walk into the monster
    // well inside the 300ms before the win screen.
    lj.hero.step("up");
    lj.hero.step("up");
    return { full: lj.hero.gear.legendary.fullLegendarySet() };
  });

  expect(setup, "a realm with open floor above the spawn").not.toBeNull();
  expect(setup!.full, "the chest should complete the legendary set").toBe(true);
  await expect(page.locator("#battleLog")).toContainText(
    "You completed the game!"
  );

  // Long enough for the win screen (300ms) and for any fight that slipped
  // through to animate and resolve (a realm-1 monster dies in a few blows).
  await page.waitForTimeout(4000);

  const log = await page.locator("#battleLog").textContent();
  expect(log, "no fight may resolve after the game is won").not.toMatch(
    /Slayed the|You were killed by/
  );

  // The "You win!" lettering (#FFA500) must still be on the canvas.
  const winPixels = await page.evaluate(() => {
    const c = document.getElementById("game") as HTMLCanvasElement;
    const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i] === 255 && d[i + 1] === 165 && d[i + 2] === 0) n++;
    }
    return n;
  });
  expect(winPixels, "the win screen should stay painted").toBeGreaterThan(100);

  // And the hero stays locked: walking would heal the wound 1.5 HP per step.
  const before = await page.evaluate(() => (window as any).lj.hero.stats.health);
  for (const key of ["ArrowDown", "ArrowLeft", "ArrowRight", "ArrowUp"]) {
    for (let i = 0; i < 5; i++) await page.keyboard.press(key);
  }
  const after = await page.evaluate(() => (window as any).lj.hero.stats.health);
  expect(after, "a hero who has won must not move").toBe(before);

  expect(errors, `unexpected errors: ${errors.join(" | ")}`).toEqual([]);
});

test("Play again cancels the previous game's pending win screen", async ({ page }) => {
  await boot(page);
  const fresh = await page.evaluate(() => {
    const { hero, items } = (window as any).lj;
    for (const slot of Object.keys(hero.gear.equipped)) {
      hero.gear.equip(items.makeItem(1, slot, "legendary"));
    }
    // Click as soon as the log offers Play again, before the delayed repaint.
    document.querySelector<HTMLElement>(".btn.restart")!.click();
    return document.querySelector("canvas")!.toDataURL();
  });
  await expect(page.locator("#battleLog")).toBeEmpty();
  await page.waitForTimeout(500);
  const later = await page.evaluate(() => document.querySelector("canvas")!.toDataURL());
  expect(later === fresh, "the restarted realm stays visible").toBe(true);
});
