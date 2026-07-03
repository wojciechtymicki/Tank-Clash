// game.js — authoritative simulation + fog-of-war rendering.
// The host runs step(); both sides call render() with their own tank as the fog centre.

const TILE = 32;
const COLS = 21;
const ROWS = 21;
const W = COLS * TILE;
const H = ROWS * TILE;

const TANK_H = 10;         // half-size of tank's collision box (px)
const TANK_SPEED = 2.2;    // px / frame
const BULLET_SPEED = 6;    // px / frame
const BULLET_R = 3;
const FIRE_CD = 500;       // ms
const START_HP = 3;
const VISION = 8;          // tiles visible around own tank
const VISION_R = VISION * TILE;
const WALL_DENSITY = 0.18;

// ---- helpers ----------------------------------------------------------------

function isBorder(c, r) {
  return c === 0 || r === 0 || c === COLS - 1 || r === ROWS - 1;
}

function clearZone(walls, cc, cr) {
  for (let r = cr - 1; r <= cr + 1; r++)
    for (let c = cc - 1; c <= cc + 1; c++)
      if (c > 0 && r > 0 && c < COLS - 1 && r < ROWS - 1)
        walls[r * COLS + c] = false;
}

// ---- state ------------------------------------------------------------------

function createState() {
  const walls = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      let alive = isBorder(c, r) || Math.random() < WALL_DENSITY;
      walls.push(alive);
    }
  }
  clearZone(walls, 2, 2);              // host spawn
  clearZone(walls, COLS - 3, ROWS - 3); // client spawn

  return {
    walls,
    tanks: {
      host:   { x: 2.5 * TILE,          y: 2.5 * TILE,          fx: 1,  fy: 0, hp: START_HP, alive: true, lastFire: 0 },
      client: { x: (COLS - 2.5) * TILE, y: (ROWS - 2.5) * TILE, fx: -1, fy: 0, hp: START_HP, alive: true, lastFire: 0 },
    },
    bullets: [],
    status: 'playing', // 'playing' | 'over'
    winner: null,      // 'host' | 'client'
  };
}

// AABB tank vs. alive wall tiles (border included).
function tankCollides(state, x, y) {
  const minC = Math.floor((x - TANK_H) / TILE);
  const maxC = Math.floor((x + TANK_H) / TILE);
  const minR = Math.floor((y - TANK_H) / TILE);
  const maxR = Math.floor((y + TANK_H) / TILE);
  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      if (c < 0 || r < 0 || c >= COLS || r >= ROWS) return true;
      if (state.walls[r * COLS + c]) return true;
    }
  }
  return false;
}

// ---- simulation (host only) -------------------------------------------------

function step(state, inputs, now) {
  if (state.status !== 'playing') return;

  for (const key of ['host', 'client']) {
    const t = state.tanks[key];
    if (!t.alive) continue;
    const inp = inputs[key] || {};

    let dx = 0, dy = 0;
    if (inp.left)  dx -= 1;
    if (inp.right) dx += 1;
    if (inp.up)    dy -= 1;
    if (inp.down)  dy += 1;

    if (dx || dy) {
      const len = Math.hypot(dx, dy);
      dx /= len; dy /= len;
      t.fx = dx; t.fy = dy; // facing = last movement direction

      const nx = t.x + dx * TANK_SPEED;
      if (!tankCollides(state, nx, t.y)) t.x = nx;
      const ny = t.y + dy * TANK_SPEED;
      if (!tankCollides(state, t.x, ny)) t.y = ny;
    }

    if (inp.fire && now - t.lastFire >= FIRE_CD) {
      t.lastFire = now;
      state.bullets.push({
        x: t.x + t.fx * (TANK_H + 4),
        y: t.y + t.fy * (TANK_H + 4),
        vx: t.fx * BULLET_SPEED,
        vy: t.fy * BULLET_SPEED,
        owner: key,
      });
    }
  }

  // bullets
  for (let i = state.bullets.length - 1; i >= 0; i--) {
    const b = state.bullets[i];
    b.x += b.vx;
    b.y += b.vy;

    const c = Math.floor(b.x / TILE);
    const r = Math.floor(b.y / TILE);

    // out of arena
    if (c < 0 || r < 0 || c >= COLS || r >= ROWS) {
      state.bullets.splice(i, 1);
      continue;
    }

    // wall hit
    const idx = r * COLS + c;
    if (state.walls[idx]) {
      if (!isBorder(c, r)) state.walls[idx] = false; // border is indestructible
      state.bullets.splice(i, 1);
      continue;
    }

    // enemy hit
    const enemyKey = b.owner === 'host' ? 'client' : 'host';
    const e = state.tanks[enemyKey];
    if (e.alive && Math.abs(b.x - e.x) < TANK_H + BULLET_R && Math.abs(b.y - e.y) < TANK_H + BULLET_R) {
      e.hp -= 1;
      state.bullets.splice(i, 1);
      if (e.hp <= 0) {
        e.alive = false;
        state.status = 'over';
        state.winner = b.owner;
      }
    }
  }
}

// ---- serialization (compact snapshot over the wire) -------------------------

function encodeState(s) {
  return {
    w: s.walls.map((b) => (b ? 1 : 0)).join(''),
    t: s.tanks,
    b: s.bullets,
    st: s.status,
    wn: s.winner,
  };
}

function decodeState(msg) {
  return {
    walls: msg.w.split('').map((ch) => ch === '1'),
    tanks: msg.t,
    bullets: msg.b,
    status: msg.st,
    winner: msg.wn,
  };
}

// ---- rendering (fog centred on `meKey`) -------------------------------------

function drawTank(ctx, t, color) {
  const a = Math.atan2(t.fy, t.fx);
  ctx.save();
  ctx.translate(t.x, t.y);
  ctx.rotate(a);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(14, 0);    // nose (points along facing)
  ctx.lineTo(-10, -10);
  ctx.lineTo(-10, 10);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function render(ctx, state, meKey) {
  const me = state.tanks[meKey];
  const enemyKey = meKey === 'host' ? 'client' : 'host';
  const enemy = state.tanks[enemyKey];

  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);

  // Everything below is clipped to the vision circle around our own tank.
  ctx.save();
  ctx.beginPath();
  ctx.arc(me.x, me.y, VISION_R, 0, Math.PI * 2);
  ctx.clip();

  // walls
  ctx.fillStyle = '#fff';
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (state.walls[r * COLS + c]) {
        ctx.fillRect(c * TILE, r * TILE, TILE, TILE);
      }
    }
  }

  // bullets
  ctx.fillStyle = '#fff';
  for (const b of state.bullets) {
    ctx.beginPath();
    ctx.arc(b.x, b.y, BULLET_R, 0, Math.PI * 2);
    ctx.fill();
  }

  // enemy — only ever drawn inside our own vision (the clip enforces it)
  if (enemy.alive) drawTank(ctx, enemy, '#e53935');

  ctx.restore();

  // faint vision boundary
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.beginPath();
  ctx.arc(me.x, me.y, VISION_R, 0, Math.PI * 2);
  ctx.stroke();

  // our own tank is always visible, drawn on top
  if (me.alive) drawTank(ctx, me, '#43a047');
}
