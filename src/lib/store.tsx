import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type {
  AvatarRef,
  ClientGameState,
  GameEvent,
  RoomLobbyState,
} from '../../shared/types';
import { emitAck, getMode, getSocket, TRANSPORT_EVENT, type GamePayload, type Mode } from './socket';
import { readInviteCode, type P2PStatusPayload } from './webrtcHost';
import { DEFAULT_SETTINGS, loadSettings, saveSettings, type Settings } from './settings';
import { MAX_PLAYERS } from '../../shared/config';
import { audio, type SfxName } from './audio';
import { applyLanguage } from './i18n';

export type Screen = 'menu' | 'play' | 'identity' | 'lobby' | 'game' | 'howto' | 'settings';

export interface Toast {
  id: number;
  title: string;
  text: string;
  style: 'rule' | 'chaos' | 'curse' | 'reward' | 'info' | 'bad';
}

interface Store {
  screen: Screen;
  setScreen: (s: Screen) => void;
  settings: Settings;
  updateSettings: (patch: Partial<Settings>) => void;
  identity: { name: string; avatar: AvatarRef } | null;
  setIdentity: (i: { name: string; avatar: AvatarRef }) => void;
  room: RoomLobbyState | null;
  game: ClientGameState | null;
  playerId: string | null;
  connection: 'connecting' | 'online' | 'offline';
  /** Which transport this build/session is using. */
  transportMode: Mode;
  /** Live P2P status, or null when not in P2P mode. */
  p2p: P2PStatusPayload | null;
  error: string | null;
  setError: (e: string | null) => void;
  toasts: Toast[];
  pushToast: (t: Omit<Toast, 'id'>) => void;
  dismissToast: (id: number) => void;
  createRoom: (override?: { name: string; avatar: AvatarRef }) => Promise<string | null>;
  joinRoom: (code: string, override?: { name: string; avatar: AvatarRef }) => Promise<string | null>;
  leaveRoom: () => void;
  toggleReady: () => Promise<void>;
  addBot: () => Promise<void>;
  removeBot: (id: string) => Promise<void>;
  startGame: (options?: { startingHand?: number; cursePool?: 'classic' | 'extended' }) => Promise<string | null>;
  act: (payload: Record<string, unknown>) => Promise<{ ok: boolean; error?: string; cards?: unknown }>;
  /**
   * Tell the table which card you are pointing at. Fire-and-forget and
   * deliberately silent: a gesture that fails (dropped packet, half-second-old
   * tab) must never surface an error — it is a finger, not a move.
   */
  gesture: (payload: { cardUid?: string; at?: number; kind: 'hover' | 'holding' | 'clear' }) => void;
  requestRematch: () => Promise<string | null>;
  nextIntent: 'create' | 'join' | null;
  setNextIntent: (i: 'create' | 'join' | null) => void;
  joinCodeDraft: string;
  setJoinCodeDraft: (c: string) => void;
  fx: { kind: 'shatter' | 'dark' | 'goblin' | 'chaos'; seq: number } | null;
  /**
   * The game events of the most recent state push.
   *
   * The screen animates card movement from these: state says where things
   * ended up, an event says who moved what to whom and from where.
   */
  lastEvents: GameEvent[];
}

const StoreCtx = createContext<Store | null>(null);

// Per tab, not per site: localStorage is shared by every tab of this origin, so
// a second tab would adopt the first tab's seat and start driving it.
const SESSION_KEY = 'rulebreakers.session.v1';
function sessionStore() {
  try {
    return window.sessionStorage;
  } catch {
    return window.localStorage;
  }
}

interface StoredSession {
  code: string;
  playerId: string;
  name: string;
  avatar: AvatarRef;
  /** Seat credential issued by the host — required to reclaim this seat. */
  token?: string;
}

/** Invite links (`?room=ABCDE`) open straight into the join flow. */
function inviteCodeFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return readInviteCode();
  } catch {
    return null;
  }
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [screen, setScreenRaw] = useState<Screen>(() => (inviteCodeFromUrl() ? 'identity' : 'menu'));
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const [identity, setIdentityRaw] = useState<Store['identity']>(null);
  const [room, setRoom] = useState<RoomLobbyState | null>(null);
  const [game, setGame] = useState<ClientGameState | null>(null);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [connection, setConnection] = useState<'connecting' | 'online' | 'offline'>('connecting');
  const [error, setError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [fx, setFx] = useState<Store['fx']>(null);
  const [lastEvents, setLastEvents] = useState<GameEvent[]>([]);
  const [nextIntent, setNextIntent] = useState<'create' | 'join' | null>(() =>
    inviteCodeFromUrl() ? 'join' : null,
  );
  const [joinCodeDraft, setJoinCodeDraft] = useState(() => inviteCodeFromUrl() ?? '');
  const [transportMode, setTransportMode] = useState<Mode>(() => getMode());
  const [p2p, setP2p] = useState<P2PStatusPayload | null>(null);
  const [transportVersion, setTransportVersion] = useState(0);
  const toastSeq = useRef(1);
  const seenEvents = useRef<Set<number>>(new Set());

  const setScreen = useCallback((s: Screen) => {
    setScreenRaw(s);
    setError(null);
  }, []);

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

  const setIdentity = useCallback((i: { name: string; avatar: AvatarRef }) => {
    setIdentityRaw(i);
  }, []);

  // ---- audio + motion side-effects
  useEffect(() => {
    audio.update({
      sfx: settings.sfx,
      music: settings.music,
      master: settings.masterVolume,
      sfxVol: settings.sfxVolume,
      musicVol: settings.musicVolume,
    });
  }, [settings]);

  // Music belongs to the menus and the lobby; the match itself is left to the
  // cards, so the table sounds are never competing with a tune.
  useEffect(() => {
    audio.music(screen === 'game' ? null : 'menu');
  }, [screen]);

  // The language is applied before the first paint of a screen and on every change.
  useLayoutEffect(() => {
    applyLanguage(settings.language);
  }, [settings.language]);

  useEffect(() => {
    const reduced = settings.reducedMotion;
    document.body.classList.toggle('reduced-motion', reduced);
    document.body.classList.toggle('no-anim', !settings.animations);
  }, [settings.reducedMotion, settings.animations]);

  useEffect(() => {
    const body = document.body;
    body.classList.toggle('ui-compact', settings.cardScale === 'compact');
    body.classList.toggle('ui-large', settings.cardScale === 'large');
  }, [settings.cardScale]);

  const pushToast = useCallback((t: Omit<Toast, 'id'>) => {
    const id = toastSeq.current++;
    // A repeated message replaces itself, and at most three show at once: six
    // copies of "not playable" used to cover a whole phone screen.
    setToasts((prev) => [
      ...prev.filter((x) => x.title !== t.title || x.text !== t.text).slice(-2),
      { ...t, id },
    ]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((x) => x.id !== id));
    }, 5200);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((x) => x.id !== id));
  }, []);

  // ---- transport switching (P2P vs same-device when no server is configured)
  useEffect(() => {
    const onChange = () => {
      setTransportVersion((v) => v + 1);
      setTransportMode(getMode());
      setP2p(null);
      setConnection('connecting');
    };
    window.addEventListener(TRANSPORT_EVENT, onChange);
    return () => window.removeEventListener(TRANSPORT_EVENT, onChange);
  }, []);

  // ---- socket wiring
  useEffect(() => {
    const s = getSocket();
    const onConnect = () => {
      setConnection('online');
      const raw = sessionStore().getItem(SESSION_KEY);
      if (raw && !playerId) {
        try {
          const session = JSON.parse(raw) as StoredSession;
          void emitAck('room:rejoin', {
            code: session.code,
            playerId: session.playerId,
            token: session.token,
          }).then(
            (res) => {
              if (res.ok && res.room && res.playerId) {
                setRoom(res.room);
                setPlayerId(res.playerId);
                setIdentityRaw({ name: session.name, avatar: session.avatar });
                // The host may rotate the seat credential; keep the freshest.
                if (res.token && res.token !== session.token) {
                  persistSession(res.room.code, res.playerId, session.name, session.avatar, res.token);
                }
                if (res.room.phase === 'lobby') setScreenRaw('lobby');
              } else {
                sessionStore().removeItem(SESSION_KEY);
              }
            },
          );
        } catch {
          sessionStore().removeItem(SESSION_KEY);
        }
      }
    };
    const onDisconnect = () => setConnection('offline');
    const onP2PStatus = (status: P2PStatusPayload) => {
      setP2p(status);
      if (status.status === 'online') setConnection('online');
      else if (status.status === 'connecting' || status.status === 'recovering')
        setConnection('connecting');
      else setConnection('offline');
    };
    const onP2PHostGone = () => {
      setConnection('offline');
      pushToast({
        title: 'Host left',
        text: 'The host closed this P2P room, so it is no longer available. Ask them for a fresh code.',
        style: 'bad',
      });
    };
    const onLobby = (lobby: RoomLobbyState) => {
      setRoom(lobby);
      setScreenRaw((cur) => {
        if (cur === 'game') return cur;
        if (lobby.phase === 'lobby') return 'lobby';
        return cur;
      });
    };
    const onState = ({ state, events }: GamePayload) => {
      setGame(state);
      if (events.length) setLastEvents(events);
      setRoom((r) => (r ? { ...r, phase: state.phase === 'ended' ? 'ended' : 'playing' } : r));
      setScreenRaw('game');
      for (const ev of events) {
        if (seenEvents.current.has(ev.seq)) continue;
        seenEvents.current.add(ev.seq);
        handleGameEvent(ev, pushToast, state.youId);
        if (ev.type === 'effect:breakdown') setFx({ kind: 'shatter', seq: ev.seq });
        else if (ev.type === 'chaos:apocalypse') setFx({ kind: 'chaos', seq: ev.seq });
        else if (ev.type === 'chaos:dark') setFx({ kind: 'dark', seq: ev.seq });
        else if (ev.type === 'curse:goblin') setFx({ kind: 'goblin', seq: ev.seq });
      }
      try {
        const session = sessionStore().getItem(SESSION_KEY);
        if (session) {
          const parsed = JSON.parse(session) as StoredSession;
          if (parsed.playerId === state.youId) return;
        }
      } catch {
        /* ignore */
      }
    };

    s.on('connect', onConnect);
    s.on('disconnect', onDisconnect);
    s.on('lobby:state', onLobby);
    s.on('game:state', onState);
    s.on('p2p:status', onP2PStatus);
    s.on('p2p:host-gone', onP2PHostGone);
    if (s.connected) onConnect();
    return () => {
      s.off('connect', onConnect);
      s.off('disconnect', onDisconnect);
      s.off('lobby:state', onLobby);
      s.off('game:state', onState);
      s.off('p2p:status', onP2PStatus);
      s.off('p2p:host-gone', onP2PHostGone);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pushToast, transportVersion]);

  // persist session when identity/room known
  const persistSession = useCallback(
    (code: string, pid: string, name: string, avatar: AvatarRef, token?: string) => {
      try {
        sessionStore().setItem(SESSION_KEY, JSON.stringify({ code, playerId: pid, name, avatar, token }));
      } catch {
        /* ignore */
      }
    },
    [],
  );

  const createRoom = useCallback(
    async (override?: { name: string; avatar: AvatarRef }) => {
      const who = override ?? identity;
      if (!who) return 'Set your name and avatar first';
      setIdentityRaw(who);
      const res = await emitAck('room:create', { name: who.name, avatar: who.avatar });
      if (!res.ok || !res.room || !res.playerId) return translateError(res.error ?? 'Could not create room');
      setRoom(res.room);
      setPlayerId(res.playerId);
      persistSession(res.room.code, res.playerId, who.name, who.avatar, res.token);
      setScreen('lobby');
      return null;
    },
    [identity, persistSession, setScreen],
  );

  const joinRoom = useCallback(
    async (code: string, override?: { name: string; avatar: AvatarRef }) => {
      const who = override ?? identity;
      if (!who) return 'Set your name and avatar first';
      setIdentityRaw(who);
      const res = await emitAck('room:join', {
        code: code.toUpperCase().trim(),
        name: who.name,
        avatar: who.avatar,
      });
      if (!res.ok || !res.room || !res.playerId) {
        return translateError(res.error ?? '') || 'Could not join that room';
      }
      setRoom(res.room);
      setPlayerId(res.playerId);
      persistSession(res.room.code, res.playerId, who.name, who.avatar, res.token);
      setJoinCodeDraft('');
      setScreen('lobby');
      return null;
    },
    [identity, persistSession, setScreen],
  );

  const leaveRoom = useCallback(() => {
    getSocket().emit('game:leave');
    sessionStore().removeItem(SESSION_KEY);
    setRoom(null);
    setGame(null);
    setPlayerId(null);
    setP2p(null);
    setScreen('menu');
  }, [setScreen]);

  const toggleReady = useCallback(async () => {
    if (!room || !playerId) return;
    const me = room.players.find((p) => p.id === playerId);
    await emitAck('lobby:ready', !me?.ready);
  }, [room, playerId]);

  const addBot = useCallback(async () => {
    await emitAck('lobby:addBot');
  }, []);

  const removeBot = useCallback(async (id: string) => {
    await emitAck('lobby:removeBot', id);
  }, []);

  const startGame = useCallback(
    async (options?: { startingHand?: number; cursePool?: 'classic' | 'extended' }) => {
      const res = await emitAck('lobby:start', {
        startingHand: options?.startingHand ?? 7,
        cursePool: options?.cursePool ?? 'classic',
      });
      return res.ok ? null : translateError(res.error ?? 'Could not start');
    },
    [],
  );

  const act = useCallback(async (payload: Record<string, unknown>) => {
    return emitAck('game:action', payload);
  }, []);

  /**
   * Gestures are throttled and coalesced here rather than at each call site: a
   * pointer crossing a fan fires enter/leave dozens of times a second, and every
   * one of those would otherwise be a round trip that repaints every client.
   */
  const gestureTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gestureLast = useRef(0);
  const gestureQueue = useRef<{ cardUid?: string; at?: number; kind: 'hover' | 'holding' | 'clear' } | null>(null);
  const gesture = useCallback((payload: { cardUid?: string; at?: number; kind: 'hover' | 'holding' | 'clear' }) => {
    const send = () => {
      gestureLast.current = Date.now();
      const next = gestureQueue.current;
      gestureQueue.current = null;
      if (!next) return;
      void emitAck('game:action', { type: 'gesture', ...next }).catch(() => undefined);
    };
    gestureQueue.current = payload;
    if (gestureTimer.current) return;
    const wait = Math.max(0, 90 - (Date.now() - gestureLast.current));
    gestureTimer.current = setTimeout(() => {
      gestureTimer.current = null;
      send();
    }, wait);
  }, []);

  const requestRematch = useCallback(async () => {
    const res = await emitAck('game:rematch');
    if (!res.ok) return translateError(res.error ?? 'Could not start a rematch');
    setGame(null);
    setScreen('lobby');
    return null;
  }, [setScreen]);

  const value = useMemo<Store>(
    () => ({
      screen,
      setScreen,
      settings,
      updateSettings,
      identity,
      setIdentity,
      room,
      game,
      playerId,
      connection,
      transportMode,
      p2p,
      error,
      setError,
      toasts,
      pushToast,
      dismissToast,
      createRoom,
      joinRoom,
      leaveRoom,
      toggleReady,
      addBot,
      removeBot,
      startGame,
      act,
      gesture,
      requestRematch,
      nextIntent,
      setNextIntent,
      joinCodeDraft,
      setJoinCodeDraft,
      fx,
      lastEvents,
    }),
    [
      screen,
      setScreen,
      settings,
      updateSettings,
      identity,
      setIdentity,
      room,
      game,
      playerId,
      connection,
      transportMode,
      p2p,
      error,
      toasts,
      pushToast,
      dismissToast,
      createRoom,
      joinRoom,
      leaveRoom,
      toggleReady,
      addBot,
      removeBot,
      startGame,
      act,
      gesture,
      requestRematch,
      nextIntent,
      joinCodeDraft,
      fx,
      lastEvents,
    ],
  );

  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

const ERROR_MESSAGES: Record<string, string> = {
  ROOM_NOT_FOUND: 'No room with that code. Double-check the letters!',
  // A code can only resolve between tabs of the same site in the same browser.
  // With no other tab open, the code cannot exist here no matter how it is
  // typed — saying "wrong code" would send the player hunting for a typo.
  //
  // This is the message you get when a friend in another country sends you a
  // code while this tab is in same-device mode: the room does exist, on THEIR
  // browser. Nothing here can reach it in this mode. Name the two things that
  // actually fix it — Online (P2P) in the identity screen, or a deployed game
  // server — instead of suggesting the player open a tab they are already
  // looking at.
  SOLO_TAB:
    'No room by that code on this site. Codes in this mode only reach other tabs of this same browser — your friend\u2019s room is real, but it is on a different device. Switch to Online (P2P) in the identity screen, or deploy a game server (see DEPLOY-SERVER.md).',
  GAME_IN_PROGRESS: 'That match has already started.',
  ROOM_FULL: `That room is full (${MAX_PLAYERS} players).`,
  NAME_TAKEN: 'Someone there already has that name.',
  TIMEOUT: 'The game did not answer. Try again in a moment.',
  // ---- P2P / PeerJS failure taxonomy. A network problem must never be
  // reported as a bad room code.
  INVALID_CODE: 'That code is not valid — five letters, and no I, O, 0 or 1.',
  SIGNALING_UNAVAILABLE:
    'Cannot reach the matchmaking service right now. Check this device’s connection — this is not a room-code problem.',
  CONNECTION_FAILED:
    'Could not open a connection to the host. They may be offline — or the network is blocking peer-to-peer traffic.',
  CONNECTION_LOST: 'The connection dropped. Trying to reconnect…',
  HOST_UNAVAILABLE: 'The host is not answering. Their room may be closed — ask them to check their connection.',
  HOST_CLOSED: 'The host closed the room — this P2P room is no longer available.',
  ROOM_CODE_TAKEN: 'Could not allocate a room code just now. Try again.',
  WEBRTC_UNSUPPORTED:
    'This browser cannot make peer-to-peer connections (WebRTC is blocked). Try a different browser or a deployed game server.',
  NOT_CONNECTED: 'Not connected yet — give it a second and try again.',
  // Configured server, but the browser has no connection to it (down, sleeping,
  // or blocked). This is not a bad room code, and must never look like one.
  SERVER_OFFLINE:
    'Cannot reach the game server. It may be starting up or offline — that is a server problem, not a wrong room code.',
  NOT_IN_ROOM: 'You are not in that room anymore.',
  NOT_HOST: 'Only the host can do that.',
  // Local / cross-tab transport failures. These are codes, never copy.
  // Phrased as a plain sentence: after a host tab closes OR reloads, the code
  // no longer resolves, and "ask for a new code" is the actionable thing to say.
  LEADER_GONE: 'That room is no longer available. Ask the host for a new code.',
  NO_LEADER: 'That game is no longer running. Create a new room.',
  NO_RESPONSE: 'The game did not respond. Try again.',
  SERVER_ERROR: 'Something went wrong on the game side. Try again.',
};

/**
 * Error strings are either one of our codes, or already-readable prose.
 *
 * Exported so tests can assert exactly what a player would read, rather than
 * scraping the source.
 */
export function translateError(value: string): string {
  if (!value) return '';
  const mapped = ERROR_MESSAGES[value];
  if (mapped) return mapped;
  // NOT every error is a code. The engine and room rules return sentences
  // ("Everyone must be ready", "Need at least 2 players"), and those are the
  // most useful messages in the game — show them instead of a generic line.
  if (/[a-z]\s/.test(value) || value.length > 24) return value;
  // A bare token we do not know: do not leak internals.
  return 'Something went wrong. Try again.';
}

/**
 * The sound of a game event. This is the only place game sounds are chosen, so
 * a card played by you, a friend or a bot sounds the same and never twice.
 */
function soundFor(ev: GameEvent, youId: string): SfxName | null {
  const mine = ev.playerId === youId;
  switch (ev.type) {
    case 'card:played':
      return 'card';
    case 'rule:activated':
    case 'reward:lucky':
      return ev.style === 'reward' || ev.type === 'reward:lucky' ? 'reward' : 'curse';
    case 'rule:destroyed':
      return 'destroyed';
    case 'effect:breakdown':
      return 'break';
    case 'effect:blocked':
      return 'blocked';
    case 'effect:punish':
    case 'victory:blocked':
      return 'declined';
    case 'action:reverse':
      return 'reverse';
    case 'action:draw2':
    case 'action:draw2-stack':
      return 'draw2';
    case 'action:draw2-hit':
    case 'draw:voluntary':
    case 'draw:forced':
      return 'draw';
    case 'action:skip':
      return 'skip';
    case 'action:swap':
      return 'swap';
    case 'action:steal':
      return 'steal';
    case 'curse:tick':
      return 'tick';
    case 'curse:goblin':
      return 'goblin';
    case 'chaos:dark':
      return 'dark';
    case 'chaos:undark':
      return 'close';
    case 'turn:start':
      return mine ? 'turn' : null;
    case 'victory:place':
      return mine ? 'place' : 'ready';
    case 'draw:empty':
    case 'game:stalemate':
      return 'error';
    default:
      return ev.type.startsWith('chaos:') ? 'chaos' : null;
  }
}

function handleGameEvent(ev: GameEvent, push: (t: Omit<Toast, 'id'>) => void, youId: string) {
  const sound = soundFor(ev, youId);
  if (sound) audio.play(sound);
  switch (ev.type) {
    case 'rule:activated':
      push({ title: ev.title ?? 'RULE ACTIVATED', text: ev.text ?? '', style: (ev.style as Toast['style']) ?? 'rule' });
      break;
    case 'rule:destroyed':
      push({ title: ev.title ?? 'RULE DESTROYED', text: ev.text ?? '', style: (ev.style as Toast['style']) ?? 'rule' });
      break;
    case 'effect:breakdown':
      push({ title: 'EFFECT BROKEN', text: `${ev.text ?? ''} The effect could not continue.`, style: 'bad' });
      break;
    case 'effect:punish':
      push({ title: ev.title ?? 'PUNISHMENT', text: ev.text ?? '', style: 'bad' });
      break;
    case 'effect:blocked':
      push({ title: ev.title ?? 'BLOCKED', text: ev.text ?? '', style: (ev.style as Toast['style']) ?? 'info' });
      break;
    case 'action:reverse':
      push({ title: 'ACTION ACTIVATED', text: ev.text ?? 'Reverse — playing direction changed.', style: 'info' });
      break;
    case 'action:draw2':
    case 'action:draw2-stack':
    case 'action:draw2-hit':
      push({ title: ev.title ?? 'DRAW TWO', text: ev.text ?? '', style: 'info' });
      break;
    case 'action:skip':
    case 'action:swap':
    case 'action:steal':
    case 'card:played':
      if (ev.text) push({ title: ev.title ?? 'ACTION', text: ev.text, style: 'info' });
      break;
    case 'curse:tick':
      if (ev.title) push({ title: ev.title, text: ev.text ?? '', style: 'curse' });
      break;
    case 'curse:goblin':
      push({ title: ev.title ?? "GOBLIN'S TOUCH", text: ev.text ?? '', style: 'curse' });
      break;
    case 'curse:goblin-end':
      push({ title: ev.title ?? "GOBLIN'S TOUCH ENDED", text: ev.text ?? '', style: 'info' });
      break;
    case 'chaos:dark':
      push({ title: ev.title ?? 'DARK CURSE', text: ev.text ?? '', style: 'chaos' });
      break;
    case 'chaos:undark':
      push({ title: ev.title ?? 'SHADOW PACK REMOVED', text: ev.text ?? '', style: 'info' });
      break;
    case 'chaos:apocalypse':
    case 'chaos:exchange':
    case 'chaos:massdraw':
    case 'chaos:fate':
    case 'chaos:storm':
    case 'chaos:slate':
    case 'chaos:trim':
    case 'chaos:boon':
    case 'chaos:reversal':
    case 'chaos:reality':
      push({ title: ev.title ?? 'CHAOS', text: ev.text ?? '', style: 'chaos' });
      break;
    case 'victory:place':
      push({ title: ev.title ?? 'PLACE', text: ev.text ?? '', style: 'reward' });
      break;
    case 'victory:blocked':
      push({ title: 'VICTORY BLOCKED', text: ev.text ?? '', style: 'bad' });
      break;
    case 'game:ended':
      push({ title: 'MATCH OVER', text: ev.text ?? '', style: 'info' });
      break;
    case 'draw:empty':
      push({ title: ev.title ?? 'DRAW PILE', text: ev.text ?? '', style: 'bad' });
      break;
    case 'turn:pass':
    case 'turn:start':
    case 'draw:voluntary':
    case 'draw:cards':
    case 'draw:forced':
    case 'reward:oracle':
    case 'reward:lucky':
      break;
    default:
      if (ev.title) push({ title: ev.title, text: ev.text ?? '', style: (ev.style as Toast['style']) ?? 'info' });
  }
}

export function useStore(): Store {
  const ctx = useContext(StoreCtx);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}

export { DEFAULT_SETTINGS };
