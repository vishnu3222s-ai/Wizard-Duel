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

let previousFrameTime = null;

function frame(timestamp) {
  const deltaTime =
    previousFrameTime === null ? 0 : (timestamp - previousFrameTime) / 1000;
  previousFrameTime = timestamp;

  game.deltaTime = deltaTime;
  game.stateTime += deltaTime;

  context.clearRect(0, 0, canvas.width, canvas.height);
  window.requestAnimationFrame(frame);
}

window.requestAnimationFrame(frame);
