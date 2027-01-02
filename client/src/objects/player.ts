import * as PIXI from "pixi.js-legacy";

import type { LootDef } from "../../../shared/defs/gameObjectDefs.ts";
import type { BoostDef, HealDef } from "./../../../shared/defs/gameObjects/gearDefs.ts";
import type { GunDef } from "../../../shared/defs/gameObjects/gunDefs.ts";
import { type MeleeDef } from "../../../shared/defs/gameObjects/meleeDefs.ts";
import type { CookImg, ThrowableDef, ThrowableHandImgKey } from "../../../shared/defs/gameObjects/throwableDefs.ts";
import type { ObstacleDef } from "../../../shared/defs/mapObjects/obstacles/obstacleDefs.ts";
import { GameObjectDefs, MapObjectDefs } from "../../../shared/defs/register.ts";
import {
    Action,
    Anim,
    GameConfig,
    HasteType,
    Input,
    PlayerState,
    type WeaponSlot,
} from "../../../shared/gameConfig.ts";
import type { ObjectData, ObjectType } from "../../../shared/net/objectSerializeFns.ts";
import {
    getPlayerStatusUpdateRate,
    type GroupStatus,
    type LocalDataWithDirty,
    type PlayerInfo,
    type PlayerStatus,
} from "../../../shared/net/updateMsg.ts";
import { coldet } from "../../../shared/utils/coldet.ts";
import { collider } from "../../../shared/utils/collider.ts";
import { collisionHelpers } from "../../../shared/utils/collisionHelpers.ts";
import { math } from "../../../shared/utils/math.ts";
import { assert, util } from "../../../shared/utils/util.ts";
import { v2, type Vec2 } from "../../../shared/utils/v2.ts";
import { Animations, Bones, IdlePoses, Pose } from "../animData.ts";
import type { AudioManager } from "../audioManager.ts";
import type { Camera } from "../camera.ts";
import type { DebugRendererOpts } from "../config.ts";
import { debugLines } from "../debug/debugLines.ts";
import { device } from "../device.ts";
import { errorLogManager } from "../errorLogs.ts";
import type { Ctx } from "../game.ts";
import { helpers } from "../helpers.ts";
import type { InputHandler } from "../input.ts";
import type { InputBinds } from "./../inputBinds.ts";
import type { SoundHandle } from "../lib/createJS.ts";
import type { Map } from "../map.ts";
import type { Renderer } from "../renderer.ts";
import type { UiManager2 } from "../ui/ui2.ts";
import { AbstractObject, Pool } from "./objectPool.ts";
import type { Obstacle } from "./obstacle.ts";
import type { Emitter, EmitterOptions, ParticleBarn } from "./particles.ts";
import { halloweenSpriteMap } from "./projectile.ts";
import { createCasingParticle } from "./shot.ts";

const submergeMaskScaleFactor = 0.1;

function perksEqual(a: Array<{ type: string }>, b: Array<{ type: string }>) {
    if (a.length != b.length) {
        return false;
    }
    for (let i = 0; i < a.length; i++) {
        if (a[i].type != b[i].type) {
            return false;
        }
    }
    return true;
}
function createPlayerNameText() {
    const nameStyle = {
        fontFamily: "Arial",
        fontWeight: "bold",
        fontSize: device.pixelRatio > 1 ? 30 : 22,
        align: "center",
        fill: 65535,
        stroke: 0,
        strokeThickness: 0,
        dropShadow: true,
        dropShadowColor: "#000000",
        dropShadowBlur: 1,
        dropShadowAngle: Math.PI / 3,
        dropShadowDistance: 1,
    } satisfies Partial<PIXI.ITextStyle>;
    const nameText = new PIXI.Text("", nameStyle);
    nameText.anchor.set(0.5, 0.5);
    nameText.scale.set(0.5, 0.5);
    nameText.position.set(0, 30);
    nameText.visible = false;
    return nameText;
}

function createSprite() {
    const sprite = new PIXI.Sprite();
    sprite.texture = PIXI.Texture.EMPTY;
    sprite.anchor.set(0.5, 0.5);
    sprite.scale.set(1, 1);
    sprite.tint = 0xffffff;
    sprite.visible = false;
    return sprite;
}

const desktopZoomRads = Object.values(GameConfig.scopeZoomRadius.desktop);
const mobileZoomRads = Object.values(GameConfig.scopeZoomRadius.mobile);

class Gun {
    gunBarrel = createSprite();
    gunMag = createSprite();

    container = new PIXI.Container();
    magTop = false;

    constructor() {
        this.container.addChild(this.gunBarrel);
        this.container.addChild(this.gunMag);
        this.container.rotation = Math.PI * 0.5;
        this.container.visible = false;
    }

    setVisible(vis: boolean) {
        this.container.visible = vis;
    }

    setType(type: string, t: number) {
        const gunDef = GameObjectDefs.typeToDef(type, "gun");
        const imgDef = gunDef.worldImg;
        this.gunBarrel.texture = PIXI.Texture.from(imgDef.sprite);
        this.gunBarrel.anchor.set(0.5, 1);
        this.gunBarrel.position.set(0, 0);
        this.gunBarrel.scale.set((imgDef.scale.x * 0.5) / t, (imgDef.scale.y * 0.5) / t);

        this.gunBarrel.tint = imgDef.tint;
        this.gunBarrel.visible = true;
        if (imgDef.magImg) {
            const magDef = imgDef.magImg;
            this.gunMag.texture = PIXI.Texture.from(magDef.sprite);
            this.gunMag.anchor.set(0.5, 0.5);
            this.gunMag.position.set(magDef.pos.x / t, magDef.pos.y / t);
            this.gunMag.scale.set(0.25 / t, 0.25 / t);
            this.gunMag.tint = 0xffffff;
            this.gunMag.visible = true;
            if (magDef.top) {
                this.container.addChild(this.gunMag);
            } else {
                this.container.addChildAt(this.gunMag, 0);
            }
        } else {
            this.gunMag.visible = false;
        }

        this.magTop = !!(imgDef.magImg?.top);

        const handOffset = gunDef.isDual ? v2.create(-5.95, 0) : v2.create(-4.25, -1.75);
        if (imgDef.gunOffset) {
            handOffset.x += imgDef.gunOffset.x;
            handOffset.y += imgDef.gunOffset.y;
        }
        this.container.position.set(handOffset.x, handOffset.y);
    }
}

export interface AnimCtx {
    playerBarn: PlayerBarn;
    map: Map;
    audioManager: AudioManager;
    particleBarn: ParticleBarn;
}

export class Player implements AbstractObject {
    __id!: number;
    __type!: ObjectType.Player;
    active!: boolean;

    bodySprite = createSprite();
    chestSprite = createSprite();
    flakSprite = createSprite();
    steelskinSprite = createSprite();
    helmetSprite = createSprite();
    visorSprite = createSprite();
    backpackSprite = createSprite();
    handLSprite = createSprite();
    handRSprite = createSprite();
    footLSprite = createSprite();
    footRSprite = createSprite();
    hipSprite = createSprite();
    gunLSprites = new Gun();
    gunRSprites = new Gun();
    objectLSprite = createSprite();
    objectRSprite = createSprite();
    meleeSprite = createSprite();
    bodySubmergeSprite = createSprite();
    handLSubmergeSprite = createSprite();
    handRSubmergeSprite = createSprite();
    footLSubmergeSprite = createSprite();
    footRSubmergeSprite = createSprite();
    bodyEffectSprite = createSprite();
    patchSprite = createSprite();
    handLContainer = new PIXI.Container();
    handRContainer = new PIXI.Container();

    footLContainer = new PIXI.Container();
    footRContainer = new PIXI.Container();

    bodyContainer = new PIXI.Container();

    container = new PIXI.Container();
    nameText = createPlayerNameText();
    auraContainer = new PIXI.Container();
    auraCircle = createSprite();

    // Anim
    bones: Pose[] = [];
    anim = {
        type: Anim.None,
        data: {} as {
            type: string;
            mirror: boolean;
        },
        seq: -1,
        ticker: 0,
        bones: [] as Array<{
            weight: number;
            pose: Pose;
        }>,
    };

    perks: Array<{
        type: string;
        droppable: boolean;
        isNew: boolean;
    }> = [];

    // Maintain a list of just the perk types as a hasPerk() optimization
    perkTypes: string[] = [];
    perksDirty = false;
    surface: ReturnType<Map["getGroundSurface"]> | null = null;

    wasInWater = false;
    weapTypeOld = "";
    visualsDirty = false;
    stepDistance = 0;
    zoomFast = false;
    playedDryFire = false;
    lastSwapIdx = -1;
    hasteSeq = -1;
    cycleSoundInstance: SoundHandle | null = null;
    actionSoundInstance: SoundHandle | null = null;
    useItemEmitters: Emitter[] = [];
    hasteEmitter: Emitter | null = null;
    passiveHealEmitter: Emitter | null = null;
    adrenalineEmitter: Emitter | null = null;
    visionBoostEmitter: Emitter | null = null;
    injuredEmitter: Emitter | null = null;
    wasDowned = false;

    get dead(): boolean {
        return this.m_netData.m_state == PlayerState.Dead;
    }

    get downed(): boolean {
        return this.m_netData.m_state == PlayerState.Downed;
    }

    get injured(): boolean {
        return this.m_netData.m_state == PlayerState.Injured;
    }
    bleedTicker = 0;
    submersion = 0;
    gunRecoilL = 0;
    gunRecoilR = 0;
    fireDelay = 0;

    throwableState: ThrowableHandImgKey = "equip";
    lastThrowablePickupSfxTicker = 0;

    isNearDoorError = false;
    doorErrorTicker = 0;
    noCeilingRevealTicker = 0;
    frozenTicker = 0;
    updateFrozenImage = true;

    viewAabb = {
        min: v2.create(0, 0),
        max: v2.create(0, 0),
    };

    auraViewFade = 0;
    auraPulseTicker = 0;
    auraPulseDir = 1;

    renderLayer = 0;
    renderZOrd = 18;
    renderZIdx = 0;

    m_action!: {
        type: Action;
        seq: number;
        seqOld: number;
        item: string;
        skin: string;
        targetId: number;
        time: number;
        duration: number;
        throttleCount: number;
        throttleTicker: number;
    };

    m_netData!: {
        m_pos: Vec2;
        m_dir: Vec2;
        m_outfit: string;
        m_backpack: string;
        m_helmet: string;
        m_chest: string;
        m_activeWeapon: string;
        m_layer: number;
        m_state: PlayerState;
        m_animType: Anim;
        m_animSeq: number;
        m_actionType: Action;
        m_actionSeq: number;
        m_wearingPan: boolean;
        m_healEffect: boolean;
        m_adrenalineEffect: boolean;
        m_visionBoostEffect: boolean;
        m_frozen: boolean;
        m_frozenOri: number;
        m_frozenType: string;
        m_hasteType: Exclude<HasteType, HasteType.Count>;
        m_hasteSeq: number;
        m_actionItem: string;
        m_scale: number;
        m_role: string;
        m_perks: Array<{
            type: string;
            droppable: boolean;
        }>;
    };

    m_localData!: {
        m_health: number;
        m_zoom: number;
        m_boost: number;
        m_scope: string;
        m_curWeapIdx: number;
        m_inventory: Record<string, number>;
        m_weapons: Array<{
            type: string;
            ammo: number;
        }>;
        m_spectatorCount: number;
    };

    throwableStatePrev!: string;

    m_rad: number = GameConfig.player.radius;
    m_bodyRad!: number;
    m_pos = v2.create(0, 0);
    m_posOld = v2.create(0, 0);
    m_dir = v2.create(1, 0);
    m_dirOld = v2.create(1, 0);
    m_visualPos = v2.create(0, 0);
    m_visualPosOld = v2.create(0, 0);
    m_visualDir = v2.create(0, 0);
    m_visualDirOld = v2.create(0, 0);
    posInterpTicker = 0;
    dirInterpolationTicker = 0;
    layer = 0;
    isLoadoutAvatar = false;
    playActionStartSfx = true;

    isNew!: boolean;
    wasInsideObstacle!: boolean;
    insideObstacleType!: string;
    lastInsideObstacleTime!: number;
    gunSwitchCooldown!: number;

    constructor() {
        this.bodySprite.addChild(this.bodySubmergeSprite);
        this.handLSprite.addChild(this.handLSubmergeSprite);
        this.handRSprite.addChild(this.handRSubmergeSprite);
        this.footLSprite.addChild(this.footLSubmergeSprite);
        this.footRSprite.addChild(this.footRSubmergeSprite);

        this.handLContainer.addChild(this.gunLSprites.container);
        this.handLContainer.addChild(this.handLSprite);
        this.handLContainer.addChild(this.objectLSprite);

        this.handRContainer.addChild(this.gunRSprites.container);
        this.handRContainer.addChild(this.meleeSprite);
        this.handRContainer.addChild(this.handRSprite);
        this.handRContainer.addChild(this.objectRSprite);

        this.footLContainer.addChild(this.footLSprite);
        this.footRContainer.addChild(this.footRSprite);

        this.bodyContainer.addChild(this.footLContainer);
        this.bodyContainer.addChild(this.footRContainer);
        this.bodyContainer.addChild(this.backpackSprite);
        this.bodyContainer.addChild(this.bodySprite);
        this.bodyContainer.addChild(this.chestSprite);
        this.bodyContainer.addChild(this.flakSprite);
        this.bodyContainer.addChild(this.steelskinSprite);
        this.bodyContainer.addChild(this.hipSprite);
        this.bodyContainer.addChild(this.patchSprite);
        this.bodyContainer.addChild(this.bodyEffectSprite);
        this.bodyContainer.addChild(this.handLContainer);
        this.bodyContainer.addChild(this.handRContainer);
        this.bodyContainer.addChild(this.visorSprite);
        this.bodyContainer.addChild(this.helmetSprite);

        this.container.addChild(this.bodyContainer);

        this.container.addChild(this.nameText);

        this.auraContainer.addChild(this.auraCircle);

        this.initSubmergeSprites();

        const boneCount = Object.keys(Bones).length / 2;
        for (let i = 0; i < boneCount; i++) {
            this.bones.push(new Pose());
            this.anim.bones.push({
                weight: 0,
                pose: new Pose(),
            });
        }

        this.throwableStatePrev = this.throwableState;
        this.m_bodyRad = this.m_rad;

        this.m_visualPos = v2.create(0, 0);
        this.m_visualPosOld = v2.create(0, 0);
        this.m_visualDir = v2.create(0, 0);
        this.m_visualDirOld = v2.create(0, 0);
        this.posInterpTicker = 0;
        this.dirInterpolationTicker = 0;
    }

    m_init() {
        this.isNew = false;
        this.wasInsideObstacle = false;
        this.insideObstacleType = "";
        this.lastInsideObstacleTime = 0;
        this.lastSwapIdx = -1;
        this.hasteSeq = -1;
        this.actionSoundInstance = null;

        this.m_action = {
            type: Action.None,
            seq: -1,
            seqOld: -1,
            item: "",
            skin: "",
            targetId: 0,
            time: 0,
            duration: 0,
            throttleCount: 0,
            throttleTicker: 0,
        };

        this.m_netData = {
            m_pos: v2.create(0, 0),
            m_dir: v2.create(1, 0),
            m_outfit: "",
            m_backpack: "",
            m_helmet: "",
            m_chest: "",
            m_activeWeapon: "fists",
            m_layer: 0,
            m_state: PlayerState.Alive,
            m_animType: Anim.None,
            m_animSeq: 0,
            m_actionType: Action.None,
            m_actionSeq: 0,
            m_wearingPan: false,
            m_healEffect: false,
            m_adrenalineEffect: false,
            m_visionBoostEffect: false,
            m_frozen: false,
            m_frozenOri: 0,
            m_frozenType: "",
            m_hasteType: HasteType.None,
            m_hasteSeq: 0,
            m_actionItem: "",
            m_scale: 1,
            m_role: "",
            m_perks: [],
        };

        this.m_localData = {
            m_health: GameConfig.player.health,
            m_zoom: 0,
            m_boost: 0,
            m_scope: "",
            m_curWeapIdx: 0,
            m_inventory: {},
            m_weapons: [],
            m_spectatorCount: 0,
        };

        this.playAnim(Anim.None, -1);
    }

    m_free() {
        this.container.visible = false;
        this.auraContainer.visible = false;
        for (const emitter of this.useItemEmitters) {
            emitter.stop();
        }
        this.useItemEmitters = [];
        if (this.hasteEmitter) {
            this.hasteEmitter.stop();
            this.hasteEmitter = null;
        }
        if (this.passiveHealEmitter) {
            this.passiveHealEmitter.stop();
            this.passiveHealEmitter = null;
        }
        if (this.adrenalineEmitter) {
            this.adrenalineEmitter.stop();
            this.adrenalineEmitter = null;
        }
        if (this.visionBoostEmitter) {
            this.visionBoostEmitter.stop();
            this.visionBoostEmitter = null;
        }
        if (this.injuredEmitter) {
            this.injuredEmitter.stop();
            this.injuredEmitter = null;
        }
    }

    m_updateData(
        data: ObjectData<ObjectType.Player>,
        fullUpdate: boolean,
        isNew: boolean,
        _ctx: Ctx,
    ) {
        if (!v2.eq(data.pos, this.m_visualPosOld)) {
            this.m_visualPosOld = v2.copy(isNew ? data.pos : this.m_pos);
            this.posInterpTicker = 0;
        }
        if (!v2.eq(data.dir, this.m_visualDirOld)) {
            this.m_visualDirOld = v2.copy(isNew ? data.dir : this.m_dir);
            this.dirInterpolationTicker = 0;
        }

        this.m_netData.m_pos = v2.copy(data.pos);
        this.m_netData.m_dir = v2.copy(data.dir);

        if (fullUpdate) {
            this.m_netData.m_outfit = data.outfit;
            this.m_netData.m_backpack = data.backpack;
            this.m_netData.m_helmet = data.helmet;
            this.m_netData.m_chest = data.chest;
            this.m_netData.m_activeWeapon = data.activeWeapon;
            this.m_netData.m_layer = data.layer;
            this.m_netData.m_state = data.state;
            this.m_netData.m_animType = data.animType;
            this.m_netData.m_animSeq = data.animSeq;
            this.m_netData.m_actionType = data.actionType;
            this.m_netData.m_actionSeq = data.actionSeq;
            this.m_netData.m_wearingPan = data.wearingPan;
            this.m_netData.m_healEffect = data.healEffect;
            this.m_netData.m_adrenalineEffect = data.lastStandEffect;
            this.m_netData.m_visionBoostEffect = data.visionBoostEffect;
            this.m_netData.m_frozen = data.frozen;
            this.m_netData.m_frozenOri = data.frozenOri;
            if (this.m_netData.m_frozenType !== data.frozenType) {
                this.updateFrozenImage = true;
            }
            this.m_netData.m_frozenType = data.frozenType;
            this.m_netData.m_hasteType = data.hasteType;
            this.m_netData.m_hasteSeq = data.hasteSeq;
            this.m_netData.m_actionItem = data.actionItem;
            this.m_netData.m_scale = data.scale;
            this.m_netData.m_role = data.role;

            if (!!isNew || !perksEqual(this.m_netData.m_perks, data.perks)) {
                this.perksDirty = true;
            }

            this.m_netData.m_perks = data.perks;
            if (data.animSeq != this.anim.seq) {
                this.playAnim(data.animType, data.animSeq);
            }
            this.m_action.type = data.actionType;
            this.m_action.seq = data.actionSeq;
            this.m_action.item = data.actionItem;
            this.visualsDirty = true;
        }

        if (isNew) {
            this.isNew = true;
            this.renderLayer = this.m_netData.m_layer;
            this.renderZOrd = 18;
            this.renderZIdx = this.__id;
        }
    }

    m_setLocalData(data: LocalDataWithDirty) {
        const scopeOld = this.m_localData.m_scope;

        if (data.healthDirty) {
            this.m_localData.m_health = data.health;
        }

        if (data.boostDirty) {
            this.m_localData.m_boost = data.boost;
        }

        if (data.zoomDirty) {
            this.m_localData.m_zoom = data.zoom;
            this.zoomFast = false;
        }

        if (data.actionDirty) {
            this.m_action.time = data.action.time;
            this.m_action.duration = data.action.duration;
            this.m_action.targetId = data.action.targetId;
        }

        if (data.inventoryDirty) {
            this.m_localData.m_scope = data.scope;
            this.m_localData.m_inventory = {};
            for (const item in GameConfig.bagSizes) {
                if (GameConfig.bagSizes.hasOwnProperty(item)) {
                    this.m_localData.m_inventory[item] = data.inventory[item];
                }
            }
        }
        if (data.weapsDirty) {
            this.m_localData.m_curWeapIdx = data.curWeapIdx;
            this.m_localData.m_weapons = [];
            for (let i = 0; i < GameConfig.WeaponSlot.Count; i++) {
                const w = {
                    type: data.weapons[i].type,
                    ammo: data.weapons[i].ammo,
                };
                this.m_localData.m_weapons.push(w);
            }
        }
        if (data.spectatorCountDirty) {
            this.m_localData.m_spectatorCount = data.spectatorCount;
        }

        // Zoom more quickly when changing scopes
        if (this.m_localData.m_scope != scopeOld) {
            this.zoomFast = true;
        }
    }

    m_getZoom() {
        let zoom = this.m_localData.m_zoom;

        if (device.mobile) {
            const stepIdx = desktopZoomRads.indexOf(zoom);
            if (stepIdx !== -1) {
                zoom = mobileZoomRads[stepIdx];
            }
        }

        return zoom;
    }

    m_getHelmetLevel() {
        if (this.m_netData.m_helmet) {
            return GameObjectDefs.typeToDef(this.m_netData.m_helmet, "helmet").level;
        }
        return 0;
    }

    m_getChestLevel() {
        if (this.m_netData.m_chest) {
            return GameObjectDefs.typeToDef(this.m_netData.m_chest, "chest").level;
        }
        return 0;
    }

    m_getBagLevel() {
        return GameObjectDefs.typeToDef(this.m_netData.m_backpack, "backpack").level;
    }

    m_equippedWeaponType() {
        return GameObjectDefs.typeToDef(this.m_netData.m_activeWeapon).type;
    }

    m_hasWeaponInSlot(slot: WeaponSlot) {
        return this.m_localData.m_weapons[slot].type !== "";
    }

    getMeleeCollider() {
        const meleeDef = GameObjectDefs.typeToDef(this.m_netData.m_activeWeapon, "melee");
        const ang = Math.atan2(this.m_dir.y, this.m_dir.x);
        const off = v2.add(
            meleeDef.attack.offset,
            v2.mul(v2.create(1, 0), this.m_netData.m_scale - 1),
        );
        const pos = v2.add(this.m_pos, v2.rotate(off, ang));
        const rad = meleeDef.attack.rad;
        return collider.createCircle(pos, rad);
    }

    m_hasActivePan() {
        return (
            this.m_netData.m_wearingPan
            || (this.m_netData.m_activeWeapon == "pan" && this.currentAnim() != Anim.Melee)
        );
    }

    m_getPanSegment() {
        const panSurface = this.m_netData.m_wearingPan ? "unequipped" : "equipped";
        let surface = GameObjectDefs.typeToDef("pan", "melee").reflectSurface![panSurface];

        const scale = this.m_netData.m_scale;

        if (scale !== 1) {
            if (panSurface === "unequipped") {
                surface = {
                    p0: v2.mul(surface.p0, scale),
                    p1: v2.mul(surface.p1, scale),
                };
            } else {
                const s = (scale - 1) * 0.75;
                const off = v2.create(s, -s);
                surface = {
                    p0: v2.add(surface.p0, off),
                    p1: v2.add(surface.p1, off),
                };
            }
        }

        return surface;
    }

    canInteract(map: Map) {
        return !this.dead && (!map.perkMode || this.m_netData.m_role);
    }

    m_updatePerks(
        isActivePlayer: boolean,
        isSpectating: boolean,
        ui2Manager: UiManager2,
    ) {
        for (let i = 0; i < this.perks.length; i++) {
            this.perks[i].isNew = false;
        }
        if (this.perksDirty) {
            if (isActivePlayer && !isSpectating) {
                // Create Ui notifications for newly added perks
                for (let i = 0; i < this.m_netData.m_perks.length; i++) {
                    const perk = this.m_netData.m_perks[i];
                    if (
                        this.perks.findIndex((x) => {
                            return x.type == perk.type;
                        }) === -1
                    ) {
                        ui2Manager.addRareLootMessage(perk.type);
                    }
                }

                // Remove active Ui messages for perks we no longer have
                for (let i = 0; i < this.perks.length; i++) {
                    const perk = this.perks[i];
                    if (
                        this.m_netData.m_perks.findIndex((x) => {
                            return x.type == perk.type;
                        }) === -1
                    ) {
                        ui2Manager.removeRareLootMessage(perk.type);
                    }
                }
            }

            // Update the internal perk list and calculate an 'isNew' property;
            // this is used by the Ui to animate the perk icon.
            const perks: typeof this.perks = [];
            for (let i = 0; i < this.m_netData.m_perks.length; i++) {
                const perk = this.m_netData.m_perks[i];
                const isNew = this.perks.findIndex((x) => {
                    return x.type == perk.type;
                }) === -1;
                perks.push({
                    type: perk.type,
                    droppable: perk.droppable,
                    isNew: isNew && !this.isNew,
                });
            }

            this.perks = perks;

            this.perkTypes = [];
            for (let i = 0; i < this.m_netData.m_perks.length; i++) {
                this.perkTypes.push(this.m_netData.m_perks[i].type);
            }
            this.perksDirty = false;
        }
    }

    m_hasPerk(type: string) {
        return this.perkTypes.includes(type);
    }

    m_update(
        dt: number,
        playerBarn: PlayerBarn,
        map: Map,
        audioManager: AudioManager,
        particleBarn: ParticleBarn,
        inputBinds: InputBinds,
        camera: Camera,
        renderer: Renderer,
        ui2Manager: UiManager2,
        activeId: number,
        preventInput: boolean,
        displayingStats: boolean,
        isSpectating: boolean,
    ) {
        const curWeapDef = GameObjectDefs.typeToDef(this.m_netData.m_activeWeapon);
        const isActivePlayer = this.__id == activeId;
        const activePlayer = playerBarn.getPlayerById(activeId)!;
        this.m_posOld = v2.copy(this.m_pos);
        this.m_dirOld = v2.copy(this.m_dir);
        this.m_pos = v2.copy(this.m_netData.m_pos);
        this.m_dir = v2.copy(this.m_netData.m_dir);
        this.layer = this.m_netData.m_layer;
        this.m_rad = this.m_netData.m_scale * GameConfig.player.radius;

        // interpolation
        if (camera.m_interpEnabled) {
            this.posInterpTicker += dt;
            const posT = math.clamp(this.posInterpTicker / camera.m_interpInterval, 0, 1);
            this.m_visualPos = v2.lerp(posT, this.m_visualPosOld, this.m_pos);
            if (
                !camera.m_localRotationEnabled
                || !isActivePlayer
                || isSpectating
                || displayingStats
            ) {
                this.dirInterpolationTicker += dt;
                const dirT = math.clamp(
                    this.dirInterpolationTicker / camera.m_interpInterval,
                    0,
                    1,
                );
                this.m_visualDir = v2.lerp(dirT, this.m_visualDirOld, this.m_dir);
            }
        } else {
            this.m_visualPos = v2.copy(this.m_pos);
            this.m_visualDir = v2.copy(this.m_dir);
        }

        // Ease radius transitions
        if (!math.eqAbs(this.m_rad, this.m_bodyRad)) {
            const bodyRadDist = this.m_rad - this.m_bodyRad;
            let bodyRadStep = Math.abs(bodyRadDist) > 0.0001 ? bodyRadDist * dt * 6 : bodyRadDist;
            if (this.isNew) {
                bodyRadStep = bodyRadDist;
            }
            this.m_bodyRad += bodyRadStep;
            this.visualsDirty = true;
        }

        // Calculate an aabb that fits the camera view
        if (isActivePlayer) {
            const viewEdge = camera.m_screenToPoint(v2.create(camera.m_screenWidth, 0));
            const viewExtent = v2.sub(viewEdge, camera.m_pos);
            this.viewAabb.min = v2.sub(camera.m_pos, viewExtent);
            this.viewAabb.max = v2.add(camera.m_pos, viewExtent);
        }

        // Should happen early in the frame so the rest of the update will have
        // accurate hasPerk() calls
        this.m_updatePerks(isActivePlayer, isSpectating, ui2Manager);

        const weapTypeDirty = this.weapTypeOld != this.m_netData.m_activeWeapon;
        this.weapTypeOld = this.m_netData.m_activeWeapon;

        this.lastThrowablePickupSfxTicker -= dt;
        this.noCeilingRevealTicker -= dt;

        // Update nameTex
        const activeGroupId = playerBarn.getPlayerInfo(activeId).groupId;
        const playerInfo = playerBarn.getPlayerInfo(this.__id);
        const inSameGroup = playerInfo.groupId == activeGroupId;
        this.nameText.text = playerInfo.name;
        this.nameText.visible = !isActivePlayer && inSameGroup;

        // Locate nearby obstacles that may play interaction effects
        let insideObstacle: Obstacle | null = null;
        let doorErrorObstacle = null;
        const obstacles = map.m_obstaclePool.m_getPool();
        for (let i = 0; i < obstacles.length; i++) {
            const obstacle = obstacles[i];
            if (
                obstacle.active
                && !obstacle.dead
                && obstacle.layer == this.m_netData.m_layer
            ) {
                if (obstacle.isBush) {
                    const rad = this.m_rad * 0.25;
                    if (collider.intersectCircle(obstacle.collider, this.m_pos, rad)) {
                        insideObstacle = obstacle;
                    }
                } else if (obstacle.isDoor) {
                    const rad = this.m_rad + 0.25;
                    const toDoor = v2.sub(obstacle.pos, this.m_pos);
                    const doorDir = v2.rotate(v2.create(1, 0), obstacle.rot);
                    const res = collider.intersectCircle(
                        obstacle.collider,
                        this.m_pos,
                        rad,
                    );
                    if (
                        res
                        && !obstacle.door!.open && (obstacle.door!.locked
                            || (obstacle.door!.openOneWay && v2.dot(toDoor, doorDir) < 0))
                    ) {
                        doorErrorObstacle = obstacle;
                    }
                }
            }
        }

        // Enter/exit bush effects
        const isInside = insideObstacle != null;
        if (isInside) {
            this.insideObstacleType = insideObstacle!.type;
        }
        this.lastInsideObstacleTime -= dt;
        if (
            this.wasInsideObstacle != isInside
            && this.lastInsideObstacleTime < 0
            && !this.isNew
        ) {
            const obstacleDef = MapObjectDefs.typeToDef(this.insideObstacleType, "obstacle");
            this.lastInsideObstacleTime = 0.2;
            audioManager.playSound(obstacleDef.sound.enter!, {
                channel: "sfx",
                soundPos: this.m_pos,
                fallOff: 1,
                layer: this.layer,
                filter: "muffled",
            });

            const moveDir = v2.normalizeSafe(
                v2.sub(this.m_posOld, this.m_pos),
                v2.create(1, 0),
            );
            const partDir = isInside ? 1 : -1;
            const numParticles = Math.floor(util.random(3, 5));
            for (let i = 0; i < numParticles; i++) {
                const vel = v2.mul(
                    v2.rotate(
                        v2.mul(moveDir, partDir),
                        ((Math.random() - 0.5) * Math.PI) / 1.5,
                    ),
                    util.random(6, 8),
                );
                particleBarn.addParticle(
                    obstacleDef.hitParticle,
                    this.layer,
                    this.m_pos,
                    vel,
                );
            }
        }
        this.wasInsideObstacle = isInside;

        // Play a sound effect when touching a one-way door from the wrong side
        const wasNearDoorError = this.isNearDoorError;
        this.isNearDoorError = doorErrorObstacle != null;
        this.doorErrorTicker -= dt;
        if (this.isNearDoorError && !wasNearDoorError && this.doorErrorTicker <= 0) {
            this.doorErrorTicker = 0.5;

            const doorDef = MapObjectDefs.typeToDef(doorErrorObstacle!.type, "obstacle");
            const doorSfx = doorDef.door!.sound.error;
            audioManager.playSound(doorSfx, {
                channel: "sfx",
                soundPos: this.m_pos,
                fallOff: 1,
                layer: this.layer,
                filter: "muffled",
            });
        }
        this.surface = map.getGroundSurface(this.m_pos, this.layer);
        // SOUND

        const inWater = this.surface.type == "water";
        this.updateSubmersion(dt, map);
        this.updateFrozenState(dt);

        // Play a footstep if we've moved enough
        if (!this.dead) {
            this.stepDistance += v2.length(v2.sub(this.m_posOld, this.m_pos));
            if ((this.stepDistance > 5 && inWater) || (inWater && !this.wasInWater)) {
                this.stepDistance = 0;
                particleBarn.addRippleParticle(
                    this.m_pos,
                    this.layer,
                    this.surface.data.rippleColor!,
                );
                audioManager.playGroup("footstep_water", {
                    soundPos: this.m_pos,
                    fallOff: 3,
                    layer: this.layer,
                    filter: "muffled",
                });
            } else if (this.stepDistance > 4 && !inWater) {
                this.stepDistance = 0;
                audioManager.playGroup(`footstep_${this.surface.type}`, {
                    soundPos: this.m_pos,
                    fallOff: 3,
                    layer: this.layer,
                    filter: "muffled",
                });
            }
            this.wasInWater = inWater;
        }

        // Take bleeding damage
        this.bleedTicker -= dt;
        if (
            !this.dead
            && ((this.downed && this.m_action.type == Action.None)
                || this.injured
                || this.m_hasPerk("trick_drain"))
            && this.bleedTicker < 0
        ) {
            this.bleedTicker = this.m_hasPerk("trick_drain")
                ? GameConfig.player.bleedTickRate * 3
                : GameConfig.player.bleedTickRate;
            const vel = v2.rotate(
                v2.mul(this.m_dir, -1),
                ((Math.random() - 0.5) * Math.PI) / 3,
            );
            vel.y *= -1;
            particleBarn.addParticle(
                "bloodSplat",
                this.renderLayer,
                v2.create(0, 0),
                v2.mul(vel, camera.m_ppu),
                1,
                Math.random() * Math.PI * 2,
                this.container,
                this.renderZOrd + 1,
            );
            if (!displayingStats) {
                audioManager.playSound("player_bullet_hit_02", {
                    channel: "hits",
                    soundPos: this.m_pos,
                    fallOff: 3,
                    layer: this.layer,
                    filter: "muffled",
                });
            }
        }

        // Only play swaps for local players.
        this.gunSwitchCooldown -= dt;
        this.fireDelay -= dt;
        if (
            isActivePlayer
            && (weapTypeDirty || this.lastSwapIdx != this.m_localData.m_curWeapIdx)
        ) {
            const lastWeapIdx = this.lastSwapIdx;
            this.lastSwapIdx = this.m_localData.m_curWeapIdx;
            const itemDef = GameObjectDefs.typeToDef(this.m_netData.m_activeWeapon) as
                | GunDef
                | MeleeDef
                | ThrowableDef;
            if (itemDef.type == "melee" || itemDef.type == "throwable") {
                // @HACK: Equipping a throwable currently plays
                // the same SFX as picking up a throwable, leading
                // to an echo effect
                if (
                    itemDef.type != "throwable"
                    || this.lastThrowablePickupSfxTicker <= 0
                ) {
                    // Fixes issue with melee equip sounds being offset in the loadoutMenu
                    const soundPos = this.isLoadoutAvatar ? camera.m_pos : this.m_pos;
                    audioManager.playSound(itemDef.sound.deploy, {
                        channel: "sfx",
                        soundPos,
                        fallOff: 3,
                    });
                }
            } else if (itemDef.type == "gun") {
                let switchSound = "gun_switch_01";
                let deployFull = false;
                // Check if we're using 2 guns in the same group
                if (
                    (lastWeapIdx == 0 || lastWeapIdx == 1)
                    && (this.lastSwapIdx == 0 || this.lastSwapIdx == 1)
                    && this.fireDelay > 0
                ) {
                    const lastWeapDef = GameObjectDefs.typeToDefSafe(
                        this.m_localData.m_weapons[lastWeapIdx].type,
                    ) as GunDef | undefined;
                    if (
                        itemDef
                        && lastWeapDef
                        && itemDef.deployGroup !== undefined
                        && lastWeapDef.deployGroup !== undefined
                        && itemDef.deployGroup == lastWeapDef.deployGroup
                    ) {
                        deployFull = true;
                    }
                }
                if (this.gunSwitchCooldown > 0 || deployFull) {
                    switchSound = itemDef.sound.deploy;
                } else {
                    this.gunSwitchCooldown = GameConfig.player.freeSwitchCooldown;
                }
                audioManager.stopSound(this.cycleSoundInstance!);
                this.cycleSoundInstance = audioManager.playSound(switchSound, {
                    channel: "activePlayer",
                });
                this.fireDelay = 0;
            }
        }
        if (!audioManager.isSoundPlaying(this.cycleSoundInstance!)) {
            this.cycleSoundInstance = null;
        }

        // Action effect
        if (this.m_action.seq != this.m_action.seqOld && !this.isNew) {
            // Throttle effects for other players if they repeatedly cancel and
            // start new actions
            let playEffect = true;
            if (!isActivePlayer && this.m_action.type != Action.None) {
                this.m_action.throttleTicker = 0.5;
                if (this.m_action.throttleCount < 5) {
                    this.m_action.throttleCount++;
                } else {
                    playEffect = false;
                }
            }
            if (playEffect) {
                this.playActionStartEffect(isActivePlayer, particleBarn, audioManager);
            }
        }
        this.m_action.seqOld = this.m_action.seq;
        this.updateActionEffect(isActivePlayer, playerInfo, particleBarn, audioManager);
        this.m_action.throttleTicker -= dt;
        if (this.m_action.throttleTicker < 0 && this.m_action.throttleCount > 0) {
            this.m_action.throttleCount--;
            this.m_action.throttleTicker = 0.25;
        }

        // Haste effect
        if (this.m_netData.m_hasteType && this.m_netData.m_hasteSeq != this.hasteSeq) {
            const hasteEffects = {
                [HasteType.None]: {
                    particle: "",
                    sound: "",
                },
                [HasteType.Windwalk]: {
                    particle: "windwalk",
                    sound: "ability_stim_01",
                },
                [HasteType.Takedown]: {
                    particle: "takedown",
                    sound: "ability_stim_01",
                },
                [HasteType.Inspire]: {
                    particle: "inspire_01",
                    sound: "ability_stim_01",
                },
                [HasteType.BoostedInspire]: {
                    particle: "inspire_02",
                    sound: "ability_stim_01",
                },
                [HasteType.BoostedRevive]: {
                    particle: "revive",
                    sound: "ability_stim_01",
                },
            };
            const fx = hasteEffects[this.m_netData.m_hasteType];

            if (!this.isNew) {
                audioManager.playSound(fx.sound, {
                    channel: "sfx",
                    soundPos: this.m_pos,
                    fallOff: 1,
                    layer: this.layer,
                    filter: "muffled",
                });
            }

            this.hasteEmitter?.stop();
            this.hasteEmitter = particleBarn.addEmitter(fx.particle, {
                pos: this.m_pos,
                layer: this.layer,
            });
            this.hasteSeq = this.m_netData.m_hasteSeq;
        } else if (!this.m_netData.m_hasteType && this.hasteEmitter) {
            this.hasteEmitter.stop();
            this.hasteEmitter = null;
        }
        if (this.hasteEmitter) {
            this.hasteEmitter.pos = v2.add(this.m_pos, v2.create(0, 0.1));
            this.hasteEmitter.layer = this.renderLayer;
            this.hasteEmitter.zOrd = this.renderZOrd + 1;
        }

        // Passive heal effect
        if (this.m_netData.m_healEffect && !this.passiveHealEmitter) {
            this.passiveHealEmitter = particleBarn.addEmitter("heal_basic", {
                pos: this.m_pos,
                layer: this.layer,
            });
        } else if (!this.m_netData.m_healEffect && this.passiveHealEmitter) {
            this.passiveHealEmitter.stop();
            this.passiveHealEmitter = null;
        }
        if (this.passiveHealEmitter) {
            this.passiveHealEmitter.pos = v2.add(this.m_pos, v2.create(0, 0.1));
            this.passiveHealEmitter.layer = this.renderLayer;
            this.passiveHealEmitter.zOrd = this.renderZOrd + 1;
        }

        // Vision boost effect
        if (this.m_netData.m_visionBoostEffect && !this.visionBoostEmitter) {
            this.visionBoostEmitter = particleBarn.addEmitter("vision_boost", {
                pos: this.m_pos,
                layer: this.layer,
            });
        } else if (!this.m_netData.m_visionBoostEffect && this.visionBoostEmitter) {
            this.visionBoostEmitter.stop();
            this.visionBoostEmitter = null;
        }

        if (this.visionBoostEmitter) {
            this.visionBoostEmitter.pos = v2.add(this.m_pos, v2.create(0, 0.1));
            this.visionBoostEmitter.layer = this.renderLayer;
            this.visionBoostEmitter.zOrd = this.renderZOrd + 1;
        }

        // Injured effect (TODO: replace takedown with dark particles)
        if (this.injured && !this.injuredEmitter) {
            this.injuredEmitter = particleBarn.addEmitter("takedown", {
                pos: this.m_pos,
                layer: this.layer,
            });
        } else if (!this.injured && this.injuredEmitter) {
            this.injuredEmitter.stop();
            this.injuredEmitter = null;
        }
        if (this.injuredEmitter) {
            this.injuredEmitter.pos = v2.add(this.m_pos, v2.create(0, 0.1));
            this.injuredEmitter.layer = this.renderLayer;
            this.injuredEmitter.zOrd = this.renderZOrd + 1;
        }

        const adrenalineEmitter = (
            GameObjectDefs.typeToDef(playerInfo.loadout.boost, "boost_effect")
        ).emitter;
        const adrenalineEmitterType = Array.isArray(adrenalineEmitter)
            ? adrenalineEmitter[0]
            : adrenalineEmitter;
        if (
            this.m_netData.m_adrenalineEffect
            && (!this.adrenalineEmitter
                || this.adrenalineEmitter.type !== adrenalineEmitterType)
        ) {
            this.adrenalineEmitter?.stop();
            this.adrenalineEmitter = particleBarn.addEmitter(adrenalineEmitterType, {
                color: 0x4da6ff,
                pos: this.m_pos,
                layer: this.layer,
                rateMult: 0.33,
            });
        } else if (!this.m_netData.m_adrenalineEffect && this.adrenalineEmitter) {
            this.adrenalineEmitter.stop();
            this.adrenalineEmitter = null;
        }
        if (this.adrenalineEmitter) {
            this.adrenalineEmitter.pos = v2.add(this.m_pos, v2.create(0, 0.1));
            this.adrenalineEmitter.layer = this.renderLayer;
            this.adrenalineEmitter.zOrd = this.renderZOrd + 1;
        }

        if (isActivePlayer && !isSpectating) {
            const curWeapIdx = this.m_localData.m_curWeapIdx;
            const curWeap = this.m_localData.m_weapons[curWeapIdx];
            const itemDef = GameObjectDefs.typeToDef(curWeap.type) as GunDef;

            // Play dry fire sound when empty
            if (
                !this.playedDryFire
                && this.m_equippedWeaponType() == "gun"
                && (inputBinds.isBindPressed(Input.Fire)
                    || (inputBinds.isBindDown(Input.Fire) && itemDef.fireMode == "auto"))
                && this.m_action.type == Action.None
                && !preventInput
                && !itemDef.ammoInfinite
            ) {
                const ammoLeft = this.m_localData.m_inventory[itemDef.ammo] || 0;
                const currentClip = curWeap.ammo;
                if (ammoLeft == 0 && currentClip == 0) {
                    audioManager.playSound(itemDef.sound.empty);
                    this.playedDryFire = true;
                }
            }
            if (!inputBinds.isBindDown(Input.Fire)) {
                this.playedDryFire = false;
            }
        }

        // Decay gun recoil
        this.gunRecoilL = math.max(0, this.gunRecoilL - this.gunRecoilL * dt * 5 - dt);
        this.gunRecoilR = math.max(0, this.gunRecoilR - this.gunRecoilR * dt * 5 - dt);

        const animCtx: AnimCtx = {
            playerBarn,
            map,
            audioManager,
            particleBarn,
        };
        this.updateAnim(dt, animCtx);
        if (this.currentAnim() == Anim.None) {
            this.throwableState = "equip";
        }
        if (
            (this.currentAnim() == Anim.Cook || this.currentAnim() == Anim.Throw)
            && curWeapDef.type != "throwable"
        ) {
            this.playAnim(Anim.None, this.anim.seq);
        }

        // Compute blended bone positions
        const idlePose = this.selectIdlePose();
        const idlePoseData = IdlePoses[idlePose];
        for (let boneIdx = 0; boneIdx < this.bones.length; boneIdx++) {
            const idleBonePose = idlePoseData[boneIdx as keyof typeof idlePoseData] || Pose.identity;
            const animBone = this.anim.bones[boneIdx];
            if (animBone.weight > 0) {
                this.bones[boneIdx].copy(
                    Pose.lerp(animBone.weight, idleBonePose, animBone.pose),
                );
            } else {
                this.bones[boneIdx].copy(idleBonePose);
            }
        }

        // Update sprite components
        if (this.throwableStatePrev != this.throwableState) {
            this.visualsDirty = true;
        }
        this.throwableStatePrev = this.throwableState;

        if (this.visualsDirty) {
            this.updateVisuals(playerBarn, map);
        }
        this.visualsDirty = false;

        this.updateAura(dt, isActivePlayer, activePlayer);

        this.updateRotation(
            inputBinds.input,
            camera,
            isActivePlayer,
            isSpectating,
            displayingStats,
        );

        // @NOTE: There's an off-by-one frame issue for effects spawned earlier
        // in this frame that reference renderLayer / zOrd / zIdx. This issue is
        // prevalent for other effects that reference the player outside of
        // update, like shot shell particle creation.
        this.updateRenderLayer(isActivePlayer, activePlayer, map);

        renderer.addPIXIObj(
            this.auraContainer,
            this.renderLayer,
            this.renderZOrd - 1,
            this.renderZIdx,
        );

        // Special visibility rules for the aura since it doesn't clip well with
        // the bunker mask system
        const auraLayerMatch = activePlayer.layer & 2
            || (activePlayer.layer & 1) == 1
            || (this.layer & 1) == 0;

        this.auraContainer.visible = Boolean(!this.dead && auraLayerMatch);

        renderer.addPIXIObj(
            this.container,
            this.renderLayer,
            this.renderZOrd,
            this.renderZIdx,
        );

        this.isNew = false;
    }

    render(camera: Camera, debug: DebugRendererOpts) {
        const screenPos = camera.m_pointToScreen(this.m_visualPos);
        const screenScale = camera.m_pixels(1);
        this.container.position.set(screenPos.x, screenPos.y);
        this.container.scale.set(screenScale, screenScale);
        this.container.visible = !this.dead;
        this.auraContainer.position.set(screenPos.x, screenPos.y);
        this.auraContainer.scale.set(screenScale, screenScale);

        if (IS_DEV && debug.players) {
            debugLines.addCircle(this.m_pos, this.m_rad, 0xff0000, 0);

            const weapDef = GameObjectDefs.typeToDef(this.m_netData.m_activeWeapon);
            const renderGun = (offHand: boolean) => {
                if (weapDef.type !== "gun") return;

                const gunOff = weapDef.isDual
                    ? weapDef.dualOffset! * (offHand ? 1.0 : -1.0)
                    : weapDef.barrelOffset;
                const gunPos = v2.add(this.m_pos, v2.mul(v2.perp(this.m_dir), gunOff));

                debugLines.addRay(gunPos, this.m_dir, weapDef.barrelLength, 0xff0000, 0);
            };
            if (weapDef.type === "gun") {
                renderGun(false);
                if (weapDef.isDual) {
                    renderGun(true);
                }
            } else if (weapDef.type === "melee") {
                const coll = this.getMeleeCollider();
                debugLines.addCollider(coll, 0xff0000, 0.1);
            }
            if (this.m_netData.m_wearingPan || this.m_netData.m_activeWeapon == "pan") {
                const pan = this.m_getPanSegment();
                const { p1, p0 } = math.transformSegment(
                    pan.p0,
                    pan.p1,
                    this.m_pos,
                    this.m_dir,
                );
                debugLines.addLine(p0, p1, 0xff00ff);
            }
        }
    }

    updateRenderLayer(isActivePlayer: boolean, activePlayer: Player, map: Map) {
        // Give the player a larger stairs collision radius.
        // This is a hack to reduce popping when emerging from below,
        // and to fix sorting issues with decals and loot when near
        // the bottom and top of stairs
        const visualCol = collider.createCircle(
            this.m_pos,
            GameConfig.player.maxVisualRadius,
        );
        let onMask = false;
        let onStairs = false;
        let occluded = false;
        const structures = map.m_structurePool.m_getPool();
        for (let i = 0; i < structures.length; i++) {
            const structure = structures[i];
            if (structure.active) {
                for (let j = 0; j < structure.stairs.length; j++) {
                    const stairs = structure.stairs[j]!;
                    const col = collider.intersect(stairs.collision, visualCol);
                    if (col) {
                        onStairs = true;

                        const stairTop = v2.add(
                            stairs.center,
                            v2.mul(stairs.downDir, -2.5),
                        );
                        let dir = v2.sub(stairTop, this.m_pos);
                        const dist = v2.length(dir);
                        dir = dist > 0.0001 ? v2.div(dir, dist) : v2.create(1, 0);
                        occluded = collisionHelpers.intersectSegmentDist(
                            map.m_obstaclePool.m_getPool(),
                            this.m_pos,
                            dir,
                            dist,
                            0.5,
                            this.layer,
                            false,
                        ) < dist;
                    }

                    // Disable ceiling reveals if we're near certain types
                    // of stairs. This lets the player enter cellars from an
                    // exterior entrance without peeking inside the building
                    // when passing through the exterior walls via the stairs.
                    if (
                        isActivePlayer
                        && stairs.noCeilingReveal
                        && col
                        && this.layer != 0
                    ) {
                        this.noCeilingRevealTicker = 0.25;
                    }
                }
                for (let j = 0; j < structure.mask.length; j++) {
                    if (collider.intersect(structure.mask[j], visualCol)) {
                        onMask = true;
                        break;
                    }
                }
            }
        }
        let renderLayer = this.layer;
        let renderZOrd = 18;
        if (
            onStairs
            && ((renderLayer & 1 && (activePlayer.layer & 1 || !occluded))
                || (activePlayer.layer & 2 && !onMask))
        ) {
            renderLayer |= 2;
        }
        if (
            !!onStairs
            && (renderLayer & 1) == (activePlayer.layer & 1)
            && (!onMask || activePlayer.layer == 0)
        ) {
            renderLayer |= 2;
            renderZOrd += 100;
        }
        const renderZIdx = this.__id
            + (this.downed ? 0 : 262144)
            + (isActivePlayer ? 65536 : 0)
            + (this.m_rad > 1 ? 131072 : 0);

        this.renderLayer = renderLayer;
        this.renderZOrd = renderZOrd;
        this.renderZIdx = renderZIdx;
    }

    updateVisuals(playerBarn: PlayerBarn, map: Map) {
        const outfitDef = GameObjectDefs.typeToDef(this.m_netData.m_outfit, "outfit");
        const outfitImg = outfitDef.skinImg;
        const bodyScale = this.m_bodyRad / GameConfig.player.radius;

        this.bodySprite.texture = PIXI.Texture.from(outfitImg.baseSprite);
        this.bodySprite.tint = outfitDef.ghillie
            ? map.getMapDef().biome.colors.playerGhillie
            : outfitImg.baseTint;
        this.bodySprite.scale.set(0.25, 0.25);
        this.bodySprite.visible = true;

        if (
            this.m_netData.m_frozen
            && this.updateFrozenImage
            && this.m_netData.m_frozenType
        ) {
            const frozenDef = GameObjectDefs.typeToDef(this.m_netData.m_frozenType, "explosion");
            const frozenSprites = frozenDef.frozenSprites || [];
            if (frozenSprites.length > 0) {
                const sprite = util.randomItem(frozenSprites);
                const n = math.oriToRad(this.m_netData.m_frozenOri)
                    + Math.PI * 0.5
                    + (Math.random() - 0.5) * Math.PI * 0.25;
                this.bodyEffectSprite.texture = PIXI.Texture.from(sprite);
                this.bodyEffectSprite.rotation = n;
                this.bodyEffectSprite.tint = 0xffffff;
                this.bodyEffectSprite.scale.set(0.25, 0.25);
            }
            this.updateFrozenImage = false;
        }

        if (map.factionMode && !outfitDef.ghillie) {
            const playerInfo = playerBarn.getPlayerInfo(this.__id);
            const teamId = playerInfo.teamId;

            const teamSprites = map.potatoMode
                ? ["player-patch-01po.img", "player-patch-02po.img"]
                : ["player-patch-01.img", "player-patch-02.img"];

            const teamIdx = (teamId - 1) % teamSprites.length;
            const sprite = teamSprites[teamIdx];
            const rot = math.oriToRad(3) + Math.PI * 0.5;

            this.patchSprite.texture = PIXI.Texture.from(sprite);
            this.patchSprite.rotation = rot;
            this.patchSprite.scale.set(0.25, 0.25);
            this.patchSprite.visible = true;

            if (map.potatoMode) {
                this.patchSprite.tint = 0xffffff;
            } else {
                const tint = GameConfig.teamColors[teamIdx];
                this.patchSprite.tint = tint;
            }
        } else {
            this.patchSprite.visible = false;
        }

        // Hands
        const setHandSprite = function(sprite: PIXI.Sprite, img: string, tint: number) {
            sprite.texture = PIXI.Texture.from(img);
            sprite.scale.set(0.175, 0.175);
            sprite.tint = tint;
            sprite.visible = true;
        };
        const handTint = outfitDef.ghillie
            ? map.getMapDef().biome.colors.playerGhillie
            : outfitImg.handTint;
        const hSprite = outfitImg.handSprite;
        setHandSprite(this.handLSprite, typeof hSprite === "string" ? hSprite : hSprite.left, handTint);
        setHandSprite(this.handRSprite, typeof hSprite === "string" ? hSprite : hSprite.right, handTint);

        // Feet
        const setFootSprite = function(
            sprite: PIXI.Sprite,
            img: string,
            tint: number,
            downed: boolean,
        ) {
            sprite.texture = PIXI.Texture.from(img);
            sprite.scale.set(0.45, 0.45);
            sprite.rotation = Math.PI * 0.5;
            sprite.tint = tint;
            sprite.visible = downed;
        };

        const footTint = outfitDef.ghillie
            ? map.getMapDef().biome.colors.playerGhillie
            : outfitImg.footTint;
        setFootSprite(this.footLSprite, outfitImg.footSprite, footTint, this.downed);
        setFootSprite(this.footRSprite, outfitImg.footSprite, footTint, this.downed);

        // Flak Jacket
        if (this.m_hasPerk("flak_jacket") && !outfitDef.ghillie) {
            this.flakSprite.texture = PIXI.Texture.from("player-armor-base-01.img");
            this.flakSprite.scale.set(0.215, 0.215);
            this.flakSprite.tint = 3671558;
            this.flakSprite.alpha = 0.7;
            this.flakSprite.visible = true;
        } else {
            this.flakSprite.visible = false;
        }

        // Chest
        if (this.m_netData.m_chest == "" || outfitDef.ghillie) {
            this.chestSprite.visible = false;
        } else {
            const chestDef = GameObjectDefs.typeToDef(this.m_netData.m_chest, "chest");
            const chestSkin = chestDef.skinImg;
            this.chestSprite.texture = PIXI.Texture.from(chestSkin.baseSprite);
            this.chestSprite.scale.set(0.25, 0.25);
            this.chestSprite.tint = chestSkin.baseTint;
            this.chestSprite.visible = true;
        }

        // Cast Ironskin + Reinforced Plating
        if ((this.m_hasPerk("steelskin") || this.m_hasPerk("reinforced")) && !outfitDef.ghillie) {
            this.steelskinSprite.texture = PIXI.Texture.from("loot-melee-pan-black.img");
            this.steelskinSprite.scale.set(0.4, 0.4);
            this.steelskinSprite.anchor.set(0.575, 0.5);
            this.steelskinSprite.tint = 0xffffff;
            this.steelskinSprite.visible = true;
        } else {
            this.steelskinSprite.visible = false;
        }

        // Helmet
        if (this.m_netData.m_helmet == "" || outfitDef.ghillie) {
            this.helmetSprite.visible = false;
        } else {
            const helmetDef = GameObjectDefs.typeToDef(this.m_netData.m_helmet, "helmet");
            const helmetSkin = helmetDef.skinImg;
            const helmetOffset = (this.downed ? 1 : -1) * 3.33;
            this.helmetSprite.texture = PIXI.Texture.from(helmetSkin.baseSprite);
            this.helmetSprite.position.set(helmetOffset, 0);
            if (helmetSkin.spriteScale) {
                this.helmetSprite.scale.set(
                    helmetSkin.spriteScale,
                    helmetSkin.spriteScale,
                );
            } else {
                this.helmetSprite.scale.set(0.15, 0.15);
            }
            let helmetTint = helmetSkin.baseTint;
            if (map.factionMode) {
                helmetTint = playerBarn.getPlayerInfo(this.__id).teamId == GameConfig.FactionTeam.Red
                    ? helmetSkin.baseTintRed
                    : helmetSkin.baseTintBlue;
            }
            this.helmetSprite.tint = helmetTint;
            this.helmetSprite.visible = true;
        }

        // Backpack
        if (this.m_getBagLevel() > 0 && !outfitDef.ghillie && !this.downed) {
            const bagOffsets = [10.25, 11.5, 12.75];
            const bagLevel = this.m_getBagLevel();
            const bagOffset = bagOffsets[math.min(bagLevel - 1, bagOffsets.length - 1)];
            const scale = (0.4 + bagLevel * 0.03) * 0.5;

            this.backpackSprite.texture = PIXI.Texture.from("player-circle-base-01.img");
            this.backpackSprite.position.set(-bagOffset, 0);
            this.backpackSprite.scale.set(scale, scale);
            this.backpackSprite.tint = outfitImg.backpackTint;
            this.backpackSprite.visible = true;

            this.backpackSprite.texture = PIXI.Texture.from(outfitImg.backpackSprite);
            this.backpackSprite.tint = outfitImg.backpackTint;
        } else {
            this.backpackSprite.visible = false;
        }

        // Hip
        if (this.m_netData.m_wearingPan) {
            const imgDef = GameObjectDefs.typeToDef("pan", "melee").hipImg!;
            this.hipSprite.texture = PIXI.Texture.from(imgDef.sprite);
            this.hipSprite.position.set(imgDef.pos.x, imgDef.pos.y);
            this.hipSprite.scale.set(imgDef.scale.x, imgDef.scale.y);
            this.hipSprite.rotation = imgDef.rot;
            this.hipSprite.tint = imgDef.tint;
            this.hipSprite.visible = true;
        } else {
            this.hipSprite.visible = false;
        }

        const activeWeapDef = GameObjectDefs.typeToDef(this.m_netData.m_activeWeapon) as
            | GunDef
            | MeleeDef
            | ThrowableDef;
        if (activeWeapDef.type == "gun") {
            this.gunRSprites.setType(this.m_netData.m_activeWeapon, bodyScale);
            this.gunRSprites.setVisible(true);
            if (activeWeapDef.isDual) {
                this.gunLSprites.setType(this.m_netData.m_activeWeapon, bodyScale);
                this.gunLSprites.setVisible(true);
            } else {
                this.gunLSprites.setVisible(false);
            }
            const handRIdx = this.bodyContainer.getChildIndex(this.handRContainer);
            let newHandLIdx = handRIdx + 1;
            if (this.gunRSprites.magTop || activeWeapDef.worldImg.handsBelow) {
                newHandLIdx = handRIdx - 1;
            }
            newHandLIdx = math.max(newHandLIdx, 0);
            if (handRIdx != newHandLIdx) {
                this.bodyContainer.addChildAt(this.handLContainer, newHandLIdx);
            }
            const gunRIdx = this.handRContainer.getChildIndex(this.gunRSprites.container);
            const newHandRIdx = activeWeapDef.worldImg.handsBelow ? this.handRContainer.children.length : 0;
            if (gunRIdx != newHandRIdx) {
                this.handRContainer.addChildAt(this.gunRSprites.container, newHandRIdx);
            }
        } else {
            this.gunLSprites.setVisible(false);
            this.gunRSprites.setVisible(false);
        }
        if (this.downed != this.wasDowned) {
            this.wasDowned = this.downed;
            if (this.downed) {
                // move hands to be under body when downed
                const footIdx = this.bodyContainer.getChildIndex(this.footLContainer);
                this.bodyContainer.addChildAt(this.handLContainer, footIdx);
                this.bodyContainer.addChildAt(this.handRContainer, footIdx);
            } else {
                // restore their zindex
                const bodyEffectIdx = this.bodyContainer.getChildIndex(this.bodyEffectSprite);
                this.bodyContainer.addChildAt(this.handLContainer, bodyEffectIdx);
                this.bodyContainer.addChildAt(this.handRContainer, bodyEffectIdx);
            }
        }
        if (activeWeapDef.type == "melee" && this.m_netData.m_activeWeapon != "fists") {
            const imgDef = activeWeapDef.worldImg!;
            this.meleeSprite.texture = PIXI.Texture.from(imgDef.sprite);

            this.meleeSprite.rotation = imgDef.rot;
            this.meleeSprite.tint = imgDef.tint;
            this.meleeSprite.visible = true;
            const handRSpriteIdx = this.handRContainer.getChildIndex(this.handRSprite);
            const newMeleeIdx = math.max(imgDef.renderOnHand ? handRSpriteIdx + 1 : handRSpriteIdx - 1, 0);
            if (this.handRContainer.getChildIndex(this.meleeSprite) != newMeleeIdx) {
                this.handRContainer.addChildAt(this.meleeSprite, newMeleeIdx);
            }
            const handRIdx = this.bodyContainer.getChildIndex(this.handRContainer);
            const newHandLIdx = math.max(imgDef.leftHandOntop ? handRIdx + 1 : handRIdx - 1, 0);
            if (this.bodyContainer.getChildIndex(this.handLContainer) != newHandLIdx) {
                this.bodyContainer.addChildAt(this.handLContainer, newHandLIdx);
            }
        } else {
            this.meleeSprite.visible = false;
        }
        if (activeWeapDef.type == "throwable") {
            assert(activeWeapDef.handImg);
            const setThrowableSprite = function(
                sprite: PIXI.Sprite,
                def: CookImg,
            ) {
                if (def.sprite && def.sprite != "none") {
                    // Setup sprite
                    let imgKey = def.sprite;
                    // @HACK: halloween sprites
                    if (map.mapDef.gameMode.spookyKillSounds) {
                        imgKey = halloweenSpriteMap[imgKey] || imgKey;
                    }
                    sprite.texture = PIXI.Texture.from(imgKey);
                    sprite.position.set(def.pos!.x, def.pos!.y);
                    sprite.scale.set(def.scale!, def.scale!);
                    sprite.rotation = Math.PI * 0.5;
                    sprite.visible = true;
                } else {
                    sprite.visible = false;
                }
            };
            const handImgs = activeWeapDef.handImg[this.throwableState];
            setThrowableSprite(this.objectLSprite, handImgs.left);
            setThrowableSprite(this.objectRSprite, handImgs.right);
        } else {
            this.objectLSprite.visible = false;
            this.objectRSprite.visible = false;
        }

        // Hide weapons when reviving or downed
        if (this.downed || this.currentAnim() == Anim.Revive) {
            this.gunLSprites.setVisible(false);
            this.gunRSprites.setVisible(false);
            this.meleeSprite.visible = false;
            this.objectLSprite.visible = false;
            this.objectRSprite.visible = false;
        }

        // Hide additional gear when downed
        if (this.downed) {
            this.backpackSprite.visible = false;
        }

        // Role specific visuals
        if (
            (this.m_action.type != Action.UseItem
                && this.m_action.type != Action.Revive)
            || this.dead
            || (this.downed && !this.m_hasPerk("self_revive"))
            || !this.m_hasPerk("aoe_heal")
        ) {
            this.auraPulseTicker = 0;
            this.auraPulseDir = 1;
            this.auraCircle.visible = false;
        } else {
            const actionItemDef = GameObjectDefs.typeToDefSafe(this.m_action.item) as
                | HealDef
                | BoostDef
                | undefined;
            // Assume if there's no item defined, it's a revive circle
            const sprite = actionItemDef?.aura
                ? actionItemDef.aura.sprite
                : "part-aura-circle-01.img";
            const tint = actionItemDef?.aura ? actionItemDef.aura.tint : 0xff00ff;
            const auraScale = 0.125;
            let auraRad = actionItemDef
                ? GameConfig.player.medicHealRange
                : GameConfig.player.medicReviveRange;
            auraRad *= auraScale;
            this.auraCircle.texture = PIXI.Texture.from(sprite);
            this.auraCircle.scale.set(auraRad, auraRad);
            this.auraCircle.tint = tint;
            this.auraCircle.visible = true;
        }

        // Class visors
        if (
            this.m_netData.m_role != ""
            && GameObjectDefs.typeToDef(this.m_netData.m_role, "role").visorImg
            && this.m_netData.m_helmet != ""
            && !outfitDef.ghillie
        ) {
            const roleDef = GameObjectDefs.typeToDef(this.m_netData.m_role, "role");
            const visorSkin = roleDef.visorImg!;
            if (visorSkin) {
                const helmetOffset = (this.downed ? 1 : -1) * 3.33;
                this.visorSprite.texture = PIXI.Texture.from(visorSkin.baseSprite);
                this.visorSprite.position.set(helmetOffset, 0);
            }
            if (visorSkin.spriteScale) {
                this.visorSprite.scale.set(visorSkin.spriteScale, visorSkin.spriteScale);
            } else {
                this.visorSprite.scale.set(0.15, 0.15);
            }
            this.visorSprite.visible = true;
        } else {
            this.visorSprite.visible = false;
        }
        this.bodyContainer.scale.set(bodyScale, bodyScale);
    }

    updateAura(dt: number, isActivePlayer: boolean, activePlayer: Player) {
        // Fade in/out when entering/exiting the screen edge of the active player.
        // This fixes popping caused by the player being culled before the aura
        // is off screen.
        let inView = true;
        if (!isActivePlayer) {
            inView = coldet.testCircleAabb(
                this.m_pos,
                this.m_rad,
                activePlayer.viewAabb.min,
                activePlayer.viewAabb.max,
            );
        }
        this.auraViewFade = math.lerp(dt * 6, this.auraViewFade, inView ? 1 : 0);

        // Pulse healing circle
        if (this.auraCircle.visible) {
            this.auraPulseTicker = math.clamp(
                this.auraPulseTicker + dt * this.auraPulseDir * 1.5,
                0,
                1,
            );
            const pulseAlpha = math.easeOutExpo(this.auraPulseTicker) * 0.75 + 0.25;
            if (this.auraPulseTicker >= 1 || this.auraPulseTicker <= 0) {
                this.auraPulseDir *= -1;
            }

            this.auraCircle.alpha = pulseAlpha * this.auraViewFade;
        }
    }

    updateRotation(
        inputManager: InputHandler,
        camera: Camera,
        isActivePlayer: boolean,
        isSpectating: boolean,
        displayingStats: boolean,
    ) {
        const updateSprite = function(e: PIXI.Container, t: Pose) {
            e.position.set(t.pos.x, t.pos.y);
            e.pivot.set(-t.pivot.x, -t.pivot.y);
            e.rotation = t.rot;
        };
        updateSprite(this.handLContainer, this.bones[Bones.HandL]);
        updateSprite(this.handRContainer, this.bones[Bones.HandR]);
        updateSprite(this.footLContainer, this.bones[Bones.FootL]);
        updateSprite(this.footRContainer, this.bones[Bones.FootR]);

        const activeWeapDef = GameObjectDefs.typeToDef(this.m_netData.m_activeWeapon);

        if (activeWeapDef.type === "melee" && activeWeapDef.worldImg) {
            const meleeBone = this.bones[Bones.MeleeR];

            const imgDef = activeWeapDef.worldImg!;
            const pos = v2.add(meleeBone.pos, imgDef.pos);
            this.meleeSprite.pivot.set(-pos.x, -pos.y);

            const bodyScale = this.m_bodyRad / GameConfig.player.radius;
            this.meleeSprite.rotation = imgDef.rot + meleeBone.rot;
            this.meleeSprite.position.set(-meleeBone.pivot.x, -meleeBone.pivot.y);

            this.meleeSprite.scale.set(imgDef.scale.x / bodyScale, imgDef.scale.y / bodyScale);
        }

        if (!this.downed && this.currentAnim() != Anim.Revive && activeWeapDef.type == "gun") {
            if (activeWeapDef.worldImg.leftHandOffset) {
                this.handLContainer.position.x += activeWeapDef.worldImg.leftHandOffset.x;
                this.handLContainer.position.y += activeWeapDef.worldImg.leftHandOffset.y;
            }
        }
        this.handLContainer.position.x -= this.gunRecoilL * 1.125;
        this.handRContainer.position.x -= this.gunRecoilR * 1.125;

        // Local Rotation
        const mouseY = inputManager.mousePos.y;
        const mouseX = inputManager.mousePos.x;
        if (
            !device.mobile
            && camera.m_localRotationEnabled
            && isActivePlayer
            && !isSpectating
            && !displayingStats
        ) {
            this.bodyContainer.rotation = Math.atan2(
                mouseY - window.innerHeight / 2,
                mouseX - window.innerWidth / 2,
            );
        } else {
            this.bodyContainer.rotation = -Math.atan2(
                this.m_visualDir.y,
                this.m_visualDir.x,
            );
        }
    }

    playActionStartEffect(
        isActivePlayer: boolean,
        particleBarn: ParticleBarn,
        audioManager: AudioManager,
    ) {
        // Play action sound
        let actionSound = null;
        switch (this.m_action.type) {
            case Action.Reload:
            case Action.ReloadAlt:
                {
                    const actionItemDef = GameObjectDefs.typeToDef(this.m_action.item, "gun");
                    if (actionItemDef) {
                        actionSound = {
                            sound: this.m_action.type == Action.ReloadAlt
                                ? actionItemDef.sound.reloadAlt
                                : actionItemDef.sound.reload,
                            channel: isActivePlayer ? "activePlayer" : "otherPlayers",
                        };
                    }
                }
                break;
            case Action.UseItem: {
                const actionItemDef = GameObjectDefs.typeToDef(this.m_action.item) as
                    | HealDef
                    | BoostDef;
                if (actionItemDef) {
                    actionSound = {
                        sound: actionItemDef.sound.use,
                        channel: isActivePlayer ? "activePlayer" : "otherPlayers",
                    };
                }
            }
        }

        audioManager.stopSound(this.actionSoundInstance!);

        if (actionSound && this.playActionStartSfx) {
            this.actionSoundInstance = audioManager.playSound(actionSound.sound!, {
                channel: actionSound.channel,
                soundPos: this.m_pos,
                fallOff: 2,
                layer: this.layer,
                filter: "muffled",
            });
        }

        // Create a casing shell if reloading certain types of weapons
        if (
            this.m_action.type == Action.Reload
            || this.m_action.type == Action.ReloadAlt
        ) {
            const actionItemDef = GameObjectDefs.typeToDef(this.m_action.item, "gun");
            if (actionItemDef && actionItemDef.caseTiming == "reload") {
                for (let n = 0; n < actionItemDef.maxReload; n++) {
                    const shellDir = n % 2 == 0 ? -1 : 1;
                    const shellAngle = Math.PI + (Math.PI / 4) * shellDir;
                    const shellSpeedMult = actionItemDef.maxReload <= 2
                        ? 1
                        : math.lerp(Math.random(), 0.8, 1.2);
                    createCasingParticle(
                        this.m_action.item,
                        shellAngle,
                        shellSpeedMult,
                        this.m_pos,
                        this.m_dir,
                        this.renderLayer,
                        this.renderZOrd + 1,
                        particleBarn,
                    );
                }
            }
        }
    }

    updateActionEffect(
        isActivePlayer: boolean,
        playerInfo: PlayerInfo,
        particleBarn: ParticleBarn,
        audioManager: AudioManager,
    ) {
        // Determine if we should have an emitter
        let emitterTypes: string[] = [];
        const emitterProps: Partial<EmitterOptions> = {};

        switch (this.m_action.type) {
            case Action.UseItem: {
                const actionItemDef = GameObjectDefs.typeToDef(this.m_action.item);
                const loadout = playerInfo.loadout;
                if (actionItemDef.type == "heal") {
                    const effect = GameObjectDefs.typeToDef(
                        loadout.heal,
                        "heal_effect",
                    );
                    emitterTypes = Array.isArray(effect.emitter)
                        ? effect.emitter
                        : [effect.emitter];
                } else if (actionItemDef.type == "boost") {
                    const effect = GameObjectDefs.typeToDef(
                        loadout.boost,
                        "boost_effect",
                    );
                    emitterTypes = Array.isArray(effect.emitter)
                        ? effect.emitter
                        : [effect.emitter];
                }
                if (this.m_hasPerk("aoe_heal")) {
                    emitterProps.scale = 1.5;
                    emitterProps.radius = GameConfig.player.medicHealRange / emitterProps.scale;
                    emitterProps.rateMult = 0.25;
                }
                break;
            }
            case Action.Revive: {
                const effect = GameObjectDefs.typeToDef(
                    playerInfo.loadout.heal,
                    "heal_effect",
                );

                emitterTypes = Array.isArray(effect.emitter)
                    ? effect.emitter
                    : [effect.emitter];

                // Keep the revive particles purple.
                emitterProps.color = () => util.rgbToInt(util.hsvToRgb(0.83, 1, util.random(0.7, 1)));
                break;
            }
        }

        // Add emitter
        const emittersChanged = this.useItemEmitters.length != emitterTypes.length
            || emitterTypes.some(
                (type, i) => this.useItemEmitters[i]?.type != type,
            );

        // Update existing emitters
        if (
            emitterTypes.length > 0
            && emittersChanged
        ) {
            for (const emitter of this.useItemEmitters) {
                emitter.stop();
            }

            this.useItemEmitters = emitterTypes.map((type) => {
                return particleBarn.addEmitter(type, {
                    ...emitterProps,
                    pos: this.m_pos,
                    layer: this.layer,
                });
            });
        }

        for (const emitter of this.useItemEmitters) {
            emitter.pos = v2.add(this.m_pos, v2.create(0, 0.1));
            emitter.layer = this.renderLayer;
            emitter.zOrd = this.renderZOrd + 1;
        }

        // Stop emitters
        if (emitterTypes.length == 0 && this.useItemEmitters.length > 0) {
            for (const emitter of this.useItemEmitters) {
                emitter.stop();
            }
            this.useItemEmitters = [];
        }

        // Update action sound effect position
        if (!audioManager.isSoundPlaying(this.actionSoundInstance!)) {
            this.actionSoundInstance = null;
        }

        if (this.actionSoundInstance && !isActivePlayer) {
            audioManager.updateSound(
                this.actionSoundInstance,
                "otherPlayers",
                this.m_pos,
                {
                    layer: this.layer,
                    fallOff: 2,
                    filter: "muffled",
                },
            );
        }
    }

    playItemPickupSound(item: string, audioManager: AudioManager) {
        const itemDef = GameObjectDefs.typeToDefSafe(item) as LootDef;
        if (itemDef) {
            audioManager.playSound(itemDef.sound?.pickup, {
                channel: "ui",
            });
            if (itemDef.type == "throwable") {
                this.lastThrowablePickupSfxTicker = 0.3;
            }
        }
    }

    selectIdlePose() {
        const curWeapDef = GameObjectDefs.typeToDefSafe(this.m_netData.m_activeWeapon) as
            | GunDef
            | MeleeDef
            | ThrowableDef;

        let idlePose = "fists";

        if (this.downed) {
            idlePose = "downed";
        } else if ("anim" in curWeapDef && curWeapDef.anim.idlePose) {
            idlePose = curWeapDef.anim.idlePose;
        } else if (curWeapDef.type == "gun") {
            if (curWeapDef.pistol) {
                idlePose = curWeapDef.isDual ? "dualPistol" : "pistol";
            } else if (curWeapDef.isBullpup) {
                idlePose = "bullpup";
            } else if (curWeapDef.isLauncher) {
                idlePose = "launcher";
            } else if (curWeapDef.isMinigun) {
                idlePose = "minigun";
            } else {
                idlePose = curWeapDef.isDual ? "dualRifle" : "rifle";
            }
        } else if (curWeapDef.type == "throwable") {
            idlePose = "throwable";
        } else {
            idlePose = "fists";
        }
        return IdlePoses[idlePose] ? idlePose : "fists";
    }

    selectAnim(type: Anim) {
        const anim = function(type: string, mirror: boolean) {
            return {
                type: type,
                mirror: !!mirror && Math.random() < 0.5,
            };
        };
        switch (type) {
            case Anim.None:
                return anim("none", false);
            case Anim.Cook:
                return anim("cook", false);
            case Anim.Throw:
                return anim("throw", false);
            case Anim.Revive:
                return anim("revive", false);
            case Anim.CrawlForward:
                return anim("crawl_forward", true);
            case Anim.CrawlBackward:
                return anim("crawl_backward", true);
            case Anim.Melee: {
                const def = GameObjectDefs.typeToDefSafe(this.m_netData.m_activeWeapon) as MeleeDef;
                if (!def.anim?.attackAnims) {
                    return anim("fists", true);
                }
                const anims = def.anim.attackAnims;
                const selected = util.randomItem(anims);
                return anim(selected, selected == "fists" && anims.length == 1);
            }
            case Anim.DeployMelee: {
                const def = GameObjectDefs.typeToDefSafe(this.m_netData.m_activeWeapon) as MeleeDef;
                if (!def.anim?.deployAnims) {
                    return anim("fists", true);
                }
                return anim(util.randomItem(def.anim.deployAnims), false);
            }
            case Anim.IdleMelee: {
                const def = GameObjectDefs.typeToDefSafe(this.m_netData.m_activeWeapon) as MeleeDef;
                if (!def.anim?.idleAnims) {
                    return anim("fists", true);
                }
                return anim(util.randomItem(def.anim.idleAnims), false);
            }
            default:
                return anim("none", false);
        }
    }

    currentAnim() {
        return this.anim.type;
    }

    playAnim(type: Anim, seq: number) {
        this.anim.type = type;
        this.anim.data = this.selectAnim(type);
        this.anim.seq = seq;
        this.anim.ticker = 0;
        for (let i = 0; i < this.bones.length; i++) {
            const a = this.anim.bones[i];
            a.weight = 0;
            a.pose.copy(this.bones[i]);
        }
    }

    updateAnim(dt: number, animCtx: AnimCtx) {
        if (this.anim.data.type == "none") {
            this.playAnim(Anim.None, this.anim.seq);
        }
        if (this.currentAnim() != Anim.None) {
            const ticker = this.anim.ticker;
            this.anim.ticker += dt * 1;
            const anim = Animations[this.anim.data.type];

            const frames = anim.keyframes;
            let frameAIdx = -1;
            let frameBIdx = 0;
            for (
                ;
                this.anim.ticker >= frames[frameBIdx].time
                && frameBIdx < frames.length - 1;
            ) {
                frameAIdx++;
                frameBIdx++;
            }
            frameAIdx = math.max(frameAIdx, 0);
            const frameATime = frames[frameAIdx].time;
            const frameBTime = frames[frameBIdx].time;
            const t = math.min(
                (this.anim.ticker - frameATime) / (frameBTime - frameATime),
                1,
            );
            const frameABones = frames[frameAIdx].bones;
            const frameBBones = frames[frameBIdx].bones;
            const easingFn = frames[frameBIdx].easing;
            const lerpT = easingFn ? easingFn(t) : t;
            const mirror = this.anim.data.mirror;
            for (let i = 0; i < this.anim.bones.length; i++) {
                const bones = this.anim.bones[i];
                let bone: Bones = i;
                if (mirror) {
                    bone = i % 2 == 0 ? i + 1 : i - 1;
                }
                if (frameABones[bone] !== undefined && frameBBones[bone] !== undefined) {
                    bones.weight = frameAIdx == frameBIdx ? t : 1;
                    bones.pose.copy(Pose.lerp(lerpT, frameABones[bone]!, frameBBones[bone]!));
                    if (mirror) {
                        bones.pose.pos.y *= -1;
                        bones.pose.pivot.y *= -1;
                        bones.pose.rot *= -1;
                    }
                }
            }
            const lastFrame = frameBIdx == frames.length - 1 && math.eqAbs(t, 1);
            let effectTicker = this.anim.ticker;
            if (lastFrame) {
                effectTicker += 1;
            }
            for (let i = 0; i < anim.effects.length; i++) {
                const effect = anim.effects[i];
                if (effect.time >= ticker && effect.time < effectTicker) {
                    (this[effect.fn] as (ctx: AnimCtx, args: unknown) => void)(
                        animCtx,
                        effect.args,
                    );
                }
            }
            if (lastFrame) {
                this.playAnim(Anim.None, this.anim.seq);
            }
        }
    }

    animPlaySound(animCtx: AnimCtx, args: { sound: keyof MeleeDef["sound"] | keyof ThrowableDef["sound"] }) {
        const itemDef = GameObjectDefs.typeToDef(this.m_netData.m_activeWeapon) as MeleeDef | ThrowableDef;
        const sound = (itemDef.sound as Record<string, string>)[args.sound];
        if (sound) {
            animCtx.audioManager.playSound(sound, {
                channel: "sfx",
                soundPos: this.m_pos,
                fallOff: 3,
                layer: this.layer,
                filter: "muffled",
            });
        }
    }

    animSetThrowableState(_animCtx: AnimCtx, args: { state: ThrowableHandImgKey }) {
        this.throwableState = args.state;
    }

    animThrowableParticles(animCtx: AnimCtx, _args: unknown) {
        if (
            GameObjectDefs.typeToDef(this.m_netData.m_activeWeapon, "throwable")
                .useThrowParticles
        ) {
            // Pin
            const pinOff = v2.rotate(
                v2.create(0.75, 0.75),
                Math.atan2(this.m_dir.y, this.m_dir.x),
            );
            animCtx.particleBarn.addParticle(
                "fragPin",
                this.renderLayer,
                v2.add(this.m_pos, pinOff),
                v2.mul(v2.rotate(this.m_dir, Math.PI * 0.5), 4.5),
                1,
                Math.random() * Math.PI * 2,
                null,
                this.renderZOrd + 1,
            );
            const leverOff = v2.rotate(
                v2.create(0.75, -0.75),
                Math.atan2(this.m_dir.y, this.m_dir.x),
            );
            animCtx.particleBarn.addParticle(
                "fragLever",
                this.renderLayer,
                v2.add(this.m_pos, leverOff),
                v2.mul(v2.rotate(this.m_dir, -Math.PI * 0.25), 3.5),
                1,
                Math.random() * Math.PI * 2,
                null,
                this.renderZOrd + 1,
            );
        }
    }

    animMeleeCollision(animCtx: AnimCtx, args: { playerHit?: keyof MeleeDef["sound"] }) {
        const meleeDef = GameObjectDefs.typeToDefSafe(this.m_netData.m_activeWeapon);
        if (meleeDef?.type !== "melee") return;

        const meleeCol = this.getMeleeCollider();
        const meleeDist = meleeCol.rad + v2.length(v2.sub(this.m_pos, meleeCol.pos));

        const hits: Array<{
            pen: number;
            prio: number;
            pos: Vec2;
            vel: Vec2;
            layer: number;
            zOrd: number;
            particle: string;
            sound: string | undefined;
            soundFn: "playSound" | "playGroup";
        }> = [];

        // Obstacles
        let obstacles = animCtx.map.m_obstaclePool.m_getPool().filter((obj) => {
            return coldet.test(obj.collider, meleeCol);
        });

        for (let i = 0; i < obstacles.length; i++) {
            const obstacle = obstacles[i];
            if (!obstacle.active) continue;
            if (obstacle.dead || obstacle.isSkin) continue;
            if (obstacle.height < GameConfig.player.meleeHeight) continue;
            if (!util.sameLayer(obstacle.layer, this.layer & 1)) continue;

            let res = collider.intersectCircle(
                obstacle.collider,
                meleeCol.pos,
                meleeCol.rad,
            );
            if (!res) continue;

            // Certain melee weapons should perform a more expensive wall check
            // to not hit obstacles behind walls.
            if (meleeDef.cleave) {
                const meleeDir = v2.normalizeSafe(
                    v2.sub(obstacle.pos, this.m_pos),
                    v2.create(1, 0),
                );
                const wallCheck = collisionHelpers.intersectSegment(
                    animCtx.map.m_obstaclePool.m_getPool(),
                    this.m_pos,
                    meleeDir,
                    meleeDist,
                    obstacle.height,
                    this.layer,
                    false,
                );
                if (wallCheck && wallCheck.id !== obstacle.__id) {
                    continue;
                }
            }
            const obstacleDef = MapObjectDefs.typeToDef(obstacle.type, "obstacle") as ObstacleDef;
            const closestPt = v2.add(
                meleeCol.pos,
                v2.mul(v2.neg(res.dir), meleeCol.rad - res.pen),
            );
            const vel = v2.rotate(
                v2.mul(res.dir, 7.5),
                ((Math.random() - 0.5) * Math.PI) / 3,
            );
            hits.push({
                pen: res.pen,
                prio: 1,
                pos: closestPt,
                vel,
                layer: this.renderLayer,
                zOrd: this.renderZOrd,
                particle: obstacleDef.hitParticle,
                sound: obstacleDef.sound.punch,
                soundFn: "playGroup",
            });
        }

        // Players
        const ourTeamId = animCtx.playerBarn.getPlayerInfo(this.__id).teamId;
        const players = animCtx.playerBarn.playerPool.m_getPool();
        for (let i = 0; i < players.length; i++) {
            const playerCol = players[i];
            if (!playerCol.active) continue;
            if (playerCol.__id === this.__id || playerCol.dead) continue;
            if (!util.sameLayer(playerCol.layer, this.layer)) continue;

            const res = coldet.intersectCircleCircle(
                meleeCol.pos,
                meleeCol.rad,
                playerCol.m_pos,
                playerCol.m_rad,
            );
            if (!res) continue;

            const meleeDir = v2.normalizeSafe(
                v2.sub(playerCol.m_pos, this.m_pos),
                v2.create(1, 0),
            );

            const lineRes = coldet.intersectSegmentCircle(
                this.m_pos,
                v2.add(this.m_pos, v2.mul(meleeDir, meleeDist)),
                playerCol.m_pos,
                playerCol.m_rad,
            );
            const pt = lineRes ? lineRes.point : playerCol.m_pos;
            const distToPlayer = v2.length(v2.sub(pt, this.m_pos));

            const distToObstacle = collisionHelpers.intersectSegmentDist(
                obstacles,
                this.m_pos,
                meleeDir,
                meleeDist,
                GameConfig.player.meleeHeight,
                this.layer,
                false,
            );

            if (distToObstacle < distToPlayer) continue;

            const teamId = animCtx.playerBarn.getPlayerInfo(
                playerCol.__id,
            ).teamId;
            const vel = v2.rotate(
                meleeDir,
                ((Math.random() - 0.5) * Math.PI) / 3,
            );
            const hitSound = meleeDef.sound[args.playerHit!] || meleeDef.sound.playerHit;
            hits.push({
                pen: res.pen,
                prio: teamId == ourTeamId ? 2 : 0,
                pos: v2.copy(playerCol.m_pos),
                vel,
                layer: playerCol.renderLayer,
                zOrd: playerCol.renderZOrd,
                particle: "bloodSplat",
                sound: hitSound,
                soundFn: "playSound",
            });
        }

        hits.sort((a, b) => {
            if (a.prio == b.prio) {
                return b.pen - a.pen;
            }
            return a.prio - b.prio;
        });

        let hitCount = hits.length;
        if (!meleeDef.cleave) {
            hitCount = math.min(hitCount, 1);
        }

        for (let i = 0; i < hitCount; i++) {
            const hit = hits[i];
            animCtx.particleBarn.addParticle(
                hit.particle,
                hit.layer,
                hit.pos,
                hit.vel,
                1,
                Math.random() * Math.PI * 2,
                null,
                hit.zOrd + 1,
            );
            if (hit.sound) {
                animCtx.audioManager[hit.soundFn](hit.sound, {
                    channel: "hits",
                    soundPos: hit.pos,
                    layer: this.layer,
                    filter: "muffled",
                });
            }
        }
    }

    initSubmergeSprites() {
        const initSprite = function(sprite: PIXI.Sprite, img: string) {
            sprite.texture = PIXI.Texture.from(img);
            sprite.anchor.set(0.5, 0.5);
            sprite.tint = 0xffffff;
            sprite.alpha = 0;
            sprite.visible = false;
        };
        initSprite(this.bodySubmergeSprite, "player-wading-01.img");
        initSprite(this.handLSubmergeSprite, "player-hands-01.img");
        initSprite(this.handRSubmergeSprite, "player-hands-01.img");
        initSprite(this.footLSubmergeSprite, "player-feet-01.img");
        initSprite(this.footRSubmergeSprite, "player-feet-01.img");

        // submergeMaskScaleFactor reduces the number of verts generated
        // by PIXI.Graphics; we scale it back up to the world size remains
        // the same
        const mask = new PIXI.Graphics();
        mask.beginFill(0xff0000, 0.5);
        mask.drawCircle(0, 0, 38.0 * 2.0 * submergeMaskScaleFactor);
        mask.position.set(0, 0);
        this.bodySubmergeSprite.addChild(mask);
        this.bodySubmergeSprite.mask = mask;
        this.bodySubmergeSprite.scale.set(0.5, 0.5);
    }

    updateSubmersion(dt: number, map: Map) {
        const inWater = this.surface?.type == "water";

        // Compute submersion
        let submersionAmount = 0;
        if (inWater) {
            const river = this.surface?.data.river;
            const inRiver = river && !map.isInOcean(this.m_pos);
            const dist = inRiver
                ? river.distanceToShore(this.m_pos)
                : map.distanceToShore(this.m_pos);
            const maxDist = inRiver ? 12 : 16;
            submersionAmount = math.remap(dist, 0, maxDist, 0.6, 1);
        }
        this.submersion = math.lerp(dt * 4, this.submersion, submersionAmount);

        // Update sprites
        const submersionAlpha = this.submersion * 0.8;
        const submersionScale = (0.9 - this.submersion * 0.4) * 2;
        const maskScale = 1 / (submersionScale * submergeMaskScaleFactor);
        this.bodySubmergeSprite.scale.set(submersionScale, submersionScale);
        (this.bodySubmergeSprite.mask as PIXI.Sprite).scale.set(maskScale, maskScale);
        this.bodySubmergeSprite.alpha = submersionAlpha;
        this.bodySubmergeSprite.visible = submersionAlpha > 0.001;
        if (inWater) {
            this.bodySubmergeSprite.tint = this.surface!.data.waterColor!;
        }

        const limbs = [
            this.handLSubmergeSprite,
            this.handRSubmergeSprite,
            this.footLSubmergeSprite,
            this.footRSubmergeSprite,
        ];
        for (let i = 0; i < limbs.length; i++) {
            const limb = limbs[i];
            limb.alpha = this.downed ? submersionAlpha : 0;
            limb.visible = limb.alpha > 0.001;
            if (inWater) {
                limb.tint = this.surface!.data.waterColor!;
            }
        }
    }

    updateFrozenState(dt: number) {
        const fadeDuration = 0.25;
        if (this.m_netData.m_frozen) {
            this.frozenTicker = fadeDuration;
        } else {
            this.frozenTicker -= dt;
            this.updateFrozenImage = true;
        }
        this.bodyEffectSprite.alpha = this.m_netData.m_frozen
            ? 1
            : math.remap(this.frozenTicker, 0, fadeDuration, 0, 1);
        this.bodyEffectSprite.visible = this.frozenTicker > 0;
    }

    addRecoil(amount: number, leftHand: boolean, rightHand: boolean) {
        if (leftHand) {
            this.gunRecoilL += amount;
        }
        if (rightHand) {
            this.gunRecoilR += amount;
        }
    }

    isUnderground(map: Map) {
        if (this.layer != 1) {
            return false;
        }
        const structures = map.m_structurePool.m_getPool();

        for (let i = 0; i < structures.length; i++) {
            const s = structures[i];
            if (s.layers.length >= 2) {
                const layer = s.layers[1];
                if (collider.intersectCircle(layer.collision, this.m_pos, this.m_rad)) {
                    return layer.underground;
                }
            }
        }
        return true;
    }
}

export interface ClientPlayerStatus extends PlayerStatus {
    disconnected: boolean;
    playerId: number;
    posTarget: Vec2;
    posDelta: number;
    health: number;
    posInterp: number;
    timeSinceUpdate: number;
    timeSinceVisible: number;
    minimapAlpha: number;
    minimapVisible: boolean;
}

export class PlayerBarn {
    playerPool = new Pool(Player);
    playerInfo: Record<number, PlayerInfo & { nameTruncated: string; anonName: string }> = {};

    playerIds: number[] = [];
    teamInfo: Record<
        number,
        {
            teamId: number;
            playerIds: number[];
        }
    > = {};

    groupInfo: Record<
        number,
        {
            groupId: number;
            playerIds: number[];
        }
    > = {};

    playerStatus: Record<number, ClientPlayerStatus> = {};
    anonPlayerNames = false;

    m_update(
        dt: number,
        activeId: number,
        renderer: Renderer,
        particleBarn: ParticleBarn,
        camera: Camera,
        map: Map,
        inputBinds: InputBinds,
        audioManager: AudioManager,
        ui2Manager: UiManager2,
        preventInput: boolean,
        displayingStats: boolean,
        isSpectating?: boolean,
    ) {
        // Update players
        const players = this.playerPool.m_getPool();
        for (let i = 0; i < players.length; i++) {
            const p = players[i];
            if (p.active) {
                p.m_update(
                    dt,
                    this,
                    map,
                    audioManager,
                    particleBarn,
                    inputBinds,
                    camera,
                    renderer,
                    ui2Manager,
                    activeId,
                    preventInput,
                    displayingStats,
                    isSpectating!,
                );
            }
        }

        //
        // Update player status data
        //
        // @HACK: Set the local player data; the server will only
        // send status updates when not in solo-mode. We may also
        // have not yet received an update for ourselves yet, but
        // we always expect the local data to be available.
        const activeInfo = this.getPlayerInfo(activeId);
        const activePlayer = this.getPlayerById(activeId)!;

        this.setPlayerStatus(activeId, {
            hasData: true,
            pos: v2.copy(activePlayer.m_netData.m_pos),
            health: activePlayer.m_localData.m_health,
            disconnected: false,
            state: activePlayer.m_netData.m_state,
            role: activePlayer.m_netData.m_role,
            visible: true,
        });

        const statusUpdateRate = getPlayerStatusUpdateRate(map.factionMode);
        const keys = Object.keys(this.playerStatus);
        for (let i = 0; i < keys.length; i++) {
            const status = this.playerStatus[keys[i] as unknown as number];
            const playerId = status.playerId!;
            const playerInfo = this.getPlayerInfo(playerId);

            const player = this.getPlayerById(playerId);
            if (player) {
                // Update data with latest position if on screen
                status.posDelta = v2.length(v2.sub(player.m_netData.m_pos, status.pos));
                status.posTarget = v2.copy(player.m_netData.m_pos);
                status.posInterp = math.clamp(
                    status.posInterp! + dt * 0.2,
                    dt / statusUpdateRate,
                    1,
                );
                status.state = player.m_netData.m_state;
            } else {
                status.posInterp = dt / statusUpdateRate;
            }

            // Interpolate position
            const move = v2.sub(status.posTarget!, status.pos);
            const moveLen = v2.length(move);
            const moveDir = moveLen > 0.0001 ? v2.div(move, moveLen) : v2.create(1, 0);
            const moveAmt = math.min(moveLen, status.posDelta! * status.posInterp);
            status.pos = v2.add(status.pos, v2.mul(moveDir, moveAmt));

            status.timeSinceVisible! += dt;
            status.timeSinceUpdate! += dt;

            const fade = status.state != PlayerState.Dead
                    || (playerInfo.teamId != activeInfo.teamId && status.role != "leader")
                ? 0
                : 0.6;

            status.minimapAlpha = math.smoothstep(status.timeSinceVisible!, 0, 0.1)
                * math.lerp(math.smoothstep(status.timeSinceUpdate!, 2, 2.5), 1, fade);

            // @HACK: Fix issue in non-faction mode when spectating and swapping
            // between teams. We don't want the old player indicators to fade out
            // after moving to the new team
            if (!map.factionMode && playerInfo.teamId != activeInfo.teamId) {
                status.minimapAlpha = 0;
            }
            status.minimapVisible = status.minimapAlpha > 0.01;
        }
    }

    m_render(camera: Camera, debug: DebugRendererOpts) {
        const players = this.playerPool.m_getPool();
        for (let i = 0; i < players.length; i++) {
            const p = players[i];
            if (p.active) {
                p.render(camera, debug);
            }
        }
    }

    getPlayerById(id: number) {
        const pool = this.playerPool.m_getPool();
        for (let i = 0; i < pool.length; i++) {
            const p = pool[i];
            if (p.active && p.__id === id) {
                return p;
            }
        }
        return null;
    }

    setPlayerInfo(info: PlayerInfo) {
        this.playerInfo[info.playerId] = {
            playerId: info.playerId,
            teamId: info.teamId,
            groupId: info.groupId,
            name: info.name,
            nameTruncated: helpers.truncateString(
                info.name || "",
                "bold 16px arial",
                180,
            ),
            anonName: `Player${info.playerId - 2750}`,
            loadout: util.cloneDeep(info.loadout),
        };
        this.playerIds.push(info.playerId);
        this.playerIds.sort((a, b) => {
            return a - b;
        });
    }

    deletePlayerInfo(id: number) {
        const idx = this.playerIds.indexOf(id);
        if (idx !== -1) {
            this.playerIds.splice(idx, 1);
        }
        delete this.playerInfo[id];
        delete this.playerStatus[id];
    }

    getPlayerInfo(id: number) {
        return (
            this.playerInfo[id] || {
                playerId: 0,
                group: 0,
                teamId: 0,
                name: "",
                nameTruncated: "",
                anonName: "",
                loadout: {},
            }
        );
    }

    recomputeTeamData() {
        this.teamInfo = {};
        this.groupInfo = {};

        const keys = Object.keys(this.playerInfo);
        for (let i = 0; i < keys.length; i++) {
            const playerInfo = this.playerInfo[keys[i] as unknown as number];
            const playerId = playerInfo.playerId;

            const teamId = playerInfo.teamId;
            this.teamInfo[teamId] = this.teamInfo[teamId] || {
                teamId,
                playerIds: [],
            };
            this.teamInfo[teamId].playerIds.push(playerId);

            const groupId = playerInfo.groupId;
            this.groupInfo[groupId] = this.groupInfo[groupId] || {
                groupId,
                playerIds: [],
            };
            this.groupInfo[groupId].playerIds.push(playerId);
        }

        const teams = Object.keys(this.teamInfo);
        for (let i = 0; i < teams.length; i++) {
            this.teamInfo[teams[i] as unknown as number].playerIds.sort((a, b) => {
                return a - b;
            });
        }

        const groups = Object.keys(this.groupInfo);
        for (let i = 0; i < groups.length; i++) {
            this.groupInfo[groups[i] as unknown as number].playerIds.sort((a, b) => {
                return a - b;
            });
        }
    }

    getTeamInfo(teamId: number) {
        return this.teamInfo[teamId];
    }

    getGroupInfo(groupId: number) {
        return this.groupInfo[groupId];
    }

    updatePlayerStatus(
        teamId: number,
        playerStatus: PlayerStatus[],
        factionMode: boolean,
    ) {
        // In factionMode, playerStatus refers to all playerIds in the game.
        // In all other modes, playerStatus refers to only playerIds in our team.
        const team = this.getTeamInfo(teamId);
        const playerIds = factionMode ? this.playerIds : team.playerIds;

        if (playerIds.length != playerStatus.length) {
            errorLogManager.logError(
                `PlayerIds and playerStatus out of sync. OurLen: ${playerIds.length} MsgLen: ${playerStatus.length} FactionMode: ${factionMode}`,
            );
            return;
        }

        for (let i = 0; i < playerIds.length; i++) {
            const playerId = playerIds[i];
            const status = playerStatus[i];
            if (status.hasData) {
                this.setPlayerStatus(playerId, status);
            }
        }
    }

    setPlayerStatus(playerId: number, newStatus: PlayerStatus & { health?: number; disconnected?: boolean }) {
        const status = this.playerStatus[playerId] || {
            playerId,
            pos: v2.copy(newStatus.pos),
            posTarget: v2.copy(newStatus.pos),
            posDelta: v2.create(0, 0),
            health: 100,
            posInterp: 0,
            visible: false,
            state: PlayerState.Alive,
            disconnected: false,
            role: "",
            timeSinceUpdate: 0,
            timeSinceVisible: 0,
            minimapAlpha: 0,
            minimapVisible: false,
        };

        if (!status.minimapVisible) {
            status.pos = v2.copy(newStatus.pos);
            if (!status.visible && newStatus.visible) {
                status.timeSinceVisible = 0;
            }
        }

        status.visible = newStatus.visible;
        if (status.visible) {
            status.timeSinceUpdate = 0;
        }

        status.posTarget = v2.copy(newStatus.pos);
        status.posDelta = v2.length(v2.sub(newStatus.pos, status.pos));
        status.state = newStatus.state;
        status.role = newStatus.role;
        if (newStatus.health !== undefined) {
            status.health = newStatus.health;
        }
        if (newStatus.disconnected !== undefined) {
            status.disconnected = newStatus.disconnected;
        }
        this.playerStatus[playerId] = status;
    }

    getPlayerStatus(playerId: number) {
        return this.playerStatus[playerId];
    }

    updateGroupStatus(groupId: number, groupStatus: GroupStatus[]) {
        const info = this.getGroupInfo(groupId);
        if (info.playerIds.length != groupStatus.length) {
            errorLogManager.logError("PlayerIds and groupStatus out of sync");
            return;
        }
        for (let i = 0; i < info.playerIds.length; i++) {
            const playerId = info.playerIds[i];
            const playerStatus = groupStatus[i];

            // Stash groupStatus values into playerStatus
            const status = this.getPlayerStatus(playerId);
            if (status) {
                status.health = playerStatus.health;
                status.disconnected = playerStatus.disconnected;
            }
        }
    }

    getGroupColor(playerId: number) {
        const playerInfo = this.getPlayerInfo(playerId);
        const group = this.getGroupInfo(playerInfo.groupId);
        const groupIdx = group ? group.playerIds.indexOf(playerId) : 0;
        if (groupIdx >= 0 && groupIdx < GameConfig.groupColors.length) {
            return GameConfig.groupColors[groupIdx];
        }
        return 0xffffff;
    }

    getTeamColor(teamId: number) {
        const teamIdx = teamId - 1;
        if (teamIdx >= 0 && teamIdx < GameConfig.teamColors.length) {
            return GameConfig.teamColors[teamIdx];
        }
        return 0xffffff;
    }

    getPlayerName(
        playerId: number,
        activePlayerId: number,
        truncateForKillfeed: boolean,
    ) {
        const info = this.getPlayerInfo(playerId);
        if (!info) {
            return "";
        }
        let name = info.name;

        if (truncateForKillfeed) {
            name = info.nameTruncated;
        }

        // Anonymize player name if they aren't in the active player's group
        if (
            this.anonPlayerNames
            && this.getPlayerInfo(activePlayerId).groupId != info.groupId
        ) {
            name = info.anonName;
        }
        return name;
    }

    addDeathEffect(
        targetId: number,
        killerId: number,
        audioManager: AudioManager,
        particleBarn: ParticleBarn,
    ) {
        const target = this.getPlayerById(targetId);
        const killer = this.getPlayerById(killerId);
        if (target && killer?.m_hasPerk("turkey_shoot")) {
            audioManager.playGroup("cluck", {
                soundPos: target.m_pos,
                layer: target.layer,
                muffled: true,
            });
            audioManager.playSound("feather_01", {
                channel: "sfx",
                soundPos: target.m_pos,
                layer: target.layer,
                muffled: true,
            });
            const numParticles = Math.floor(util.random(30, 35));
            for (let i = 0; i < numParticles; i++) {
                const vel = v2.randomUnit(util.random(5, 15));
                particleBarn.addParticle(
                    "turkeyFeathersDeath",
                    target.layer,
                    target.m_pos,
                    vel,
                );
            }
        }
    }
}
