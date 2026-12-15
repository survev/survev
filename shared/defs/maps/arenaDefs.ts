import { GasMode } from "../../gameConfig.ts";
import { util } from "../../utils/util.ts";
import type { MapDef } from "../mapDefs.ts";
import { Main, type PartialMapDef } from "./baseDefs.ts";

/**
 * Small symmetric-ish map used by the P2P arena mode (1v1 / 2v2 / 3v3).
 *
 * - No rivers, lakes, buildings or planes: just cover (trees, rocks, bushes, crates, barrels)
 * - Fast closing gas so rounds stay short (~1:30 max)
 * - Spawns are decided by the arena game (each team on opposite sides)
 */
export const Arena = util.mergeDeep(
    {},
    Main,
    {
        desc: {
            name: "Arena",
            buttonText: "arena",
        },
        gameMode: {
            maxPlayers: 6,
            killLeaderEnabled: false,
        },
        gameConfig: {
            // no planes on the arena (crates list is kept from the base map but never used)
            planes: {
                timings: [],
            },
            gasStages: [
                { mode: GasMode.Inactive, duration: 0, rad: 0.75, damage: 0 },
                { mode: GasMode.Waiting, duration: 30, rad: 0.32, damage: 4 },
                { mode: GasMode.Moving, duration: 15, rad: 0.32, damage: 4 },
                { mode: GasMode.Waiting, duration: 15, rad: 0.14, damage: 8 },
                { mode: GasMode.Moving, duration: 12, rad: 0.14, damage: 8 },
                { mode: GasMode.Waiting, duration: 10, rad: 0, damage: 14 },
                { mode: GasMode.Moving, duration: 15, rad: 0, damage: 20 },
            ],
        },
        mapGen: {
            map: {
                baseWidth: 112,
                baseHeight: 112,
                scale: { small: 1, large: 1.25 },
                extension: 48,
                shoreInset: 18,
                grassInset: 6,
                rivers: {
                    lakes: [],
                    weights: [{ weight: 1, widths: [] }],
                    spawnCabins: false,
                    masks: [],
                },
            },
            places: [],
            customSpawnRules: {
                locationSpawns: [],
                placeSpawns: [],
            },
            densitySpawns: [
                {
                    stone_01: 520,
                    tree_01: 460,
                    bush_01: 320,
                    crate_01: 140,
                    barrel_01: 110,
                },
            ],
            fixedSpawns: [
                {
                    container_01: 1,
                    container_02: 1,
                },
            ],
            randomSpawns: [],
            spawnReplacements: [{}],
            importantSpawns: [],
        },
    } satisfies PartialMapDef,
) as MapDef;
