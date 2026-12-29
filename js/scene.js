window.lj = lj || {};

// ## Setting and updating the current scene of the game

const floor = [0, 4];

const spriteMap = {
  "!": [0, 8], //[2, 4], // hero
  "#": [0, 0], // wall
  " ": floor, // floor
  L: floor, // Door leading Left
  U: floor, // Door leading Up
  R: floor, // Door leading Right
  D: floor, // Door leading Down

  B: [0, 9], // Boss
  T: [0, 9], // The Cinderwyrm (apex enrage boss) — reuses the boss sprite
  W: [0, 9], // The Obsidian Warden (apex ward boss) — reuses the boss sprite
  S: [0, 9], // The Searing Colossus (apex thorns boss) — reuses the boss sprite
  M: [0, 9], // The Molten Reaver (apex sunder boss) — reuses the boss sprite
  H: [0, 9], // The Pyre Headsman (apex execute boss) — reuses the boss sprite
  F: [0, 9], // The Flarebrand Duelist (apex tempo boss) — reuses the boss sprite
  a: [0, 11], // Wolf
  b: [0, 12], // Gnoll
  c: [0, 13], // Troll
  d: [0, 14], // Mage ghost
  C: [0, 10], // Chest

  1: floor, // Chest type 1
  2: floor, // Chest type 2
  3: floor, // ...

  9: floor, // Chest type 9
};

// Used to navigate rooms in 2 and 3 realms
const roomModifier = {
  D: 1,
  U: -1,
  L: -1,
  R: 1,
};

lj.scene = (() => {
  let currentRoom = null;
  let currentTiles = null;
  let room = null;
  let creaturesAndItems = null;
  let gameOverTimer = null;

  function reset() {
    // The restart button is available before either end screen is painted.
    clearTimeout(gameOverTimer);
    lj.hero.reset();
    lj.realm.makeRealm(1);
    currentRoom = null;
    room = null;
    creaturesAndItems = null;
    enter("D");
  }

  function levelUp() {
    const currentLevel = lj.realm.getSize();
    lj.realm.makeRealm(currentLevel + 1);
    lj.hero.reset();
    currentRoom = null;
    room = null;
    creaturesAndItems = null;
    enter("D");
    lj.battleLog.levelComplete(currentLevel);
    // makeRealm above already locked in the new realm's architecture, so this
    // names the biome the hero just walked into, not the one it left.
    lj.battleLog.realmArrival(currentLevel + 1, lj.realm.getBiomeName());
  }

  // Get the opposite door (for when entering and exiting)
  function oppositeDoor(door) {
    const opposites = {
      L: "R",
      R: "L",
      U: "D",
      D: "U",
    };

    return opposites[door];
  }

  function getTiles() {
    const tiles = [];
    let row = null;

    for (let rowCtr = 0; rowCtr < 11; rowCtr++) {
      row = [];
      for (let colCtr = 0; colCtr < 11; colCtr++) {
        const tileId = spriteMap[room[colCtr][rowCtr]];
        row.push([tileId[0], tileId[1] + Math.floor(Math.random() * 4)]);
      }
      tiles.push(row);
    }
    return tiles;
  }

  // Sprite coordinates in the sheet are [row, column]. drawImage does not
  // change any canvas state, so only the end-screen lettering needs save/restore.
  function drawSprite(image, [row, column], x, y) {
    lj.context.drawImage(image, column * 32, row * 32, 32, 32, x * 32, y * 32, 32, 32);
  }

  function paintRoom(image, withItems) {
    for (let y = 0; y < 11; y++) {
      for (let x = 0; x < 11; x++) {
        drawSprite(image, currentTiles[y][x], x, y);
        const item = creaturesAndItems[x][y];
        if (withItems && item !== "#" && item !== " ") {
          drawSprite(image, spriteMap[item], x, y);
        }
      }
    }
  }

  function paint(tile, isDead) {
    const image = lj.getImage("sprite.png");
    paintRoom(image, true);
    if (!isDead) drawSprite(image, spriteMap["!"], ...tile);
  }

  function paintWin() {
    const image = lj.getImage("sprite.png");
    for (let y = 0; y < 11; y++) {
      for (let x = 0; x < 11; x++) {
        const wall = x === 0 || y === 0 || x === 10 || y === 10;
        drawSprite(image, wall ? spriteMap["#"] : floor, x, y);
      }
    }
    drawSprite(image, spriteMap["!"], 5, 2);

    lj.context.save();
    lj.context.font = "50px serif";
    lj.context.fillStyle = "#FFA500";
    lj.context.fillText("You win!", 80, 150);
    lj.context.font = "14px serif";
    lj.context.fillStyle = "#FFFFFF";
    lj.context.fillText("You are a LEGENDARY warrior", 80, 200);
    lj.context.restore();
  }

  function win() {
    lj.battleLog.gameComplete();
    gameOverTimer = setTimeout(() => {
      paintWin();
      lj.hero.ascend();
    }, 300);
  }

  function paintGameOver(tile) {
    const image = lj.getImage("sprite.png");
    paintRoom(image, false);
    drawSprite(image, [0, 15], ...tile);
  }

  // Called to remove monster or chest, when hero is standing on it
  function eraseTileItem(tile, isDead) {
    creaturesAndItems = lj.realm.getChestsAndMonsters(currentRoom);
    paint(tile, isDead);

    if (isDead) {
      gameOverTimer = setTimeout(() => {
        paintGameOver(tile);
      }, 1000);
    }
  }

  // Enter a room
  function enter(door) {
    if (!currentRoom) currentRoom = lj.realm.getCurrentRoom();

    room = lj.realm.getRoom(currentRoom);
    creaturesAndItems = lj.realm.getChestsAndMonsters(currentRoom);

    currentTiles = getTiles();

    // Animate hero entering from door
    lj.hero.enter(door);
  }

  // Exit the current room through a door
  // Door can be "U", "D", "L", "R"
  function exit(door) {
    let verticalOffset = 1;

    if (door === "U" || door === "D") verticalOffset = lj.realm.getSize();

    currentRoom = currentRoom + roomModifier[door] * verticalOffset;

    lj.realm.enterRoom(currentRoom);

    // Fade scene

    // When exiting hero is also entering the next room (or realm)
    enter(oppositeDoor(door));
  }

  return {
    enter,
    exit,
    paint,
    win,
    eraseTileItem,
    levelUp,
    reset,
  };
})();
