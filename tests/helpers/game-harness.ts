import type { ClientGameState } from '../../shared/types';

/**
 * One fake match, shared by the UI suites.
 *
 * The hand deliberately mixes all three kinds of card: a number, a rule
 * (curse/reward) and chaos — which the game screen must present differently.
 */
export function mockGame(over: Partial<ClientGameState> = {}): ClientGameState {
  const players = [
    {
      id: 'me',
      name: 'Me',
      avatar: { kind: 'builtin' as const, id: 'gloop' },
      connected: true,
      isBot: false,
      isHost: true,
      ready: true,
      seat: 0,
      handCount: 3,
      finished: false,
      isTurn: true,
      affectedBy: [],
    },
    {
      id: 'op',
      name: 'Opponent',
      avatar: { kind: 'builtin' as const, id: 'fizz' },
      connected: true,
      isBot: true,
      isHost: false,
      ready: true,
      seat: 1,
      handCount: 5,
      finished: false,
      isTurn: false,
      affectedBy: ['heavy-toll'],
    },
  ];
  return {
    code: 'ABCDE',
    players,
    deckCount: 42,
    discard: [{ uid: 'd1', defId: 'n:red:7:0' }],
    topCard: { uid: 'd1', defId: 'n:red:7:0' },
    activeColor: 'red',
    direction: 1,
    turnPlayerId: 'me',
    turnState: { playerId: 'me', playsLeft: 1, drew: false },
    rules: [],
    pending: null,
    phase: 'playing',
    winners: [],
    blackActive: false,
    log: [{ seq: 1, text: 'Match started' }],
    youId: 'me',
    youHand: [
      { uid: 'h1', defId: 'n:red:3:0' },
      { uid: 'h2', defId: 'r:color-prison' },
      { uid: 'h3', defId: 'c:mass-draw' },
    ],
    canPlay: { h1: true },
    isYourTurn: true,
    version: 1,
    effects: [],
    ...over,
  };
}


/**
 * The deal animation owns the table while it runs.
 *
 * During a deal the hands are deliberately EMPTY and fill one card at a time —
 * that is the fix for an animation that used to fly duplicate cards over a
 * table that already showed the finished hands. A test that asserts what a
 * full hand looks like therefore has to opt out of the deal, the same way a
 * player with animations turned off does.
 */
export function skipDealAnimation() {
  try {
    window.localStorage.setItem(
      'rulebreakers.settings.v1',
      JSON.stringify({ animations: false }),
    );
  } catch {
    /* jsdom without storage: nothing to do */
  }
}
