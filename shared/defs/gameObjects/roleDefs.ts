import { FactionTeam, HasteType, type InventoryItem } from "../../gameConfig.ts";
import { type DeepPartial, util } from "../../utils/util.ts";
import type { MapIndicatorDef } from "./itemTypes.ts";

type BasicRoleWeapon = {
    type: string;
    ammo: number;
    /** guns only, fill inventory to the max of the respective ammo */
    fillInv?: boolean;
};
/**
 * a role weapon not only needs to be conditionally defined depending on what team the player with the role is,
 * but it also needs to be able to be randomly chosen to satisfy the requirements of certain roles like marksman
 */
type RoleWeapon = BasicRoleWeapon | ((teamcolor: FactionTeam) => BasicRoleWeapon);

export function getTeamWeapon(
    colorToWeaponMap: Record<FactionTeam, BasicRoleWeapon>,
    teamcolor: FactionTeam,
): BasicRoleWeapon {
    return colorToWeaponMap[teamcolor];
}

export function getTeamHelmet(
    colorToHelmetMap: Record<FactionTeam, string>,
    teamcolor: FactionTeam,
) {
    return colorToHelmetMap[teamcolor];
}

type DefaultItems = {
    weapons: [RoleWeapon, RoleWeapon, RoleWeapon, RoleWeapon];
    backpack: string;
    helmet: string | ((teamcolor: FactionTeam) => string);
    chest: string;
    outfit: string | ((teamcolor: FactionTeam) => string);
    noDropOutfit?: boolean;
    inventory: Partial<Record<InventoryItem, number>>;
};

export interface RoleDef {
    type: "role";
    announce: boolean;
    killFeed?: {
        assign?: boolean;
        dead?: boolean;
        color?: string;
    };
    sound: {
        assign?: string;
        dead?: string;
    };

    mapIcon?: {
        alive: string;
        dead?: string;
    };

    assignEffects?: {
        health?: number;
        adrenaline?: number;
        haste?: {
            type: Exclude<HasteType, HasteType.None | HasteType.Count>;
            duration: number;
            speed: number;
        };
        scale?: number;
    };

    defaultItems?: DefaultItems;
    perks?: (string | (() => string))[];
    mapIndicator?: MapIndicatorDef;
    visorImg?: {
        baseSprite: string;
        spriteScale: number;
    };
    guiImg?: string;
    color?: number;
}

export function createDefaultItems(e: DeepPartial<DefaultItems>): DefaultItems {
    const defaultItems: DefaultItems = {
        weapons: [
            { type: "", ammo: 0 },
            { type: "", ammo: 0 },
            { type: "", ammo: 0 },
            { type: "", ammo: 0 },
        ],
        backpack: "",
        helmet: "",
        chest: "",
        outfit: "",
        // perks: [] as Array<{ type: string; droppable?: boolean }>,
        inventory: {
            "9mm": 0,
            "762mm": 0,
            "556mm": 0,
            "12gauge": 0,
            "50AE": 0,
            "308sub": 0,
            flare: 0,
            "45acp": 0,
            frag: 0,
            smoke: 0,
            strobe: 0,
            mirv: 0,
            snowball: 0,
            potato: 0,
            bandage: 0,
            healthkit: 0,
            soda: 0,
            painkiller: 0,
            "1xscope": 1,
            "2xscope": 0,
            "4xscope": 0,
            "8xscope": 0,
            "15xscope": 0,
        },
    };
    return util.mergeDeep(defaultItems, e || {});
}

export const RoleDefs: Record<string, RoleDef> = {
    leader: {
        type: "role",
        announce: true,
        killFeed: { assign: true, dead: true },
        sound: {
            assign: "leader_assigned_01",
            dead: "leader_dead_01",
        },
        mapIcon: {
            alive: "player-star.img",
            dead: "skull-leader.img",
        },
        assignEffects: { health: 100 },
        perks: ["leadership"],
        defaultItems: createDefaultItems({
            weapons: [
                (teamcolor: FactionTeam) =>
                    getTeamWeapon(
                        {
                            [FactionTeam.Red]: { type: "m1014_commander", ammo: 8, fillInv: true },
                            [FactionTeam.Blue]: { type: "an94_commander", ammo: 45, fillInv: true },
                        },
                        teamcolor,
                    ),
                { type: "flare_gun", ammo: 1 },
                (teamcolor: FactionTeam) =>
                    getTeamWeapon(
                        {
                            [FactionTeam.Red]: { type: "machete_taiga", ammo: 0 },
                            [FactionTeam.Blue]: { type: "kukri_trad", ammo: 0 },
                        },
                        teamcolor,
                    ),
                { type: "", ammo: 0 },
            ],
            backpack: "backpack03",
            helmet: "helmet04_leader",
            chest: "chest03",
            outfit: (teamcolor: FactionTeam) =>
                ({
                    [FactionTeam.Red]: "outfitRedLeader",
                    [FactionTeam.Blue]: "outfitBlueLeader",
                })[teamcolor],
            noDropOutfit: true,
            inventory: {
                "8xscope": 1,
                bandage: 10,
                healthkit: 1,
            },
        }),
    },
    captain: {
        type: "role",
        announce: true,
        killFeed: { assign: true },
        sound: { assign: "captain_assigned_01" },
        mapIcon: {
            alive: "player-captain.img",
        },
        assignEffects: {
            health: 100,
            adrenaline: 100,
        },
        perks: ["assume_leadership", "firepower"],
        defaultItems: createDefaultItems({
            weapons: [
                { type: "", ammo: 0 },
                { type: "", ammo: 0 },
                { type: "", ammo: 0 },
                { type: "", ammo: 0 },
            ],
            backpack: "backpack03",
            helmet: "helmet04_captain",
            chest: "chest03",
            outfit: (teamcolor: FactionTeam) =>
                ({
                    [FactionTeam.Red]: "outfitRedLeader",
                    [FactionTeam.Blue]: "outfitBlueLeader",
                })[teamcolor],
            noDropOutfit: true,
            inventory: {
                "8xscope": 1,
                bandage: 10,
                healthkit: 1,
                soda: 2,
            },
        }),
    },
    lieutenant: {
        type: "role",
        announce: true,
        killFeed: { assign: true },
        sound: { assign: "lt_assigned_01" },
        mapIcon: {
            alive: "player-lieutenant.img",
        },
        assignEffects: {
            health: 100,
            adrenaline: 50,
        },
        perks: ["firepower"],
        defaultItems: createDefaultItems({
            weapons: [
                { type: "flare_gun", ammo: 1 },
                (teamcolor: FactionTeam) =>
                    getTeamWeapon(
                        {
                            [FactionTeam.Red]: { type: "m4a1", ammo: 40, fillInv: true },
                            [FactionTeam.Blue]: { type: "grozas", ammo: 40, fillInv: true },
                        },
                        teamcolor,
                    ),
                { type: "spade_assault", ammo: 0 },
                { type: "", ammo: 0 },
            ],
            backpack: "backpack03",
            helmet: "helmet03_lt",
            chest: "chest03",
            inventory: {
                "4xscope": 1,
                bandage: 10,
                healthkit: 1,
                soda: 2,
            },
        }),
    },
    medic: {
        type: "role",
        announce: true,
        killFeed: { assign: true },
        sound: { assign: "medic_assigned_01" },
        mapIcon: {
            alive: "player-medic.img",
            dead: "skull-leader.img",
        },
        assignEffects: { health: 50 },
        perks: ["aoe_heal", "self_revive"],
        defaultItems: createDefaultItems({
            weapons: [
                { type: "", ammo: 0 },
                { type: "", ammo: 0 },
                { type: "bonesaw_rusted", ammo: 0 },
                { type: "smoke", ammo: 0 },
            ],
            backpack: "backpack03",
            helmet: "helmet04_medic",
            chest: "chest03",
            inventory: {
                "4xscope": 1,
                bandage: 30,
                healthkit: 4,
                painkiller: 4,
                soda: 15,
                smoke: 6,
            },
        }),
    },
    marksman: {
        type: "role",
        announce: true,
        killFeed: { assign: true },
        sound: { assign: "marksman_assigned_01" },
        assignEffects: { health: 50 },
        perks: ["targeting"],
        defaultItems: createDefaultItems({
            weapons: [
                { type: "", ammo: 0 },
                (teamcolor: FactionTeam) =>
                    getTeamWeapon(
                        {
                            [FactionTeam.Red]: util.weightedRandom([
                                { type: "l86", ammo: 30, fillInv: true, weight: 0.9 },
                                { type: "scarssr", ammo: 10, fillInv: true, weight: 0.1 },
                            ]),
                            [FactionTeam.Blue]: util.weightedRandom([
                                { type: "svd", ammo: 10, fillInv: true, weight: 0.9 },
                                { type: "scarssr", ammo: 10, fillInv: true, weight: 0.1 },
                            ]),
                        },
                        teamcolor,
                    ),
                { type: "kukri_sniper", ammo: 0 },
                { type: "", ammo: 0 },
            ],
            backpack: "backpack03",
            helmet: "helmet03_marksman",
            chest: "chest03",
            inventory: {
                "8xscope": 1,
                bandage: 5,
            },
        }),
    },
    recon: {
        type: "role",
        announce: true,
        killFeed: { assign: true },
        sound: { assign: "recon_assigned_01" },
        assignEffects: { health: 50 },
        perks: ["small_arms"],
        defaultItems: createDefaultItems({
            weapons: [
                { type: "", ammo: 0 },
                { type: "glock_dual", ammo: 34, fillInv: true },
                { type: "crowbar_recon", ammo: 0 },
                { type: "", ammo: 0 },
            ],
            backpack: "backpack03",
            helmet: "helmet03_recon",
            chest: "chest03",
            inventory: {
                "4xscope": 1,
                soda: 6,
                bandage: 5,
            },
        }),
    },
    grenadier: {
        type: "role",
        announce: true,
        killFeed: { assign: true },
        sound: { assign: "grenadier_assigned_01" },
        assignEffects: { health: 50 },
        perks: ["flak_jacket"],
        defaultItems: createDefaultItems({
            weapons: [
                { type: "", ammo: 0 },
                { type: "saiga", ammo: 5, fillInv: true },
                { type: "katana", ammo: 0 },
                { type: "mirv", ammo: 10 },
            ],
            backpack: "backpack03",
            helmet: "helmet03_grenadier",
            chest: "chest03",
            inventory: {
                mirv: 10,
                frag: 15,
                "4xscope": 1,
                bandage: 5,
            },
        }),
    },
    bugler: {
        type: "role",
        announce: true,
        killFeed: { assign: true },
        sound: { assign: "bugler_assigned_01" },
        assignEffects: { health: 50 },
        perks: ["inspiration", "final_bugle"],
        defaultItems: createDefaultItems({
            weapons: [
                { type: "", ammo: 0 },
                { type: "bugle", ammo: 2 },
                { type: "pan", ammo: 0 },
                { type: "", ammo: 0 },
            ],
            backpack: "backpack03",
            helmet: "helmet03_bugler",
            chest: "chest03",
            inventory: {
                "4xscope": 1,
                bandage: 5,
            },
        }),
    },
    bastion: {
        type: "role",
        announce: true,
        killFeed: { assign: true },
        sound: { assign: "bastion_assigned_01" },
        assignEffects: {
            health: 100,
            adrenaline: 50,
            scale: 0.1,
            haste: {
                type: HasteType.BoostedRevive,
                duration: 2,
                speed: 2.4,
            },
        },
        perks: ["boosted_revive", "smokescreen", "self_revive"],
        defaultItems: createDefaultItems({
            weapons: [
                { type: "", ammo: 0 },
                { type: "m60", ammo: 100, fillInv: true }, // TODO: M60
                (teamcolor: FactionTeam) =>
                    getTeamWeapon(
                        {
                            [FactionTeam.Red]: { type: "shield_red", ammo: 0 },
                            [FactionTeam.Blue]: { type: "shield", ammo: 0 },
                        },
                        teamcolor,
                    ),
                { type: "smoke", ammo: 12 },
            ],
            backpack: "backpack03",
            helmet: "helmet03_bastion",
            chest: "chest04",
            inventory: {
                "4xscope": 1,
                bandage: 15,
                healthkit: 2,
                soda: 5,
                painkiller: 1,
                smoke: 12,
            },
        }),
    },
    last_man: {
        type: "role",
        announce: true,
        killFeed: { assign: true },
        sound: { assign: "last_man_assigned_01" },
        mapIcon: {
            alive: "player-last-man.img",
        },
        assignEffects: {
            health: 100,
            adrenaline: 100,
            haste: {
                type: HasteType.Windwalk,
                duration: 5,
                speed: 4.8,
            },
        },
        perks: [
            "reinforced",
            () =>
                util.weightedRandom([
                    { type: "ap_rounds", weight: 1 },
                    { type: "splinter", weight: 1 },
                ]).type,
            "takedown",
            () =>
                util.weightedRandom([
                    { type: "windwalk", weight: 1 },
                    { type: "field_medic", weight: 1 },
                ]).type,
        ],
        defaultItems: createDefaultItems({
            weapons: [
                { type: "", ammo: 0 },
                (teamcolor: FactionTeam) =>
                    getTeamWeapon(
                        {
                            [FactionTeam.Red]: util.weightedRandom([
                                { type: "m249", ammo: 150, fillInv: true, weight: 1 },
                                { type: "pkp", ammo: 250, fillInv: true, weight: 1 },
                            ]),
                            [FactionTeam.Blue]: util.weightedRandom([
                                { type: "m249", ammo: 150, fillInv: true, weight: 1 },
                                { type: "pkp", ammo: 250, fillInv: true, weight: 1 },
                            ]),
                        },
                        teamcolor,
                    ),
                { type: "", ammo: 0 },
                { type: "mirv", ammo: 10 },
            ],
            backpack: "backpack04",
            helmet: (teamcolor: FactionTeam) =>
                getTeamHelmet(
                    {
                        [FactionTeam.Red]: "helmet04_last_man_red",
                        [FactionTeam.Blue]: "helmet04_last_man_blue",
                    },
                    teamcolor,
                ),
            chest: "chest04",
            inventory: {
                mirv: 8,
                "8xscope": 1,
                bandage: 10,
                healthkit: 1,
                soda: 2,
            },
        }),
    },
    renegade: {
        type: "role",
        announce: true,
        killFeed: { assign: true, dead: true },
        sound: { // TODO
            assign: "last_man_assigned_01",
            dead: "leader_dead_01",
        },
        mapIcon: {
            alive: "player-renegade.img",
        },
        assignEffects: {
            health: 100,
            adrenaline: 100,
            haste: {
                type: HasteType.Takedown,
                duration: 5,
                speed: 4.8,
            },
            scale: 0.325,
        },
        perks: [ // TODO: perks
            "lifeline",
            "windwalk",
            "unstoppable",
        ],
        defaultItems: createDefaultItems({ // TODO: items
            weapons: [
                { type: "", ammo: 0 },
                { type: "", ammo: 0 },
                (teamcolor: FactionTeam) =>
                    getTeamWeapon(
                        {
                            [FactionTeam.Red]: { type: "mace_red", ammo: 0 },
                            [FactionTeam.Blue]: { type: "mace", ammo: 0 },
                        },
                        teamcolor,
                    ),
                { type: "mirv", ammo: 8 },
            ],
            backpack: "backpack03",
            helmet: (teamcolor: FactionTeam) =>
                getTeamHelmet(
                    {
                        [FactionTeam.Red]: "helmet04_renegade_red",
                        [FactionTeam.Blue]: "helmet04_renegade_blue",
                    },
                    teamcolor,
                ),
            chest: "chest04",
            inventory: {
                frag: 12,
                mirv: 8,
                "4xscope": 1,
                "8xscope": 1,
                bandage: 15,
                healthkit: 1,
                soda: 3,
                painkiller: 1,
            },
        }),
    },
    woods_king: {
        type: "role",
        announce: false,
        killFeed: { dead: true, color: "#12ff00" },
        sound: { dead: "leader_dead_01" },
        perks: ["gotw", "windwalk"],
    },
    kill_leader: {
        type: "role",
        announce: false,
        killFeed: { assign: true, dead: true, color: "#ff8400" },
        sound: {
            assign: "leader_assigned_01",
            dead: "leader_dead_01",
        },
    },
    the_hunted: {
        type: "role",
        announce: true,
        killFeed: { assign: true, dead: true, color: "#ff8400" },
        sound: {
            assign: "leader_assigned_01",
            dead: "leader_dead_01",
        },
        mapIndicator: {
            sprite: "player-the-hunted.img",
            tint: 0xff8400,
            pulse: true,
            pulseTint: 0xff8400,
        },
        assignEffects: { adrenaline: 33 },
        perks: ["hunted"],
    },
    healer: {
        type: "role",
        defaultItems: createDefaultItems({
            outfit: "outfitMedic",
            inventory: {
                healthkit: 1,
            },
        }),
        announce: false,
        sound: { assign: "spawn_01" },
        perks: ["field_medic", "combat_stims"],
        visorImg: {
            baseSprite: "player-visor-healer.img",
            spriteScale: 0.3,
        },
        guiImg: "img/gui/role-healer.svg",
        color: 0xaf00af,
    },
    tank: {
        type: "role",
        defaultItems: createDefaultItems({
            outfit: "outfitTank",
            chest: "chest01",
        }),
        announce: false,
        sound: { assign: "spawn_01" },
        perks: ["steelskin", "endless_ammo"],
        visorImg: {
            baseSprite: "player-visor-tank.img",
            spriteScale: 0.3,
        },
        guiImg: "img/gui/role-tank.svg",
        color: 0xd38600,
    },
    sniper: {
        type: "role",
        defaultItems: createDefaultItems({
            outfit: "outfitSniper",
            inventory: {
                "2xscope": 1,
            },
        }),
        announce: false,
        sound: { assign: "spawn_01" },
        perks: ["chambered", "takedown"],
        visorImg: {
            baseSprite: "player-visor-sniper.img",
            spriteScale: 0.3,
        },
        guiImg: "img/gui/role-sniper.svg",
        color: 0x77e8,
    },
    scout: {
        type: "role",
        defaultItems: createDefaultItems({
            outfit: "outfitScout",
            inventory: {
                soda: 1,
            },
        }),
        announce: false,
        sound: { assign: "spawn_01" },
        perks: ["small_arms", "tree_climbing"],
        visorImg: {
            baseSprite: "player-visor-scout.img",
            spriteScale: 0.3,
        },
        guiImg: "img/gui/role-scout.svg",
        color: 0x66a000,
    },
    demo: {
        type: "role",
        defaultItems: createDefaultItems({
            outfit: "outfitDemo",
            backpack: "backpack01",
        }),
        announce: false,
        sound: { assign: "spawn_01" },
        perks: ["amped_explosives", "flak_jacket"],
        visorImg: {
            baseSprite: "player-visor-demo.img",
            spriteScale: 0.3,
        },
        guiImg: "img/gui/role-demo.svg",
        color: 0x670300,
    },
    assault: {
        type: "role",
        defaultItems: createDefaultItems({
            outfit: "outfitAssault",
            inventory: {
                bandage: 5,
            },
        }),
        announce: false,
        sound: { assign: "spawn_01" },
        perks: ["firepower", "bonus_assault"],
        visorImg: {
            baseSprite: "player-visor-assault.img",
            spriteScale: 0.3,
        },
        guiImg: "img/gui/role-assault.svg",
        color: 0xffec17,
    },
    classless: {
        type: "role",
        defaultItems: createDefaultItems({
            outfit: "outfitClassless",
            helmet: "helmet04_classless",
            inventory: {},
        }),
        announce: false,
        sound: { assign: "spawn_01" },
        assignEffects: { health: 33 },
        perks: [],
        visorImg: {
            baseSprite: "player-visor-classless.img",
            spriteScale: 0.3,
        },
    },
};
