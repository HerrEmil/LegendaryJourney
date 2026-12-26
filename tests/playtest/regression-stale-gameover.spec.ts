import { test, expect } from "@playwright/test";
import { boot, collectErrors } from "./harness";

// Regression: a stale "game over" repaint drew a corpse over the restarted game.
//
// The bug: on a lost fight scene.eraseTileItem(tile, true) schedules
// paintGameOver(tile) one second later, and nothing cancelled it. "Try again!"
// appears at the same moment, so a restart inside that second got the stale
// repaint on top of the fresh realm: the new room drawn with no monsters or
// chests, a corpse where the hero died and no living hero, until the next key
// press repainted it.
//
// The fix cancels the pending repaint in scene.reset(). This test loses a real
// fight, restarts at once and asserts the canvas then stays as painted. Proven
// FAIL pre-fix (the canvas changes with zero input), PASS post-fix.

function canvasSnapshot(): string {
  return (document.getElementById("game") as HTMLCanvasElement).toDataURL();
}

test("restarting right after a death leaves the new realm painted", async ({
  page,
}) => {
  const errors = collectErrors(page);
  page.on("dialog", (d) => d.dismiss()); // canvas onclick=alert(...)
  await boot(page);

  const dir = await page.evaluate(() => {
    const lj: any = (window as any).lj;
    // A hero who cannot hurt the boss, one hit from death: a certain loss.
    lj.hero.stats.self.strength = 0;
    lj.hero.stats.self.agility = 0;
    lj.hero.stats.hurt(lj.hero.stats.health - 1);

    // Plant a boss next to the spawn [5,9]. The inner rows of
    // getChestsAndMonsters are live, so hero.js sees the tile.
    const roomNo = lj.realm.getCurrentRoom();
    const room = lj.realm.getRoom(roomNo);
    const items = lj.realm.getChestsAndMonsters(roomNo);
    const candidates: Array<[string, number, number]> = [
      ["up", 5, 8],
      ["left", 4, 9],
      ["right", 6, 9],
    ];
    for (const [d, col, row] of candidates) {
      if (room[col][row] === " ") {
        items[col][row] = "B";
        lj.hero.step(d);
        return d;
      }
    }
    return null;
  });
  expect(dir, "hero should have a walkable neighbouring tile").not.toBeNull();

  // The fight animates, the hero dies, and the restart button appears.
  const restart = page.locator(".btn.restart");
  await expect(restart).toBeVisible({ timeout: 30_000 });
  await restart.click();

  const fresh = await page.evaluate(canvasSnapshot);
  await page.waitForTimeout(1500); // past the 1000ms game-over repaint
  const later = await page.evaluate(canvasSnapshot);
  expect(later === fresh, "the canvas must not repaint without input").toBe(true);

  expect(errors, `unexpected errors: ${errors.join(" | ")}`).toEqual([]);
});
