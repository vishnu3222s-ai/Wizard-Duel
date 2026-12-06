const GameState = Object.freeze({
  START: "START",
  LEVEL_1: "LEVEL_1",
  LEVEL_2: "LEVEL_2",
  WIN: "WIN",
  LOSE: "LOSE",
});

const Element = Object.freeze({
  FIRE: "FIRE",
  WATER: "WATER",
  ICE: "ICE",
  LIGHTNING: "LIGHTNING",
  NATURE: "NATURE",
});

const ELEMENT_INFO = Object.freeze({
  FIRE: Object.freeze({
    color: "#ff7547",
    aura: "rgba(255,91,46,0.36)",
    beats: Object.freeze([Element.ICE, Element.NATURE]),
  }),
  WATER: Object.freeze({
    color: "#53b9ff",
    aura: "rgba(57,163,255,0.28)",
    beats: Object.freeze([Element.FIRE]),
  }),
  ICE: Object.freeze({
    color: "#7ceaff",
    aura: "rgba(82,222,255,0.36)",
    beats: Object.freeze([Element.FIRE]),
  }),
  LIGHTNING: Object.freeze({
    color: "#ffe45b",
    aura: "rgba(255,220,63,0.28)",
    beats: Object.freeze([Element.WATER]),
  }),
  NATURE: Object.freeze({
    color: "#83e477",
    aura: "rgba(92,225,95,0.28)",
    beats: Object.freeze([Element.WATER]),
  }),
});

const canvas = document.getElementById("game");
const context = canvas.getContext("2d");

if (!context) {
  throw new Error("Unable to initialize the game canvas.");
}

const validStates = new Set(Object.values(GameState));
const validElements = new Set(Object.values(Element));
const spellControls = Object.freeze([
  Object.freeze({ element: Element.FIRE, keys: Object.freeze(["1", "q"]) }),
  Object.freeze({ element: Element.ICE, keys: Object.freeze(["2", "w"]) }),
  Object.freeze({
    element: Element.LIGHTNING,
    keys: Object.freeze(["3", "e"]),
  }),
]);
const rivalSequence = Object.freeze([
  Element.WATER,
  Element.LIGHTNING,
  Element.NATURE,
  Element.FIRE,
  Element.ICE,
]);
const rivalPhaseDurations = Object.freeze({
  telegraph: 1.25,
  casting: 0.65,
  shield: 0.9,
});
const trainingPhaseDurations = Object.freeze({
  telegraph: 2.4,
  casting: 0.8,
  shield: 1.2,
});
const finalDuelPhaseDurations = Object.freeze({
  telegraph: 0.75,
  casting: 0.4,
  shield: 0.45,
});
const AudioContextConstructor =
  window.AudioContext || window.webkitAudioContext;
let audioContext = null;
let audioUnavailableReported = false;

function unlockAudio() {
  if (!AudioContextConstructor) {
    if (!audioUnavailableReported) {
      console.warn("Web Audio API is unavailable; sound effects are disabled.");
      audioUnavailableReported = true;
    }
    return;
  }

  if (!audioContext) {
    audioContext = new AudioContextConstructor();
  }
  if (audioContext.state === "suspended") {
    audioContext
      .resume()
      .catch((error) => console.error("Unable to resume Web Audio.", error));
  }
}

function playTone(
  context,
  type,
  startFrequency,
  endFrequency,
  duration,
  volume,
  startAt,
) {
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(startFrequency, startAt);
  oscillator.frequency.exponentialRampToValueAtTime(
    endFrequency,
    startAt + duration,
  );
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(volume, startAt + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start(startAt);
  oscillator.stop(startAt + duration + 0.02);
}

function playSoundEffect(effect, element, source = "player") {
  if (!audioContext || audioContext.state === "closed") {
    return;
  }

  const now = audioContext.currentTime;
  if (effect === "cast") {
    const sounds = {
      [Element.FIRE]: ["sawtooth", 250, 80, 0.2],
      [Element.WATER]: ["sine", 640, 250, 0.24],
      [Element.ICE]: ["triangle", 900, 280, 0.22],
      [Element.LIGHTNING]: ["square", 980, 180, 0.13],
      [Element.NATURE]: ["triangle", 350, 660, 0.24],
    };
    const [type, startFrequency, endFrequency, duration] = sounds[element];
    const pitchScale = source === "rival" ? 0.72 : 1;
    const volume = source === "rival" ? 0.025 : 0.055;
    playTone(
      audioContext,
      type,
      startFrequency * pitchScale,
      endFrequency * pitchScale,
      duration,
      volume,
      now,
    );
    return;
  }

  if (effect === "clash") {
    playTone(audioContext, "square", 620, 150, 0.13, 0.045, now);
    playTone(audioContext, "sine", 220, 90, 0.2, 0.04, now + 0.035);
    return;
  }

  if (effect === "barrier") {
    playTone(audioContext, "triangle", 145, 58, 0.32, 0.045, now);
    return;
  }

  if (effect !== "victory" && effect !== "defeat") {
    return;
  }

  const notes =
    effect === "victory"
      ? [523.25, 659.25, 783.99, 1046.5]
      : [392, 311.13, 233.08, 174.61];
  notes.forEach((frequency, index) => {
    playTone(
      audioContext,
      "sine",
      frequency,
      frequency * 1.015,
      0.24,
      0.06,
      now + index * 0.12,
    );
  });
}

const rivalAI = {
  phase: "telegraph",
  phaseTime: 0,
  sequenceIndex: 0,
  element: rivalSequence[0],
  shieldActive: false,
  castCount: 0,
  lastCast: null,
};
const activeProjectiles = [];
const collisionEffects = [];
const spellParticles = [];
const floatingPopups = [];
const projectileRadius = 10;
const MAX_HEALTH = 100;
const PLAYER_MAX_HEALTH = 120;
const BASE_DAMAGE = 10;
const COUNTER_BONUS = 10;
const MAX_MANA = 100;
const MANA_COST = 20;
const MANA_REGEN = 12;
const CAST_COOLDOWN = 0.45;
const DUEL_DURATION = 90;
const FINAL_DUEL_DURATION = 50;
const stageColliders = Object.freeze([
  Object.freeze({ id: "rear-wall", x: 0, y: 0, width: 800, height: 347 }),
  Object.freeze({
    id: "rear-boundary",
    x: 120,
    y: 347,
    width: 560,
    height: 38,
  }),
  Object.freeze({
    id: "left-boundary",
    x: 45,
    y: 355,
    width: 92,
    height: 223,
  }),
  Object.freeze({
    id: "right-boundary",
    x: 663,
    y: 355,
    width: 92,
    height: 223,
  }),
]);
const trainingPillarColliders = Object.freeze([
  Object.freeze({
    id: "training-pillar-left",
    x: 145,
    y: 384,
    width: 60,
    height: 128,
  }),
  Object.freeze({
    id: "training-pillar-right",
    x: 595,
    y: 384,
    width: 60,
    height: 128,
  }),
]);
const levelOneStageColliders = Object.freeze([
  ...stageColliders,
  ...trainingPillarColliders,
]);
const trainingBarrier = {
  id: "training-barrier",
  x: 366,
  width: 68,
  baseY: 514,
  maxHeight: 104,
  cycleDuration: 8,
  elapsed: 0,
  phaseOffset: 0,
  direction: null,
  height: 0,
};
const levelTwoBarriers = [
  {
    id: "final-barrier-left",
    x: 322,
    width: 56,
    baseY: 514,
    maxHeight: 84,
    cycleDuration: 6,
    elapsed: 0,
    phaseOffset: 0,
    direction: null,
    height: 0,
  },
  {
    id: "final-barrier-right",
    x: 422,
    width: 56,
    baseY: 514,
    maxHeight: 84,
    cycleDuration: 6,
    elapsed: 0,
    phaseOffset: 0.06,
    direction: null,
    height: 0,
  },
];

const game = {
  state: GameState.LEVEL_1,
  deltaTime: 0,
  stateTime: 0,
  duelDuration: DUEL_DURATION,
  duelTimeRemaining: DUEL_DURATION,
  score: 0,
  completedLevel: null,
  selectedSpell: null,
  castCount: 0,
  lastCast: null,
  projectiles: activeProjectiles,
  collisionCount: 0,
  lastCollision: null,
  clashCount: 0,
  lastClash: null,
  hitCount: 0,
  lastHit: null,
  castCooldownRemaining: 0,
  castCooldownDuration: CAST_COOLDOWN,
  trainingBarrier,
  levelTwoBarriers,
  rivalAI,
  restart() {
    restartGame();
  },
  transitionTo(nextState) {
    if (!validStates.has(nextState)) {
      throw new RangeError(`Unknown game state: ${nextState}`);
    }

    if (this.state !== nextState) {
      const previousState = this.state;
      this.state = nextState;
      this.stateTime = 0;
      rivalAI.phaseTime = 0;
      if (
        (nextState === GameState.WIN || nextState === GameState.LOSE) &&
        (previousState === GameState.LEVEL_1 ||
          previousState === GameState.LEVEL_2)
      ) {
        this.completedLevel =
          previousState === GameState.LEVEL_1 ? 1 : 2;
      } else if (
        nextState === GameState.LEVEL_1 ||
        nextState === GameState.LEVEL_2
      ) {
        this.completedLevel = null;
      }
      if (nextState === GameState.WIN || nextState === GameState.LOSE) {
        playSoundEffect(
          nextState === GameState.WIN ? "victory" : "defeat",
        );
      }
      updateResultDialog();
      if (nextState === GameState.LEVEL_1) {
        this.duelDuration = DUEL_DURATION;
        this.duelTimeRemaining = DUEL_DURATION;
        trainingBarrier.elapsed = 0;
        trainingBarrier.direction = null;
        trainingBarrier.height = 0;
      } else if (nextState === GameState.LEVEL_2) {
        this.duelDuration = FINAL_DUEL_DURATION;
        this.duelTimeRemaining = FINAL_DUEL_DURATION;
        for (const barrier of levelTwoBarriers) {
          barrier.elapsed = 0;
          barrier.direction = null;
          barrier.height = 0;
        }
        rivalAI.phase = "telegraph";
        rivalAI.phaseTime = 0;
        rivalAI.sequenceIndex = 0;
        rivalAI.element = rivalSequence[0];
        rivalAI.shieldActive = false;
      }
    }
  },
  hasElementalAdvantage(attacker, defender) {
    if (!validElements.has(attacker) || !validElements.has(defender)) {
      throw new RangeError("Unknown element in affinity comparison.");
    }

    return ELEMENT_INFO[attacker].beats.includes(defender);
  },
  hasLineOfSight(sourceId, targetId) {
    const source = wizards.find((wizard) => wizard.id === sourceId);
    const target = wizards.find((wizard) => wizard.id === targetId);
    if (!source || !target || source === target) {
      throw new RangeError("Line of sight requires two distinct wizards.");
    }

    return hasLineOfSight(source, target);
  },
  castSpell(element) {
    if (!spellControls.some((spell) => spell.element === element)) {
      throw new RangeError("Unknown or unavailable spell.");
    }

    if (!canPlayerCast()) {
      return false;
    }

    unlockAudio();
    playSoundEffect("cast", element);
    this.selectedSpell = element;
    this.castCount += 1;
    this.castCooldownRemaining = CAST_COOLDOWN;
    this.lastCast = { element, castAt: performance.now() };
    wizards[0].mana -= MANA_COST;
    spawnProjectile(element, "player");
    updateSpellButtons();
    updateCooldownHud();
    return true;
  },
};

function getRivalPhaseDuration(phase) {
  const durations =
    game.state === GameState.LEVEL_1
      ? trainingPhaseDurations
      : game.state === GameState.LEVEL_2
        ? finalDuelPhaseDurations
        : rivalPhaseDurations;
  return durations[phase];
}

window.GameState = GameState;
window.Element = Element;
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

function drawTrainingPillars(target) {
  for (const x of [175, 625]) {
    const top = 384;
    const base = 512;
    const shaft = target.createLinearGradient(x - 22, 0, x + 22, 0);
    shaft.addColorStop(0, "#363641");
    shaft.addColorStop(0.28, "#77717b");
    shaft.addColorStop(0.55, "#938991");
    shaft.addColorStop(1, "#45424b");

    target.fillStyle = "rgba(10,9,17,0.42)";
    target.beginPath();
    target.ellipse(x, base + 3, 37, 8, 0, 0, Math.PI * 2);
    target.fill();

    target.fillStyle = "#514c56";
    target.fillRect(x - 29, top + 8, 58, 15);
    target.fillStyle = "#a0969a";
    target.fillRect(x - 32, top + 5, 64, 5);
    target.fillStyle = "#393640";
    target.fillRect(x - 25, top + 23, 50, 5);

    target.fillStyle = shaft;
    target.fillRect(x - 21, top + 27, 42, 84);
    target.fillStyle = "rgba(238,222,210,0.28)";
    target.fillRect(x - 17, top + 30, 3, 78);
    target.fillStyle = "rgba(21,20,27,0.35)";
    target.fillRect(x + 14, top + 30, 4, 78);

    target.strokeStyle = "rgba(33,31,40,0.72)";
    target.lineWidth = 2;
    target.beginPath();
    target.moveTo(x - 9, top + 29);
    target.lineTo(x - 9, top + 108);
    target.moveTo(x + 5, top + 29);
    target.lineTo(x + 5, top + 108);
    target.stroke();

    target.fillStyle = "#514c56";
    target.fillRect(x - 25, base - 20, 50, 15);
    target.fillStyle = "#938991";
    target.fillRect(x - 29, base - 23, 58, 5);
    target.fillStyle = "#716a75";
    target.fillRect(x - 32, base - 5, 64, 5);
  }
}

function drawStoneBarrier(target, barrier) {
  const { x, width, baseY, height } = barrier;
  const top = baseY - height;
  const stone = target.createLinearGradient(x, 0, x + width, 0);
  stone.addColorStop(0, "#363641");
  stone.addColorStop(0.25, "#77717b");
  stone.addColorStop(0.58, "#938991");
  stone.addColorStop(1, "#45424b");

  target.fillStyle = "rgba(10,9,17,0.42)";
  target.fillRect(x - 15, baseY - 5, width + 30, 10);
  target.fillStyle = "#514c56";
  target.fillRect(x - 11, baseY - 7, width + 22, 7);
  target.fillStyle = "#a0969a";
  target.fillRect(x - 13, baseY - 9, width + 26, 3);

  if (height < 1) {
    return;
  }

  target.fillStyle = stone;
  target.fillRect(x, top, width, height);
  target.strokeStyle = "#292730";
  target.lineWidth = 3;
  target.strokeRect(x + 1.5, top + 1.5, width - 3, height - 2);

  target.fillStyle = "rgba(255,255,255,0.18)";
  target.fillRect(x + 5, top + 3, 4, height - 6);
  target.fillStyle = "rgba(21,20,27,0.34)";
  target.fillRect(x + width - 9, top + 3, 4, height - 6);

  target.strokeStyle = "rgba(31,29,37,0.75)";
  target.lineWidth = 2;
  target.beginPath();
  target.moveTo(x + 3, top + height * 0.53);
  target.lineTo(x + width - 3, top + height * 0.53);
  target.moveTo(x + width / 2, top + 3);
  target.lineTo(x + width / 2, top + height * 0.53);
  target.stroke();

  target.fillStyle = "#514c56";
  target.fillRect(x - 4, top - 6, width + 8, 7);
  target.fillStyle = "#a0969a";
  target.fillRect(x - 6, top - 9, width + 12, 4);
  target.strokeStyle = "rgba(238,222,210,0.45)";
  target.lineWidth = 1;
  target.strokeRect(x - 5.5, top - 8.5, width + 11, 3);
}

function drawStageBarriers(target) {
  for (const barrier of getActiveStageBarriers()) {
    drawStoneBarrier(target, barrier);
  }
}

const trainingPillarsCanvas = document.createElement("canvas");
trainingPillarsCanvas.width = canvas.width;
trainingPillarsCanvas.height = canvas.height;
const trainingPillarsContext = trainingPillarsCanvas.getContext("2d");

if (!trainingPillarsContext) {
  throw new Error("Unable to initialize the training chamber pillars.");
}

drawTrainingPillars(trainingPillarsContext);

function drawElementIcon(target, element, centerX, centerY, size) {
  const color = ELEMENT_INFO[element].color;
  const scale = size / 20;

  target.save();
  target.translate(centerX - size / 2, centerY - size / 2);
  target.scale(scale, scale);
  target.fillStyle = color;
  target.strokeStyle = color;
  target.lineWidth = 2.2;
  target.lineCap = "round";
  target.lineJoin = "round";

  switch (element) {
    case Element.FIRE:
      target.beginPath();
      target.moveTo(10, 1);
      target.bezierCurveTo(12, 6, 19, 8, 17, 14);
      target.bezierCurveTo(16, 20, 4, 21, 3, 14);
      target.bezierCurveTo(2, 10, 7, 7, 8, 4);
      target.bezierCurveTo(8, 8, 12, 9, 10, 1);
      target.fill();
      target.fillStyle = "#fff1bd";
      target.beginPath();
      target.moveTo(11, 11);
      target.bezierCurveTo(15, 15, 12, 18, 9, 18);
      target.bezierCurveTo(6, 17, 8, 14, 11, 11);
      target.fill();
      break;
    case Element.WATER:
      target.beginPath();
      target.moveTo(10, 1);
      target.bezierCurveTo(8, 5, 3, 10, 3, 14);
      target.bezierCurveTo(3, 18, 6, 20, 10, 20);
      target.bezierCurveTo(14, 20, 17, 18, 17, 14);
      target.bezierCurveTo(17, 10, 12, 5, 10, 1);
      target.fill();
      target.strokeStyle = "rgba(255,255,255,0.75)";
      target.lineWidth = 1.5;
      target.beginPath();
      target.arc(8, 14, 3, Math.PI * 1.1, Math.PI * 1.8);
      target.stroke();
      break;
    case Element.ICE:
      target.beginPath();
      for (let arm = 0; arm < 3; arm += 1) {
        const angle = (Math.PI * arm) / 3;
        const dx = Math.cos(angle) * 8;
        const dy = Math.sin(angle) * 8;
        target.moveTo(10 - dx, 10 - dy);
        target.lineTo(10 + dx, 10 + dy);
        for (const direction of [-1, 1]) {
          const endX = 10 + dx * direction;
          const endY = 10 + dy * direction;
          const branchAngle = angle + (direction * Math.PI) / 3;
          target.moveTo(endX, endY);
          target.lineTo(
            endX - Math.cos(branchAngle) * 3,
            endY - Math.sin(branchAngle) * 3,
          );
          target.moveTo(endX, endY);
          target.lineTo(
            endX - Math.cos(branchAngle + (Math.PI * 2) / 3) * 3,
            endY - Math.sin(branchAngle + (Math.PI * 2) / 3) * 3,
          );
        }
      }
      target.stroke();
      break;
    case Element.LIGHTNING:
      target.beginPath();
      target.moveTo(12, 1);
      target.lineTo(4, 11);
      target.lineTo(9, 11);
      target.lineTo(7, 19);
      target.lineTo(16, 8);
      target.lineTo(11, 8);
      target.closePath();
      target.fill();
      break;
    case Element.NATURE:
      target.beginPath();
      target.moveTo(4, 17);
      target.bezierCurveTo(3, 7, 10, 2, 18, 3);
      target.bezierCurveTo(18, 12, 13, 18, 4, 17);
      target.fill();
      target.strokeStyle = "#eaffd7";
      target.lineWidth = 1.5;
      target.beginPath();
      target.moveTo(5, 16);
      target.lineTo(15, 6);
      target.moveTo(9, 12);
      target.lineTo(8, 8);
      target.moveTo(11, 10);
      target.lineTo(15, 11);
      target.stroke();
      break;
  }

  target.restore();
}

function drawAffinityLegend(target) {
  target.fillStyle = "rgba(19,18,27,0.84)";
  target.fillRect(12, 12, 234, 126);
  target.strokeStyle = "rgba(215,190,135,0.7)";
  target.lineWidth = 1;
  target.strokeRect(12.5, 12.5, 233, 125);
  target.fillStyle = "#f0d6a0";
  target.font = "bold 10px sans-serif";
  target.textAlign = "left";
  target.textBaseline = "middle";
  target.fillText("ELEMENTAL WEAKNESSES", 24, 27);
  target.fillStyle = "rgba(255,255,255,0.48)";
  target.font = "9px sans-serif";
  target.fillText("ATTACKER > TARGET", 24, 40);

  const elements = [
    [Element.FIRE, "FIRE > ICE / NATURE"],
    [Element.WATER, "WATER > FIRE"],
    [Element.ICE, "ICE > FIRE"],
    [Element.LIGHTNING, "LIGHTNING > WATER"],
    [Element.NATURE, "NATURE > WATER"],
  ];

  elements.forEach(([element, rule], index) => {
    const rowY = 54 + index * 16;
    drawElementIcon(target, element, 26, rowY, 14);
    target.fillStyle = ELEMENT_INFO[element].color;
    target.font = "bold 10px sans-serif";
    target.fillText(rule, 39, rowY);
  });
}

function drawWizard(target, x, footY, facing, colors, element) {
  target.save();
  target.translate(x, footY);
  target.scale(facing, 1);

  const aura = target.createRadialGradient(0, -72, 4, 0, -72, 76);
  aura.addColorStop(0, colors.aura);
  aura.addColorStop(1, "rgba(255,255,255,0)");
  target.fillStyle = aura;
  target.fillRect(-82, -154, 164, 164);

  target.fillStyle = "rgba(10,9,17,0.42)";
  target.beginPath();
  target.ellipse(0, 1, 33, 8, 0, 0, Math.PI * 2);
  target.fill();

  const staffGlow = target.createRadialGradient(-39, -130, 2, -39, -130, 24);
  staffGlow.addColorStop(0, colors.glow);
  staffGlow.addColorStop(1, "rgba(255,255,255,0)");
  target.fillStyle = staffGlow;
  target.fillRect(-65, -156, 52, 52);

  target.strokeStyle = "#493528";
  target.lineWidth = 6;
  target.lineCap = "round";
  target.beginPath();
  target.moveTo(-39, -132);
  target.lineTo(-34, -8);
  target.stroke();
  target.strokeStyle = colors.trim;
  target.lineWidth = 2;
  target.beginPath();
  target.moveTo(-37, -96);
  target.lineTo(-35, -90);
  target.moveTo(-35, -24);
  target.lineTo(-34, -18);
  target.stroke();

  target.fillStyle = colors.glow;
  target.beginPath();
  target.arc(-39, -132, 7, 0, Math.PI * 2);
  target.fill();
  target.strokeStyle = colors.trim;
  target.lineWidth = 2;
  target.beginPath();
  target.arc(-39, -132, 11, 0, Math.PI * 2);
  target.stroke();

  target.fillStyle = "#221f2a";
  target.beginPath();
  target.ellipse(-11, -7, 12, 6, -0.12, 0, Math.PI * 2);
  target.ellipse(12, -7, 12, 6, 0.12, 0, Math.PI * 2);
  target.fill();
  target.fillStyle = colors.trim;
  target.fillRect(-19, -11, 13, 2);
  target.fillRect(6, -11, 13, 2);

  target.fillStyle = colors.cape;
  target.beginPath();
  target.moveTo(-17, -83);
  target.quadraticCurveTo(-36, -72, -37, -42);
  target.lineTo(-30, -12);
  target.quadraticCurveTo(-13, -17, 0, -11);
  target.quadraticCurveTo(16, -16, 29, -10);
  target.lineTo(35, -40);
  target.quadraticCurveTo(32, -69, 17, -83);
  target.closePath();
  target.fill();

  const robe = target.createLinearGradient(-30, 0, 29, 0);
  robe.addColorStop(0, colors.shadow);
  robe.addColorStop(0.52, colors.robes);
  robe.addColorStop(1, colors.shadow);
  target.fillStyle = robe;
  target.beginPath();
  target.moveTo(-19, -78);
  target.quadraticCurveTo(-29, -67, -24, -45);
  target.lineTo(-31, -8);
  target.quadraticCurveTo(0, -1, 29, -8);
  target.lineTo(22, -46);
  target.quadraticCurveTo(28, -67, 17, -78);
  target.closePath();
  target.fill();

  target.strokeStyle = colors.trim;
  target.lineWidth = 2;
  target.beginPath();
  target.moveTo(-29, -9);
  target.quadraticCurveTo(0, -3, 28, -9);
  target.stroke();
  target.beginPath();
  target.moveTo(0, -69);
  target.lineTo(-3, -11);
  target.stroke();

  target.fillStyle = colors.trim;
  target.beginPath();
  target.arc(0, -69, 5, 0, Math.PI * 2);
  target.fill();
  target.fillStyle = colors.glow;
  target.beginPath();
  target.arc(0, -69, 2, 0, Math.PI * 2);
  target.fill();

  target.fillStyle = colors.robes;
  target.beginPath();
  target.moveTo(13, -70);
  target.quadraticCurveTo(25, -69, 31, -57);
  target.lineTo(39, -51);
  target.lineTo(33, -44);
  target.lineTo(21, -49);
  target.lineTo(15, -56);
  target.closePath();
  target.fill();
  target.fillStyle = colors.skin;
  target.beginPath();
  target.arc(37, -48, 5, 0, Math.PI * 2);
  target.fill();

  target.fillStyle = colors.skin;
  target.beginPath();
  target.ellipse(0, -94, 15, 19, 0, 0, Math.PI * 2);
  target.fill();

  target.fillStyle = colors.beard;
  target.beginPath();
  target.moveTo(-11, -84);
  target.quadraticCurveTo(0, -79, 12, -85);
  target.lineTo(9, -72);
  target.lineTo(2, -65);
  target.lineTo(-7, -72);
  target.closePath();
  target.fill();

  target.fillStyle = "#241f2b";
  target.beginPath();
  target.arc(6, -97, 2, 0, Math.PI * 2);
  target.fill();
  target.fillStyle = colors.glow;
  target.beginPath();
  target.arc(7, -97, 1, 0, Math.PI * 2);
  target.fill();
  target.fillStyle = colors.skin;
  target.beginPath();
  target.moveTo(12, -94);
  target.lineTo(19, -90);
  target.lineTo(12, -87);
  target.closePath();
  target.fill();

  target.fillStyle = colors.hat;
  target.beginPath();
  target.moveTo(-25, -108);
  target.quadraticCurveTo(-15, -115, -3, -114);
  target.lineTo(4, -153);
  target.quadraticCurveTo(10, -134, 29, -115);
  target.quadraticCurveTo(18, -107, -25, -108);
  target.closePath();
  target.fill();
  target.strokeStyle = colors.trim;
  target.lineWidth = 3;
  target.beginPath();
  target.ellipse(1, -110, 29, 6, -0.05, 0, Math.PI * 2);
  target.stroke();
  target.fillStyle = colors.trim;
  target.beginPath();
  target.ellipse(1, -114, 28, 6, -0.05, Math.PI, Math.PI * 2);
  target.fill();
  target.strokeStyle = "rgba(255,255,255,0.28)";
  target.lineWidth = 2;
  target.beginPath();
  target.moveTo(-10, -112);
  target.quadraticCurveTo(0, -127, 5, -143);
  target.stroke();

  target.restore();

  target.fillStyle = "rgba(20,18,27,0.94)";
  target.beginPath();
  target.arc(x, footY - 169, 12, 0, Math.PI * 2);
  target.fill();
  target.strokeStyle = ELEMENT_INFO[element].color;
  target.lineWidth = 2;
  target.stroke();
  drawElementIcon(target, element, x, footY - 169, 15);
}

drawBackWall(arenaContext);
drawFloor(arenaContext);
drawBoundaryWalls(arenaContext);
drawAffinityLegend(arenaContext);

const wizards = [
  {
    id: "player",
    x: 265,
    footY: 536,
    facing: 1,
    health: PLAYER_MAX_HEALTH,
    maxHealth: PLAYER_MAX_HEALTH,
    mana: MAX_MANA,
    maxMana: MAX_MANA,
    hitbox: { offsetX: -28, offsetY: -112, width: 56, height: 112 },
    colors: {
      shadow: "#1d2b54",
      cape: "#27355d",
      robes: "#405ba1",
      hat: "#38528e",
      trim: "#e1bd7b",
      skin: "#e6b68f",
      beard: "#e4d8c8",
      glow: ELEMENT_INFO[Element.FIRE].color,
      aura: ELEMENT_INFO[Element.FIRE].aura,
    },
    element: Element.FIRE,
  },
  {
    id: "rival",
    x: 535,
    footY: 536,
    facing: -1,
    health: MAX_HEALTH,
    maxHealth: MAX_HEALTH,
    mana: MAX_MANA,
    maxMana: MAX_MANA,
    hitbox: { offsetX: -28, offsetY: -112, width: 56, height: 112 },
    colors: {
      shadow: "#38233e",
      cape: "#41243f",
      robes: "#783b61",
      hat: "#69334f",
      trim: "#d99b73",
      skin: "#dcb39f",
      beard: "#d7cde0",
      glow: ELEMENT_INFO[Element.ICE].color,
      aura: ELEMENT_INFO[Element.ICE].aura,
    },
    element: Element.ICE,
  },
];

game.wizards = wizards;

function restartGame() {
  unlockAudio();
  game.state = GameState.LEVEL_1;
  game.deltaTime = 0;
  game.stateTime = 0;
  game.duelDuration = DUEL_DURATION;
  game.duelTimeRemaining = DUEL_DURATION;
  game.score = 0;
  game.completedLevel = null;
  game.selectedSpell = null;
  game.castCount = 0;
  game.lastCast = null;
  game.collisionCount = 0;
  game.lastCollision = null;
  game.clashCount = 0;
  game.lastClash = null;
  game.hitCount = 0;
  game.lastHit = null;
  game.castCooldownRemaining = 0;

  for (const wizard of wizards) {
    wizard.health = wizard.maxHealth;
    wizard.mana = wizard.maxMana;
  }

  activeProjectiles.length = 0;
  collisionEffects.length = 0;
  spellParticles.length = 0;
  floatingPopups.length = 0;
  rivalAI.phase = "telegraph";
  rivalAI.phaseTime = 0;
  rivalAI.sequenceIndex = 0;
  rivalAI.element = rivalSequence[0];
  rivalAI.shieldActive = false;
  rivalAI.castCount = 0;
  rivalAI.lastCast = null;
  trainingBarrier.elapsed = 0;
  trainingBarrier.direction = null;
  trainingBarrier.height = 0;
  for (const barrier of levelTwoBarriers) {
    barrier.elapsed = 0;
    barrier.direction = null;
    barrier.height = 0;
  }

  updateSpellButtons();
  updateCooldownHud();
  updateResultDialog();
}

function canPlayerCast() {
  return (
    game.state !== GameState.WIN &&
    game.state !== GameState.LOSE &&
    game.castCooldownRemaining <= 0 &&
    wizards[0].mana >= MANA_COST
  );
}

function updateSpellButtons() {
  for (const button of document.querySelectorAll(".spell-button")) {
    button.setAttribute(
      "aria-pressed",
      String(button.dataset.element === game.selectedSpell),
    );
    button.disabled = !canPlayerCast();
  }
}

function updateCooldownHud() {
  const track = document.querySelector(".cooldown-track");
  const value = document.querySelector(".cooldown-value");
  const readyAmount = Math.max(
    0,
    1 - game.castCooldownRemaining / game.castCooldownDuration,
  );
  const remaining = game.castCooldownRemaining;

  track.setAttribute("aria-valuenow", String(Math.round(readyAmount * 100)));
  track.setAttribute(
    "aria-valuetext",
    remaining > 0 ? `${remaining.toFixed(1)} seconds remaining` : "Ready",
  );
  track.querySelector(".cooldown-fill").style.transform =
    `scaleX(${readyAmount})`;
  value.textContent = remaining > 0 ? `${remaining.toFixed(1)}s` : "READY";
}

function updateWizardResources(deltaTime) {
  game.castCooldownRemaining = Math.max(
    0,
    game.castCooldownRemaining - deltaTime,
  );
  for (const wizard of wizards) {
    wizard.mana = Math.min(
      wizard.maxMana,
      wizard.mana + MANA_REGEN * deltaTime,
    );
  }
  updateSpellButtons();
  updateCooldownHud();
}

function updateDuelTimer(deltaTime) {
  if (game.state !== GameState.LEVEL_1 && game.state !== GameState.LEVEL_2) {
    return;
  }

  game.duelTimeRemaining = Math.max(0, game.duelTimeRemaining - deltaTime);
  if (game.duelTimeRemaining === 0) {
    game.transitionTo(GameState.LOSE);
  }
}

function updateStageBarriers(deltaTime) {
  for (const barrier of getActiveStageBarriers()) {
    barrier.elapsed = (barrier.elapsed + deltaTime) % barrier.cycleDuration;
    const cycleProgress =
      (barrier.elapsed / barrier.cycleDuration + barrier.phaseOffset) % 1;
    const direction =
      Math.sin(cycleProgress * Math.PI * 2) >= 0 ? "raising" : "lowering";
    if (barrier.direction && barrier.direction !== direction) {
      playSoundEffect("barrier");
    }
    barrier.direction = direction;
    barrier.height =
      barrier.maxHeight *
      (0.5 - 0.5 * Math.cos(cycleProgress * Math.PI * 2));
  }
}

for (const button of document.querySelectorAll(".spell-button")) {
  button.addEventListener("click", () => {
    game.castSpell(button.dataset.element);
  });
}

document.querySelector(".restart-button").addEventListener("click", () => {
  game.restart();
});

const resultDialog = document.querySelector("#result-dialog");
const resultHeading = document.querySelector("#result-heading");
const resultMessage = document.querySelector("#result-message");
const resultScore = document.querySelector("#result-score");
const resultTime = document.querySelector("#result-time");
const continueButton = document.querySelector("#continue-button");
const resultRestartButton = document.querySelector("#result-restart-button");

function updateResultDialog() {
  if (!resultDialog) {
    return;
  }

  if (game.state !== GameState.WIN && game.state !== GameState.LOSE) {
    if (resultDialog.open) {
      resultDialog.close();
    }
    return;
  }

  const isWin = game.state === GameState.WIN;
  const isLevelOneWin = isWin && game.completedLevel === 1;
  resultHeading.textContent = isLevelOneWin
    ? "CHAMBER CLEARED"
    : isWin
      ? "DUEL VICTORY"
      : "DUEL LOST";
  resultMessage.textContent = isLevelOneWin
    ? "Your rival is defeated. The final duel awaits."
    : isWin
      ? "You conquered the final chamber."
      : "The rival prevailed. Regroup and try again.";
  resultScore.textContent = Math.floor(game.score).toLocaleString();
  const remainingSeconds = Math.ceil(game.duelTimeRemaining);
  resultTime.textContent = `${String(Math.floor(remainingSeconds / 60)).padStart(
    2,
    "0",
  )}:${String(remainingSeconds % 60).padStart(2, "0")}`;
  continueButton.hidden = !isLevelOneWin;
  resultRestartButton.textContent = isWin ? "PLAY AGAIN" : "RESTART DUEL";

  if (!resultDialog.open) {
    resultDialog.showModal();
  }
}

resultDialog.addEventListener("cancel", (event) => {
  event.preventDefault();
});

continueButton.addEventListener("click", () => {
  if (game.state === GameState.WIN && game.completedLevel === 1) {
    game.transitionTo(GameState.LEVEL_2);
  }
});

resultRestartButton.addEventListener("click", () => {
  game.restart();
});

document.addEventListener("keydown", (event) => {
  if (event.defaultPrevented || event.repeat) {
    return;
  }

  const activeElement = document.activeElement;
  if (
    activeElement instanceof HTMLElement &&
    (activeElement.isContentEditable ||
      ["INPUT", "SELECT", "TEXTAREA"].includes(activeElement.tagName))
  ) {
    return;
  }

  const key = event.key.toLowerCase();
  if (key === "r") {
    event.preventDefault();
    game.restart();
    return;
  }
  const spell = spellControls.find((control) => control.keys.includes(key));
  if (spell) {
    event.preventDefault();
    game.castSpell(spell.element);
  }
});

updateSpellButtons();
updateCooldownHud();
updateResultDialog();

function spawnProjectile(element, source) {
  const direction = source === "rival" ? -1 : 1;
  const startX = direction === 1 ? 302 : 498;
  const targetX = direction === 1 ? 498 : 302;
  const velocityX = direction * 360;
  const duration = Math.abs(targetX - startX) / Math.abs(velocityX);
  const damage =
    source === "rival" && game.state === GameState.LEVEL_1
      ? BASE_DAMAGE / 2
      : BASE_DAMAGE;

  activeProjectiles.push({
    element,
    source,
    x: startX,
    y: 488,
    velocityX,
    velocityY: -110,
    gravity: 400,
    elapsed: 0,
    duration,
    radius: projectileRadius,
    damage,
    removed: false,
  });
}

function spawnTrailParticle(projectile) {
  const direction = Math.sign(projectile.velocityX);
  spellParticles.push({
    x: projectile.x - direction * 11,
    y: projectile.y + (Math.random() - 0.5) * 8,
    velocityX: -direction * (24 + Math.random() * 32),
    velocityY: (Math.random() - 0.5) * 24,
    gravity: 0,
    size: 1.5 + Math.random() * 2,
    elapsed: 0,
    duration: 0.16 + Math.random() * 0.12,
    color: ELEMENT_INFO[projectile.element].color,
    kind: "trail",
  });
}

function spawnImpactBurst(x, y, element, blocked) {
  const count = blocked ? 12 : 18;
  for (let index = 0; index < count; index += 1) {
    const angle =
      (Math.PI * 2 * index) / count + (Math.random() - 0.5) * 0.35;
    const speed = 55 + Math.random() * 145;
    spellParticles.push({
      x,
      y,
      velocityX: Math.cos(angle) * speed,
      velocityY: Math.sin(angle) * speed - 18,
      gravity: blocked ? 70 : 125,
      size: 2 + Math.random() * 3,
      elapsed: 0,
      duration: 0.3 + Math.random() * 0.3,
      color:
        blocked && index % 3 === 0
          ? "#ffffff"
          : ELEMENT_INFO[element].color,
      kind: "burst",
    });
  }
}

function spawnFloatingPopup(x, y, text, color) {
  floatingPopups.push({
    x,
    y,
    text,
    color,
    elapsed: 0,
    duration: 1.35,
  });
}

function boundingBoxesOverlap(first, second) {
  return (
    first.x <= second.x + second.width &&
    first.x + first.width >= second.x &&
    first.y <= second.y + second.height &&
    first.y + first.height >= second.y
  );
}

function circleIntersectsBoundingBox(circle, box) {
  const circleBounds = {
    x: circle.x - circle.radius,
    y: circle.y - circle.radius,
    width: circle.radius * 2,
    height: circle.radius * 2,
  };
  if (!boundingBoxesOverlap(circleBounds, box)) {
    return false;
  }

  const closestX = Math.max(box.x, Math.min(circle.x, box.x + box.width));
  const closestY = Math.max(box.y, Math.min(circle.y, box.y + box.height));
  const distanceX = circle.x - closestX;
  const distanceY = circle.y - closestY;
  return distanceX * distanceX + distanceY * distanceY <= circle.radius ** 2;
}

function projectileOutsideArena(projectile) {
  const floorTop = 378;
  const floorBottom = 600;
  if (
    projectile.y - projectile.radius < floorTop ||
    projectile.y + projectile.radius > floorBottom
  ) {
    return true;
  }

  const depth = (projectile.y - floorTop) / (floorBottom - floorTop);
  const leftEdge = 120 * (1 - depth);
  const rightEdge = 680 * (1 - depth) + 800 * depth;
  return (
    projectile.x - projectile.radius < leftEdge ||
    projectile.x + projectile.radius > rightEdge
  );
}

function getActiveStageBarriers() {
  if (game.state === GameState.LEVEL_1) {
    return [trainingBarrier];
  }
  if (game.state === GameState.LEVEL_2) {
    return levelTwoBarriers;
  }
  return [];
}

function getStageBarrierBounds(barrier) {
  return {
    id: barrier.id,
    x: barrier.x - 6,
    y: barrier.baseY - barrier.height - 9,
    width: barrier.width + 12,
    height: barrier.height + 9,
  };
}

function segmentIntersectsBoundingBox(start, end, box) {
  const axes = [
    {
      origin: start.x,
      delta: end.x - start.x,
      min: box.x,
      max: box.x + box.width,
    },
    {
      origin: start.y,
      delta: end.y - start.y,
      min: box.y,
      max: box.y + box.height,
    },
  ];
  let entering = 0;
  let exiting = 1;

  for (const axis of axes) {
    if (Math.abs(axis.delta) < Number.EPSILON) {
      if (axis.origin < axis.min || axis.origin > axis.max) {
        return false;
      }
      continue;
    }

    let first = (axis.min - axis.origin) / axis.delta;
    let second = (axis.max - axis.origin) / axis.delta;
    if (first > second) {
      [first, second] = [second, first];
    }
    entering = Math.max(entering, first);
    exiting = Math.min(exiting, second);
    if (entering > exiting) {
      return false;
    }
  }

  return true;
}

function hasLineOfSight(source, target) {
  const start = { x: source.x, y: source.footY - 74 };
  const end = { x: target.x, y: target.footY - 74 };
  const colliders =
    game.state === GameState.LEVEL_1 ? levelOneStageColliders : stageColliders;

  if (colliders.some((box) => segmentIntersectsBoundingBox(start, end, box))) {
    return false;
  }

  return !getActiveStageBarriers().some(
    (barrier) =>
      barrier.height > 0 &&
      segmentIntersectsBoundingBox(start, end, getStageBarrierBounds(barrier)),
  );
}

function detectProjectileCollision(projectile) {
  const colliders =
    game.state === GameState.LEVEL_1 ? levelOneStageColliders : stageColliders;
  const wall = colliders.find((collider) =>
    circleIntersectsBoundingBox(projectile, collider),
  );
  if (wall) {
    return { type: "stage", target: wall.id };
  }

  const barrier = getActiveStageBarriers().find(
    (stageBarrier) =>
      stageBarrier.height > 0 &&
      circleIntersectsBoundingBox(
        projectile,
        getStageBarrierBounds(stageBarrier),
      ),
  );
  if (barrier) {
    return { type: "stage", target: barrier.id };
  }

  if (projectileOutsideArena(projectile)) {
    return { type: "stage", target: "arena-edge" };
  }

  const target = wizards.find((wizard) => wizard.id !== projectile.source);
  if (!target) {
    return null;
  }

  const box = {
    x: target.x + target.hitbox.offsetX,
    y: target.footY + target.hitbox.offsetY,
    width: target.hitbox.width,
    height: target.hitbox.height,
  };
  if (circleIntersectsBoundingBox(projectile, box)) {
    return { type: "wizard", target: target.id };
  }

  return null;
}

function circlesOverlap(first, second) {
  const distanceX = first.x - second.x;
  const distanceY = first.y - second.y;
  const combinedRadius = first.radius + second.radius;
  return distanceX * distanceX + distanceY * distanceY <= combinedRadius ** 2;
}

function findProjectileClash(projectile) {
  return activeProjectiles.find(
    (other) =>
      other !== projectile &&
      !other.removed &&
      other.source !== projectile.source &&
      circlesOverlap(projectile, other),
  );
}

function resolveProjectileClash(first, second) {
  const firstBeatsSecond = game.hasElementalAdvantage(
    first.element,
    second.element,
  );
  const secondBeatsFirst = game.hasElementalAdvantage(
    second.element,
    first.element,
  );
  const sameElement = first.element === second.element;
  const x = (first.x + second.x) / 2;
  const y = (first.y + second.y) / 2;

  game.clashCount += 1;
  if (sameElement || firstBeatsSecond === secondBeatsFirst) {
    first.removed = true;
    second.removed = true;
    const reason = sameElement
      ? "same-element"
      : firstBeatsSecond
        ? "mutual-counter"
        : "neutral";
    game.lastClash = {
      result: "cancelled",
      reason,
      elements: [first.element, second.element],
      x,
      y,
    };
    collisionEffects.push({
      x,
      y,
      element: first.element,
      blocked: true,
      elapsed: 0,
      duration: 0.3,
    });
    playSoundEffect("clash", first.element);
    spawnImpactBurst(x, y, first.element, true);
    spawnFloatingPopup(x, y - 10, "BLOCKED", "#ffffff");
    return;
  }

  const winner = firstBeatsSecond ? first : second;
  const deflected = firstBeatsSecond ? second : first;
  deflected.removed = true;
  winner.damage += COUNTER_BONUS;
  winner.countered = true;
  game.lastClash = {
    result: "counter",
    winner: winner.element,
    deflected: deflected.element,
    x,
    y,
  };
  collisionEffects.push({
    x,
    y,
    element: winner.element,
    blocked: true,
    elapsed: 0,
    duration: 0.3,
  });
  playSoundEffect("clash", winner.element);
  spawnImpactBurst(x, y, winner.element, false);
  spawnFloatingPopup(
    x,
    y - 10,
    "SUPER EFFECTIVE!",
    ELEMENT_INFO[winner.element].color,
  );
}

function resolveWizardHit(projectile, target) {
  if (game.state === GameState.WIN || game.state === GameState.LOSE) {
    return {
      damage: 0,
      blocked: true,
      countered: false,
      defenderElement: target.element,
      result: "game-over",
    };
  }

  const shieldActive = target.id === "rival" && rivalAI.shieldActive;
  const defenderElement = shieldActive ? rivalAI.element : target.element;
  const attackCounters = game.hasElementalAdvantage(
    projectile.element,
    defenderElement,
  );
  const defenseCounters = game.hasElementalAdvantage(
    defenderElement,
    projectile.element,
  );
  let blocked = false;
  let countered = false;
  let damage = projectile.damage;

  if (shieldActive && projectile.element === defenderElement) {
    blocked = true;
  } else if (attackCounters && !defenseCounters) {
    damage +=
      projectile.source === "rival" && game.state === GameState.LEVEL_1
        ? COUNTER_BONUS / 2
        : COUNTER_BONUS;
    countered = true;
  } else if (defenseCounters && !attackCounters) {
    blocked = true;
  }

  if (blocked) {
    damage = 0;
  } else {
    target.health = Math.max(0, target.health - damage);
    if (projectile.source === "player" && target.id === "rival") {
      game.score += damage;
    }
  }

  const result = {
    damage,
    blocked,
    countered,
    defenderElement,
    result: blocked ? "deflected" : countered ? "counter" : "hit",
  };
  game.hitCount += 1;
  game.lastHit = {
    element: projectile.element,
    source: projectile.source,
    target: target.id,
    ...result,
    health: target.health,
  };
  spawnFloatingPopup(
    target.x,
    target.footY - 112,
    blocked
      ? "BLOCKED"
      : countered
        ? `SUPER EFFECTIVE! -${damage}`
        : `-${damage} HP`,
    blocked
      ? "#ffffff"
      : countered
        ? "#ffe45b"
        : ELEMENT_INFO[projectile.element].color,
  );

  if (target.health === 0) {
    if (target.id === "player") {
      game.transitionTo(GameState.LOSE);
    } else if (game.state === GameState.LEVEL_1) {
      for (const wizard of wizards) {
        wizard.health = wizard.maxHealth;
        wizard.mana = wizard.maxMana;
      }
      for (const activeProjectile of activeProjectiles) {
        activeProjectile.removed = true;
      }
      game.castCooldownRemaining = 0;
      game.transitionTo(GameState.WIN);
    } else {
      game.transitionTo(GameState.WIN);
    }
  }

  return result;
}

function recordProjectileCollision(projectile, collision) {
  const wizard =
    collision.type === "wizard"
      ? wizards.find((entry) => entry.id === collision.target)
      : null;
  const outcome = wizard
    ? resolveWizardHit(projectile, wizard)
    : { damage: 0, blocked: false, countered: false, result: "stage-impact" };
  const result = {
    element: projectile.element,
    source: projectile.source,
    target: collision.target,
    type: collision.type,
    ...outcome,
    x: projectile.x,
    y: projectile.y,
    at: performance.now(),
  };

  game.collisionCount += 1;
  game.lastCollision = result;
  collisionEffects.push({
    x: projectile.x,
    y: projectile.y,
    element: projectile.element,
    blocked: outcome.blocked,
    elapsed: 0,
    duration: 0.3,
  });
  spawnImpactBurst(
    projectile.x,
    projectile.y,
    projectile.element,
    outcome.blocked || collision.type === "stage",
  );
  if (!wizard && collision.target !== "arena-edge") {
    spawnFloatingPopup(
      projectile.x,
      projectile.y - 10,
      "BLOCKED",
      "#ffffff",
    );
  }
}

function updateProjectiles(deltaTime) {
  for (let index = activeProjectiles.length - 1; index >= 0; index -= 1) {
    const projectile = activeProjectiles[index];
    if (projectile.removed) {
      continue;
    }

    spawnTrailParticle(projectile);
    const step = Math.min(deltaTime, projectile.duration - projectile.elapsed);
    const steps = Math.max(1, Math.ceil(step / (1 / 60)));
    const substep = step / steps;
    let collided = false;

    for (let stepIndex = 0; stepIndex < steps; stepIndex += 1) {
      projectile.x += projectile.velocityX * substep;
      projectile.y +=
        projectile.velocityY * substep +
        0.5 * projectile.gravity * substep * substep;
      projectile.velocityY += projectile.gravity * substep;
      projectile.elapsed += substep;

      const opponent = findProjectileClash(projectile);
      if (opponent) {
        resolveProjectileClash(projectile, opponent);
        if (projectile.removed) {
          collided = true;
          break;
        }
      }

      const collision = detectProjectileCollision(projectile);
      if (collision) {
        recordProjectileCollision(projectile, collision);
        projectile.removed = true;
        collided = true;
        break;
      }
    }

    if (!collided && projectile.elapsed >= projectile.duration) {
      projectile.removed = true;
    }
  }

  for (let index = activeProjectiles.length - 1; index >= 0; index -= 1) {
    if (activeProjectiles[index].removed) {
      activeProjectiles.splice(index, 1);
    }
  }
}

function updateCollisionEffects(deltaTime) {
  for (let index = collisionEffects.length - 1; index >= 0; index -= 1) {
    collisionEffects[index].elapsed += deltaTime;
    if (collisionEffects[index].elapsed >= collisionEffects[index].duration) {
      collisionEffects.splice(index, 1);
    }
  }
}

function updateSpellVfx(deltaTime) {
  for (let index = spellParticles.length - 1; index >= 0; index -= 1) {
    const particle = spellParticles[index];
    particle.elapsed += deltaTime;
    if (particle.elapsed >= particle.duration) {
      spellParticles.splice(index, 1);
      continue;
    }

    particle.x += particle.velocityX * deltaTime;
    particle.y += particle.velocityY * deltaTime;
    particle.velocityY += particle.gravity * deltaTime;
  }

  for (let index = floatingPopups.length - 1; index >= 0; index -= 1) {
    floatingPopups[index].elapsed += deltaTime;
    if (floatingPopups[index].elapsed >= floatingPopups[index].duration) {
      floatingPopups.splice(index, 1);
    }
  }
}

function setRivalPhase(phase) {
  rivalAI.phase = phase;
  rivalAI.phaseTime = 0;
  rivalAI.shieldActive = phase === "shield";
}

function advanceRivalPhase() {
  if (rivalAI.phase === "telegraph") {
    setRivalPhase("casting");
    wizards[1].mana = Math.max(0, wizards[1].mana - MANA_COST);
    spawnProjectile(rivalAI.element, "rival");
    playSoundEffect("cast", rivalAI.element, "rival");
    rivalAI.castCount += 1;
    rivalAI.lastCast = {
      element: rivalAI.element,
      castAt: performance.now(),
    };
    return;
  }

  if (rivalAI.phase === "casting") {
    setRivalPhase("shield");
    return;
  }

  rivalAI.sequenceIndex = (rivalAI.sequenceIndex + 1) % rivalSequence.length;
  rivalAI.element = rivalSequence[rivalAI.sequenceIndex];
  setRivalPhase("telegraph");
}

function updateRivalAI(deltaTime) {
  if (game.state === GameState.WIN || game.state === GameState.LOSE) {
    return;
  }

  rivalAI.phaseTime += deltaTime;
  while (rivalAI.phaseTime >= getRivalPhaseDuration(rivalAI.phase)) {
    const overflow = rivalAI.phaseTime - getRivalPhaseDuration(rivalAI.phase);
    advanceRivalPhase();
    rivalAI.phaseTime = overflow;
  }
}

function drawProjectile(target, projectile, timestamp) {
  const progress = projectile.elapsed / projectile.duration;
  const color = ELEMENT_INFO[projectile.element].color;
  const angle = Math.atan2(projectile.velocityY, projectile.velocityX);
  const localTime = timestamp / 70;

  target.save();
  target.translate(projectile.x, projectile.y);
  target.rotate(angle);
  target.globalAlpha = 1 - progress * 0.4;
  target.shadowColor = color;
  target.shadowBlur = 18;

  const trail = target.createLinearGradient(-34, 0, 0, 0);
  trail.addColorStop(0, "rgba(255,255,255,0)");
  trail.addColorStop(1, color);
  target.strokeStyle = trail;
  target.lineCap = "round";
  target.globalCompositeOperation = "lighter";
  target.shadowBlur = 26;
  target.lineWidth = 9;
  target.beginPath();
  target.moveTo(-32, 0);
  target.lineTo(-8, 0);
  target.stroke();

  target.shadowBlur = 8;
  target.lineWidth = 3;
  target.stroke();
  target.globalCompositeOperation = "source-over";
  target.shadowBlur = 18;

  switch (projectile.element) {
    case Element.FIRE: {
      const flicker = Math.sin(localTime + projectile.elapsed * 18) * 2;
      target.fillStyle = "#ff7547";
      target.beginPath();
      target.moveTo(-17, 0);
      target.quadraticCurveTo(-9, -12 - flicker, -2, -8);
      target.quadraticCurveTo(6, -12, 12, 0);
      target.quadraticCurveTo(5, 12, -3, 8);
      target.quadraticCurveTo(-11, 12 + flicker, -17, 0);
      target.fill();

      const fireCore = target.createRadialGradient(3, -2, 1, 3, 0, 9);
      fireCore.addColorStop(0, "#fff5c7");
      fireCore.addColorStop(0.45, "#ffbd55");
      fireCore.addColorStop(1, "#ff633c");
      target.fillStyle = fireCore;
      target.beginPath();
      target.arc(3, 0, 8, 0, Math.PI * 2);
      target.fill();
      break;
    }
    case Element.ICE: {
      const ice = target.createLinearGradient(-13, -10, 13, 10);
      ice.addColorStop(0, "#f3ffff");
      ice.addColorStop(0.42, "#89f0ff");
      ice.addColorStop(1, "#3f9fda");
      target.fillStyle = ice;
      target.strokeStyle = "#e3ffff";
      target.lineWidth = 1.5;
      target.beginPath();
      target.moveTo(-15, 0);
      target.lineTo(-5, -6);
      target.lineTo(1, -13);
      target.lineTo(5, -5);
      target.lineTo(16, 0);
      target.lineTo(5, 4);
      target.lineTo(0, 12);
      target.lineTo(-5, 4);
      target.closePath();
      target.fill();
      target.stroke();
      target.strokeStyle = "rgba(255,255,255,0.82)";
      target.beginPath();
      target.moveTo(-8, 0);
      target.lineTo(1, -9);
      target.lineTo(3, -1);
      target.stroke();
      break;
    }
    case Element.LIGHTNING:
      target.strokeStyle = "#fff8ad";
      target.lineWidth = 7;
      target.beginPath();
      target.moveTo(-17, 1);
      target.lineTo(-8, -4);
      target.lineTo(-4, 3);
      target.lineTo(3, -5);
      target.lineTo(8, 1);
      target.lineTo(17, -4);
      target.stroke();
      target.strokeStyle = color;
      target.lineWidth = 3;
      target.stroke();
      break;
    case Element.WATER: {
      const water = target.createLinearGradient(-12, -8, 13, 8);
      water.addColorStop(0, "#e5ffff");
      water.addColorStop(0.4, "#69d5ff");
      water.addColorStop(1, "#3388e8");
      target.fillStyle = water;
      target.beginPath();
      target.moveTo(-11, -7);
      target.quadraticCurveTo(0, -11, 14, 0);
      target.quadraticCurveTo(0, 11, -11, 7);
      target.quadraticCurveTo(-4, 0, -11, -7);
      target.fill();
      break;
    }
    case Element.NATURE:
      target.fillStyle = "#68d66b";
      target.beginPath();
      target.moveTo(-14, 0);
      target.quadraticCurveTo(-3, -12, 15, -3);
      target.quadraticCurveTo(8, 12, -14, 0);
      target.fill();
      target.strokeStyle = "#eaffd7";
      target.lineWidth = 1.5;
      target.beginPath();
      target.moveTo(-10, 1);
      target.lineTo(10, -2);
      target.stroke();
      break;
  }

  target.restore();
}

function drawProjectiles(target, timestamp) {
  for (const projectile of activeProjectiles) {
    drawProjectile(target, projectile, timestamp);
  }
}

function drawSpellParticles(target) {
  for (const particle of spellParticles) {
    const progress = particle.elapsed / particle.duration;
    const radius = particle.size * (1 - progress * 0.7);

    target.save();
    target.globalCompositeOperation = "lighter";
    target.globalAlpha = 1 - progress;
    target.shadowColor = particle.color;
    target.shadowBlur = particle.kind === "trail" ? 9 : 13;
    target.fillStyle = particle.color;
    target.beginPath();
    target.arc(particle.x, particle.y, radius, 0, Math.PI * 2);
    target.fill();
    target.restore();
  }
}

function drawFloatingPopups(target) {
  for (const popup of floatingPopups) {
    const progress = popup.elapsed / popup.duration;
    const fadeStart = 0.68;
    const alpha =
      progress <= fadeStart ? 1 : (1 - progress) / (1 - fadeStart);
    const y = popup.y - progress * 32;

    target.save();
    target.globalAlpha = alpha;
    target.font = "bold 14px sans-serif";
    target.textAlign = "center";
    target.textBaseline = "middle";
    target.lineWidth = 3;
    target.strokeStyle = "rgba(19,18,27,0.9)";
    target.shadowColor = popup.color;
    target.shadowBlur = 10;
    target.strokeText(popup.text, popup.x, y);
    target.fillStyle = popup.color;
    target.fillText(popup.text, popup.x, y);
    target.restore();
  }
}

function drawCollisionEffects(target) {
  for (const effect of collisionEffects) {
    const progress = effect.elapsed / effect.duration;
    const radius = 5 + progress * 18;

    target.save();
    target.globalAlpha = 1 - progress;
    target.strokeStyle = effect.blocked
      ? "#ffffff"
      : ELEMENT_INFO[effect.element].color;
    target.lineWidth = effect.blocked ? 3 : 2;
    target.beginPath();
    target.arc(effect.x, effect.y, radius, 0, Math.PI * 2);
    target.stroke();

    target.lineWidth = 2;
    for (let ray = 0; ray < 4; ray += 1) {
      const angle = (Math.PI * ray) / 2 + Math.PI / 4;
      target.beginPath();
      target.moveTo(
        effect.x + Math.cos(angle) * radius,
        effect.y + Math.sin(angle) * radius,
      );
      target.lineTo(
        effect.x + Math.cos(angle) * (radius + 5),
        effect.y + Math.sin(angle) * (radius + 5),
      );
      target.stroke();
    }

    if (effect.blocked) {
      drawElementIcon(target, effect.element, effect.x, effect.y, 13);
    }
    target.restore();
  }
}

function drawHealthBars(target) {
  const bars = [
    {
      wizard: wizards[0],
      x: 16,
      label: "PLAYER",
      healthColor: "#70e5a0",
      manaColor: "#75d9ff",
    },
    {
      wizard: wizards[1],
      x: 568,
      label: "RIVAL",
      healthColor: "#ff7486",
      manaColor: "#c5a0ff",
    },
  ];

  for (const { wizard, x, label, healthColor, manaColor } of bars) {
    const width = 216;
    const healthRatio = wizard.health / wizard.maxHealth;
    const manaRatio = wizard.mana / wizard.maxMana;
    target.fillStyle = "rgba(19,18,27,0.88)";
    target.fillRect(x, 540, width, 54);
    target.strokeStyle = "rgba(215,190,135,0.65)";
    target.lineWidth = 1;
    target.strokeRect(x + 0.5, 540.5, width - 1, 53);
    target.fillStyle = "#f0d6a0";
    target.font = "bold 10px sans-serif";
    target.textAlign = "left";
    target.textBaseline = "middle";
    target.fillText(label, x + 8, 548);
    target.textAlign = "right";
    target.fillText(
      `${wizard.health} / ${wizard.maxHealth}`,
      x + width - 8,
      548,
    );
    target.fillStyle = "rgba(255,255,255,0.14)";
    target.fillRect(x + 8, 555, width - 16, 8);
    target.fillStyle = healthColor;
    target.fillRect(x + 8, 555, (width - 16) * healthRatio, 8);
    target.fillStyle = "#c8d3e2";
    target.textAlign = "left";
    target.fillText("MANA", x + 8, 572);
    target.textAlign = "right";
    target.fillText(
      `${Math.floor(wizard.mana)} / ${wizard.maxMana}`,
      x + width - 8,
      572,
    );
    target.fillStyle = "rgba(255,255,255,0.14)";
    target.fillRect(x + 8, 579, width - 16, 8);
    target.fillStyle = manaColor;
    target.fillRect(x + 8, 579, (width - 16) * manaRatio, 8);
  }
}

function drawLevelLabel(target) {
  if (game.state !== GameState.LEVEL_1 && game.state !== GameState.LEVEL_2) {
    return;
  }

  target.fillStyle = "rgba(19,18,27,0.88)";
  target.fillRect(292, 540, 216, 54);
  target.strokeStyle = "rgba(215,190,135,0.65)";
  target.lineWidth = 1;
  target.strokeRect(292.5, 540.5, 215, 53);
  target.textAlign = "center";
  target.textBaseline = "middle";
  target.fillStyle = "#f0d6a0";
  target.font = "bold 10px sans-serif";
  target.fillText(
    game.state === GameState.LEVEL_1
      ? "LEVEL 1 - TRAINING"
      : "LEVEL 2 - FINAL DUEL",
    400,
    557,
  );
  target.fillStyle = "#9cabbc";
  target.font = "9px sans-serif";
  if (game.state === GameState.LEVEL_1) {
    const rising = trainingBarrier.elapsed < trainingBarrier.cycleDuration / 2;
    const barrierState =
      trainingBarrier.height < 1 ? "DOWN" : rising ? "RISING" : "LOWERING";
    target.fillText(`LOW-HAZARD / BARRIER ${barrierState}`, 400, 576);
  } else {
    const raisedBarriers = levelTwoBarriers.filter(
      (barrier) => barrier.height >= barrier.maxHeight * 0.15,
    ).length;
    target.fillText(
      raisedBarriers === 0
        ? "SHIFTING COVER / OPEN LANE"
        : `SHIFTING COVER ${raisedBarriers}/2 ACTIVE`,
      400,
      576,
    );
  }
}

function drawDuelTimer(target) {
  if (game.state === GameState.START) {
    return;
  }

  const remainingSeconds = Math.ceil(game.duelTimeRemaining);
  const minutes = Math.floor(remainingSeconds / 60);
  const seconds = remainingSeconds % 60;
  const timeText = `${String(minutes).padStart(2, "0")}:${String(
    seconds,
  ).padStart(2, "0")}`;
  const color = remainingSeconds <= 10 ? "#ff7486" : "#f0d6a0";
  const scoreText = String(Math.floor(game.score)).padStart(5, "0");

  target.save();
  target.fillStyle = "rgba(19,18,27,0.92)";
  target.fillRect(323, 99, 154, 52);
  target.strokeStyle = color;
  target.lineWidth = 1;
  target.strokeRect(323.5, 99.5, 153, 51);
  target.strokeStyle = "rgba(215,190,135,0.3)";
  target.beginPath();
  target.moveTo(331, 124);
  target.lineTo(469, 124);
  target.stroke();
  target.fillStyle = color;
  target.font = "bold 12px sans-serif";
  target.textAlign = "center";
  target.textBaseline = "middle";
  target.fillText(`DUEL ${timeText}`, 400, 112);
  target.fillStyle = "#d9c9a7";
  target.font = "bold 9px sans-serif";
  target.fillText(`SCORE ${scoreText}`, 400, 137);
  target.restore();
}

function drawRivalShield(target, timestamp) {
  if (rivalAI.phase !== "telegraph" && !rivalAI.shieldActive) {
    return;
  }

  const info = ELEMENT_INFO[rivalAI.element];
  const isTelegraph = rivalAI.phase === "telegraph";
  const pulse = (Math.sin(timestamp / 110) + 1) / 2;

  target.save();
  target.globalAlpha = isTelegraph ? 0.32 + pulse * 0.2 : 0.72;
  target.fillStyle = info.aura;
  target.beginPath();
  target.ellipse(535, 463, 49, 77, 0, 0, Math.PI * 2);
  target.fill();

  target.strokeStyle = info.color;
  target.lineWidth = isTelegraph ? 2 : 4;
  target.setLineDash(isTelegraph ? [6, 5] : []);
  target.shadowColor = info.color;
  target.shadowBlur = isTelegraph ? 9 + pulse * 8 : 16;
  target.beginPath();
  target.ellipse(535, 463, 49 + pulse * 2, 77 + pulse * 2, 0, 0, Math.PI * 2);
  target.stroke();
  target.restore();
}

function drawRivalStatus(target) {
  const info = ELEMENT_INFO[rivalAI.element];
  const duration = getRivalPhaseDuration(rivalAI.phase);
  const progress = Math.min(rivalAI.phaseTime / duration, 1);
  const heading =
    rivalAI.phase === "telegraph"
      ? "RIVAL TELEGRAPH"
      : rivalAI.phase === "casting"
        ? "RIVAL CASTING"
        : "RIVAL SHIELDED";
  const status =
    rivalAI.phase === "telegraph"
      ? `${rivalAI.element} SPELL IN ${Math.max(
          0,
          duration - rivalAI.phaseTime,
        ).toFixed(1)}s`
      : rivalAI.phase === "casting"
        ? `${rivalAI.element} SPELL RELEASED`
        : `${rivalAI.element} SHIELD ACTIVE`;

  target.fillStyle = "rgba(19,18,27,0.9)";
  target.fillRect(266, 12, 274, 76);
  target.strokeStyle = info.color;
  target.lineWidth = 1;
  target.strokeRect(266.5, 12.5, 273, 75);

  target.fillStyle = "#f0d6a0";
  target.font = "bold 10px sans-serif";
  target.textAlign = "left";
  target.textBaseline = "middle";
  target.fillText(heading, 280, 27);
  drawElementIcon(target, rivalAI.element, 294, 54, 20);
  target.fillStyle = info.color;
  target.font = "bold 11px sans-serif";
  target.fillText(status, 311, 54);

  target.fillStyle = "rgba(255,255,255,0.15)";
  target.fillRect(280, 72, 246, 5);
  target.fillStyle = info.color;
  target.fillRect(280, 72, 246 * progress, 5);
}

let previousFrameTime = null;

function frame(timestamp) {
  const deltaTime =
    previousFrameTime === null ? 0 : (timestamp - previousFrameTime) / 1000;
  previousFrameTime = timestamp;

  game.deltaTime = deltaTime;
  game.stateTime += deltaTime;
  updateWizardResources(deltaTime);
  updateStageBarriers(deltaTime);
  updateCollisionEffects(deltaTime);
  updateProjectiles(deltaTime);
  updateSpellVfx(deltaTime);
  updateDuelTimer(deltaTime);
  updateRivalAI(deltaTime);

  context.drawImage(arena, 0, 0);
  if (game.state === GameState.LEVEL_1) {
    context.drawImage(trainingPillarsCanvas, 0, 0);
  }
  if (game.state === GameState.LEVEL_1 || game.state === GameState.LEVEL_2) {
    drawStageBarriers(context);
  }
  drawRivalShield(context, timestamp);
  for (const wizard of wizards) {
    drawWizard(
      context,
      wizard.x,
      wizard.footY,
      wizard.facing,
      wizard.colors,
      wizard.element,
    );
  }
  drawProjectiles(context, timestamp);
  drawSpellParticles(context);
  drawCollisionEffects(context);
  drawFloatingPopups(context);
  drawHealthBars(context);
  drawLevelLabel(context);
  drawRivalStatus(context);
  drawDuelTimer(context);
  window.requestAnimationFrame(frame);
}

window.requestAnimationFrame(frame);
