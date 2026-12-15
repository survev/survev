import { Game, type JoinTokenData } from "../../../../server/src/game/game.ts";
import type { Group } from "../../../../server/src/game/group.ts";
import type { Player } from "../../../../server/src/game/objects/player.ts";
import { GameObjectDefs } from "../../../../shared/defs/register.ts";
import { GameConfig, TeamMode } from "../../../../shared/gameConfig.ts";
import { util } from "../../../../shared/utils/util.ts";
import { v2, type Vec2 } from "../../../../shared/utils/v2.ts";
import { ARENA_ROUND_COUNTDOWN, type ArenaMode, type ArenaRoundPlayer, getArenaKit } from "../arenaTypes.ts";

type InventoryItem = Parameters<Player["invManager"]["set"]>[0];

const ArenaModeToTeamMode: Record<ArenaMode, TeamMode> = {
    "1v1": TeamMode.Solo,
    "2v2": TeamMode.Duo,
    "3v3": TeamMode.Squad,
};

/** Max seconds to wait for every player to connect before starting anyway */
const JOIN_TIMEOUT = 15;

/**
 * A regular survev Game with arena rules:
 * - Only the players of the match can join (one join token per player)
 * - Each team spawns on opposite sides of a small map with a fixed kit
 * - The round starts when everyone joined, after a short countdown where players are frozen
 * - The round ends when only one team is left alive (or nobody, which is a draw)
 */
export class ArenaGame extends Game {
    readonly arenaPlayers: ArenaRoundPlayer[];
    readonly round: number;

    /** groups for team A and B on team modes */
    private _teamGroups: [Group | undefined, Group | undefined] = [undefined, undefined];
    private _slotByPlayer = new Map<Player, number>();
    private _spawnAngle = Math.random() * Math.PI * 2;

    private _joinTicker = 0;
    countdown = -1;
    private _roundOverSent = false;

    constructor(
        id: string,
        mode: ArenaMode,
        round: number,
        players: ArenaRoundPlayer[],
        readonly onRoundOver: (winner: 0 | 1 | -1) => void,
    ) {
        super(id, {
            mapName: "arena",
            teamMode: ArenaModeToTeamMode[mode],
        });
        this.arenaPlayers = players;
        this.round = round;

        // we control when the round starts
        this.preventStart = true;

        if (this.isTeamMode) {
            this._teamGroups = [
                this.playerBarn.addGroup(false),
                this.playerBarn.addGroup(false),
            ];
        }

        for (let i = 0; i < players.length; i++) {
            const p = players[i];
            const group = this._teamGroups[p.team];
            this.joinTokens.set(p.joinToken, {
                type: "join",
                // tokens stay valid for the whole round so players can reconnect
                expiresAt: Date.now() + 60 * 60 * 1000,
                data: {
                    userId: null,
                    findGameIp: `arena-${p.id}`,
                    arenaSlot: i,
                    groupData: {
                        autoFill: false,
                        playerCount: 1,
                        groupHashToJoin: group?.hash ?? "",
                    },
                },
            });
        }
    }

    getArenaTeam(player: Player): 0 | 1 | undefined {
        const slot = this._slotByPlayer.get(player);
        if (slot === undefined) return undefined;
        return this.arenaPlayers[slot].team;
    }

    override onPlayerJoined(player: Player, joinData: JoinTokenData) {
        const slot = joinData.arenaSlot;
        if (slot === undefined) return;
        const arenaPlayer = this.arenaPlayers[slot];
        this._slotByPlayer.set(player, slot);

        this._moveToTeamSpawn(player, arenaPlayer.team);
        this._giveKit(player, arenaPlayer.kit);
    }

    private _getTeamSpawnCenter(team: 0 | 1): Vec2 {
        const center = this.map.center;
        const dist = (this.map.width - 2 * (this.map.shoreInset + this.map.grassInset)) * 0.36;
        const angle = this._spawnAngle + (team === 0 ? 0 : Math.PI);
        return v2.add(center, v2.mul(v2.create(Math.cos(angle), Math.sin(angle)), dist));
    }

    private _moveToTeamSpawn(player: Player, team: 0 | 1) {
        const spawnCenter = this._getTeamSpawnCenter(team);
        const pos = this.map.getRandomSpawnPos(
            () => v2.add(spawnCenter, util.randomPointInCircle(6)),
            player.group,
            player.team,
        );
        v2.set(player.pos, pos);
        player.layer = 0;
        this.grid.updateObject(player);
        player.setDirty();
    }

    private _giveKit(player: Player, kitId: string) {
        const kit = getArenaKit(kitId);

        player.backpack = kit.backpack;
        player.helmet = kit.helmet;
        player.chest = kit.chest;

        for (const [item, amount] of Object.entries(kit.items)) {
            if (!player.invManager.isValid(item)) continue;
            player.invManager.set(item as InventoryItem, amount);
        }

        if (player.invManager.isValid(kit.scope)) {
            player.invManager.set(kit.scope as InventoryItem, 1);
            player.scope = kit.scope;
        }

        for (let slot = 0; slot < kit.weapons.length; slot++) {
            const type = kit.weapons[slot];
            const def = GameObjectDefs.typeToDefSafe(type);
            if (!def) continue;

            if (def.type === "gun") {
                const ammoType = def.ammo as InventoryItem;
                if (player.invManager.isValid(ammoType)) {
                    player.invManager.set(ammoType, player.invManager.getMaxCapacity(ammoType));
                }
                player.weaponManager.setWeapon(slot, type, def.maxClip);
            } else if (def.type === "melee") {
                player.weaponManager.setWeapon(GameConfig.WeaponSlot.Melee, type, 0);
            }
        }

        player.weaponManager.showNextThrowable();
        player.weaponManager.setCurWeapIndex(GameConfig.WeaponSlot.Primary, true);
        player.inventoryDirty = true;
        player.weapsDirty = true;
        player.zoomDirty = true;
        player.recalculateScale();
        player.setDirty();
    }

    private _freezePlayers() {
        for (const player of this.playerBarn.players) {
            player.moveLeft = false;
            player.moveRight = false;
            player.moveUp = false;
            player.moveDown = false;
            player.touchMoveActive = false;
            player.shootStart = false;
            player.shootHold = false;
        }
    }

    override update(dt?: number) {
        if (this.stopped) return;

        if (!this.started) {
            const step = dt ?? 1 / 100;
            const joined = this._slotByPlayer.size;
            const everyone = joined >= this.arenaPlayers.length;
            this._joinTicker += step;

            if (this.countdown < 0 && joined > 0 && (everyone || this._joinTicker > JOIN_TIMEOUT)) {
                this.countdown = ARENA_ROUND_COUNTDOWN;
            }

            if (this.countdown >= 0) {
                this.countdown -= step;
                if (this.countdown <= 0) {
                    this.started = true;
                    this.gas.advanceGasStage();
                }
            }

            this._freezePlayers();
        }

        super.update(dt);
    }

    override checkGameOver() {
        if (this.over || !this.started) return;

        const aliveTeams = new Set<0 | 1>();
        for (const player of this.playerBarn.livingPlayers) {
            if (player.dead) continue;
            const team = this.getArenaTeam(player);
            if (team !== undefined) aliveTeams.add(team);
        }

        if (aliveTeams.size > 1) return;

        this.over = true;
        const winner: 0 | 1 | -1 = aliveTeams.size === 1 ? [...aliveTeams][0] : -1;

        const winnerPlayer = this.playerBarn.livingPlayers.find((p) => {
            return !p.dead && this.getArenaTeam(p) === winner;
        });
        this.winningTeamId = winnerPlayer?.teamId ?? 0;

        // send win emoji after 1 second
        this.playerBarn.sendWinEmoteTicker = 1;
        // give some time to see the result before the round game closes
        this.stopTicker = 3;

        this.updateData();

        if (!this._roundOverSent) {
            this._roundOverSent = true;
            this.onRoundOver(winner);
        }
    }
}
