# Tank Clash

A minimal 2-player online tank battle. Deliberately dumb visuals: tanks are triangles, bullets are dots, walls are white squares, the arena is a black box. 1v1 only, with per-player fog of war.

## Networking

Peer-to-peer over **WebRTC via [PeerJS](https://peerjs.com/)**. PeerJS's free public broker handles signaling, so there is **no backend to host**. The host's peer ID is the room code; the client dials it directly. Player 1 (host) runs the authoritative game state and streams snapshots; Player 2 sends inputs and renders what it receives. Each player's fog is computed on their own screen from their own tank's position, so there is never any shared vision.

## Run it

WebRTC needs a real origin (not `file://`), so serve the folder over HTTP:

```bash
cd "Tank Clash"
python3 -m http.server 8000
# or: npx serve
```

Then open <http://localhost:8000>.

## Test 1v1

1. Open the page — click **Create Game**.
2. Copy the generated link (contains `?room=XXXXXX`).
3. Open that link in a **second tab** (or send it to another device).
4. The match starts automatically once both players are connected.

> Testing two tabs on one machine: both peers register on the public broker, so it works across separate tabs/windows/devices. Each tab only sees the fog around its own tank.

## Controls

- **Arrow keys** — move (free movement, collides with walls)
- **Facing** — your last movement direction; you fire the way you're pointing
- **Spacebar** — shoot (1 dot, ~500ms cooldown)

## Rules

- Each tank has **3 HP**.
- Bullets travel until they hit a wall (destroys it), hit the enemy (1 damage), or leave the arena.
- Walls are placed randomly at match start; each is destroyed in one hit. The outer border is indestructible.
- **Fog of war:** you only see ~8 tiles around your own tank. The enemy is visible only when inside your radius.
- **Win** by destroying the enemy tank.

## Files

| File | Role |
|------|------|
| `index.html` | Lobby overlay + canvas |
| `style.css` | Minimal dark styling |
| `js/net.js` | PeerJS wrapper (host/join, send/recv) |
| `js/game.js` | Authoritative simulation + fog rendering |
| `js/main.js` | Lobby flow, input, game loop |
