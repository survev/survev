/**
 * Types shared by the arena host (web worker), the arena session (peer to peer) and the arena UI.
 * Kept free of DOM / node imports so the worker can import it too.
 */

export type ArenaMode = "1v1" | "2v2" | "3v3";

export const ArenaModeTeamSize: Record<ArenaMode, number> = {
    "1v1": 1,
    "2v2": 2,
    "3v3": 3,
};

/** Rounds a team needs to win to take the match */
export const ARENA_ROUNDS_TO_WIN = 3;
/** Seconds between the end of a round and the start of the next one */
export const ARENA_ROUND_INTERVAL = 6;
/** Seconds players are frozen at their spawn before the round starts */
export const ARENA_ROUND_COUNTDOWN = 3;

export interface ArenaKit {
    id: string;
    name: string;
    /** primary, secondary, melee */
    weapons: [string, string, string];
    helmet: string;
    chest: string;
    backpack: string;
    scope: string;
    items: Record<string, number>;
}

export const ArenaKits: ArenaKit[] = [
    {
        id: "assault",
        name: "Assault (AK-47 + M870)",
        weapons: ["ak47", "m870", "machete"],
        helmet: "helmet02",
        chest: "chest02",
        backpack: "backpack02",
        scope: "2xscope",
        items: { bandage: 10, healthkit: 1, soda: 2, frag: 1 },
    },
    {
        id: "marksman",
        name: "Marksman (Mosin + MP5)",
        weapons: ["mosin", "mp5", "karambit"],
        helmet: "helmet02",
        chest: "chest02",
        backpack: "backpack02",
        scope: "4xscope",
        items: { bandage: 10, healthkit: 1, painkiller: 1, smoke: 1 },
    },
    {
        id: "cqb",
        name: "CQB (SPAS-12 + Vector)",
        weapons: ["spas12", "vector", "machete"],
        helmet: "helmet02",
        chest: "chest02",
        backpack: "backpack02",
        scope: "1xscope",
        items: { bandage: 10, healthkit: 1, soda: 2, frag: 1 },
    },
    {
        id: "rifle",
        name: "Rifleman (SCAR-H + MP220)",
        weapons: ["scar", "mp220", "karambit"],
        helmet: "helmet02",
        chest: "chest02",
        backpack: "backpack02",
        scope: "2xscope",
        items: { bandage: 10, healthkit: 1, soda: 1, smoke: 1 },
    },
];

export function getArenaKit(id: string): ArenaKit {
    return ArenaKits.find((k) => k.id === id) ?? ArenaKits[0];
}

/** A player slot inside an arena match */
export interface ArenaPlayerInfo {
    /** peer id, "host" for the host */
    id: string;
    name: string;
    /** 0 = team A (blue), 1 = team B (red) */
    team: 0 | 1;
    kit: string;
    ready: boolean;
}

export interface ArenaLobbyState {
    room: string;
    mode: ArenaMode;
    players: ArenaPlayerInfo[];
    score: [number, number];
    round: number;
    phase: "lobby" | "playing" | "intermission" | "finished";
    /** winner of the match when phase is finished */
    winner?: 0 | 1;
    /** winner of the last round */
    lastRoundWinner?: 0 | 1 | -1;
}

//
// Messages sent over the "ctl" RTC data channel (JSON)
//
export type ArenaCtlMsg =
    | { t: "hello"; name: string; kit: string }
    | { t: "lobby"; state: ArenaLobbyState; you: string }
    | { t: "setKit"; kit: string }
    | { t: "setTeam"; team: 0 | 1 }
    | { t: "ready"; ready: boolean }
    | { t: "round"; round: number; joinToken: string; channel: string }
    | { t: "kick"; reason: string };

//
// Messages between the main thread and the host web worker
//
export interface ArenaRoundPlayer {
    id: string;
    joinToken: string;
    team: 0 | 1;
    kit: string;
}

export type ToWorkerMsg =
    | { t: "startRound"; mode: ArenaMode; round: number; players: ArenaRoundPlayer[] }
    | { t: "open"; connId: number }
    | { t: "msg"; connId: number; data: ArrayBuffer }
    | { t: "close"; connId: number }
    | { t: "stop" };

export type FromWorkerMsg =
    | { t: "send"; connId: number; data: ArrayBuffer }
    | { t: "closeConn"; connId: number; reason?: string }
    | { t: "roundOver"; round: number; winner: 0 | 1 | -1 }
    | { t: "error"; message: string };
