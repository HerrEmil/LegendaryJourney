import { test, expect } from "@playwright/test";
import { boot } from "./harness";

// Regression: the battle log printed "the The ..." for every realm-4+ boss.
//
// The bug: every battle-log line supplies its own article ("Slayed the X!",
// "You were killed by the X :(", "The X is wounded — and enrages!"), and every
// other monster is named without one ("Wolf", "Frostlord"). The red-tier bosses
// were named "The Emberlord", "The Cinderwyrm", ... so from realm 4 on the log
// read "Slayed the The Emberlord!", "The The Molten Reaver cleaves through your
// armor!" and, with a modifier, "Slayed the Angry The Emberlord!".
//
// The fix names those bosses like the rest, without the article. This test
// prints every line the log can say about every monster in the game, bare and
// with a modifier. Proven FAIL pre-fix, PASS post-fix.

test("no battle-log line doubles the article in front of a monster name", async ({
  page,
}) => {
  page.on("dialog", (d) => d.dismiss()); // canvas onclick=alert(...)
  await boot(page);

  const lines: string[] = await page.evaluate(() => {
    const lj: any = (window as any).lj;
    const mechanics = [
      "enraged",
      "executed",
      "warded",
      "reflected",
      "sundered",
      "flurried",
    ];
    // Each monster as the game builds it: bare, and under a modifier.
    const plain = { stats: [1, 1, 1, 1, 1, 1, 1], name: "" };
    const names: string[] = [];
    for (const family of Object.keys(lj.enemy.types)) {
      for (const grade of Object.keys(lj.enemy.types[family])) {
        const type = lj.enemy.types[family][grade];
        for (const mod of [plain, lj.enemy.mods[0]]) {
          names.push(new lj.enemy.base(type, mod).name);
        }
      }
    }

    lj.battleLog.clear();
    for (const name of names) {
      lj.battleLog.monsterKilled(name);
      lj.battleLog.heroKilled(name);
      for (const kind of mechanics) lj.battleLog.mechanic(kind, name);
    }
    return Array.from(document.querySelectorAll("#battleLog > span"))
      .map((el) => (el.textContent ?? "").trim())
      .filter(Boolean);
  });

  expect(lines.length, "the log should have printed the lines").toBeGreaterThan(100);
  const doubled = lines.filter((line) => /\bthe\s+(\w+\s+){0,2}the\b/i.test(line));
  expect(doubled, "lines with a doubled article").toEqual([]);
});
