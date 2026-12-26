window.lj = lj || {};

const fightEl = document.getElementById("fight");
const damageEl = fightEl.querySelector(".damage");
const hitEl = fightEl.querySelector(".hit");

lj.hero = (() => {
  let currentDir = null;
  let room = null;
  let creaturesAndItems = null;

  let // col, row
    currentTile = [5, 9];

  let isBusy = false;

  const stepModifiers = {
    left: [0, -1],
    right: [0, 1],
    up: [-1, 0],
    down: [1, 0],
  };

  const creaturesAndItemsMap = {
    B: "Enemy",
    // The apex bosses. Which realms each guards is NOT written down here — it is
    // derived from lj.enemy.apexGrades, the single source for the rotation.
    T: "Enemy", // The Cinderwyrm (apex enrage boss)
    W: "Enemy", // The Obsidian Warden (apex ward boss)
    S: "Enemy", // The Searing Colossus (apex thorns boss)
    M: "Enemy", // The Molten Reaver (apex sunder boss)
    H: "Enemy", // The Pyre Headsman (apex execute boss)
    F: "Enemy", // The Flarebrand Duelist (apex tempo boss)
    C: "Chest",
    E: "Enemy",
    a: "Enemy",
    b: "Enemy",
    c: "Enemy",
    d: "Enemy",
  };

  // Flags lj.hero.fight stamps on a fight-log entry when an apex mechanic fired.
  // A boss carries at most one mechanic, so an entry never really carries two;
  // taking the first keeps this honest if that ever stops being true (a flag
  // passed over stays untold, so it still telegraphs on a later entry).
  const telegraphFlags = [
    "enraged",
    "executed",
    "warded",
    "reflected",
    "sundered",
    "flurried",
  ];

  setupListeners();

  function reset() {
    currentTile = [5, 9];
    isBusy = false;
    lj.hero.stats.heal(1000);
  }

  // The hero enters the room...
  function enter(door) {
    // Get the starting tile from realm.js (get door tile)
    const currentRoom = lj.realm.getCurrentRoom();
    room = lj.realm.getRoom(currentRoom);
    creaturesAndItems = lj.realm.getChestsAndMonsters(currentRoom);
    place(currentTile);
  }

  function setupListeners() {
    lj.addKeyListener("left arrow", () => {
      step("left");
    });
    lj.addKeyListener("right arrow", () => {
      step("right");
    });
    lj.addKeyListener("up arrow", () => {
      step("up");
    });
    lj.addKeyListener("down arrow", () => {
      step("down");
    });
  }

  // PRIVATE: place the hero on a tile
  function place(tile) {
    currentTile = tile;
    lj.scene.paint(tile);
    checkTile(tile);
  }

  function move(tile) {
    let type;

    try {
      type = room[tile[0]][tile[1]];
    } catch (err) {
      move(currentTile);
      return;
    }

    // Find out what type of tile we're moving to
    switch (type) {
      case "#":
        return;
      case " ":
        lj.hero.stats.heal(1.5);
        place(tile);
        break;
      case "D":
        currentTile[1] = 0;
        lj.scene.exit(type);
        break;
      case "U":
        currentTile[1] = 10;
        lj.scene.exit(type);
        break;
      case "L":
        currentTile[0] = 10;
        lj.scene.exit(type);
        break;
      case "R":
        currentTile[0] = 0;
        lj.scene.exit(type);
        break;
      default:
        move(currentTile);
        break;
    }
  }

  function checkTile(tile) {
    const item = creaturesAndItems[tile[0]][tile[1]];

    if (creaturesAndItemsMap[item]) {
      isBusy = true;
      interact(item, tile);
    }
  }

  function interact(item, tile) {
    const currentRoom = lj.realm.getCurrentRoom();
    const type = creaturesAndItemsMap[item];

    function outcome(timeout) {
      setTimeout(() => {
        fightEl.setAttribute("class", "");
        if (fight.outcome.actor === "hero") {
          lj.battleLog.monsterKilled(enemy.name);
          lj.realm.clearTile(tile);
          lj.scene.eraseTileItem(tile);
          if (lj.enemy.isBoss(item)) {
            setTimeout(() => {
              lj.scene.levelUp();
              isBusy = false;
            }, 1000);
          } else {
            isBusy = false;
          }
        } else {
          lj.battleLog.heroKilled(enemy.name);
          lj.scene.eraseTileItem(tile, true);
          lj.hero.updateCharPane();
        }
        creaturesAndItems = lj.realm.getChestsAndMonsters(currentRoom);
      }, timeout);
    }

    if (type === "Chest") {
      lj.hero.gear.pickup(lj.items.makeItem());
      lj.realm.clearTile(tile);
      lj.scene.eraseTileItem(tile);
      // A chest that completed the legendary set has won the game, but the win
      // screen and ascend() only follow 300ms later (gear.legendary.add). Stay
      // busy until then: a fight started in that gap would end after ascend(),
      // unlock the hero again and repaint the dungeon over the win screen.
      isBusy = lj.hero.gear.legendary.fullLegendarySet();
      creaturesAndItems = lj.realm.getChestsAndMonsters(currentRoom);
    } else if (type === "Enemy") {
      var enemy = lj.enemy.get(
        lj.enemy.familyForRealm(lj.realm.getSize()),
        item
      );
      var fight = lj.hero.fight(enemy);
      const position = [tile[0] * 32, (tile[1] - 1) * 32];

      fightEl.style.top = `${position[1] + 150}px`;
      fightEl.style.left = `${position[0] + 50}px`;

      // Telegraph each apex mechanic the FIRST time it fires in this fight, in
      // step with the strike that fired it. Once per fight, not once per swing:
      // sunder fires on EVERY boss swing and enrage on every one past the
      // threshold, so a callout per occurrence would bury the log.
      const told = {};
      fight.log.forEach((log, index) => {
        const kind = telegraphFlags.find((flag) => log[flag] && !told[flag]);
        showFightStat(log, index * 400);
        if (kind) {
          told[kind] = true;
          telegraph(kind, enemy.name, index * 400);
        }
      });

      outcome((fight.log.length + 0.3) * 400);
    }
  }

  // Our Hero is Legendary
  function ascend() {
    isBusy = true;
  }

  function telegraph(kind, monster, timeout) {
    setTimeout(() => {
      lj.battleLog.mechanic(kind, monster);
    }, timeout);
  }

  function showFightStat({ actor, damage, reflected }, timeout) {
    setTimeout(() => {
      if (actor === "hero") {
        hitEl.innerHTML = damage;
        fightEl.setAttribute("class", "dealing");
        // A searing boss reflects part of this blow back; apply the recoil during
        // the hero's own strike so the health bar tracks the fight's outcome.
        if (reflected) lj.hero.stats.hurt(reflected);
      } else {
        lj.hero.stats.hurt(damage);
        damageEl.innerHTML = damage;
        fightEl.setAttribute("class", "taking");
      }
    }, timeout);
  }

  // Makes the hero step in a direction
  // Directions: left, right, up, down
  function step(dir) {
    let row;
    let col;
    let nextTile;

    // We ain't going anywhere if busy looting or fighting
    if (isBusy) return;

    // Is the hero turned in the right direction?
    if (dir !== currentDir) turn(dir);

    // Find new coordinates. Need to relate to the grid
    row = currentTile[1] + stepModifiers[dir][0];
    col = currentTile[0] + stepModifiers[dir][1];

    nextTile = [col, row];

    // Any restrictions, then don't move?
    move(nextTile);
  }

  // Turn the hero into the direction
  function turn(dir) {
    // Update the hero sprite
    currentDir = dir;
  }

  // Public API
  return {
    enter,
    step,
    reset,
    ascend,
  };
})();
