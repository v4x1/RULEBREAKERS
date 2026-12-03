/*
 * Runtime configuration.
 *
 * This file is served as-is (it is copied into dist/ untouched). Editing it on
 * the deployed site is enough to reconfigure multiplayer — no rebuild.
 *
 * Modes, in priority order:
 *
 *   1. SERVER — set a game server URL and all traffic goes over Socket.IO:
 *
 *        window.__RB_SERVER_URL = 'https://rulebreakers-server.onrender.com';
 *
 *      (Also available at build time via VITE_SERVER_URL.) A configured server
 *      that is unreachable is reported as a server problem — players are never
 *      silently dropped into unrelated P2P rooms.
 *
 *   2. P2P — leave the URL empty and the app talks peer-to-peer over
 *      PeerJS/WebRTC. The creating player's browser runs the match; friends
 *      join with the five-letter code from any device. This is the default on
 *      static hosting (GitHub Pages, Cloudflare Pages).
 *
 *        window.__RB_SERVER_URL = '';
 *
 *   3. LOCAL — same-device play (BroadcastChannel tabs + bots). Selected in
 *      the app, or forced here / via URL override:
 *
 *        window.__RB_TRANSPORT__ = 'local';   // or 'p2p'
 *
 * ---------------------------------------------------------------------------
 * WebRTC connectivity for P2P (STUN/TURN)
 * ---------------------------------------------------------------------------
 * P2P needs both peers to open a data channel between them. STUN (built in,
 * public servers) is enough on most home/office networks. Some networks —
 * symmetric NATs, strict corporate firewalls, some mobile carriers — can only
 * connect through a TURN relay. No private TURN credentials are bundled with
 * the game; supply your own, preferably short-lived ones minted by a small
 * credential endpoint of your own (any provider works — coturn, Twilio,
 * Cloudflare Calls TURN, metered.ca, ...). Never commit long-lived secrets.
 *
 *   window.__RB_ICE_SERVERS__ = [
 *     { urls: ['stun:stun.l.google.com:19302'] },
 *     // Optional TURN — replace with credentials from YOUR provider:
 *     // {
 *     //   urls: ['turn:turn.example.com:3478?transport=udp', 'turns:turn.example.com:5349'],
 *     //   username: 'short-lived-username',
 *     //   credential: 'short-lived-credential',
 *     // },
 *   ];
 *
 * The app shows a one-click connection diagnostic on the identity screen that
 * reports whether signalling, host/srflx candidates and TURN relay candidates
 * work on this network.
 * ---------------------------------------------------------------------------
 */
window.__RB_SERVER_URL = window.__RB_SERVER_URL || '';
