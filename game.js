const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const ui = {
    overlay: document.getElementById("overlay"),
    start: document.getElementById("startBtn"),
    restart: document.getElementById("restartBtn"),
    level: document.getElementById("levelText"),
    score: document.getElementById("scoreText"),
    time: document.getElementById("timeText"),
    health: document.getElementById("healthText"),
    weakness: document.getElementById("weaknessText"),
    hint: document.getElementById("hintText")
};

const W = canvas.width;
const H = canvas.height;

const elements = {
    fire: {
        label: "🔥 FIRE",
        color: "#ff754f",
        beats: "earth"
    },
    water: {
        label: "💧 WATER",
        color: "#54b9ff",
        beats: "fire"
    },
    earth: {
        label: "🌿 EARTH",
        color: "#78d68a",
        beats: "air"
    },
    air: {
        label: "🌪️ AIR",
        color: "#c0a7ff",
        beats: "water"
    }
};

const names = Object.keys(elements);
const keys = {};

let state;
let lastTime = 0;
let animationId = 0;

function resetGame() {
    state = {
        running: false,
        level: 1,
        score: 0,
        time: 60,
        health: 100,

        player: {
            x: 170,
            y: 275,
            r: 19,
            speed: 245
        },

        enemy: {
            x: 760,
            y: 275,
            r: 25,
            hp: 100,
            maxHp: 100,
            element: "earth",
            attack: 2.5
        },

        projectiles: [],
        particles: [],
        cooldown: 0,
        shiftTimer: 0,
        obstacles: [],
        message: "Choose the correct spell!",
        messageTimer: 3,
        ended: false
    };

    setupLevel();
    updateHud();
    draw();
}

function setupLevel() {
    const s = state;

    s.enemy.hp = s.level === 1 ? 100 : 150;
    s.enemy.maxHp = s.enemy.hp;

    s.enemy.element =
        s.level === 1 ? "earth" : "water";

    s.enemy.attack =
        s.level === 1 ? 2.7 : 1.9;

    s.time = s.level === 1 ? 60 : 50;

    s.obstacles = s.level === 1 ? [] : [
        { x: 420, y: 120, w: 30, h: 105 },
        { x: 510, y: 315, w: 30, h: 105 }
    ];

    s.shiftTimer = 0;
}

function updateHud() {
    ui.level.textContent = `${state.level} / 2`;
    ui.score.textContent =
        String(state.score).padStart(4, "0");

    ui.time.textContent =
        Math.max(0, Math.ceil(state.time));

    ui.health.textContent =
        Math.max(0, Math.ceil(state.health));

    ui.weakness.textContent =
        elements[state.enemy.element].label;
}

function startGame() {
    if (state.ended) resetGame();

    state.running = true;
    ui.overlay.classList.add("hidden");

    lastTime = performance.now();

    cancelAnimationFrame(animationId);

    animationId = requestAnimationFrame(loop);
}

function finishGame(won) {
    state.running = false;
    state.ended = true;

    const title = won
        ? (state.level === 1
            ? "Level 1 Complete!"
            : "Grand Wizard!")
        : "Duel Over";

    const body = won
        ? (state.level === 1
            ? "Prepare for the shifting arena!"
            : "You mastered every element!")
        : "Try again and master the elemental spells.";

    ui.overlay.innerHTML = `
        <div class="dialog">
            <p class="eyebrow">
                ${won ? "VICTORY" : "TRY AGAIN"}
            </p>

            <h2>${title}</h2>

            <p>${body}</p>

            <p><b>Final Score: ${state.score}</b></p>

            <button id="continueBtn" class="primary-btn">
                ${won && state.level === 1
                    ? "Start Level 2"
                    : "Play Again"}
            </button>
        </div>
    `;

    ui.overlay.classList.remove("hidden");

    document.getElementById("continueBtn")
        .addEventListener("click", () => {

            if (won && state.level === 1) {
                state.level = 2;
                state.health = Math.min(100, state.health + 20);

                state.player.x = 170;
                state.player.y = 275;

                state.enemy.x = 760;
                state.enemy.y = 275;

                state.projectiles = [];
                state.ended = false;

                setupLevel();
                updateHud();
                startGame();

            } else {
                resetGame();
                startGame();
            }
        });
}

function castSpell(type) {
    if (!state.running || state.cooldown > 0) return;

    state.cooldown = 0.32;

    const p = state.player;
    const e = state.enemy;

    const dx = e.x - p.x;
    const dy = e.y - p.y;

    const len = Math.hypot(dx, dy) || 1;

    state.projectiles.push({
        x: p.x,
        y: p.y,
        vx: dx / len * 520,
        vy: dy / len * 520,
        r: 9,
        type: type,
        from: "player",
        life: 2.1
    });

    state.message = `You cast ${type.toUpperCase()}!`;
    state.messageTimer = 1.2;
}

function enemyAttack() {
    const p = state.player;
    const e = state.enemy;

    const dx = p.x - e.x;
    const dy = p.y - e.y;

    const len = Math.hypot(dx, dy) || 1;

    state.projectiles.push({
        x: e.x,
        y: e.y,
        vx: dx / len * 230,
        vy: dy / len * 230,
        r: 10,
        type: e.element,
        from: "enemy",
        life: 4
    });
}

function movePlayer(dt) {
    const p = state.player;

    let dx = 0;
    let dy = 0;

    if (keys.ArrowLeft || keys.a) dx--;
    if (keys.ArrowRight || keys.d) dx++;

    if (keys.ArrowUp || keys.w) dy--;
    if (keys.ArrowDown || keys.s) dy++;

    const len = Math.hypot(dx, dy) || 1;

    p.x += dx / len * p.speed * dt;
    p.y += dy / len * p.speed * dt;

    p.x = Math.max(35, Math.min(W - 35, p.x));
    p.y = Math.max(75, Math.min(H - 35, p.y));
}

function update(dt) {
    const s = state;
    const e = s.enemy;

    s.time -= dt;
    s.cooldown = Math.max(0, s.cooldown - dt);
    s.messageTimer -= dt;

    movePlayer(dt);

    if (s.level === 2) {
        s.shiftTimer += dt;

        if (s.shiftTimer > 7) {
            s.shiftTimer = 0;
            s.obstacles.reverse();

            s.message = "The arena has shifted!";
            s.messageTimer = 1.5;
        }
    }

    e.attack -= dt;

    if (e.attack <= 0) {
        enemyAttack();
        e.attack = s.level === 1 ? 2.7 : 1.9;
    }

    for (const b of s.projectiles) {
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.life -= dt;

        if (
            b.from === "player" &&
            Math.hypot(b.x - e.x, b.y - e.y) < b.r + e.r
        ) {
            const strong =
                elements[b.type].beats === e.element;

            const damage = strong ? 34 : 7;

            e.hp -= damage;
            s.score += strong ? 100 : 15;

            s.message = strong
                ? "SUPER EFFECTIVE!"
                : "Not very effective!";

            s.messageTimer = 1.8;

            burst(
                e.x,
                e.y,
                elements[b.type].color,
                strong ? 18 : 7
            );

            b.life = 0;

            if (e.hp <= 0) {
                s.score += 250;
                updateHud();
                finishGame(true);
                return;
            }
        }

        else if (
            b.from === "enemy" &&
            Math.hypot(
                b.x - s.player.x,
                b.y - s.player.y
            ) < b.r + s.player.r
        ) {
            s.health -= 13;
            b.life = 0;

            burst(
                s.player.x,
                s.player.y,
                "#ff6688",
                9
            );

            s.message = "Enemy spell hit you!";
            s.messageTimer = 1;
        }
    }

    s.projectiles = s.projectiles.filter(
        b => b.life > 0 &&
        b.x > -30 && b.x < W + 30 &&
        b.y > -30 && b.y < H + 30
    );

    for (const p of s.particles) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.life -= dt;
    }

    s.particles = s.particles.filter(
        p => p.life > 0
    );

    if (s.health <= 0 || s.time <= 0) {
        finishGame(false);
        return;
    }

    updateHud();
}

function burst(x, y, color, count) {
    for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const speed = 40 + Math.random() * 170;

        state.particles.push({
            x,
            y,
            vx: Math.cos(a) * speed,
            vy: Math.sin(a) * speed,
            life: 0.35 + Math.random() * 0.4,
            color
        });
    }
}

function drawWizard(x, y, color, hatColor, label) {
    ctx.save();
    ctx.translate(x, y);

    ctx.shadowColor = color;
    ctx.shadowBlur = 18;

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, 4, 17, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowBlur = 0;

    ctx.fillStyle = "#f1d6bd";
    ctx.beginPath();
    ctx.arc(0, -13, 10, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = hatColor;
    ctx.beginPath();
    ctx.moveTo(-14, -18);
    ctx.lineTo(0, -43);
    ctx.lineTo(14, -18);
    ctx.closePath();
    ctx.fill();

    ctx.fillRect(-14, -19, 28, 5);

    ctx.fillStyle = "#17213b";
    ctx.fillRect(-6, -15, 3, 3);
    ctx.fillRect(4, -15, 3, 3);

    ctx.fillStyle = "#fff";
    ctx.font = "bold 12px Inter";
    ctx.textAlign = "center";
    ctx.fillText(label, 0, 39);

    ctx.restore();
}

function draw() {
    const s = state;

    ctx.clearRect(0, 0, W, H);

    const grad = ctx.createLinearGradient(0, 0, 0, H);

    grad.addColorStop(0, "#142341");
    grad.addColorStop(1, "#0b1428");

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = "#26395c";
    ctx.lineWidth = 1;

    for (let x = 0; x < W; x += 48) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H);
        ctx.stroke();
    }

    for (let y = 0; y < H; y += 48) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
    }

    ctx.strokeStyle = "#5b6e9c";
    ctx.lineWidth = 3;
    ctx.strokeRect(18, 18, W - 36, H - 36);

    ctx.fillStyle = "#a9badb";
    ctx.font = "bold 13px Inter";
    ctx.textAlign = "left";

    ctx.fillText(
        s.level === 1
            ? "TRAINING CHAMBER"
            : "SHIFTING ARCANE ARENA",
        34,
        48
    );

    if (s.level === 2) {
        for (const o of s.obstacles) {
            ctx.fillStyle = "#55458b";
            ctx.shadowColor = "#9c7cff";
            ctx.shadowBlur = 15;

            ctx.fillRect(o.x, o.y, o.w, o.h);

            ctx.shadowBlur = 0;
            ctx.strokeStyle = "#b8a5ff";
            ctx.strokeRect(o.x, o.y, o.w, o.h);
        }

        ctx.fillStyle = "#a99be8";
        ctx.font = "12px Inter";

        ctx.fillText(
            `GEOMETRY SHIFT IN ${Math.ceil(7 - s.shiftTimer)}s`,
            W - 230,
            48
        );
    }

    ctx.fillStyle = "#263451";
    ctx.fillRect(s.enemy.x - 48, s.enemy.y - 58, 96, 8);

    ctx.fillStyle = "#ff6b83";
    ctx.fillRect(
        s.enemy.x - 48,
        s.enemy.y - 58,
        96 * Math.max(0, s.enemy.hp / s.enemy.maxHp),
        8
    );

    drawWizard(
        s.player.x,
        s.player.y,
        "#59d9e8",
        "#5c70d9",
        "YOU"
    );

    drawWizard(
        s.enemy.x,
        s.enemy.y,
        elements[s.enemy.element].color,
        "#9b5de5",
        "RIVAL"
    );

    for (const b of s.projectiles) {
        ctx.save();

        ctx.shadowColor = elements[b.type].color;
        ctx.shadowBlur = 20;

        ctx.fillStyle = elements[b.type].color;

        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
    }

    for (const p of s.particles) {
        ctx.globalAlpha = Math.max(0, p.life / 0.7);
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x, p.y, 4, 4);
        ctx.globalAlpha = 1;
    }

    if (s.messageTimer > 0) {
        ctx.fillStyle = "#eaf2ff";
        ctx.textAlign = "center";
        ctx.font = "bold 17px Inter";
        ctx.fillText(s.message, W / 2, H - 28);
    }

    ctx.strokeStyle = "#7deaf255";
    ctx.setLineDash([5, 8]);

    ctx.beginPath();
    ctx.moveTo(s.player.x, s.player.y);
    ctx.lineTo(s.enemy.x, s.enemy.y);
    ctx.stroke();

    ctx.setLineDash([]);
}

function loop(now) {
    if (!state.running) return;

    const dt = Math.min(
        (now - lastTime) / 1000,
        0.033
    );

    lastTime = now;

    update(dt);
    draw();

    if (state.running) {
        animationId = requestAnimationFrame(loop);
    }
}

document.addEventListener("keydown", e => {
    const k = e.key.length === 1
        ? e.key.toLowerCase()
        : e.key;

    keys[k] = true;

    if (
        ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "]
        .includes(e.key)
    ) {
        e.preventDefault();
    }

    if (["1", "2", "3", "4"].includes(e.key)) {
        castSpell(names[Number(e.key) - 1]);
    }
});

document.addEventListener("keyup", e => {
    const k = e.key.length === 1
        ? e.key.toLowerCase()
        : e.key;

    keys[k] = false;
});

document.querySelectorAll(".spell").forEach(btn => {
    btn.addEventListener("click", () => {
        castSpell(btn.dataset.spell);
    });
});

ui.start.addEventListener("click", startGame);

ui.restart.addEventListener("click", () => {
    resetGame();
    startGame();
});

resetGame();