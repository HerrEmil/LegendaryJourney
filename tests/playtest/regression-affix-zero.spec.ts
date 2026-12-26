import { test, expect } from "@playwright/test";
import { boot } from "./harness";

// Regression: the first affix of each pool was almost unobtainable.
//
// The bug: prefixes.get(id) / suffixes.get(id) (js/stats.js) treated a missing
// id with `if (!id)`, and 0 is falsy — so a request for entry 0 was thrown away
// and re-rolled. makeItem (js/items.js) passes a uniform roll over the pool, so
// "Burning" and "of the Phoenix" came up with probability (1/n)^2 instead of
// 1/n: about 35 times rarer than every other affix.
//
// The fix only re-rolls when no id was passed. Proven FAIL pre-fix (get(0)
// returns a random entry), PASS post-fix.

test("an explicit affix id of 0 returns the first affix of the pool", async ({
  page,
}) => {
  page.on("dialog", (d) => d.dismiss()); // canvas onclick=alert(...)
  await boot(page);

  const result = await page.evaluate(() => {
    const lj: any = (window as any).lj;
    const ids = (pool: any) => {
      const seen = new Set<number>();
      for (let i = 0; i < 40; i++) seen.add(pool.get(0).id);
      return [...seen];
    };
    return {
      prefixIds: ids(lj.stats.prefixes),
      suffixIds: ids(lj.stats.suffixes),
      prefixName: lj.stats.prefixes.get(0).name,
      suffixName: lj.stats.suffixes.get(0).name,
      firstPrefix: lj.stats.prefixes[0].name,
      firstSuffix: lj.stats.suffixes[0].name,
      // No id at all still means "pick one for me".
      rolledPrefix: typeof lj.stats.prefixes.get().id,
      rolledSuffix: typeof lj.stats.suffixes.get().id,
    };
  });

  expect(result.prefixIds, "prefixes.get(0) must not re-roll").toEqual([0]);
  expect(result.suffixIds, "suffixes.get(0) must not re-roll").toEqual([0]);
  expect(result.prefixName).toBe(result.firstPrefix);
  expect(result.suffixName).toBe(result.firstSuffix);
  expect(result.rolledPrefix).toBe("number");
  expect(result.rolledSuffix).toBe("number");
});
