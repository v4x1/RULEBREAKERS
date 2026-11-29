/*
 * Runtime configuration.
 *
 * This file is served as-is (it is copied into dist/ untouched). Editing it on
 * the deployed site is enough to point the client at a game server — no rebuild.
 *
 *   window.__RB_SERVER_URL = 'https://rulebreakers-server.onrender.com';
 *
 * Why this exists: real multiplayer across devices needs a running Node server
 * (server/prod.ts). Without a URL the client falls back to in-browser mode, in
 * which a room code can only ever resolve between tabs of the same browser.
 * Baking that URL in at build time meant a rebuild, a redeploy, and a cache
 * miss for every URL change; this is one line, applied on the next page load.
 *
 * Leave it empty and the app runs in "This device" mode, and says so.
 */
window.__RB_SERVER_URL = window.__RB_SERVER_URL || '';
