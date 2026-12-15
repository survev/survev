import type { Connection } from "../../../shared/net/connection.ts";
import { ArenaGuestSession, ArenaHostSession, type ArenaSession } from "./arenaSession.ts";
import {
    ARENA_ROUND_INTERVAL,
    ARENA_ROUNDS_TO_WIN,
    ArenaKits,
    type ArenaLobbyState,
    type ArenaMode,
    ArenaModeTeamSize,
    type ArenaPlayerInfo,
} from "./arenaTypes.ts";

/**
 * What the arena needs from the main Application
 */
export interface ArenaAppBridge {
    getPlayerName(): string;
    /** true while the game canvas is on screen */
    isInGame(): boolean;
    startRound(createConnection: () => Connection, joinToken: string): void;
    leaveGame(): void;
}

const TEAM_NAMES = ["Blue", "Red"] as const;
const TEAM_COLORS = ["#4a8fe7", "#e74a4a"] as const;
const KIT_KEY = "survev_arena_kit";

const CSS = `
#arena-root { position: fixed; inset: 0; z-index: 1000; pointer-events: none; font-family: "Roboto Condensed", Arial, sans-serif; color: #fff; }
#arena-root .arena-panel-wrap { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; background: rgba(0,0,0,0.55); pointer-events: auto; }
#arena-root .arena-panel { width: min(640px, 94vw); max-height: 92vh; overflow-y: auto; background: rgba(20,20,20,0.92); border-radius: 6px; box-shadow: 0 0 12px rgba(0,0,0,0.6); padding: 18px 20px; }
#arena-root h2 { margin: 0 0 4px; font-size: 26px; text-align: center; letter-spacing: 1px; }
#arena-root .arena-sub { text-align: center; color: #bbb; margin-bottom: 14px; font-size: 14px; }
#arena-root .arena-row { display: flex; gap: 8px; margin: 8px 0; align-items: center; flex-wrap: wrap; }
#arena-root .arena-btn { flex: 1; min-width: 110px; padding: 10px 12px; border: none; border-radius: 5px; cursor: pointer; font-size: 17px; font-weight: bold; color: #fff; background: #50afab; box-shadow: inset 0 -3px rgba(0,0,0,0.25); font-family: inherit; }
#arena-root .arena-btn:hover { filter: brightness(1.1); }
#arena-root .arena-btn:disabled { opacity: 0.45; cursor: default; filter: none; }
#arena-root .arena-btn.green { background: #7aa641; }
#arena-root .arena-btn.grey { background: #555; }
#arena-root .arena-btn.red { background: #b34141; }
#arena-root .arena-btn.small { flex: 0 0 auto; min-width: 54px; font-size: 15px; padding: 6px 10px; }
#arena-root .arena-btn.sel { outline: 3px solid #ffd54a; }
#arena-root input.arena-input, #arena-root select.arena-input { flex: 1; padding: 9px 10px; border-radius: 5px; border: none; font-size: 16px; font-family: inherit; background: #eee; color: #222; min-width: 120px; }
#arena-root .arena-code { font-size: 30px; letter-spacing: 6px; font-weight: bold; text-align: center; background: #000a; border-radius: 5px; padding: 6px; user-select: all; cursor: pointer; }
#arena-root .arena-teams { display: flex; gap: 10px; margin: 12px 0; }
#arena-root .arena-team { flex: 1; background: rgba(255,255,255,0.06); border-radius: 5px; padding: 8px; border-top: 4px solid; min-height: 120px; }
#arena-root .arena-team h3 { margin: 0 0 6px; font-size: 18px; display: flex; justify-content: space-between; align-items: center; }
#arena-root .arena-player { display: flex; justify-content: space-between; align-items: center; padding: 5px 6px; margin: 3px 0; background: rgba(0,0,0,0.35); border-radius: 4px; font-size: 15px; }
#arena-root .arena-player.you { outline: 1px solid #ffd54a; }
#arena-root .arena-player .kit { color: #aaa; font-size: 12px; }
#arena-root .arena-empty { color: #777; font-style: italic; padding: 5px 6px; font-size: 14px; }
#arena-root .arena-status { text-align: center; color: #ffd54a; min-height: 20px; margin: 6px 0; }
#arena-root .arena-error { text-align: center; color: #ff7a7a; margin: 8px 0; }
#arena-root .arena-hud { position: absolute; top: 8px; left: 50%; transform: translateX(-50%); background: rgba(0,0,0,0.5); border-radius: 5px; padding: 4px 14px; font-size: 20px; font-weight: bold; display: flex; gap: 12px; align-items: center; white-space: nowrap; }
#arena-root .arena-hud .you { font-size: 14px; }
#arena-root .arena-hud .round { color: #ddd; font-size: 14px; font-weight: normal; }
#arena-root .arena-banner { position: absolute; bottom: 20%; left: 50%; transform: translateX(-50%); background: rgba(0,0,0,0.65); border-radius: 6px; padding: 14px 26px; text-align: center; pointer-events: auto; }
#arena-root .arena-banner .big { font-size: 34px; font-weight: bold; }
#arena-root .arena-banner .small { font-size: 16px; color: #ccc; margin-top: 4px; }
#arena-root .arena-score { font-size: 42px; font-weight: bold; text-align: center; margin: 6px 0; }
`;

function esc(text: string) {
    return text.replace(/[&<>"']/g, (c) => {
        return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[c]!;
    });
}

function kitName(id: string) {
    return ArenaKits.find((k) => k.id === id)?.name ?? id;
}

export class ArenaUi {
    root: HTMLDivElement;
    session: ArenaSession | null = null;
    /** main menu screen shown while there's no session */
    menuOpen = false;
    status = "";
    error = "";
    intermissionStart = 0;
    private lastRenderKey = "";
    private kit = localStorage.getItem(KIT_KEY) ?? ArenaKits[0].id;
    private createMode: ArenaMode = "1v1";

    constructor(readonly app: ArenaAppBridge) {
        const style = document.createElement("style");
        style.textContent = CSS;
        document.head.appendChild(style);

        this.root = document.createElement("div");
        this.root.id = "arena-root";
        document.body.appendChild(this.root);

        this.root.addEventListener("click", (e) => this.onClick(e));
        this.root.addEventListener("change", (e) => this.onChange(e));
        // don't let the game input handler eat key presses on our inputs
        this.root.addEventListener("keydown", (e) => e.stopPropagation());

        setInterval(() => this.render(), 200);
    }

    open() {
        if (this.session) return;
        this.menuOpen = true;
        this.error = "";
        this.render(true);
    }

    //
    // Session lifecycle
    //

    private createSession(host: boolean, room = "") {
        const events = {
            onLobby: (state: ArenaLobbyState) => {
                if (state.phase === "intermission" && !this.intermissionStart) {
                    this.intermissionStart = performance.now();
                } else if (state.phase !== "intermission") {
                    this.intermissionStart = 0;
                }
                if (state.phase === "lobby" && this.app.isInGame()) {
                    // host went back to the lobby, leave the last round game
                    this.app.leaveGame();
                }
                this.render(true);
            },
            onStartRound: (createConnection: () => Connection, joinToken: string) => {
                this.app.startRound(createConnection, joinToken);
                this.render(true);
            },
            onClosed: (reason: string) => {
                this.session = null;
                this.status = "";
                this.error = reason;
                this.menuOpen = !!reason;
                if (this.app.isInGame()) this.app.leaveGame();
                this.render(true);
            },
            onStatus: (text: string) => {
                this.status = text;
                this.render(true);
            },
        };

        const name = this.app.getPlayerName() || "Player";
        this.error = "";
        this.menuOpen = false;
        this.session = host
            ? new ArenaHostSession(events, name, this.kit, this.createMode)
            : new ArenaGuestSession(events, room, name, this.kit);
        this.render(true);
    }

    leave() {
        if (this.app.isInGame()) this.app.leaveGame();
        if (this.session) {
            this.session.close();
        }
        this.session = null;
        this.menuOpen = false;
        this.error = "";
        this.render(true);
    }

    //
    // Events
    //

    private onClick(e: MouseEvent) {
        const target = (e.target as HTMLElement).closest<HTMLElement>("[data-act]");
        if (!target) return;
        const act = target.dataset.act!;
        const arg = target.dataset.arg ?? "";
        const host = this.session instanceof ArenaHostSession ? this.session : null;

        switch (act) {
            case "close-menu":
                this.menuOpen = false;
                this.error = "";
                break;
            case "create-mode":
                this.createMode = arg as ArenaMode;
                break;
            case "create":
                this.createSession(true);
                break;
            case "join": {
                const input = this.root.querySelector<HTMLInputElement>("#arena-join-code");
                const code = (input?.value ?? "").trim().toUpperCase();
                if (code.length < 4) {
                    this.error = "Enter the room code";
                    break;
                }
                this.createSession(false, code);
                break;
            }
            case "copy-code":
                navigator.clipboard?.writeText(this.session?.state.room ?? "").catch(() => {});
                this.status = "Room code copied!";
                setTimeout(() => {
                    if (this.status === "Room code copied!") this.status = "";
                }, 1500);
                break;
            case "mode":
                host?.setMode(arg as ArenaMode);
                break;
            case "team":
                this.session?.setTeam(Number(arg) as 0 | 1);
                break;
            case "move":
                host?.movePlayer(arg, Number(target.dataset.team) as 0 | 1);
                break;
            case "ready":
                this.session?.setReady(!this.session.you?.ready);
                break;
            case "start":
                host?.startMatch();
                break;
            case "lobby":
                host?.backToLobby();
                break;
            case "leave":
                this.leave();
                break;
            case "quit-round":
                this.app.leaveGame();
                break;
        }
        this.render(true);
    }

    private onChange(e: Event) {
        const target = e.target as HTMLSelectElement;
        if (target.id === "arena-kit") {
            this.kit = target.value;
            localStorage.setItem(KIT_KEY, this.kit);
            this.session?.setKit(this.kit);
        }
    }

    //
    // Rendering
    //

    render(force = false) {
        const inGame = this.app.isInGame();
        const s = this.session;
        const countdown = this.intermissionStart
            ? Math.max(0, Math.ceil(ARENA_ROUND_INTERVAL - (performance.now() - this.intermissionStart) / 1000))
            : 0;
        const key = JSON.stringify([
            inGame,
            this.menuOpen,
            this.status,
            this.error,
            countdown,
            this.createMode,
            this.kit,
            s?.state,
            s?.youId,
        ]);
        if (!force && key === this.lastRenderKey) return;
        // don't rebuild the DOM while the user is typing a room code
        const active = document.activeElement;
        if (!force && active instanceof HTMLInputElement && this.root.contains(active)) return;
        this.lastRenderKey = key;

        if (!s) {
            this.root.innerHTML = this.menuOpen ? this.renderMenu() : "";
            return;
        }

        if (inGame) {
            this.root.innerHTML = this.renderHud(s.state, s.you, countdown);
        } else {
            this.root.innerHTML = this.renderLobby(s, countdown);
        }
    }

    private renderMenu() {
        const modes = (["1v1", "2v2", "3v3"] as ArenaMode[]).map((m) => {
            return `<button class="arena-btn small ${
                this.createMode === m ? "sel" : ""
            }" data-act="create-mode" data-arg="${m}">${m}</button>`;
        }).join("");
        return `
        <div class="arena-panel-wrap"><div class="arena-panel">
            <h2>ARENA</h2>
            <div class="arena-sub">1v1 · 2v2 · 3v3 on small maps. Peer to peer: the room creator hosts the match.</div>
            ${this.error ? `<div class="arena-error">${esc(this.error)}</div>` : ""}
            <div class="arena-row">${this.renderKitSelect()}</div>
            <div class="arena-row"><span>Mode:</span>${modes}</div>
            <div class="arena-row"><button class="arena-btn green" data-act="create">Create room</button></div>
            <div class="arena-row">
                <input id="arena-join-code" class="arena-input" maxlength="8" placeholder="Room code" autocomplete="off" />
                <button class="arena-btn" data-act="join">Join room</button>
            </div>
            <div class="arena-row"><button class="arena-btn grey" data-act="close-menu">Back</button></div>
        </div></div>`;
    }

    private renderKitSelect() {
        const options = ArenaKits.map((k) => {
            return `<option value="${k.id}" ${k.id === this.kit ? "selected" : ""}>${esc(k.name)}</option>`;
        }).join("");
        return `<span>Kit:</span><select id="arena-kit" class="arena-input">${options}</select>`;
    }

    private renderTeam(s: ArenaSession, team: 0 | 1) {
        const state = s.state;
        const size = ArenaModeTeamSize[state.mode];
        const players = state.players.filter((p) => p.team === team);
        const isHost = s instanceof ArenaHostSession;
        const canEdit = state.phase === "lobby";

        let rows = players.map((p) => {
            const move = isHost && canEdit && p.id !== s.youId
                ? `<button class="arena-btn small grey" data-act="move" data-arg="${p.id}" data-team="${
                    team === 0 ? 1 : 0
                }">⇄</button>`
                : "";
            const ready = p.id === "host" ? "HOST" : p.ready ? "✔ READY" : "…";
            return `<div class="arena-player ${p.id === s.youId ? "you" : ""}">
                <span>${esc(p.name)}<br><span class="kit">${esc(kitName(p.kit))}</span></span>
                <span>${ready} ${move}</span>
            </div>`;
        }).join("");
        for (let i = players.length; i < size; i++) {
            rows += `<div class="arena-empty">Empty slot</div>`;
        }

        const you = s.you;
        const join = canEdit && you && you.team !== team && players.length < size
            ? `<button class="arena-btn small" data-act="team" data-arg="${team}">Join</button>`
            : "";

        return `<div class="arena-team" style="border-color:${TEAM_COLORS[team]}">
            <h3><span style="color:${TEAM_COLORS[team]}">${TEAM_NAMES[team]} · ${state.score[team]}</span>${join}</h3>
            ${rows}
        </div>`;
    }

    private renderLobby(s: ArenaSession, countdown: number) {
        const state = s.state;
        const isHost = s instanceof ArenaHostSession;
        const you = s.you;

        let title = "ARENA LOBBY";
        let body = "";
        let actions = "";

        if (state.phase === "lobby") {
            const modes = (["1v1", "2v2", "3v3"] as ArenaMode[]).map((m) => {
                return `<button class="arena-btn small ${
                    state.mode === m ? "sel" : ""
                }" data-act="mode" data-arg="${m}" ${isHost ? "" : "disabled"}>${m}</button>`;
            }).join("");
            body = `
                <div class="arena-row"><span>Mode:</span>${modes}</div>
                <div class="arena-row">${this.renderKitSelect()}</div>`;
            if (isHost) {
                const can = (s as ArenaHostSession).canStart();
                actions = `<button class="arena-btn green" data-act="start" ${
                    can === true ? "" : "disabled"
                }>Start match</button>`;
                if (can !== true) body += `<div class="arena-status">${esc(can)}</div>`;
            } else {
                actions = `<button class="arena-btn ${you?.ready ? "grey" : "green"}" data-act="ready">${
                    you?.ready ? "Not ready" : "Ready"
                }</button>`;
            }
        } else if (state.phase === "playing") {
            title = `ROUND ${state.round}`;
            body = `<div class="arena-status">Round in progress, wait for the next one…</div>`;
        } else if (state.phase === "intermission") {
            title = `ROUND ${state.round} OVER`;
            body = `<div class="arena-status">${this.roundResultText(state)} · next round in ${countdown}s</div>`;
        } else if (state.phase === "finished") {
            const w = state.winner ?? 0;
            title = "MATCH OVER";
            body = `<div class="arena-score" style="color:${TEAM_COLORS[w]}">${TEAM_NAMES[w]} team wins!</div>`;
            actions = isHost
                ? `<button class="arena-btn green" data-act="lobby">Back to lobby</button>`
                : `<div class="arena-status">Waiting for the host…</div>`;
        }

        const roomCode = state.room
            ? `<div class="arena-code" data-act="copy-code" title="Click to copy">${esc(state.room)}</div>
               <div class="arena-sub">Share this code with your friends · first to ${ARENA_ROUNDS_TO_WIN} rounds wins</div>`
            : "";

        return `
        <div class="arena-panel-wrap"><div class="arena-panel">
            <h2>${title}</h2>
            ${roomCode}
            ${this.status ? `<div class="arena-status">${esc(this.status)}</div>` : ""}
            ${body}
            <div class="arena-teams">${this.renderTeam(s, 0)}${this.renderTeam(s, 1)}</div>
            <div class="arena-row">${actions}<button class="arena-btn red" data-act="leave">Leave room</button></div>
        </div></div>`;
    }

    private roundResultText(state: ArenaLobbyState) {
        const w = state.lastRoundWinner;
        if (w === undefined) return "";
        if (w === -1) return "Draw!";
        return `<span style="color:${TEAM_COLORS[w]}">${TEAM_NAMES[w]} team</span> won the round`;
    }

    private renderHud(state: ArenaLobbyState, you: ArenaPlayerInfo | undefined, countdown: number) {
        const hud = `<div class="arena-hud">
            <span style="color:${TEAM_COLORS[0]}">${state.score[0]}</span>
            <span class="round">ROUND ${state.round}${
            you
                ? ` · <span class="you" style="color:${TEAM_COLORS[you.team]}">${
                    TEAM_NAMES[you.team].toUpperCase()
                }</span>`
                : ""
        }</span>
            <span style="color:${TEAM_COLORS[1]}">${state.score[1]}</span>
        </div>`;

        let banner = "";
        if (state.phase === "intermission") {
            banner = `<div class="arena-banner">
                <div class="big">${this.roundResultText(state)}</div>
                <div class="small">${state.score[0]} - ${state.score[1]} · next round in ${countdown}s</div>
            </div>`;
        } else if (state.phase === "finished") {
            const w = state.winner ?? 0;
            const won = you?.team === w;
            banner = `<div class="arena-banner">
                <div class="big" style="color:${TEAM_COLORS[w]}">${won ? "VICTORY" : "DEFEAT"}</div>
                <div class="small">${TEAM_NAMES[w]} team wins ${state.score[w]} - ${state.score[w === 0 ? 1 : 0]}</div>
                <div class="arena-row"><button class="arena-btn small" data-act="quit-round">Continue</button></div>
            </div>`;
        }
        return hud + banner;
    }
}
