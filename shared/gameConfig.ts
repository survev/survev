import type { LootDef } from "./defs/gameObjectDefs.ts";

export enum Action {
    None,
    Reload,
    ReloadAlt,
    UseItem,
    Revive,
    Count,
}

export enum Anim {
    None,
    Melee,
    Cook,
    Throw,
    CrawlForward,
    CrawlBackward,
    Revive,
    DeployMelee,
    IdleMelee,
    Count,
}

export enum DamageType {
    Player,
    Bleeding,
    Gas,
    Airdrop,
    Airstrike,
}

export enum EmoteSlot {
    Top,
    Right,
    Bottom,
    Left,
    Win,
    Death,
    Count,
}

export enum GasMode {
    Inactive,
    Waiting,
    Moving,
}

export enum HasteType {
    None,
    Windwalk,
    Takedown,
    Inspire,
    BoostedInspire,
    BoostedRevive,
    Count,
}

export enum Input {
    MoveLeft,
    MoveRight,
    MoveUp,
    MoveDown,
    Fire,
    Reload,
    Cancel,
    Interact,
    Revive,
    Use,
    Loot,
    EquipPrimary,
    EquipSecondary,
    EquipMelee,
    EquipThrowable,
    EquipFragGrenade,
    EquipSmokeGrenade,
    EquipNextWeap,
    EquipPrevWeap,
    EquipLastWeap,
    EquipOtherGun,
    EquipPrevScope,
    EquipNextScope,
    UseBandage,
    UseHealthKit,
    UseSoda,
    UsePainkiller,
    StowWeapons,
    SwapWeapSlots,
    ToggleMap,
    CycleUIMode,
    EmoteMenu,
    TeamPingMenu,
    Fullscreen,
    HideUI,
    TeamPingSingle,
    Count,
}

export enum MapId {
    Main = 0,
    Desert = 1,
    Woods = 2,
    Faction = 3,
    Potato = 4,
    Savannah = 5,
    Halloween = 6,
    Cobalt = 7,
    Birthday = 8,
    Beach = 9,
    FactionPotato = 10,
}

export enum Plane {
    Airdrop,
    Airstrike,
}

export enum PlayerState {
    Alive,
    Downed,
    Injured,
    Dead,
    Count,
}

export enum WeaponSlot {
    Primary,
    Secondary,
    Melee,
    Throwable,
    Count,
}

export enum Rarity {
    Stock,
    Common,
    Uncommon,
    Rare,
    Epic,
    Mythic,
}

export enum TeamMode {
    Solo = 1,
    Duo = 2,
    Squad = 4,
}

export enum FactionTeam {
    Red = 1,
    Blue = 2,
}

export interface TracerColors {
    regular: number;
    saturated: number;
    chambered?: number;
    apSaturated?: number;
    alphaRate?: number;
    alphaMin?: number;
}

export const GameConfig = {
    // started with 1000 to distinguish us from the original surviv protocol
    // the protocol we originated from was 78
    // remember to bump this every time a serialization function is changed
    // or a definition item added, removed or moved
    protocolVersion: 1030,
    Action,
    Anim,
    DamageType,
    EmoteSlot,
    GasMode,
    HasteType,
    Input,
    MapId,
    Plane,
    PlayerState,
    Rarity,
    TeamMode,
    TeamModeToString: {
        [TeamMode.Solo]: "solo",
        [TeamMode.Duo]: "duo",
        [TeamMode.Squad]: "squad",
    },
    FactionTeam,
    WeaponSlot,
    WeaponType: ["gun", "gun", "melee", "throwable"] as const,
    gas: {
        damageTickRate: 2,
    },
    map: {
        gridSize: 16,
        shoreVariation: 3,
        grassVariation: 2,
    },
    player: {
        radius: 1,
        maxVisualRadius: 3.75,
        maxInteractionRad: 3.5,
        health: 100,
        reviveHealth: 24,
        minActiveTime: 10,
        boostDecay: 0.375,
        boostMoveSpeed: 1.85,
        boostHealAmounts: [0.5, 1.25, 1.5, 1.75],
        boostBreakpoints: [1, 1, 1.5, 0.5],
        scopeDelay: 0.25,
        baseSwitchDelay: 0.25,
        freeSwitchCooldown: 1,
        headshotChance: 0.15,
        moveSpeed: 12,
        waterSpeedPenalty: 3,
        cookSpeedPenalty: 3,
        frozenSpeedPenalty: 3,
        bleedTickRate: 1,
        downedMoveSpeed: 4,
        downedRezMoveSpeed: 2,
        downedDamageBuffer: 0.1, // time buffer after being downed where a player can't take damage
        keepZoomWhileDowned: false,
        reviveDuration: 8,
        reviveRange: 5,
        crawlTime: 0.75,
        teammateSpawnRadius: 5, // radius of circle that teammates spawn inside of, relative to the first player on the team to join
        emoteSoftCooldown: 2,
        emoteHardCooldown: 6,
        emoteThreshold: 6,
        throwableMaxMouseDist: 18,
        cookTime: 0.1,
        throwTime: 0.3,
        meleeHeight: 0.25,
        touchLootRadMult: 1.4,
        medicHealRange: 8,
        medicReviveRange: 6,
        spectateDeadTimeout: 2,
        killLeaderMinKills: 3,
        minSpawnRad: 25,
        perkModeRoleSelectDuration: 20,

        /* STRIP_FROM_PROD_CLIENT:START */
        defaultItems: {
            weapons: [
                { type: "", ammo: 0 },
                { type: "", ammo: 0 },
                { type: "fists", ammo: 0 },
                { type: "", ammo: 0 },
            ],
            outfit: "outfitBase",
            backpack: "backpack00",
            helmet: "",
            chest: "",
            scope: "1xscope",
            perks: [] as Array<{ type: string; droppable?: boolean }>,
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
                tomato: 0,
                coconut: 0,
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
        },
        /* STRIP_FROM_PROD_CLIENT:END */
    },
    defaultEmoteLoadout: [
        "emote_happyface",
        "emote_thumbsup",
        "emote_surviv",
        "emote_sadface",
        "",
        "",
    ],
    airdrop: {
        actionOffset: 0,
        fallTime: 8,
        crushDamage: 100,
        planeVel: 48,
        planeRad: 150,
        soundRangeMult: 2.5,
        soundRangeDelta: 0.25,
        soundRangeMax: 92,
        fallOff: 0,
    },
    airstrike: {
        actionOffset: 0,
        bombJitter: 4,
        bombOffset: 2,
        bombVel: 3,
        bombCount: 20,
        planeVel: 350,
        planeRad: 120,
        soundRangeMult: 18,
        soundRangeDelta: 18,
        soundRangeMax: 48,
        fallOff: 1.25,
    },
    groupColors: [0xffff00, 0xff00ff, 0xffff, 0xff5400],
    teamColors: [0xcc0000, 0x7eff],
    bullet: {
        maxReflect: 3,
        reflectDistDecay: 1.5,
        height: 0.25,
        falloff: true,
    },
    projectile: {
        maxHeight: 5,
    },
    structureLayerCount: 2,
    tracerColors: {
        "9mm": {
            regular: 0xfee2c6,
            saturated: 0xffd9b3,
            chambered: 0xff7f00,
            apSaturated: 0xa54b0b,
            alphaRate: 0.92,
            alphaMin: 0.14,
        } as TracerColors,
        "9mm_suppressed_bonus": {
            regular: 0xfee2c6,
            saturated: 0xffd9b3,
            chambered: 0xff7f00,
            apSaturated: 0xa54b0b,
            alphaRate: 0.96,
            alphaMin: 0.28,
        } as TracerColors,
        "9mm_cursed": {
            regular: 0x130900,
            saturated: 0x130900,
            chambered: 0x130900,
            apSaturated: 0x130900,
            alphaRate: 0.92,
            alphaMin: 0.14,
        } as TracerColors,
        "762mm": {
            regular: 0xc5d6fe,
            saturated: 0xabc4ff,
            chambered: 0x4cff,
            apSaturated: 0x0000c8,
            alphaRate: 0.94,
            alphaMin: 0.2,
        } as TracerColors,
        "12gauge": {
            regular: 0xfedcdc,
            saturated: 0xfedcdc,
            chambered: 0xff0000,
            apSaturated: 0x9f0000,
        } as TracerColors,
        "556mm": {
            regular: 0xa9ff92,
            saturated: 0xa9ff92,
            chambered: 0x36ff00,
            apSaturated: 0x308000,
            alphaRate: 0.92,
            alphaMin: 0.14,
        } as TracerColors,
        "50AE": {
            regular: 0xfff088,
            saturated: 0xfff088,
            chambered: 0xffdf00,
            apSaturated: 0xff8000,
        } as TracerColors,
        "308sub": {
            regular: 0x252b00,
            saturated: 0x465000,
            chambered: 0x131600,
            apSaturated: 0x000a02,
            alphaRate: 0.92,
            alphaMin: 0.07,
        } as TracerColors,
        flare: {
            regular: 0xe2e2e2,
            saturated: 0xe2e2e2,
            chambered: 0xc4c4c4,
            apSaturated: 0xc4c4c4,
        } as TracerColors,
        "45acp": {
            regular: 0xecbeff,
            saturated: 0xe7acff,
            chambered: 0xb500ff,
            apSaturated: 0x470349,
        } as TracerColors,
        shrapnel: {
            regular: 0x333333,
            saturated: 0x333333,
            chambered: 0x660900,
        } as TracerColors,
        frag: { regular: 0xcb0000, saturated: 0xcb0000, apSaturated: 0xcb0000 } as TracerColors,
        invis: { regular: 0, saturated: 0, chambered: 0, apSaturated: 0 } as TracerColors,
    },
    scopeZoomRadius: {
        desktop: {
            "1xscope": 28,
            "2xscope": 36,
            "4xscope": 48,
            "8xscope": 68,
            "15xscope": 104,
        } as Record<string, number>,
        mobile: {
            "1xscope": 32,
            "2xscope": 40,
            "4xscope": 48,
            "8xscope": 64,
            "15xscope": 88,
        } as Record<string, number>,
    },
    bagSizes: {
        "9mm": [120, 240, 330, 420, 510],
        "762mm": [90, 180, 240, 300, 360],
        "556mm": [90, 180, 240, 300, 360],
        "12gauge": [15, 30, 60, 90, 120],
        "50AE": [50, 100, 150, 200, 250],
        "308sub": [20, 40, 55, 70, 85],
        flare: [2, 4, 6, 8, 10],
        "45acp": [90, 180, 240, 300, 360],
        frag: [3, 6, 9, 12, 15],
        smoke: [3, 6, 9, 12, 15],
        strobe: [2, 3, 4, 5, 6],
        mirv: [2, 4, 6, 8, 10],
        snowball: [10, 20, 30, 40, 50],
        potato: [10, 20, 30, 40, 50],
        tomato: [10, 20, 30, 40, 50],
        coconut: [3, 6, 9, 12, 15],
        bandage: [5, 10, 15, 30, 45],
        healthkit: [1, 2, 3, 4, 5],
        soda: [2, 5, 10, 15, 20],
        painkiller: [1, 2, 3, 4, 5],
        "1xscope": [1, 1, 1, 1, 1],
        "2xscope": [1, 1, 1, 1, 1],
        "4xscope": [1, 1, 1, 1, 1],
        "8xscope": [1, 1, 1, 1, 1],
        "15xscope": [1, 1, 1, 1, 1],
    } satisfies Record<string, [number, number, number, number, number]>,
    lootRadius: {
        outfit: 1,
        melee: 1.25,
        gun: 1.25,
        throwable: 1,
        ammo: 1.2,
        heal: 1,
        boost: 1,
        backpack: 1,
        helmet: 1,
        chest: 1,
        scope: 1,
        perk: 1.25,
        xp: 1,
    } as Record<LootDef["type"], number>,
};

export type InventoryItem = keyof (typeof GameConfig)["bagSizes"];
