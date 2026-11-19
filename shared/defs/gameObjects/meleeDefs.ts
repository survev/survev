import { Rarity } from "../../gameConfig.ts";
import { type DeepPartial, util } from "../../utils/util.ts";
import type { Vec2 } from "../../utils/v2.ts";
import type { BaseLoadoutItem, BaseWeaponDef } from "./itemTypes.ts";

export interface MeleeDef extends BaseWeaponDef, BaseLoadoutItem {
    type: "melee";
    name: string;
    autoAttack: boolean;
    switchDelay: number;
    damage: number;
    obstacleDamage: number;
    cleave?: boolean;
    attack: {
        offset: Vec2;
        rad: number;
        damageTimes: number[];
        cooldownTime: number;
    };
    speed: {
        equip: number;
        attack?: number;
    };
    anim:
        & {
            idlePose: string;
            attackAnims: string[];
        }
        & ({
            deployAnimTime: number;
            deployAnims: string[];
        } | {
            deployAnimTime?: undefined;
            deployAnims?: undefined;
        })
        & ({
            idleAnimTime: number;
            idleAnims: string[];
        } | {
            idleAnimTime?: undefined;
            idleAnims?: undefined;
        });
    sound: {
        swing: string;
        deploy: string;
        playerHit: string;
        playerHit2?: string;
        pickup: string;
        idle?: string;
        bullet?: string;
    };
    worldImg?: MeleeImg;
    hipImg?: MeleeImg;
    reflectSurface?: {
        equipped: {
            p0: Vec2;
            p1: Vec2;
        };
        unequipped: {
            p0: Vec2;
            p1: Vec2;
        };
    };
    armorPiercing?: boolean;
    stonePiercing?: boolean;
}

interface MeleeImg {
    sprite: string;
    pos: Vec2;
    rot: number;
    scale: Vec2;
    tint: number;
    leftHandOntop?: boolean;
    renderOnHand?: boolean;
}

function defineMeleeSkin(baseType: string, params: DeepPartial<MeleeDef>): MeleeDef {
    return util.mergeDeep({}, BaseDefs[baseType], { baseType }, params);
}

const BaseDefs: Record<string, MeleeDef> = {
    fists: {
        name: "Fists",
        type: "melee",
        quality: 0,
        autoAttack: false,
        switchDelay: 0.25,
        damage: 24,
        obstacleDamage: 1,
        attack: {
            offset: {
                x: 1.35,
                y: 0,
            },
            rad: 0.9,
            damageTimes: [0.1],
            cooldownTime: 0.25,
        },
        speed: {
            equip: 1,
        },
        anim: {
            idlePose: "fists",
            attackAnims: ["fists"],
        },
        sound: {
            pickup: "none",
            swing: "punch_swing_01",
            deploy: "stow_weapon_01",
            playerHit: "punch_hit_01",
        },
        lootImg: {
            sprite: "loot-weapon-fists.img",
            scale: 0.3,
            tint: 0xff00,
        },
    },
    knuckles: {
        name: "Knuckles",
        type: "melee",
        quality: 0,
        autoAttack: false,
        switchDelay: 0.25,
        damage: 24,
        obstacleDamage: 1,
        noPotatoSwap: true,
        noDropOnDeath: true,
        attack: {
            offset: {
                x: 1.35,
                y: 0,
            },
            rad: 0.9,
            damageTimes: [0.1],
            cooldownTime: 0.25,
        },
        speed: {
            equip: 1,
            attack: 0,
        },
        anim: {
            idlePose: "fists",
            attackAnims: ["fists", "fists"],
            deployAnims: ["knuckles_spin", "knuckles_slam"],
            deployAnimTime: 0.65,
            idleAnims: ["knuckles_bash"],
            idleAnimTime: 0.7,
        },
        sound: {
            pickup: "frag_pickup_01",
            swing: "punch_swing_01",
            deploy: "knuckles_deploy_01",
            playerHit: "punch_hit_01",
            idle: "knuckles_bash_01",
        },
        lootImg: {
            sprite: "loot-melee-knuckles-rusted.img",
            tint: 0xffffff,
            border: "loot-circle-outer-02.img",
            borderTint: 0xffffff,
            scale: 0.3,
            rot: 0.785,
        },
        worldImg: {
            sprite: "loot-melee-knuckles-rusted.img",
            pos: {
                x: 0,
                y: -27,
            },
            rot: 0.5 * Math.PI,
            scale: {
                x: 0.2,
                y: 0.2,
            },
            tint: 0xffffff,
        },
    },
    karambit: {
        name: "Karambit",
        type: "melee",
        quality: 0,
        autoAttack: false,
        switchDelay: 0.25,
        damage: 24,
        obstacleDamage: 1,
        noPotatoSwap: true,
        noDropOnDeath: true,
        attack: {
            offset: {
                x: 1.35,
                y: 0,
            },
            rad: 0.9,
            damageTimes: [0.1],
            cooldownTime: 0.25,
        },
        speed: {
            equip: 1,
        },
        anim: {
            idlePose: "slash",
            attackAnims: ["slash", "stab"],
            deployAnims: ["karambit_spin", "karambit_rapidSpin"],
            deployAnimTime: 0.65,
            idleAnims: ["karambit_frontSpin", "karambit_backSpin"],
            idleAnimTime: 0.85,
        },
        sound: {
            pickup: "frag_pickup_01",
            swing: "knife_swing_01",
            deploy: "knife_deploy_01",
            playerHit: "knife_hit_01",
        },
        lootImg: {
            sprite: "loot-melee-karambit-rugged.img",
            tint: 0xffffff,
            border: "loot-circle-outer-02.img",
            borderTint: 0xffffff,
            scale: 0.3,
            mirror: true,
            rot: 2.35619,
        },
        worldImg: {
            sprite: "loot-melee-karambit-rugged.img",
            pos: {
                x: 15.5,
                y: -5,
            },
            rot: 0.5 * Math.PI,
            scale: {
                x: 0.35,
                y: 0.35,
            },
            tint: 0xffffff,
        },
    },
    bayonet: {
        name: "Bayonet",
        type: "melee",
        quality: 0,
        autoAttack: false,
        switchDelay: 0.25,
        damage: 24,
        obstacleDamage: 1,
        noPotatoSwap: true,
        noDropOnDeath: true,
        attack: {
            offset: {
                x: 1.35,
                y: 0,
            },
            rad: 0.9,
            damageTimes: [0.1],
            cooldownTime: 0.25,
        },
        speed: {
            equip: 1,
        },
        anim: {
            idlePose: "fists",
            attackAnims: ["cut", "thrust"],
            deployAnims: ["bayonet_unsheathe"],
            deployAnimTime: 0.65,
            idleAnims: ["knife_inspect"],
            idleAnimTime: 1.15,
        },
        sound: {
            pickup: "frag_pickup_01",
            swing: "knife_swing_01",
            deploy: "knife_deploy_01",
            playerHit: "knife_hit_01",
        },
        lootImg: {
            sprite: "loot-melee-bayonet-rugged.img",
            tint: 0xffffff,
            border: "loot-circle-outer-02.img",
            borderTint: 0xffffff,
            scale: 0.3,
            rot: 0.785,
        },
        worldImg: {
            sprite: "loot-melee-bayonet-rugged.img",
            pos: {
                x: -0.5,
                y: -32.5,
            },
            rot: 0.785,
            scale: {
                x: 0.35,
                y: 0.35,
            },
            tint: 0xffffff,
        },
    },
    huntsman: {
        name: "Huntsman",
        type: "melee",
        quality: 0,
        autoAttack: false,
        switchDelay: 0.25,
        damage: 24,
        obstacleDamage: 1,
        noPotatoSwap: true,
        noDropOnDeath: true,
        attack: {
            offset: {
                x: 1.35,
                y: 0,
            },
            rad: 0.9,
            damageTimes: [0.1],
            cooldownTime: 0.25,
        },
        speed: {
            equip: 1,
        },
        anim: {
            idlePose: "fists",
            attackAnims: ["cut", "thrust"],
            deployAnims: ["huntsman_catch"],
            deployAnimTime: 0.675,
            idleAnims: ["knife_inspect"],
            idleAnimTime: 1.15,
        },
        sound: {
            pickup: "frag_pickup_01",
            swing: "knife_swing_01",
            deploy: "knife_deploy_01",
            playerHit: "knife_hit_01",
        },
        lootImg: {
            sprite: "loot-melee-huntsman-rugged.img",
            tint: 0xffffff,
            border: "loot-circle-outer-02.img",
            borderTint: 0xffffff,
            scale: 0.3,
            rot: 0.785,
        },
        worldImg: {
            sprite: "loot-melee-huntsman-rugged.img",
            pos: {
                x: 2.5,
                y: -35.5,
            },
            rot: 0.82,
            scale: {
                x: 0.35,
                y: 0.35,
            },
            tint: 0xffffff,
        },
    },
    bowie: {
        name: "Bowie",
        type: "melee",
        quality: 0,
        autoAttack: false,
        switchDelay: 0.25,
        damage: 24,
        obstacleDamage: 1,
        noPotatoSwap: true,
        noDropOnDeath: true,
        attack: {
            offset: {
                x: 1.35,
                y: 0,
            },
            rad: 0.9,
            damageTimes: [0.1],
            cooldownTime: 0.25,
        },
        speed: {
            equip: 1,
        },
        anim: {
            idlePose: "fists",
            attackAnims: ["cut", "thrust"],
        },
        sound: {
            pickup: "frag_pickup_01",
            swing: "knife_swing_01",
            deploy: "knife_deploy_01",
            playerHit: "knife_hit_01",
        },
        lootImg: {
            sprite: "loot-melee-bowie-vintage.img",
            tint: 0xffffff,
            border: "loot-circle-outer-02.img",
            borderTint: 0xffffff,
            scale: 0.3,
            rot: 0.785,
        },
        worldImg: {
            sprite: "loot-melee-bowie-vintage.img",
            pos: {
                x: -0.5,
                y: -32.5,
            },
            rot: 0.785,
            scale: {
                x: 0.35,
                y: 0.35,
            },
            tint: 0xffffff,
        },
    },
    machete: {
        name: "Machete",
        type: "melee",
        quality: 1,
        cleave: true,
        autoAttack: false,
        switchDelay: 0.25,
        damage: 33,
        obstacleDamage: 1,
        noPotatoSwap: true,
        attack: {
            offset: {
                x: 1.5,
                y: 0,
            },
            rad: 1.75,
            damageTimes: [0.12],
            cooldownTime: 0.3,
        },
        speed: {
            equip: 1,
        },
        anim: {
            idlePose: "machete",
            attackAnims: ["cutReverse"],
            deployAnims: ["machete_deploy"],
            deployAnimTime: 0.4,
        },
        sound: {
            pickup: "frag_pickup_01",
            swing: "knife_swing_01",
            deploy: "knife_deploy_01",
            playerHit: "knife_hit_01",
        },
        lootImg: {
            sprite: "loot-melee-machete-taiga.img",
            tint: 0xffffff,
            border: "loot-circle-outer-02.img",
            borderTint: 0xffffff,
            scale: 0.3,
            rot: 0.785,
        },
        worldImg: {
            sprite: "loot-melee-machete-taiga.img",
            pos: {
                x: -2.5,
                y: -48.5,
            },
            rot: 1.885,
            scale: {
                x: 0.35,
                y: 0.35,
            },
            tint: 0xffffff,
        },
    },
    saw: {
        name: "Saw",
        type: "melee",
        quality: 1,
        cleave: true,
        autoAttack: false,
        switchDelay: 0.25,
        damage: 44,
        obstacleDamage: 1,
        noPotatoSwap: true,
        attack: {
            offset: {
                x: 2,
                y: 0,
            },
            rad: 1.75,
            damageTimes: [0.1, 0.5],
            cooldownTime: 0.7,
        },
        speed: {
            equip: 1,
        },
        anim: {
            idlePose: "machete",
            attackAnims: ["sawSwing"],
        },
        sound: {
            pickup: "frag_pickup_01",
            swing: "knife_swing_01",
            deploy: "knife_deploy_01",
            playerHit: "knife_hit_01",
            playerHit2: "saw_hit_01",
        },
        lootImg: {
            sprite: "loot-melee-bonesaw-rusted.img",
            mirror: true,
            tint: 0xffffff,
            border: "loot-circle-outer-02.img",
            borderTint: 0xffffff,
            scale: 0.3,
            rot: 0.785,
        },
        worldImg: {
            sprite: "loot-melee-bonesaw-rusted.img",
            pos: {
                x: -2.5,
                y: -48.5,
            },
            rot: 1.885,
            scale: {
                x: 0.35,
                y: 0.35,
            },
            tint: 0xffffff,
        },
    },
    woodaxe: {
        name: "Wood Axe",
        type: "melee",
        quality: 0,
        armorPiercing: true,
        autoAttack: false,
        switchDelay: 0.25,
        damage: 36,
        obstacleDamage: 1.92,
        attack: {
            offset: {
                x: 1.35,
                y: 0,
            },
            rad: 1,
            damageTimes: [0.18],
            cooldownTime: 0.36,
        },
        speed: {
            equip: 1,
        },
        anim: {
            idlePose: "meleeTwoHanded",
            attackAnims: ["axeSwing"],
            deployAnims: ["meleeTwoHanded_deploy"],
            deployAnimTime: 0.45,
        },
        sound: {
            pickup: "heavy_pickup_01",
            swing: "heavy_swing_01",
            deploy: "stow_weapon_01",
            playerHit: "axe_hit_01",
        },
        lootImg: {
            sprite: "loot-melee-woodaxe.img",
            tint: 0xffffff,
            border: "loot-circle-outer-02.img",
            borderTint: 0xffffff,
            scale: 0.3,
            mirror: true,
            rot: 2.35619,
        },
        worldImg: {
            sprite: "loot-melee-woodaxe.img",
            pos: {
                x: -12.5,
                y: -16,
            },
            rot: 1.2,
            scale: {
                x: 0.35,
                y: 0.35,
            },
            tint: 0xffffff,
            leftHandOntop: true,
        },
    },
    fireaxe: {
        name: "Fire Axe",
        type: "melee",
        quality: 1,
        armorPiercing: true,
        autoAttack: false,
        switchDelay: 0.25,
        damage: 44,
        obstacleDamage: 2.4,
        attack: {
            offset: {
                x: 1.35,
                y: 0,
            },
            rad: 1,
            damageTimes: [0.21],
            cooldownTime: 0.42,
        },
        speed: {
            equip: 1,
        },
        anim: {
            idlePose: "meleeTwoHanded",
            attackAnims: ["axeSwing"],
            deployAnims: ["meleeTwoHanded_deploy"],
            deployAnimTime: 0.45,
        },
        sound: {
            pickup: "heavy_pickup_01",
            swing: "heavy_swing_01",
            deploy: "stow_weapon_01",
            playerHit: "axe_hit_01",
        },
        lootImg: {
            sprite: "loot-melee-fireaxe.img",
            tint: 0xffffff,
            border: "loot-circle-outer-02.img",
            borderTint: 0xffffff,
            scale: 0.3,
            mirror: true,
            rot: 2.35619,
        },
        worldImg: {
            sprite: "loot-melee-fireaxe.img",
            pos: {
                x: -12.5,
                y: -4,
            },
            rot: 1.2,
            scale: {
                x: 0.35,
                y: 0.35,
            },
            tint: 0xffffff,
            leftHandOntop: true,
        },
    },
    katana: {
        name: "Katana",
        type: "melee",
        quality: 0,
        armorPiercing: true,
        cleave: true,
        autoAttack: false,
        switchDelay: 0.25,
        damage: 40,
        obstacleDamage: 1.5,
        attack: {
            offset: {
                x: 1.75,
                y: 0,
            },
            rad: 2,
            damageTimes: [0.2],
            cooldownTime: 0.4,
        },
        speed: {
            equip: 1,
        },
        anim: {
            idlePose: "meleeKatana",
            attackAnims: ["katanaSwing"],
            deployAnims: ["katana_unsheathe_01", "katana_unsheathe_02"],
            deployAnimTime: 0.75,
        },
        sound: {
            pickup: "frag_pickup_01",
            swing: "medium_swing_01",
            deploy: "stow_weapon_01",
            playerHit: "knife_hit_01",
        },
        lootImg: {
            sprite: "loot-melee-katana.img",
            tint: 0xffffff,
            border: "loot-circle-outer-02.img",
            borderTint: 0xffffff,
            scale: 0.3,
            mirror: true,
            rot: 2.35619,
        },
        worldImg: {
            sprite: "loot-melee-katana.img",
            pos: {
                x: 52.5,
                y: -2,
            },
            rot: 3,
            scale: {
                x: 0.35,
                y: 0.35,
            },
            tint: 0xffffff,
            leftHandOntop: true,
        },
    },
    naginata: {
        name: "Naginata",
        type: "melee",
        quality: 1,
        armorPiercing: true,
        cleave: true,
        autoAttack: false,
        switchDelay: 0.25,
        damage: 56,
        obstacleDamage: 1.92,
        attack: {
            offset: {
                x: 3.5,
                y: 0,
            },
            rad: 2,
            damageTimes: [0.27],
            cooldownTime: 0.54,
        },
        speed: {
            equip: 1,
        },
        anim: {
            idlePose: "meleeNaginata",
            attackAnims: ["naginataSwing"],
        },
        sound: {
            pickup: "heavy_pickup_01",
            swing: "heavy_swing_01",
            deploy: "stow_weapon_01",
            playerHit: "axe_hit_01",
        },
        lootImg: {
            sprite: "loot-melee-naginata.img",
            tint: 0xffffff,
            border: "loot-circle-outer-02.img",
            borderTint: 0xffffff,
            scale: 0.3,
            mirror: true,
            rot: 2.35619,
        },
        worldImg: {
            sprite: "loot-melee-naginata.img",
            pos: {
                x: 42.5,
                y: -3,
            },
            rot: 1.9,
            scale: {
                x: 0.35,
                y: 0.35,
            },
            tint: 0xffffff,
            leftHandOntop: true,
        },
    },
    stonehammer: {
        name: "Stone Hammer",
        type: "melee",
        quality: 1,
        armorPiercing: true,
        stonePiercing: true,
        autoAttack: false,
        switchDelay: 0.25,
        damage: 60,
        obstacleDamage: 1.92,
        attack: {
            offset: {
                x: 1.35,
                y: 0,
            },
            rad: 1.25,
            damageTimes: [0.25],
            cooldownTime: 0.5,
        },
        speed: {
            equip: 1,
        },
        anim: {
            idlePose: "meleeTwoHanded",
            attackAnims: ["hammerSwing"],
        },
        sound: {
            pickup: "heavy_pickup_01",
            swing: "heavy_swing_01",
            deploy: "stow_weapon_01",
            playerHit: "hammer_hit_01",
        },
        lootImg: {
            sprite: "loot-melee-stonehammer.img",
            tint: 0xffffff,
            border: "loot-circle-outer-02.img",
            borderTint: 0xffffff,
            scale: 0.3,
            mirror: true,
            rot: 2.35619,
        },
        worldImg: {
            sprite: "loot-melee-stonehammer.img",
            pos: {
                x: -12.5,
                y: -4,
            },
            rot: 1.2,
            scale: {
                x: 0.35,
                y: 0.35,
            },
            tint: 0xffffff,
            leftHandOntop: true,
        },
    },
    iceaxe: {
        name: "Ice Axe",
        type: "melee",
        quality: 1,
        armorPiercing: true,
        stonePiercing: true,
        autoAttack: false,
        switchDelay: 0.25,
        damage: 44,
        obstacleDamage: 2.4,
        attack: {
            offset: {
                x: 1.4,
                y: 0,
            },
            rad: 1.3,
            damageTimes: [0.21],
            cooldownTime: 0.4,
        },
        speed: {
            equip: 1,
        },
        lootImg: {
            sprite: "loot-melee-ice_pick.img",
            tint: 0xffffff,
            border: "loot-circle-outer-02.img",
            borderTint: 0xffffff,
            scale: 0.3,
            mirror: true,
            rot: 2.35619,
        },
        worldImg: {
            sprite: "loot-melee-ice_pick.img",
            pos: {
                x: -12.5,
                y: -10,
            },
            rot: 1.2,
            scale: {
                x: 0.4,
                y: 0.4,
            },
            tint: 0xffffff,
            leftHandOntop: true,
        },
        anim: {
            idlePose: "meleeTwoHanded",
            attackAnims: ["axeSwing"],
        },
        sound: {
            pickup: "heavy_pickup_01",
            swing: "medium_swing_01",
            deploy: "stow_weapon_01",
            playerHit: "knife_hit_01",
        },
    },
    mace: {
        name: "Nightfall",
        type: "melee",
        quality: 1,
        noPotatoSwap: true,
        armorPiercing: true,
        stonePiercing: true,
        cleave: true,
        autoAttack: false,
        switchDelay: 0.25,
        damage: 74,
        obstacleDamage: 2,
        attack: {
            offset: {
                x: 3.75,
                y: 0,
            },
            rad: 3.25,
            damageTimes: [0.325, 0.9],
            cooldownTime: 1.1,
        },
        speed: {
            equip: -0.5,
        },
        anim: {
            idlePose: "mace",
            attackAnims: ["maceSwing"],
        },
        sound: {
            pickup: "heavy_pickup_01",
            swing: "mace_swing_01",
            deploy: "stow_weapon_01",
            playerHit: "axe_hit_01",
        },
        lootImg: {
            sprite: "loot-melee-mace-blue.img",
            tint: 0xffffff,
            border: "loot-circle-outer-02.img",
            borderTint: 0xffffff,
            scale: 0.3,
            mirror: true,
            rot: 2.35619,
        },
        worldImg: {
            sprite: "loot-melee-mace-blue.img",
            pos: {
                x: 0,
                y: -3,
            },
            rot: 1.85,
            scale: {
                x: 0.35,
                y: 0.35,
            },
            tint: 0xffffff,
            leftHandOntop: true,
        },
    },
    hook: {
        name: "Hook",
        type: "melee",
        quality: 1,
        autoAttack: true,
        switchDelay: 0.25,
        damage: 18,
        obstacleDamage: 1,
        attack: {
            offset: {
                x: 1.5,
                y: 0,
            },
            rad: 1,
            damageTimes: [0.075],
            cooldownTime: 0.175,
        },
        speed: {
            equip: 1,
        },
        anim: {
            idlePose: "fists",
            attackAnims: ["hook"],
        },
        sound: {
            pickup: "frag_pickup_01",
            swing: "knife_swing_01",
            deploy: "stow_weapon_01",
            playerHit: "hook_hit_01",
        },
        lootImg: {
            sprite: "loot-melee-hook-silver.img",
            tint: 0xffffff,
            border: "loot-circle-outer-02.img",
            borderTint: 0xffffff,
            scale: 0.3,
            rot: 0.785,
        },
        worldImg: {
            sprite: "loot-melee-hook-silver.img",
            pos: {
                x: 0,
                y: -27,
            },
            rot: 0.5 * Math.PI,
            scale: {
                x: 0.35,
                y: 0.35,
            },
            tint: 0xffffff,
            renderOnHand: true,
        },
    },
    pan: {
        name: "Pan",
        type: "melee",
        quality: 1,
        autoAttack: false,
        switchDelay: 0.25,
        damage: 60,
        obstacleDamage: 0.8,
        attack: {
            offset: {
                x: 2,
                y: 0,
            },
            rad: 1.5,
            damageTimes: [0.15],
            cooldownTime: 0.5,
        },
        speed: {
            equip: 1,
        },
        anim: {
            idlePose: "fists",
            attackAnims: ["pan"],
        },
        sound: {
            pickup: "pan_pickup_01",
            swing: "heavy_swing_01",
            deploy: "pan_pickup_01",
            playerHit: "pan_hit_01",
            bullet: "pan_bullet",
        },
        lootImg: {
            sprite: "loot-melee-pan-black.img",
            tint: 0xffffff,
            border: "loot-circle-outer-02.img",
            borderTint: 0xffffff,
            scale: 0.3,
            rot: -0.785,
        },
        worldImg: {
            sprite: "loot-melee-pan-black-side.img",
            pos: {
                x: 0,
                y: -40,
            },
            rot: 1.125,
            scale: {
                x: 0.35,
                y: 0.35,
            },
            tint: 0xffffff,
        },
        hipImg: {
            sprite: "loot-melee-pan-black-side.img",
            pos: {
                x: -17.25,
                y: 7.5,
            },
            rot: 0.78 * Math.PI,
            scale: {
                x: 0.3,
                y: 0.3,
            },
            tint: 0xffffff,
        },
        reflectSurface: {
            equipped: {
                p0: {
                    x: 2.65,
                    y: -0.125,
                },
                p1: {
                    x: 1.35,
                    y: -0.74,
                },
            },
            unequipped: {
                p0: {
                    x: -0.625,
                    y: -1.2,
                },
                p1: {
                    x: -1.4,
                    y: -0.25,
                },
            },
        },
    },
    shield: {
        name: "Ballistic Shield",
        type: "melee",
        quality: 1,
        armorPiercing: false,
        cleave: false,
        autoAttack: false,
        switchDelay: 0.5,
        damage: 40,
        obstacleDamage: 1.5,
        attack: {
            offset: {
                x: 2.25,
                y: 0.3,
            },
            rad: 1.75,
            damageTimes: [0.1],
            cooldownTime: 1,
        },
        speed: {
            equip: -1,
        },
        anim: {
            idlePose: "shield",
            attackAnims: ["shieldBash"],
        },
        sound: {
            pickup: "heavy_pickup_01",
            swing: "heavy_swing_01",
            deploy: "stow_weapon_01",
            playerHit: "hammer_hit_01",
        },
        lootImg: {
            sprite: "loot-melee-shield-01.img",
            tint: 0xffffff,
            border: "loot-circle-outer-02.img",
            borderTint: 0xffffff,
            scale: 0.3,
            mirror: true,
            rot: 1.5708,
        },
        worldImg: {
            sprite: "loot-melee-shield-held-01.img",
            pos: {
                x: 7,
                y: -20,
            },
            rot: 1.5708,
            scale: {
                x: 0.35,
                y: 0.35,
            },
            tint: 0xffffff,
        },
    },
    spade: {
        name: "Spade",
        type: "melee",
        quality: 1,
        cleave: false,
        autoAttack: false,
        switchDelay: 0.25,
        damage: 40,
        obstacleDamage: 1.3,
        noPotatoSwap: true,
        attack: {
            offset: {
                x: 1.75,
                y: 0,
            },
            rad: 1.5,
            damageTimes: [0.12],
            cooldownTime: 0.3,
        },
        speed: {
            equip: 1,
        },
        anim: {
            idlePose: "fists",
            attackAnims: ["cut", "thrust"],
        },
        sound: {
            pickup: "heavy_pickup_01",
            swing: "knife_swing_01",
            deploy: "stow_weapon_01",
            playerHit: "spade_hit_01",
        },
        lootImg: {
            sprite: "loot-melee-spade-assault.img",
            tint: 0xffffff,
            border: "loot-circle-outer-02.img",
            borderTint: 0xffffff,
            scale: 0.3,
            rot: 0.785,
        },
        worldImg: {
            sprite: "loot-melee-spade-assault.img",
            pos: {
                x: -0.5,
                y: -41.5,
            },
            rot: 1,
            scale: {
                x: 0.35,
                y: 0.35,
            },
            tint: 0xffffff,
        },
    },
    crowbar: {
        name: "Crowbar",
        type: "melee",
        quality: 1,
        cleave: false,
        autoAttack: false,
        switchDelay: 0.25,
        damage: 33,
        obstacleDamage: 1.4,
        attack: {
            offset: {
                x: 1.25,
                y: 0,
            },
            rad: 1.25,
            damageTimes: [0.12],
            cooldownTime: 0.3,
        },
        speed: {
            equip: 1,
        },
        anim: {
            idlePose: "fists",
            attackAnims: ["cut", "cutReverseShort"],
        },
        sound: {
            pickup: "frag_pickup_01",
            swing: "knife_swing_01",
            deploy: "stow_weapon_01",
            playerHit: "crowbar_hit_01",
        },
        lootImg: {
            sprite: "loot-melee-crowbar.img",
            tint: 0xffffff,
            border: "loot-circle-outer-02.img",
            borderTint: 0xffffff,
            scale: 0.3,
            rot: 0.785,
        },
        worldImg: {
            sprite: "loot-melee-crowbar.img",
            pos: {
                x: -1,
                y: -10,
            },
            rot: 1,
            scale: {
                x: 0.35,
                y: 0.35,
            },
            tint: 0xffffff,
        },
    },
    cutlass: {
        name: "Cutlass",
        type: "melee",
        quality: 1,
        cleave: true,
        autoAttack: false,
        switchDelay: 0.25,
        damage: 30,
        obstacleDamage: 1,
        attack: {
            offset: {
                x: 2.25,
                y: 0,
            },
            rad: 1.75,
            damageTimes: [0.1],
            cooldownTime: 0.25,
        },
        speed: {
            equip: 1,
        },
        anim: {
            idlePose: "cutlass",
            attackAnims: ["cutlassCut", "cutlassCutReverse"],
            deployAnims: ["cutlass_unsheathe"],
            deployAnimTime: 0.75,
        },
        sound: {
            pickup: "frag_pickup_01",
            swing: "knife_swing_01",
            deploy: "knife_deploy_01",
            playerHit: "knife_hit_01",
        },
        lootImg: {
            sprite: "loot-melee-cutlass.img",
            tint: 0xffffff,
            border: "loot-circle-outer-02.img",
            borderTint: 0xffffff,
            scale: 0.3,
            rot: 0.9,
        },
        worldImg: {
            sprite: "loot-melee-cutlass.img",
            pos: {
                x: 2.5,
                y: -75,
            },
            rot: 1.885,
            scale: {
                x: 0.325,
                y: 0.325,
            },
            tint: 0xffffff,
            leftHandOntop: true,
        },
    },
};

const SkinDefs: Record<string, MeleeDef> = {
    fists: defineMeleeSkin("fists", {
        name: "Fists",
        rarity: Rarity.Stock,
        lore: "The old one-two.",
    }),
    knuckles_rusted: defineMeleeSkin("knuckles", {
        name: "Knuckles Rusted",
        rarity: Rarity.Uncommon,
        lore: "Rust up for the dust up.",
        noPotatoSwap: false,
        lootImg: {
            sprite: "loot-melee-knuckles-rusted.img",
        },
        worldImg: {
            sprite: "loot-melee-knuckles-rusted.img",
        },
    }),
    knuckles_heroic: defineMeleeSkin("knuckles", {
        name: "Knuckles Heroic",
        rarity: Rarity.Rare,
        lore: "Give 'em a hero sandwich.",
        noPotatoSwap: false,
        lootImg: {
            sprite: "loot-melee-knuckles-heroic.img",
        },
        worldImg: {
            sprite: "loot-melee-knuckles-heroic.img",
        },
    }),
    karambit_borealis: defineMeleeSkin("karambit", {
        name: "Karambit Borealis",
        rarity: Rarity.Epic,
        lore: "Rend the skies asunder.",
        noPotatoSwap: false,
        lootImg: {
            sprite: "loot-melee-karambit-borealis.img",
        },
        worldImg: {
            sprite: "loot-melee-karambit-borealis.img",
        },
    }),
    karambit_rugged: defineMeleeSkin("karambit", {
        name: "Karambit Rugged",
        rarity: Rarity.Rare,
        lore: "What's your favourite knife trick?",
        noPotatoSwap: false,
        lootImg: {
            sprite: "loot-melee-karambit-rugged.img",
        },
        worldImg: {
            sprite: "loot-melee-karambit-rugged.img",
        },
    }),
    karambit_prismatic: defineMeleeSkin("karambit", {
        name: "Karambit Prismatic",
        rarity: Rarity.Epic,
        noPotatoSwap: false,
        lootImg: {
            sprite: "loot-melee-karambit-prismatic.img",
        },
        worldImg: {
            sprite: "loot-melee-karambit-prismatic.img",
        },
    }),
    karambit_drowned: defineMeleeSkin("karambit", {
        name: "Karambit Drowned",
        rarity: Rarity.Epic,
        noPotatoSwap: false,
        lootImg: {
            sprite: "loot-melee-karambit-drowned.img",
        },
        worldImg: {
            sprite: "loot-melee-karambit-drowned.img",
        },
    }),
    bayonet_rugged: defineMeleeSkin("bayonet", {
        name: "Bayonet Rugged",
        rarity: Rarity.Rare,
        lore: "Can't go wrong with the ol' reliable.",
        noPotatoSwap: false,
        lootImg: {
            sprite: "loot-melee-bayonet-rugged.img",
        },
        worldImg: {
            sprite: "loot-melee-bayonet-rugged.img",
        },
    }),
    bayonet_woodland: defineMeleeSkin("bayonet", {
        name: "Bayonet Woodland",
        rarity: Rarity.Epic,
        lore: "The woods have left their mark on a lethal weapon.",
        noPotatoSwap: false,
        lootImg: {
            sprite: "loot-melee-bayonet-woodland.img",
        },
        worldImg: {
            sprite: "loot-melee-bayonet-woodland.img",
        },
    }),
    huntsman_rugged: defineMeleeSkin("huntsman", {
        name: "Huntsman Rugged",
        rarity: Rarity.Rare,
        lore: "Always bet on black.",
        noPotatoSwap: false,
        lootImg: {
            sprite: "loot-melee-huntsman-rugged.img",
        },
        worldImg: {
            sprite: "loot-melee-huntsman-rugged.img",
        },
    }),
    huntsman_burnished: defineMeleeSkin("huntsman", {
        name: "Huntsman Burnished",
        rarity: Rarity.Epic,
        lore: "Bury them with style.",
        noPotatoSwap: false,
        lootImg: {
            sprite: "loot-melee-huntsman-burnished.img",
        },
        worldImg: {
            sprite: "loot-melee-huntsman-burnished.img",
        },
    }),
    bowie_vintage: defineMeleeSkin("bowie", {
        name: "Bowie Vintage",
        rarity: Rarity.Rare,
        noPotatoSwap: false,
        lootImg: { sprite: "loot-melee-bowie-vintage.img" },
        worldImg: {
            sprite: "loot-melee-bowie-vintage.img",
        },
    }),
    bowie_frontier: defineMeleeSkin("bowie", {
        name: "Bowie Frontier",
        rarity: Rarity.Epic,
        noPotatoSwap: false,
        lootImg: {
            sprite: "loot-melee-bowie-frontier.img",
        },
        worldImg: {
            sprite: "loot-melee-bowie-frontier.img",
        },
    }),
    machete_taiga: defineMeleeSkin("machete", {
        name: "UVSR Taiga",
        noPotatoSwap: false,
        lootImg: { sprite: "loot-melee-machete-taiga.img" },
        worldImg: {
            sprite: "loot-melee-machete-taiga.img",
        },
    }),
    kukri_trad: defineMeleeSkin("machete", {
        name: "Tallow's Kukri",
        noPotatoSwap: false,
        lootImg: { sprite: "loot-melee-kukri-trad.img" },
        worldImg: {
            sprite: "loot-melee-kukri-trad.img",
            pos: { x: -0.5, y: -46.5 },
        },
    }),
    bonesaw_rusted: defineMeleeSkin("saw", {
        name: "Bonesaw Rusted",
        noPotatoSwap: false,
        lootImg: {
            sprite: "loot-melee-bonesaw-rusted.img",
        },
        worldImg: {
            sprite: "loot-melee-bonesaw-rusted.img",
        },
    }),
    woodaxe_bloody: defineMeleeSkin("woodaxe", {
        name: "Axe Bloodstained",
        lootImg: {
            sprite: "loot-melee-woodaxe-bloody.img",
        },
        worldImg: {
            sprite: "loot-melee-woodaxe-bloody.img",
        },
    }),
    katana_rusted: defineMeleeSkin("katana", {
        name: "Katana Rusted",
        lootImg: { sprite: "loot-melee-katana-rusted.img" },
        worldImg: {
            sprite: "loot-melee-katana-rusted.img",
        },
    }),
    katana_orchid: defineMeleeSkin("katana", {
        name: "Katana Orchid",
        quality: 1,
        lootImg: { sprite: "loot-melee-katana-orchid.img" },
        worldImg: {
            sprite: "loot-melee-katana-orchid.img",
        },
    }),
    sledgehammer: defineMeleeSkin("stonehammer", {
        name: "Sledgehammer",
        lootImg: { sprite: "loot-melee-sledgehammer.img" },
        worldImg: {
            sprite: "loot-melee-sledgehammer.img",
            pos: { x: -12.5, y: -3.5 },
        },
    }),
    crowbar_scout: defineMeleeSkin("crowbar", {
        name: "Scouting Crowbar",
        lootImg: { sprite: "loot-melee-crowbar-scout.img" },
        worldImg: {
            sprite: "loot-melee-crowbar-scout.img",
        },
    }),
    crowbar_recon: defineMeleeSkin("crowbar", {
        name: "Crowbar Carbon",
        lootImg: { sprite: "loot-melee-crowbar-recon.img" },
        worldImg: {
            sprite: "loot-melee-crowbar-recon.img",
        },
    }),
    kukri_sniper: defineMeleeSkin("machete", {
        name: "Marksman's Recurve",
        noPotatoSwap: false,
        lootImg: { sprite: "loot-melee-kukri-sniper.img" },
        worldImg: {
            sprite: "loot-melee-kukri-sniper.img",
            pos: { x: -0.5, y: -46.5 },
        },
    }),
    bonesaw_healer: defineMeleeSkin("saw", {
        name: "The Separator",
        noPotatoSwap: false,
        lootImg: {
            sprite: "loot-melee-bonesaw-healer.img",
        },
        worldImg: {
            sprite: "loot-melee-bonesaw-healer.img",
        },
    }),
    katana_demo: defineMeleeSkin("katana", {
        name: "Hakai no Katana",
        lootImg: { sprite: "loot-melee-katana-demo.img" },
        worldImg: { sprite: "loot-melee-katana-demo.img" },
    }),
    spade_assault: defineMeleeSkin("spade", {
        name: "Trench Spade",
        noPotatoSwap: false,
    }),
    warhammer_tank: defineMeleeSkin("stonehammer", {
        name: "Panzerhammer",
        damage: 64,
        attack: {
            offset: { x: 1.5, y: 0 },
            rad: 1.75,
            damageTimes: [0.3],
            cooldownTime: 0.6,
        },
        lootImg: {
            sprite: "loot-melee-warhammer-tank.img",
        },
        worldImg: {
            sprite: "loot-melee-warhammer-tank.img",
            pos: { x: -10.5, y: -3 },
        },
    }),
    naginata_daemon: defineMeleeSkin("naginata", {
        name: "Naginata Daemon",
        lootImg: { sprite: "loot-melee-naginata-daemon.img" },
        worldImg: { sprite: "loot-melee-naginata-daemon.img" },
    }),
    mace_red: defineMeleeSkin("mace", {
        lootImg: { sprite: "loot-melee-mace-red.img" },
        worldImg: { sprite: "loot-melee-mace-red.img" },
    }),
    shield_red: defineMeleeSkin("shield", {
        lootImg: { sprite: "loot-melee-shield-02.img" },
        worldImg: { sprite: "loot-melee-shield-held-02.img" },
    }),
    cutlass_gold: defineMeleeSkin("cutlass", {
        name: "Gold Cutlass",
        noPotatoSwap: true,
        damage: 35,
        perk: "pirate",
        lootImg: { sprite: "loot-melee-cutlass-gold.img" },
        worldImg: { sprite: "loot-melee-cutlass-gold.img" },
    }),
};

export const MeleeDefs: Record<string, MeleeDef> = { ...BaseDefs, ...SkinDefs };
