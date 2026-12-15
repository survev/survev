/// <reference lib="webworker" />

/**
 * Web worker that runs the authoritative arena game for the P2P host.
 *
 * It plays the same role as server/src/game/gameProcess.ts does on a dedicated server:
 * owns the Game instance, ticks it and moves bytes between the game and the client sockets.
 * The main thread relays the bytes from / to the RTC data channels of each peer
 * (and the host's own local client).
 *
 * Running it on a worker keeps the tick rate stable even when the host tab is on background.
 */

import type { Client } from "../../../../server/src/game/client.ts";
import { ClientSocket } from "../../../../server/src/game/socket.ts";
import type { GameWsDisconnectReason } from "../../../../shared/types/api.ts";
import type { FromWorkerMsg, ToWorkerMsg } from "../arenaTypes.ts";
import { ArenaGame } from "./arenaGame.ts";
import { Config } from "./serverConfig.ts";

declare const self: DedicatedWorkerGlobalScope;

function post(msg: FromWorkerMsg, transfer: Transferable[] = []) {
    self.postMessage(msg, transfer);
}

class WorkerSocket extends ClientSocket<Client> {
    _closed = false;

    constructor(readonly connId: number) {
        super();
    }

    ip(): string {
        return `peer-${this.connId}`;
    }

    closed(): boolean {
        return this._closed;
    }

    send(data: Uint8Array<ArrayBuffer>): void {
        if (this._closed) return;
        // the game reuses its stream buffers, so we need a copy
        const copy = data.slice().buffer;
        post({ t: "send", connId: this.connId, data: copy }, [copy]);
    }

    close(reason?: GameWsDisconnectReason): void {
        if (this._closed) return;
        this._closed = true;
        post({ t: "closeConn", connId: this.connId, reason });
    }
}

let game: ArenaGame | undefined;
const sockets = new Map<number, WorkerSocket>();

function stopGame() {
    if (!game) return;
    game.stop();
    game = undefined;
    sockets.clear();
}

self.onmessage = (e: MessageEvent<ToWorkerMsg>) => {
    const msg = e.data;
    try {
        switch (msg.t) {
            case "startRound": {
                stopGame();
                const round = msg.round;
                game = new ArenaGame(
                    `arena-${round}-${Math.random().toString(16).slice(2)}`,
                    msg.mode,
                    round,
                    msg.players,
                    (winner) => {
                        post({ t: "roundOver", round, winner });
                    },
                );
                break;
            }
            case "open": {
                sockets.set(msg.connId, new WorkerSocket(msg.connId));
                break;
            }
            case "msg": {
                const socket = sockets.get(msg.connId);
                if (!socket || !game) return;
                game.clientBarn.handleMsg(msg.data, socket);
                break;
            }
            case "close": {
                const socket = sockets.get(msg.connId);
                if (!socket) return;
                socket._closed = true;
                sockets.delete(msg.connId);
                game?.clientBarn.handleSocketClose(socket);
                break;
            }
            case "stop": {
                stopGame();
                break;
            }
        }
    } catch (err) {
        console.error(err);
        post({ t: "error", message: String(err) });
    }
};

setInterval(() => {
    if (!game) return;
    if (game.stopped) {
        game = undefined;
        sockets.clear();
        return;
    }
    game.update();
}, 1000 / Config.gameTps);

setInterval(() => {
    game?.netSync();
}, 1000 / Config.netSyncTps);
