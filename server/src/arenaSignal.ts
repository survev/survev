import type { Hono } from "hono";
import type { UpgradeWebSocket, WSContext } from "hono/ws";
import { getHonoIp } from "./api/apiHelpers.ts";
import { Config } from "./config.ts";
import { ServerLogger } from "./utils/logger.ts";
import { HTTPRateLimit, WebSocketRateLimit } from "./utils/rateLimit.ts";

/**
 * Signaling relay for the peer to peer arena mode.
 *
 * The arena games run on the host player's browser and players connect to it with WebRTC.
 * This server is only used so peers can find each other with a room code and exchange
 * their WebRTC offers / answers / ICE candidates. No game traffic goes through it.
 *
 * Protocol (JSON text messages):
 *  client -> server
 *    { t: "host" }                       create a room, you are the host
 *    { t: "join", room: string }         join a room as a guest
 *    { t: "signal", to: string, data }   relay data to another peer of the room
 *  server -> client
 *    { t: "room", room, peerId }         room created / joined, peerId is your id
 *    { t: "peer", peerId }               (host only) a guest joined the room
 *    { t: "peerLeft", peerId }           (host only) a guest left
 *    { t: "hostLeft" }                   (guests only) the host left, room is closed
 *    { t: "signal", from, data }         data relayed from another peer
 *    { t: "error", error }               room_not_found | room_full | invalid_msg
 */

const MAX_PEERS_PER_ROOM = 6;
const ROOM_CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const ROOM_CODE_LEN = 5;
const MAX_MSG_LEN = 16 * 1024;

interface SignalSocketData {
    ip: string;
    rateLimit: Record<symbol, number>;
    room?: ArenaRoom;
    peerId?: string;
}

type SignalSocket = WSContext<SignalSocketData>;

interface ArenaRoom {
    code: string;
    host: SignalSocket;
    peers: Map<string, SignalSocket>;
    nextPeerId: number;
}

type ClientMsg =
    | { t: "host" }
    | { t: "join"; room: string }
    | { t: "signal"; to: string; data: unknown };

export class ArenaSignalServer {
    logger = new ServerLogger("ArenaSignal");
    rooms = new Map<string, ArenaRoom>();

    init(app: Hono, upgradeWebSocket: UpgradeWebSocket) {
        const server = this;
        const httpRateLimit = new HTTPRateLimit(10, 2000);
        const wsRateLimit = new WebSocketRateLimit(200, 1000, 8);

        app.get(
            "/arena_signal",
            upgradeWebSocket((c) => {
                const ip = getHonoIp(c, Config.apiServer.proxyIPHeader);
                const rateLimited = !ip
                    || httpRateLimit.isRateLimited(ip)
                    || wsRateLimit.isIpRateLimited(ip);

                if (ip) wsRateLimit.ipConnected(ip);

                return {
                    onOpen(_event, ws) {
                        ws.raw = { ip: ip ?? "", rateLimit: {} } satisfies SignalSocketData;
                        if (rateLimited) {
                            ws.close(1008, "rate_limited");
                        }
                    },
                    onMessage(event, ws) {
                        const sock = ws as SignalSocket;
                        if (wsRateLimit.isRateLimited(sock.raw!.rateLimit)) {
                            ws.close(1008, "rate_limited");
                            return;
                        }
                        server.onMsg(sock, event.data);
                    },
                    onClose(_event, ws) {
                        const sock = ws as SignalSocket;
                        server.onClose(sock);
                        if (sock.raw?.ip) wsRateLimit.ipDisconnected(sock.raw.ip);
                    },
                };
            }),
        );
    }

    private send(ws: SignalSocket, msg: object) {
        try {
            ws.send(JSON.stringify(msg));
        } catch (err) {
            this.logger.warn("Failed to send signal msg", err);
        }
    }

    private genRoomCode() {
        for (let attempt = 0; attempt < 100; attempt++) {
            let code = "";
            for (let i = 0; i < ROOM_CODE_LEN; i++) {
                code += ROOM_CODE_CHARS[Math.floor(Math.random() * ROOM_CODE_CHARS.length)];
            }
            if (!this.rooms.has(code)) return code;
        }
        throw new Error("Failed to generate arena room code");
    }

    onMsg(ws: SignalSocket, raw: unknown) {
        if (typeof raw !== "string" || raw.length > MAX_MSG_LEN) {
            this.send(ws, { t: "error", error: "invalid_msg" });
            return;
        }

        let msg: ClientMsg;
        try {
            msg = JSON.parse(raw);
        } catch {
            this.send(ws, { t: "error", error: "invalid_msg" });
            return;
        }

        const data = ws.raw!;

        switch (msg?.t) {
            case "host": {
                if (data.room) return;
                const room: ArenaRoom = {
                    code: this.genRoomCode(),
                    host: ws,
                    peers: new Map(),
                    nextPeerId: 1,
                };
                this.rooms.set(room.code, room);
                data.room = room;
                data.peerId = "host";
                this.send(ws, { t: "room", room: room.code, peerId: "host" });
                this.logger.info(`Room ${room.code} created`);
                break;
            }
            case "join": {
                if (data.room) return;
                const code = String(msg.room ?? "").toUpperCase().trim();
                const room = this.rooms.get(code);
                if (!room) {
                    this.send(ws, { t: "error", error: "room_not_found" });
                    return;
                }
                if (room.peers.size + 1 >= MAX_PEERS_PER_ROOM) {
                    this.send(ws, { t: "error", error: "room_full" });
                    return;
                }
                const peerId = `p${room.nextPeerId++}`;
                room.peers.set(peerId, ws);
                data.room = room;
                data.peerId = peerId;
                this.send(ws, { t: "room", room: room.code, peerId });
                this.send(room.host, { t: "peer", peerId });
                break;
            }
            case "signal": {
                const room = data.room;
                if (!room || typeof msg.to !== "string") return;
                const target = msg.to === "host" ? room.host : room.peers.get(msg.to);
                // guests can only talk to the host
                if (!target || (data.peerId !== "host" && msg.to !== "host")) return;
                this.send(target, { t: "signal", from: data.peerId, data: msg.data });
                break;
            }
            default:
                this.send(ws, { t: "error", error: "invalid_msg" });
        }
    }

    onClose(ws: SignalSocket) {
        const data = ws.raw;
        const room = data?.room;
        if (!room || !data) return;

        if (data.peerId === "host") {
            for (const peer of room.peers.values()) {
                this.send(peer, { t: "hostLeft" });
                if (peer.raw) peer.raw.room = undefined;
            }
            this.rooms.delete(room.code);
            this.logger.info(`Room ${room.code} closed`);
        } else if (data.peerId) {
            room.peers.delete(data.peerId);
            this.send(room.host, { t: "peerLeft", peerId: data.peerId });
        }
        data.room = undefined;
    }
}
