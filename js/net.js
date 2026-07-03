// net.js — PeerJS wrapper.
// WebRTC peer-to-peer via PeerJS's free public broker: no backend to host.
// The host's peer ID is the room code; the client dials it directly.

const NS = 'tankclash-'; // namespace prefix to avoid ID collisions on the public broker

class Net {
  constructor() {
    this.peer = null;
    this.conn = null;
    this.isHost = false;
    // callbacks (assigned by main.js)
    this.onReady = () => {};        // (roomCode) => {}  — our peer is open
    this.onConnected = () => {};    // ()          => {}  — data channel is open
    this.onData = () => {};         // (msg)       => {}  — message received
    this.onError = (e) => console.error('[net]', e);
  }

  // Player 1: become the room.
  host(roomCode) {
    this.isHost = true;
    this.peer = new Peer(NS + roomCode);
    this.peer.on('open', () => this.onReady(roomCode));
    this.peer.on('connection', (conn) => {
      this.conn = conn;
      conn.on('open', () => this.onConnected());
      conn.on('data', (d) => this.onData(d));
      conn.on('close', () => this.onError('opponent disconnected'));
    });
    this.peer.on('error', (e) => this.onError(e));
  }

  // Player 2: dial the room.
  join(roomCode) {
    this.isHost = false;
    this.peer = new Peer();
    this.peer.on('open', () => {
      // unreliable + unordered => lowest latency, fine for streamed state
      this.conn = this.peer.connect(NS + roomCode, { reliable: false });
      this.conn.on('open', () => { this.onReady(roomCode); this.onConnected(); });
      this.conn.on('data', (d) => this.onData(d));
      this.conn.on('close', () => this.onError('host disconnected'));
    });
    this.peer.on('error', (e) => this.onError(e));
  }

  send(msg) {
    if (this.conn && this.conn.open) this.conn.send(msg);
  }
}
