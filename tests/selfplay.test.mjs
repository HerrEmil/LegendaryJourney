import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { loadGame, spawnedRooms } from "../scripts/selfplay.mjs";

test("the spawned diagnostic is labeled and cannot run as the balance gate", () => {
  const script = fileURLToPath(new URL("../scripts/selfplay.mjs", import.meta.url));
  const run = (...args) =>
    spawnSync(process.execPath, [script, "--spawned", "--runs", "1", ...args], { encoding: "utf8" });
  const result = run("--json");
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).model, "spawned");
  const gated = run("--check");
  assert.equal(gated.status, 1);
  assert.match(gated.stderr, /separate diagnostic/);
});

test("the first realm offers only the contents of its one room, excluding the boss", () => {
  const lj = loadGame();
  lj.realm.makeRealm(1);
  const tiles = lj.realm.getChestsAndMonsters(0).flat();
  const rooms = [...spawnedRooms(lj, 1)];
  assert.equal(rooms.length, 1);
  const [room] = rooms;
  assert.equal(room.chests, tiles.filter((tile) => tile === "C").length);
  assert.deepEqual(
    Array.from({ length: room.enemies }, (_, i) => room.grade(i)),
    Array.from(tiles).filter((tile) => ["a", "b", "c", "d"].includes(tile))
  );
});

test("the route clears adjacent rooms from the real start to the boss exactly once", () => {
  const lj = loadGame();
  lj.realm.makeRealm(3);
  const visited = [];
  lj.realm.getCurrentRoom = () => 8;
  lj.realm.getBossRoom = () => 0;
  lj.realm.getChestsAndMonsters = (room) => {
    visited.push(room);
    return [[room === 0 ? "B" : "a"]];
  };
  Array.from(spawnedRooms(lj, 3));
  assert.deepEqual(visited, [8, 5, 2, 1, 0]);
});

test("a missing boss cannot be replaced with a simulated one", () => {
  const lj = loadGame();
  lj.realm.makeRealm(1);
  lj.realm.getChestsAndMonsters = () => [["a", "C"]];
  assert.throws(() => Array.from(spawnedRooms(lj, 1)), /boss/);
});
