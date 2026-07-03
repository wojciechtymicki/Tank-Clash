// main.js — lobby flow, input capture, and the per-role game loop.

const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');

const overlay     = document.getElementById('overlay');
const lobbyCreate = document.getElementById('lobby-create');
const lobbyLink   = document.getElementById('lobby-link');
const lobbyJoin   = document.getElementById('lobby-join');
const createBtn   = document.getElementById('createBtn');
const copyBtn     = document.getElementById('copyBtn');
const linkBox     = document.getElementById('linkBox');
const joinStatus  = document.getElementById('joinStatus');
const hud         = document.getElementById('hud');
const hpEl        = document.getElementById('hp');
const endscreen   = document.getElementById('endscreen');
const endText     = document.getElementById('endText');

const net = new Net();

let myRole = null;          // 'host' | 'client'
let state = null;           // host: authoritative; client: latest received
let remoteInput = {};       // host: last input from client
let started = false;

const input = { up: false, down: false, left: false, right: false, fire: false };

// ---- input ------------------------------------------------------------------

const KEYMAP = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', ' ': 'fire',
};

addEventListener('keydown', (e) => {
  const k = KEYMAP[e.key];
  if (k) { input[k] = true; e.preventDefault(); }
});
addEventListener('keyup', (e) => {
  const k = KEYMAP[e.key];
  if (k) { input[k] = false; e.preventDefault(); }
});

// ---- lobby ------------------------------------------------------------------

function show(el) {
  [lobbyCreate, lobbyLink, lobbyJoin].forEach((p) => p.classList.add('hidden'));
  if (el) el.classList.remove('hidden');
}

function randomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 6; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

const roomParam = new URLSearchParams(location.search).get('room');

if (roomParam) {
  // Player 2 — join immediately.
  myRole = 'client';
  show(lobbyJoin);
  net.join(roomParam);
} else {
  // Player 1 — offer to create.
  myRole = 'host';
  show(lobbyCreate);
}

createBtn.addEventListener('click', () => {
  const code = randomCode();
  net.host(code);
});

copyBtn.addEventListener('click', () => {
  linkBox.select();
  navigator.clipboard.writeText(linkBox.value);
  copyBtn.textContent = 'Copied!';
  setTimeout(() => (copyBtn.textContent = 'Copy'), 1200);
});

// ---- networking wiring -------------------------------------------------------

net.onReady = (code) => {
  if (myRole === 'host') {
    const url = `${location.origin}${location.pathname}?room=${code}`;
    linkBox.value = url;
    show(lobbyLink);
  }
};

net.onConnected = () => {
  if (myRole === 'host') {
    // Both present — spin up the authoritative match.
    state = createState();
    beginMatch();
  } else {
    joinStatus.textContent = 'Connected! Starting…';
  }
};

net.onData = (msg) => {
  if (myRole === 'host') {
    if (msg.t === 'input') remoteInput = msg.i;
  } else {
    if (msg.t === 'state') {
      state = decodeState(msg.s);
      if (!started) beginMatch();
    }
  }
};

net.onError = (e) => {
  console.error('[net]', e);
  if (!started) {
    joinStatus.textContent = 'Connection failed. Check the link and refresh.';
  }
};

// ---- match loop --------------------------------------------------------------

function beginMatch() {
  if (started) return;
  started = true;
  overlay.classList.add('hidden');
  hud.classList.remove('hidden');
  requestAnimationFrame(loop);
}

function loop() {
  const now = performance.now();

  if (myRole === 'host') {
    step(state, { host: input, client: remoteInput }, now);
    net.send({ t: 'state', s: encodeState(state) });
    render(ctx, state, 'host');
    updateHud('host');
  } else {
    net.send({ t: 'input', i: input });
    if (state) {
      render(ctx, state, 'client');
      updateHud('client');
    }
  }

  if (state && state.status === 'over') {
    showEnd();
    return; // stop the loop
  }
  requestAnimationFrame(loop);
}

function updateHud(meKey) {
  const me = state.tanks[meKey];
  const enemy = state.tanks[meKey === 'host' ? 'client' : 'host'];
  hpEl.textContent = `YOU ${'♥'.repeat(Math.max(0, me.hp))}   ·   ENEMY ${'♥'.repeat(Math.max(0, enemy.hp))}`;
}

function showEnd() {
  const iWon = state.winner === myRole;
  endText.textContent = iWon ? 'YOU WIN' : 'YOU LOSE';
  endText.style.color = iWon ? '#43a047' : '#e53935';
  endscreen.classList.remove('hidden');
}
