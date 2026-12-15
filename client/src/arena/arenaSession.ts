import type { Connection } from "../../../shared/net/connection.ts";
import { api } from "../api.ts";
import { LocalConnection, RtcConnection } from "./arenaConnections.ts";
import {
    ARENA_ROUND_INTERVAL,
    ARENA_ROUNDS_TO_WIN,
    type ArenaCtlMsg,
    type ArenaLobbyState,
    type ArenaMode,
    ArenaModeTeamSize,
    type ArenaPlayerInfo,
    type ArenaRoundPlayer,
    type FromWorkerMsg,
    type ToWorkerMsg,
} from "./arenaTypes.ts";

/**
 * Peer to peer arena session.
 *
 * Topology: star. The host player runs the authoritative game (in a web worker) and every guest
 * opens a WebRTC connection to the host. Signaling (room codes + SDP / ICE exchange) goes through
 * the API server (/arena_signal), all the game traffic goes peer to peer.
 *
 * Each peer connection has:
 * - one "ctl" data channel, JSON messages for the lobby (teams, kits, ready, round start)
 * - one "game-N" data channel per round, carrying the regular survev binary game protocol
 */

export interface ArenaSessionEvents {
    onLobby(state: ArenaLobbyState, youId: string): void;
    onStartRound(createConnection: () => Connection, joinToken: string, round: number): void;
    onClosed(reason: string): void;
    onStatus(text: string): void;
}

const ICE_SERVERS_KEY = "survev_arena_ice_servers";

function getIceServers(): RTCIceServer[] {
    try {
        const custom = localStorage.getItem(ICE_SERVERS_KEY);
        if (custom) return JSON.parse(custom);
    } catch {
        // ignore invalid custom servers
    }
    return [{ urls: "stun:stun.l.google.com:19302" }];
}

function randomToken() {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

type SignalMsg =
    | { t: "room"; room: string; peerId: string }
    | { t: "peer"; peerId: string }
    | { t: "peerLeft"; peerId: string }
    | { t: "hostLeft" }
    | { t: "signal"; from: string; data: SignalData }
    | { t: "error"; error: string };

type SignalData =
    | { kind: "sdp"; sdp: RTCSessionDescriptionInit }
    | { kind: "ice"; candidate: RTCIceCandidateInit };

class SignalClient {
    ws: WebSocket;
    onMsg: (msg: SignalMsg) => void = () => {};
    onClose: () => void = () => {};

    constructor(onOpen: () => void) {
        const url = `w${window.location.protocol === "https:" ? "ss" : "s"}://${api.resolveRoomHost()}/arena_signal`;
        this.ws = new WebSocket(url);
        this.ws.onopen = onOpen;
        this.ws.onmessage = (e) => {
            try {
                this.onMsg(JSON.parse(e.data));
            } catch (err) {
                console.error("Invalid arena signal msg", err);
            }
        };
        this.ws.onclose = () => this.onClose();
        this.ws.onerror = () => this.ws.close();
    }

    send(msg: object) {
        if (this.ws.readyState === WebSocket.OPEN) {
            this.ws.send(JSON.stringify(msg));
        }
    }

    signal(to: string, data: SignalData) {
        this.send({ t: "signal", to, data });
    }

    close() {
        this.onClose = () => {};
        this.ws.close();
    }
}

function wirePeerSignaling(pc: RTCPeerConnection, signal: SignalClient, remoteId: string) {
    pc.onicecandidate = (e) => {
        if (e.candidate) {
            signal.signal(remoteId, { kind: "ice", candidate: e.candidate.toJSON() });
        }
    };
}

const signalQueues = new WeakMap<RTCPeerConnection, Promise<void>>();

/**
 * Signaling messages must be applied in order
 * (eg: ICE candidates can't be added before the remote description is set)
 */
function handleSignalData(
    pc: RTCPeerConnection,
    signal: SignalClient,
    remoteId: string,
    data: SignalData,
) {
    const prev = signalQueues.get(pc) ?? Promise.resolve();
    const next = prev
        .then(() => applySignalData(pc, signal, remoteId, data))
        .catch((err) => console.error("Arena signaling error", err));
    signalQueues.set(pc, next);
}

async function applySignalData(
    pc: RTCPeerConnection,
    signal: SignalClient,
    remoteId: string,
    data: SignalData,
) {
    if (data.kind === "sdp") {
        await pc.setRemoteDescription(data.sdp);
        if (data.sdp.type === "offer") {
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            signal.signal(remoteId, { kind: "sdp", sdp: pc.localDescription!.toJSON() });
        }
    } else if (data.kind === "ice") {
        try {
            await pc.addIceCandidate(data.candidate);
        } catch (err) {
            console.warn("Failed to add ICE candidate", err);
        }
    }
}

export abstract class ArenaSession {
    abstract readonly isHost: boolean;
    youId = "";
    state: ArenaLobbyState = {
        room: "",
        mode: "1v1",
        players: [],
        score: [0, 0],
        round: 0,
        phase: "lobby",
    };
    closed = false;

    constructor(readonly events: ArenaSessionEvents) {}

    get you(): ArenaPlayerInfo | undefined {
        return this.state.players.find((p) => p.id === this.youId);
    }

    abstract setKit(kit: string): void;
    abstract setTeam(team: 0 | 1): void;
    abstract setReady(ready: boolean): void;
    abstract close(reason?: string): void;
}

//
// Host
//

interface HostPeer {
    id: string;
    pc: RTCPeerConnection;
    ctl: RTCDataChannel;
}

export class ArenaHostSession extends ArenaSession {
    readonly isHost = true;
    private signal: SignalClient;
    private peers = new Map<string, HostPeer>();
    private worker: Worker;

    private nextConnId = 1;
    private rtcConns = new Map<number, RTCDataChannel>();
    private localConns = new Map<number, LocalConnection>();
    private roundTimeout = 0;

    constructor(events: ArenaSessionEvents, name: string, kit: string, mode: ArenaMode) {
        super(events);
        this.youId = "host";
        this.state.mode = mode;
        this.state.players.push({ id: "host", name, team: 0, kit, ready: true });

        this.worker = new Worker(new URL("./host/hostWorker.ts", import.meta.url), {
            type: "module",
        });
        this.worker.onmessage = (e: MessageEvent<FromWorkerMsg>) => this.onWorkerMsg(e.data);
        this.worker.onerror = (e) => {
            console.error("Arena host worker error", e);
            this.events.onStatus("Host game crashed");
        };

        events.onStatus("Creating room...");
        this.signal = new SignalClient(() => this.signal.send({ t: "host" }));
        this.signal.onMsg = (msg) => this.onSignalMsg(msg);
        this.signal.onClose = () => {
            if (!this.state.room) {
                this.close("Failed to connect to the signaling server");
            }
        };
    }

    private postWorker(msg: ToWorkerMsg, transfer: Transferable[] = []) {
        this.worker.postMessage(msg, transfer);
    }

    private onSignalMsg(msg: SignalMsg) {
        switch (msg.t) {
            case "room":
                this.state.room = msg.room;
                this.events.onStatus("");
                this.broadcastLobby();
                break;
            case "peer":
                this.addPeer(msg.peerId);
                break;
            case "peerLeft":
                // the RTC connection may still be alive, only drop it if it isn't
                if (this.peers.get(msg.peerId)?.pc.connectionState !== "connected") {
                    this.removePeer(msg.peerId);
                }
                break;
            case "signal": {
                const peer = this.peers.get(msg.from);
                if (peer) handleSignalData(peer.pc, this.signal, peer.id, msg.data);
                break;
            }
            case "error":
                this.events.onStatus(`Signaling error: ${msg.error}`);
                break;
        }
    }

    private async addPeer(peerId: string) {
        const pc = new RTCPeerConnection({ iceServers: getIceServers() });
        const ctl = pc.createDataChannel("ctl", { ordered: true });
        const peer: HostPeer = { id: peerId, pc, ctl };
        this.peers.set(peerId, peer);

        wirePeerSignaling(pc, this.signal, peerId);

        pc.onconnectionstatechange = () => {
            if (pc.connectionState === "failed" || pc.connectionState === "closed") {
                this.removePeer(peerId);
            }
        };

        ctl.onmessage = (e) => {
            try {
                this.onCtlMsg(peer, JSON.parse(e.data));
            } catch (err) {
                console.error("Invalid arena ctl msg", err);
            }
        };
        ctl.onclose = () => this.removePeer(peerId);

        pc.ondatachannel = (e) => this.onGameChannel(peer, e.channel);

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        this.signal.signal(peerId, { kind: "sdp", sdp: pc.localDescription!.toJSON() });
    }

    private removePeer(peerId: string) {
        const peer = this.peers.get(peerId);
        if (!peer) return;
        this.peers.delete(peerId);
        peer.pc.close();

        const idx = this.state.players.findIndex((p) => p.id === peerId);
        if (idx !== -1) this.state.players.splice(idx, 1);
        this.broadcastLobby();
    }

    private onCtlMsg(peer: HostPeer, msg: ArenaCtlMsg) {
        const player = this.state.players.find((p) => p.id === peer.id);
        switch (msg.t) {
            case "hello": {
                if (player) return;
                if (this.state.players.length >= ArenaModeTeamSize[this.state.mode] * 2) {
                    this.sendCtl(peer, { t: "kick", reason: "The room is full" });
                    setTimeout(() => this.removePeer(peer.id), 500);
                    return;
                }
                this.state.players.push({
                    id: peer.id,
                    name: String(msg.name).slice(0, 16) || "Player",
                    team: this.smallestTeam(),
                    kit: msg.kit,
                    ready: false,
                });
                break;
            }
            case "setKit":
                if (player) player.kit = msg.kit;
                break;
            case "setTeam":
                if (player && this.state.phase === "lobby" && this.teamHasRoom(msg.team)) {
                    player.team = msg.team;
                    player.ready = false;
                }
                break;
            case "ready":
                if (player) player.ready = !!msg.ready;
                break;
        }
        this.broadcastLobby();
    }

    private onGameChannel(_peer: HostPeer, channel: RTCDataChannel) {
        if (!channel.label.startsWith("game-")) return;
        channel.binaryType = "arraybuffer";
        const connId = this.nextConnId++;

        const open = () => {
            this.rtcConns.set(connId, channel);
            this.postWorker({ t: "open", connId });
        };
        if (channel.readyState === "open") open();
        else channel.onopen = open;

        channel.onmessage = (e) => {
            if (!(e.data instanceof ArrayBuffer)) return;
            this.postWorker({ t: "msg", connId, data: e.data }, [e.data]);
        };
        channel.onclose = () => {
            if (!this.rtcConns.has(connId)) return;
            this.rtcConns.delete(connId);
            this.postWorker({ t: "close", connId });
        };
    }

    private onWorkerMsg(msg: FromWorkerMsg) {
        switch (msg.t) {
            case "send": {
                const channel = this.rtcConns.get(msg.connId);
                if (channel) {
                    if (channel.readyState === "open") channel.send(msg.data);
                    return;
                }
                this.localConns.get(msg.connId)?.receive(msg.data);
                break;
            }
            case "closeConn": {
                const channel = this.rtcConns.get(msg.connId);
                if (channel) {
                    this.rtcConns.delete(msg.connId);
                    if (channel.readyState === "open") {
                        if (msg.reason) channel.send(msg.reason);
                        // give the data some time to be flushed before closing
                        setTimeout(() => channel.close(), 250);
                    }
                    return;
                }
                const local = this.localConns.get(msg.connId);
                if (local) {
                    this.localConns.delete(msg.connId);
                    local.remoteClose(msg.reason);
                }
                break;
            }
            case "roundOver":
                this.onRoundOver(msg.round, msg.winner);
                break;
            case "error":
                console.error("Arena host error:", msg.message);
                break;
        }
    }

    private sendCtl(peer: HostPeer, msg: ArenaCtlMsg) {
        if (peer.ctl.readyState === "open") {
            peer.ctl.send(JSON.stringify(msg));
        }
    }

    private broadcastLobby() {
        for (const peer of this.peers.values()) {
            this.sendCtl(peer, { t: "lobby", state: this.state, you: peer.id });
        }
        this.events.onLobby(this.state, this.youId);
    }

    private teamCount(team: 0 | 1) {
        return this.state.players.filter((p) => p.team === team).length;
    }

    private teamHasRoom(team: 0 | 1) {
        return this.teamCount(team) < ArenaModeTeamSize[this.state.mode];
    }

    private smallestTeam(): 0 | 1 {
        return this.teamCount(0) <= this.teamCount(1) ? 0 : 1;
    }

    //
    // Host only actions
    //

    setMode(mode: ArenaMode) {
        if (this.state.phase !== "lobby") return;
        this.state.mode = mode;
        // move players around if a team got too big
        const size = ArenaModeTeamSize[mode];
        for (const team of [0, 1] as const) {
            const players = this.state.players.filter((p) => p.team === team);
            for (let i = size; i < players.length; i++) {
                const other = team === 0 ? 1 : 0;
                if (this.teamHasRoom(other)) players[i].team = other;
            }
        }
        this.broadcastLobby();
    }

    movePlayer(id: string, team: 0 | 1) {
        const player = this.state.players.find((p) => p.id === id);
        if (!player || this.state.phase !== "lobby" || player.team === team) return;
        if (!this.teamHasRoom(team)) return;
        player.team = team;
        this.broadcastLobby();
    }

    canStart(): string | true {
        const size = ArenaModeTeamSize[this.state.mode];
        if (this.teamCount(0) !== size || this.teamCount(1) !== size) {
            return `Each team needs ${size} player${size > 1 ? "s" : ""}`;
        }
        if (this.state.players.some((p) => !p.ready)) {
            return "Waiting for everyone to be ready";
        }
        return true;
    }

    startMatch() {
        if (this.canStart() !== true) return;
        if (this.state.phase !== "lobby" && this.state.phase !== "finished") return;
        this.state.score = [0, 0];
        this.state.round = 0;
        this.state.winner = undefined;
        this.state.lastRoundWinner = undefined;
        this.startRound();
    }

    backToLobby() {
        clearTimeout(this.roundTimeout);
        this.postWorker({ t: "stop" });
        this.state.phase = "lobby";
        this.state.score = [0, 0];
        this.state.round = 0;
        this.state.winner = undefined;
        for (const p of this.state.players) {
            if (p.id !== "host") p.ready = false;
        }
        this.broadcastLobby();
    }

    private startRound() {
        // a team lost all its players, the other team takes the match
        for (const team of [0, 1] as const) {
            if (this.teamCount(team) === 0) {
                this.finishMatch(team === 0 ? 1 : 0);
                return;
            }
        }

        this.state.round++;
        this.state.phase = "playing";
        const round = this.state.round;

        const roundPlayers: ArenaRoundPlayer[] = this.state.players.map((p) => ({
            id: p.id,
            joinToken: randomToken(),
            team: p.team,
            kit: p.kit,
        }));

        this.postWorker({
            t: "startRound",
            mode: this.state.mode,
            round,
            players: roundPlayers,
        });

        this.broadcastLobby();

        for (const rp of roundPlayers) {
            if (rp.id === "host") {
                this.events.onStartRound(() => this.createLocalConnection(), rp.joinToken, round);
                continue;
            }
            const peer = this.peers.get(rp.id);
            if (peer) {
                this.sendCtl(peer, {
                    t: "round",
                    round,
                    joinToken: rp.joinToken,
                    channel: `game-${round}`,
                });
            }
        }
    }

    private createLocalConnection() {
        const connId = this.nextConnId++;
        const conn = new LocalConnection(
            (data) => this.postWorker({ t: "msg", connId, data }, [data]),
            () => {
                if (!this.localConns.has(connId)) return;
                this.localConns.delete(connId);
                this.postWorker({ t: "close", connId });
            },
        );
        this.localConns.set(connId, conn);
        this.postWorker({ t: "open", connId });
        return conn;
    }

    private onRoundOver(round: number, winner: 0 | 1 | -1) {
        if (round !== this.state.round || this.state.phase !== "playing") return;
        if (winner !== -1) this.state.score[winner]++;
        this.state.lastRoundWinner = winner;

        const matchWinner = this.state.score.findIndex((s) => s >= ARENA_ROUNDS_TO_WIN);
        if (matchWinner !== -1) {
            this.finishMatch(matchWinner as 0 | 1);
            return;
        }

        this.state.phase = "intermission";
        this.broadcastLobby();
        this.roundTimeout = window.setTimeout(() => {
            if (this.state.phase === "intermission") this.startRound();
        }, ARENA_ROUND_INTERVAL * 1000);
    }

    private finishMatch(winner: 0 | 1) {
        this.state.phase = "finished";
        this.state.winner = winner;
        this.broadcastLobby();
    }

    //
    // Shared actions
    //

    setKit(kit: string) {
        const you = this.you;
        if (!you) return;
        you.kit = kit;
        this.broadcastLobby();
    }

    setTeam(team: 0 | 1) {
        this.movePlayer("host", team);
    }

    setReady(_ready: boolean) {
        // the host is always ready, it starts the match
    }

    close(reason = "") {
        if (this.closed) return;
        this.closed = true;
        clearTimeout(this.roundTimeout);
        for (const peer of this.peers.values()) {
            this.sendCtl(peer, { t: "kick", reason: "The host closed the room" });
            peer.pc.close();
        }
        this.peers.clear();
        this.signal.close();
        this.worker.terminate();
        for (const local of this.localConns.values()) local.remoteClose();
        this.localConns.clear();
        this.events.onClosed(reason);
    }
}

//
// Guest
//

export class ArenaGuestSession extends ArenaSession {
    readonly isHost = false;
    private signal: SignalClient;
    private pc: RTCPeerConnection;
    private ctl: RTCDataChannel | null = null;
    private connected = false;

    constructor(
        events: ArenaSessionEvents,
        room: string,
        private name: string,
        private kit: string,
    ) {
        super(events);
        this.state.room = room.toUpperCase();

        this.pc = new RTCPeerConnection({ iceServers: getIceServers() });
        this.pc.ondatachannel = (e) => {
            if (e.channel.label === "ctl") this.setupCtl(e.channel);
        };
        this.pc.onconnectionstatechange = () => {
            const state = this.pc.connectionState;
            if (state === "connected") {
                this.connected = true;
            } else if (state === "failed") {
                this.close(
                    "Could not connect to the host (P2P connection failed, a TURN server may be needed)",
                );
            } else if (state === "closed" || (state === "disconnected" && this.connected)) {
                // "disconnected" can recover, give it a moment
                setTimeout(() => {
                    if (this.pc.connectionState !== "connected") this.close("Lost connection to the host");
                }, 5000);
            }
        };

        events.onStatus("Connecting to room...");
        this.signal = new SignalClient(() => this.signal.send({ t: "join", room: this.state.room }));
        wirePeerSignaling(this.pc, this.signal, "host");
        this.signal.onMsg = (msg) => this.onSignalMsg(msg);
        this.signal.onClose = () => {
            if (!this.connected) this.close("Failed to connect to the signaling server");
        };
    }

    private onSignalMsg(msg: SignalMsg) {
        switch (msg.t) {
            case "room":
                this.youId = msg.peerId;
                this.events.onStatus("Connecting to host...");
                break;
            case "signal":
                if (msg.from === "host") handleSignalData(this.pc, this.signal, "host", msg.data);
                break;
            case "hostLeft":
                if (!this.connected) this.close("The host left the room");
                break;
            case "error":
                this.close(
                    msg.error === "room_not_found"
                        ? "Room not found"
                        : msg.error === "room_full"
                        ? "Room is full"
                        : `Error: ${msg.error}`,
                );
                break;
        }
    }

    private setupCtl(channel: RTCDataChannel) {
        this.ctl = channel;
        channel.onopen = () => {
            this.events.onStatus("");
            this.sendCtl({ t: "hello", name: this.name, kit: this.kit });
        };
        channel.onmessage = (e) => {
            try {
                this.onCtlMsg(JSON.parse(e.data));
            } catch (err) {
                console.error("Invalid arena ctl msg", err);
            }
        };
        channel.onclose = () => this.close("Lost connection to the host");
    }

    private onCtlMsg(msg: ArenaCtlMsg) {
        switch (msg.t) {
            case "lobby":
                this.state = msg.state;
                this.youId = msg.you;
                this.events.onLobby(this.state, this.youId);
                break;
            case "round": {
                const label = msg.channel;
                this.events.onStartRound(
                    () => new RtcConnection(this.pc.createDataChannel(label, { ordered: true })),
                    msg.joinToken,
                    msg.round,
                );
                break;
            }
            case "kick":
                this.close(msg.reason);
                break;
        }
    }

    private sendCtl(msg: ArenaCtlMsg) {
        if (this.ctl?.readyState === "open") {
            this.ctl.send(JSON.stringify(msg));
        }
    }

    setKit(kit: string) {
        this.kit = kit;
        this.sendCtl({ t: "setKit", kit });
    }

    setTeam(team: 0 | 1) {
        this.sendCtl({ t: "setTeam", team });
    }

    setReady(ready: boolean) {
        this.sendCtl({ t: "ready", ready });
    }

    close(reason = "") {
        if (this.closed) return;
        this.closed = true;
        this.signal.close();
        this.pc.close();
        this.events.onClosed(reason);
    }
}
