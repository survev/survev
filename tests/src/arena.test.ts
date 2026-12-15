import { describe, expect, test } from "vitest";
import { ARENA_ROUND_COUNTDOWN, type ArenaMode, type ArenaRoundPlayer } from "../../client/src/arena/arenaTypes.ts";
import { ArenaGame } from "../../client/src/arena/host/arenaGame.ts";
import { Config } from "../../server/src/config.ts";
import type { Client } from "../../server/src/game/client.ts";
import type { Player } from "../../server/src/game/objects/player.ts";
import { NoOpSocket } from "../../server/src/game/socket.ts";
import { GameConfig } from "../../shared/gameConfig.ts";
import * as net from "../../shared/net/net.ts";
import { v2 } from "../../shared/utils/v2.ts";
import "./testHelpers.ts";

Config.logging.logDate = false;
Config.logging.debugLogs = false;
Config.logging.infoLogs = false;

function createArena(mode: ArenaMode, kits: string[] = []) {
    const size = { "1v1": 1, "2v2": 2, "3v3": 3 }[mode];
    const players: ArenaRoundPlayer[] = [];
    for (let i = 0; i < size * 2; i++) {
        players.push({
            id: `p${i}`,
            joinToken: `token-${i}`,
            team: i < size ? 0 : 1,
            kit: kits[i] ?? "assault",
        });
    }
    const results: Array<0 | 1 | -1> = [];
    const game = new ArenaGame("arena-test", mode, 1, players, (winner) => results.push(winner));
    return { game, players, results };
}

function join(game: ArenaGame, token: string, name: string): Player {
    const joinMsg = new net.JoinMsg();
    joinMsg.protocol = GameConfig.protocolVersion;
    joinMsg.joinToken = token;
    joinMsg.name = name;
    const stream = new net.MsgStream(new ArrayBuffer(8192));
    stream.serializeMsg(net.MsgType.Join, joinMsg);
    const buf = stream.getBuffer();

    const socket = new NoOpSocket<Client>();
    game.clientBarn.handleMsg(buf.buffer.slice(0, buf.byteLength), socket);
    const client = game.clientBarn.clients.find((c) => c.socket === socket);
    expect(client?.player).toBeDefined();
    return client!.player!;
}

function joinAll(game: ArenaGame, players: ArenaRoundPlayer[]) {
    return players.map((p) => join(game, p.joinToken, p.id));
}

function kill(player: Player, source: Player) {
    for (let i = 0; i < 4 && !player.dead; i++) {
        player.damage({
            amount: 999,
            damageType: GameConfig.DamageType.Player,
            dir: v2.randomUnit(),
            source,
        });
        player.game.step(0.1);
    }
}

describe("Arena game", () => {
    test("Rejects players without a valid join token", () => {
        const { game } = createArena("1v1");
        const joinMsg = new net.JoinMsg();
        joinMsg.protocol = GameConfig.protocolVersion;
        joinMsg.joinToken = "not-a-token";
        joinMsg.name = "intruder";
        const stream = new net.MsgStream(new ArrayBuffer(8192));
        stream.serializeMsg(net.MsgType.Join, joinMsg);
        const buf = stream.getBuffer();
        const socket = new NoOpSocket<Client>();
        game.clientBarn.handleMsg(buf.buffer.slice(0, buf.byteLength), socket);
        expect(socket.closed()).toBe(true);
        expect(game.playerBarn.players.length).toBe(0);
    });

    test("Gives each player its kit", () => {
        const { game, players } = createArena("1v1", ["marksman", "cqb"]);
        const [a, b] = joinAll(game, players);

        expect(a.weapons[0].type).toBe("mosin");
        expect(a.weapons[1].type).toBe("mp5");
        expect(a.helmet).toBe("helmet02");
        expect(a.chest).toBe("chest02");
        expect(a.invManager.get("762mm")).toBeGreaterThan(0);
        expect(a.invManager.get("healthkit")).toBe(1);

        expect(b.weapons[0].type).toBe("spas12");
        expect(b.weapons[1].type).toBe("vector");
        expect(b.invManager.get("12gauge")).toBeGreaterThan(0);
    });

    test("Teams spawn on opposite sides", () => {
        const { game, players } = createArena("3v3");
        const joined = joinAll(game, players);
        const teamA = joined.slice(0, 3);
        const teamB = joined.slice(3);

        for (const a of teamA) {
            for (const a2 of teamA) {
                expect(v2.distance(a.pos, a2.pos)).toBeLessThan(20);
            }
            for (const b of teamB) {
                expect(v2.distance(a.pos, b.pos)).toBeGreaterThan(40);
            }
        }
        // same group for teammates on team modes
        expect(new Set(teamA.map((p) => p.groupId)).size).toBe(1);
        expect(new Set(teamB.map((p) => p.groupId)).size).toBe(1);
        expect(teamA[0].groupId).not.toBe(teamB[0].groupId);
    });

    test("Waits for every player, then counts down while players are frozen", () => {
        const { game, players } = createArena("2v2");
        const [a] = [join(game, players[0].joinToken, "a")];
        game.step(1);
        expect(game.started).toBe(false);
        expect(game.countdown).toBe(-1);

        for (const p of players.slice(1)) join(game, p.joinToken, p.id);
        game.step(0.2);
        expect(game.countdown).toBeGreaterThan(0);

        const startPos = v2.copy(a.pos);
        a.moveRight = true;
        game.step(0.5);
        expect(v2.distance(a.pos, startPos)).toBeLessThan(0.01);

        game.step(ARENA_ROUND_COUNTDOWN);
        expect(game.started).toBe(true);

        a.moveRight = true;
        game.step(0.5);
        expect(v2.distance(a.pos, startPos)).toBeGreaterThan(1);
    });

    test("Round ends when a team is eliminated", () => {
        const { game, players, results } = createArena("1v1");
        const [a, b] = joinAll(game, players);
        game.step(ARENA_ROUND_COUNTDOWN + 0.5);
        expect(game.started).toBe(true);

        kill(b, a);
        expect(game.over).toBe(true);
        expect(results).toEqual([0]);
    });

    test("Downed players keep the round going on team modes", () => {
        const { game, players, results } = createArena("2v2");
        const [a1, _a2, b1, b2] = joinAll(game, players);
        game.step(ARENA_ROUND_COUNTDOWN + 0.5);

        kill(b1, a1);
        expect(game.over).toBe(false);

        kill(b2, a1);
        game.step(0.5);
        expect(game.over).toBe(true);
        expect(results).toEqual([0]);
    });
});
