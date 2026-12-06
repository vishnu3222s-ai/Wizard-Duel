const GameState = Object.freeze({
  START: "START",
  LEVEL_1: "LEVEL_1",
  LEVEL_2: "LEVEL_2",
  WIN: "WIN",
  LOSE: "LOSE",
});

const canvas = document.getElementById("game");
const context = canvas.getContext("2d");

if (!context) {
  throw new Error("Unable to initialize the game canvas.");
}

const validStates = new Set(Object.values(GameState));

const game = {
  state: GameState.START,
  deltaTime: 0,
  stateTime: 0,
  transitionTo(nextState) {
    if (!validStates.has(nextState)) {
      throw new RangeError(`Unknown game state: ${nextState}`);
    }

    if (this.state !== nextState) {
      this.state = nextState;
      this.stateTime = 0;
    }
  },
};

window.GameState = GameState;
window.game = game;

const arena = document.createElement("canvas");
arena.width = canvas.width;
arena.height = canvas.height;
const arenaContext = arena.getContext("2d");

if (!arenaContext) {
  throw new Error("Unable to initialize the arena background.");
}

function traceArch(target, x, y, width, height) {
  target.beginPath();
  target.moveTo(x, y + height);
  target.lineTo(x, y + height * 0.37);
  target.bezierCurveTo(
    x,
    y - height * 0.03,
    x + width,
    y - height * 0.03,
    x + width,
    y + height * 0.37,
  );
  target.lineTo(x + width, y + height);
  target.closePath();
}

function drawMasonry(target) {
  const stones = ["#45434a", "#4b4850", "#504d54", "#414149", "#575259"];
  const brickWidth = 100;
  const brickHeight = 43;

  for (let row = 0; row < 9; row += 1) {
    const offset = row % 2 === 0 ? 0 : -brickWidth / 2;
    for (let column = -1; column < 9; column += 1) {
      const x = column * brickWidth + offset;
      const y = row * brickHeight;
      const tone = (row * 7 + column * 11 + 50) % stones.length;

      target.fillStyle = "#24232b";
      target.fillRect(x, y, brickWidth - 1, brickHeight - 1);
      target.fillStyle = stones[tone];
      target.fillRect(x + 2, y + 2, brickWidth - 5, brickHeight - 5);
      target.fillStyle = "rgba(255,255,255,0.055)";
      target.fillRect(x + 3, y + 3, brickWidth - 7, 2);
      target.fillStyle = "rgba(0,0,0,0.16)";
      target.fillRect(x + 3, y + brickHeight - 6, brickWidth - 7, 2);

      const fleckX = x + 17 + ((row * 29 + column * 13 + 200) % 65);
      const fleckY = y + 12 + ((row * 11 + column * 7 + 100) % 19);
      target.fillStyle = "rgba(220,210,210,0.09)";
      target.fillRect(fleckX, fleckY, 2, 1);
    }
  }
}

function drawBackWall(target) {
  const chamberShade = target.createLinearGradient(0, 0, 0, 600);
  chamberShade.addColorStop(0, "#272630");
  chamberShade.addColorStop(1, "#303039");
  target.fillStyle = chamberShade;
  target.fillRect(0, 0, 800, 600);

  const wallGradient = target.createLinearGradient(0, 0, 0, 390);
  wallGradient.addColorStop(0, "#292732");
  wallGradient.addColorStop(1, "#45404a");
  target.fillStyle = wallGradient;
  target.fillRect(0, 0, 800, 390);
  drawMasonry(target);

  for (const x of [44, 104, 696, 756]) {
    target.fillStyle = "rgba(16,16,24,0.42)";
    target.fillRect(x, 0, 17, 374);
    target.fillStyle = "rgba(177,160,169,0.11)";
    target.fillRect(x + 17, 0, 4, 374);
  }

  traceArch(target, 263, 102, 274, 294);
  target.fillStyle = "#211f2b";
  target.fill();
  target.strokeStyle = "#77717a";
  target.lineWidth = 5;
  target.stroke();

  traceArch(target, 278, 119, 244, 273);
  target.save();
  target.clip();
  const glass = target.createLinearGradient(0, 119, 0, 392);
  glass.addColorStop(0, "#473c68");
  glass.addColorStop(0.55, "#263b55");
  glass.addColorStop(1, "#172637");
  target.fillStyle = glass;
  target.fillRect(278, 119, 244, 273);

  const glow = target.createRadialGradient(400, 250, 8, 400, 250, 170);
  glow.addColorStop(0, "rgba(177,139,220,0.28)");
  glow.addColorStop(1, "rgba(74,92,139,0)");
  target.fillStyle = glow;
  target.fillRect(278, 119, 244, 273);

  target.strokeStyle = "rgba(182,173,201,0.48)";
  target.lineWidth = 4;
  target.beginPath();
  target.moveTo(400, 119);
  target.lineTo(400, 392);
  target.moveTo(279, 276);
  target.lineTo(521, 276);
  target.stroke();
  target.restore();

  target.strokeStyle = "#8a8288";
  target.lineWidth = 2;
  traceArch(target, 278, 119, 244, 273);
  target.stroke();

  for (const x of [150, 650]) {
    const sconceGlow = target.createRadialGradient(x, 227, 2, x, 227, 65);
    sconceGlow.addColorStop(0, "rgba(255,180,83,0.23)");
    sconceGlow.addColorStop(1, "rgba(255,140,56,0)");
    target.fillStyle = sconceGlow;
    target.fillRect(x - 65, 162, 130, 130);

    target.fillStyle = "#24212a";
    target.fillRect(x - 12, 226, 24, 37);
    target.fillStyle = "#b57a44";
    target.beginPath();
    target.moveTo(x - 11, 229);
    target.lineTo(x, 201);
    target.lineTo(x + 11, 229);
    target.closePath();
    target.fill();
    target.fillStyle = "#ffd48b";
    target.beginPath();
    target.moveTo(x, 224);
    target.bezierCurveTo(x - 13, 211, x + 7, 204, x + 1, 190);
    target.bezierCurveTo(x + 19, 208, x + 12, 218, x, 224);
    target.fill();
  }

  target.fillStyle = "#211f27";
  target.fillRect(0, 380, 800, 20);
}

function drawFloor(target) {
  target.save();
  target.beginPath();
  target.moveTo(120, 378);
  target.lineTo(680, 378);
  target.lineTo(800, 600);
  target.lineTo(0, 600);
  target.closePath();
  target.clip();

  const floor = target.createLinearGradient(0, 378, 0, 600);
  floor.addColorStop(0, "#625956");
  floor.addColorStop(0.45, "#47464b");
  floor.addColorStop(1, "#34353c");
  target.fillStyle = floor;
  target.fillRect(0, 378, 800, 222);

  const floorLight = target.createRadialGradient(400, 420, 10, 400, 430, 390);
  floorLight.addColorStop(0, "rgba(226,192,150,0.15)");
  floorLight.addColorStop(1, "rgba(226,192,150,0)");
  target.fillStyle = floorLight;
  target.fillRect(0, 378, 800, 222);

  target.strokeStyle = "rgba(24,25,31,0.68)";
  target.lineWidth = 2;
  for (let row = 1; row <= 7; row += 1) {
    const progress = row / 7;
    const y = 378 + Math.pow(progress, 1.65) * 222;
    target.beginPath();
    target.moveTo(0, y);
    target.lineTo(800, y);
    target.stroke();
  }

  for (let column = 0; column <= 8; column += 1) {
    const bottomX = column * 100;
    target.beginPath();
    target.moveTo(400, 378);
    target.lineTo(bottomX, 600);
    target.stroke();
  }

  target.strokeStyle = "rgba(216,195,170,0.13)";
  target.lineWidth = 1;
  target.beginPath();
  target.moveTo(120, 381);
  target.lineTo(680, 381);
  target.moveTo(400, 380);
  target.lineTo(400, 596);
  target.stroke();
  target.restore();
}

function drawBoundaryWalls(target) {
  target.fillStyle = "#34313a";
  target.fillRect(120, 349, 560, 35);
  target.fillStyle = "#777079";
  target.fillRect(120, 347, 560, 5);
  target.fillStyle = "#4d4851";
  for (let x = 124; x < 680; x += 70) {
    target.fillRect(x, 354, 66, 26);
    target.fillStyle = "rgba(255,255,255,0.08)";
    target.fillRect(x + 3, 356, 60, 2);
    target.fillStyle = "#4d4851";
  }
  target.strokeStyle = "#25232b";
  target.lineWidth = 2;
  target.beginPath();
  for (let x = 190; x < 680; x += 70) {
    target.moveTo(x, 354);
    target.lineTo(x, 380);
  }
  target.stroke();

  for (const side of ["left", "right"]) {
    const points =
      side === "left"
        ? [[100, 355], [137, 369], [91, 578], [45, 557]]
        : [[700, 355], [663, 369], [709, 578], [755, 557]];
    const [topOuter, topInner, bottomInner, bottomOuter] = points;

    target.beginPath();
    target.moveTo(...topOuter);
    target.lineTo(...topInner);
    target.lineTo(...bottomInner);
    target.lineTo(...bottomOuter);
    target.closePath();
    target.fillStyle = "#514c54";
    target.fill();
    target.strokeStyle = "#292730";
    target.lineWidth = 3;
    target.stroke();

    target.beginPath();
    target.moveTo(topOuter[0] - 4, topOuter[1] - 4);
    target.lineTo(topInner[0] + 4, topInner[1] - 4);
    target.lineTo(topInner[0] + 3, topInner[1] + 7);
    target.lineTo(topOuter[0] - 3, topOuter[1] + 7);
    target.closePath();
    target.fillStyle = "#817982";
    target.fill();

    target.save();
    target.beginPath();
    target.moveTo(...topOuter);
    target.lineTo(...topInner);
    target.lineTo(...bottomInner);
    target.lineTo(...bottomOuter);
    target.closePath();
    target.clip();
    target.strokeStyle = "rgba(24,23,29,0.75)";
    target.lineWidth = 2;
    for (let row = 1; row <= 4; row += 1) {
      const y = 369 + row * 42;
      target.beginPath();
      target.moveTo(35, y);
      target.lineTo(145, y);
      target.stroke();
    }
    for (let row = 0; row < 5; row += 1) {
      const y = 365 + row * 42;
      const x = side === "left" ? 114 - row * 12 : 686 + row * 12;
      target.beginPath();
      target.moveTo(x, y);
      target.lineTo(x + (side === "left" ? -5 : 5), y + 40);
      target.stroke();
    }
    target.restore();
  }
}

drawBackWall(arenaContext);
drawFloor(arenaContext);
drawBoundaryWalls(arenaContext);

let previousFrameTime = null;

function frame(timestamp) {
  const deltaTime =
    previousFrameTime === null ? 0 : (timestamp - previousFrameTime) / 1000;
  previousFrameTime = timestamp;

  game.deltaTime = deltaTime;
  game.stateTime += deltaTime;

  context.drawImage(arena, 0, 0);
  window.requestAnimationFrame(frame);
}

window.requestAnimationFrame(frame);
