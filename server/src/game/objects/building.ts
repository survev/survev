import { Puzzles } from "../../../../shared/defs/puzzles.ts";
import { MapObjectDefs } from "../../../../shared/defs/register.ts";
import { DamageType } from "../../../../shared/gameConfig.ts";
import { ObjectType } from "../../../../shared/net/objectSerializeFns.ts";
import { type AABB, coldet, type Collider } from "../../../../shared/utils/coldet.ts";
import { collider } from "../../../../shared/utils/collider.ts";
import { mapHelpers } from "../../../../shared/utils/mapHelpers.ts";
import { math } from "../../../../shared/utils/math.ts";
import { assert, util } from "../../../../shared/utils/util.ts";
import { v2, type Vec2 } from "../../../../shared/utils/v2.ts";
import type { Game } from "../game.ts";
import type { Decal } from "./decal.ts";
import { BaseGameObject } from "./gameObject.ts";
import type { Obstacle } from "./obstacle.ts";
import type { Player } from "./player.ts";
import type { Structure } from "./structure.ts";

export class Building extends BaseGameObject {
    mapObstacleBounds: Collider[] = [];

    override readonly __type = ObjectType.Building;
    bounds: AABB;

    type: string;

    layer: number;

    wallsToDestroy: number;
    ceilingDead = false;
    ceilingDamaged = false;
    ori: number;
    occupiedDisabled = false;
    occupied = false;

    hasPuzzle = false;

    puzzle?: {
        solved: boolean;
        errSeq: number;
        inputCode: string[];

        /**
         * Reset ticker after error or completion
         */
        resetTicker: number;
        /**
         * Ticker to execute the action after the puzzle is completed
         */
        completeTicker: number;
        /**
         * Reset ticker after no new puzzle piece has been pressed
         */
        idleResetTicker: number;

        interactedBy?: Player;
    };

    scale = 1;

    childObjects: Array<Obstacle | Building | Structure | Decal> = [];
    parentStructure?: Structure;
    parentBuilding?: Building;

    surfaces: Array<{
        type: string;
        colliders: Collider[];
    }> = [];

    zoomRegions: Array<{
        zoomIn?: AABB;
        zoomOut?: AABB;
        zoom?: number;
        noZoom?: boolean;
    }> = [];

    healRegions?: Array<{
        collision: Collider;
        healRate: number;
    }> = [];

    groundPatches?: Array<{
        bound: Collider;
        color: number;
        roughness: number;
        offsetDist: number;
        order?: number;
        useAsMapShape?: boolean;
    }> = [];

    goreRegion?: AABB;

    hasOccupiedEmitters: boolean;
    emitterBounds: AABB;

    rot: number;

    zIdx: number;

    constructor(
        game: Game,
        type: string,
        pos: Vec2,
        ori: number,
        layer: number,
        parentId?: number,
    ) {
        super(game, pos);
        this.layer = layer;
        this.ori = ori;
        this.type = type;

        const parent = this.game.objectRegister.getById(parentId ?? 0);

        if (parent?.__type === ObjectType.Building) {
            this.parentBuilding = parent;
        } else if (parent?.__type === ObjectType.Structure) {
            this.parentStructure = parent;
        }

        if (
            this.parentBuilding
            && !this.parentStructure
            && this.parentBuilding.parentStructure
        ) {
            this.parentStructure = this.parentBuilding.parentStructure;
        }

        const def = MapObjectDefs.typeToDef(this.type, "building");

        this.rot = math.oriToRad(ori);

        this.zIdx = def.zIdx ?? 0;

        this.bounds = collider.transform(
            mapHelpers.getBoundingCollider(type),
            v2.create(0, 0),
            this.rot,
            1,
        ) as AABB;

        // transforms heal region local coordinates to world coordinates
        this.healRegions = def.healRegions?.map((hr) => {
            return {
                collision: collider.transform(
                    hr.collision,
                    this.pos,
                    this.rot,
                    this.scale,
                ),
                healRate: hr.healRate,
            };
        });

        this.groundPatches = def.mapGroundPatches
            ?.map(gp => ({
                bound: collider.transform(
                    gp.bound,
                    this.pos,
                    this.rot,
                    this.scale,
                ),
                color: gp.color,
                roughness: gp.roughness ?? 0,
                offsetDist: gp.offsetDist ?? 0,
                order: gp.order ?? 0,
                useAsMapShape: gp.useAsMapShape ?? true,
            }));

        if (def.goreRegion) {
            this.goreRegion = collider.transform(
                def.goreRegion,
                this.pos,
                this.rot,
                this.scale,
            ) as AABB;
        }

        this.wallsToDestroy = def.ceiling.destroy?.wallCount ?? Infinity;

        this.surfaces = [];

        for (let i = 0; i < def.floor.surfaces.length; i++) {
            const surfaceDef = def.floor.surfaces[i];
            const surface = {
                type: surfaceDef.type,
                colliders: [] as Collider[],
            };
            for (let i = 0; i < surfaceDef.collision.length; i++) {
                surface.colliders.push(
                    collider.transform(surfaceDef.collision[i], this.pos, this.rot, 1),
                );
            }
            this.surfaces.push(surface);
        }

        const zoomInBounds: AABB[] = [];
        for (let i = 0; i < def.ceiling.zoomRegions.length; i++) {
            const region = def.ceiling.zoomRegions[i];
            const zoomIn = region.zoomIn
                ? (collider.transform(
                    region.zoomIn,
                    this.pos,
                    this.rot,
                    this.scale,
                ) as AABB)
                : undefined;

            if (zoomIn) {
                zoomInBounds.push(zoomIn);
            }

            this.zoomRegions.push({
                zoomIn,
                zoomOut: region.zoomOut
                    ? (collider.transform(
                        region.zoomOut,
                        this.pos,
                        this.rot,
                        this.scale,
                    ) as AABB)
                    : undefined,
                zoom: region.zoom,
                noZoom: region.noZoom,
            });
        }

        this.hasOccupiedEmitters = !!def.occupiedEmitters && def.occupiedEmitters.length > 0;
        const emitterBounds = coldet.boundingAabb(zoomInBounds);
        this.emitterBounds = collider.createAabb(emitterBounds.min, emitterBounds.max);

        if (def.puzzle) {
            this.hasPuzzle = true;

            this.puzzle = {
                solved: false,
                errSeq: 0,
                inputCode: [],

                resetTicker: 0,
                completeTicker: 0,
                idleResetTicker: 0,
                interactedBy: undefined,
            };
        }
    }

    update(dt: number) {
        if (this.hasPuzzle && this.puzzle) {
            const puzzleDef = MapObjectDefs.typeToDef(this.type, "building").puzzle!;

            if (this.puzzle.resetTicker > 0) {
                this.puzzle.resetTicker -= dt;
                if (this.puzzle.resetTicker <= 0) {
                    this.resetPuzzle();
                }
            }

            if (this.puzzle.solved && this.puzzle.completeTicker > 0) {
                this.puzzle.completeTicker -= dt;

                if (this.puzzle.completeTicker <= 0) {
                    for (const obj of this.childObjects) {
                        if (
                            obj.__type === ObjectType.Obstacle
                            && obj.type === puzzleDef.completeUseType
                        ) {
                            if (obj.isDoor) {
                                obj.toggleDoor();
                            } else if (obj.isButton) {
                                obj.useButton();
                            } else {
                                obj.kill({
                                    damageType: DamageType.Player,
                                    dir: v2.create(0, 0),
                                    source: this.puzzle.interactedBy,
                                });
                            }
                        }
                    }
                }
            }

            if (this.puzzle.idleResetTicker > 0) {
                this.puzzle.idleResetTicker -= dt;
                if (this.puzzle.idleResetTicker <= 0) {
                    this.puzzle.errSeq++;
                    this.setPartDirty();
                    this.startReset(puzzleDef.errorResetDelay);
                }
            }
        }

        if (this.hasOccupiedEmitters && !this.occupiedDisabled) {
            const oldOccupiedState = this.occupied;

            this.occupied = false;

            const livingPlayers = this.game.playerBarn.livingPlayers;
            const ebMin = this.emitterBounds.min;
            const ebMax = this.emitterBounds.max;

            for (let i = 0; i < livingPlayers.length; i++) {
                const player = livingPlayers[i];
                if (!util.sameLayer(player.layer, this.layer)) continue;
                if (
                    player.pos.x + player.rad < ebMin.x
                    || player.pos.x - player.rad > ebMax.x
                    || player.pos.y + player.rad < ebMin.y
                    || player.pos.y - player.rad > ebMax.y
                ) {
                    continue;
                }
                for (let j = 0; j < this.zoomRegions.length; j++) {
                    const region = this.zoomRegions[j];

                    if (!region.zoomIn) continue;
                    if (
                        coldet.testCircleAabb(
                            player.pos,
                            player.rad,
                            region.zoomIn.min,
                            region.zoomIn.max,
                        )
                    ) {
                        this.occupied = true;
                        break;
                    }
                }
                if (this.occupied) {
                    break;
                }
            }

            if (this.occupied !== oldOccupiedState) {
                this.setPartDirty();
            }
        }
    }

    obstacleDestroyed(obstacle: Obstacle): void {
        const def = MapObjectDefs.typeToDef(obstacle.type, "obstacle");

        if (def.damageCeiling) {
            this.ceilingDamaged = true;
            this.setPartDirty();
        }

        if (def.disableBuildingOccupied) {
            this.occupied = false;
            this.occupiedDisabled = true;
        }

        if (obstacle.isWall) {
            // ceiling destroy logic
            this.wallsToDestroy--;
            if (this.wallsToDestroy <= 0 && !this.ceilingDead) {
                this.ceilingDead = true;
                this.setPartDirty();
            }
        }
    }

    delete(): void {
        const dfs = (obj: Obstacle | Building | Structure | Decal) => {
            switch (obj.__type) {
                case ObjectType.Obstacle:
                case ObjectType.Decal:
                    obj.destroy();
                    break;
                case ObjectType.Building:
                    for (let i = 0; i < obj.childObjects.length; i++) {
                        const childObj = obj.childObjects[i];
                        dfs(childObj);
                    }
                    obj.destroy();
                    break;
                case ObjectType.Structure:
                    const topFloor = this.game.objectRegister.getById(
                        obj.layerObjIds[0],
                    ) as Building;
                    const bottomFloor = this.game.objectRegister.getById(
                        obj.layerObjIds[1],
                    ) as Building;
                    if (topFloor) dfs(topFloor);
                    if (bottomFloor) dfs(bottomFloor);
                    break;
            }
        };
        dfs(this);
    }

    refresh(): void {
        this.game.map.genBuilding(
            this.type,
            v2.copy(this.pos),
            this.layer,
            this.ori,
            this.parentStructure?.__id,
            undefined,
            true,
        );
        this.delete();
    }

    updatePos(newPos: Vec2): void {
        const deltaPos = v2.sub(newPos, this.pos);
        const dfs = (obj: Obstacle | Building | Structure | Decal) => {
            obj.pos = v2.add(obj.pos, deltaPos);
            this.game.map.clampToMapBounds(obj.pos);
            switch (obj.__type) {
                case ObjectType.Obstacle:
                    obj.setPartDirty();
                    break;
                case ObjectType.Decal:
                    obj.setDirty();
                    break;
                case ObjectType.Building:
                    obj.setDirty();
                    for (let i = 0; i < obj.childObjects.length; i++) {
                        const childObj = obj.childObjects[i];
                        dfs(childObj);
                    }

                    break;
                case ObjectType.Structure:
                    const topFloor = this.game.objectRegister.getById(
                        obj.layerObjIds[0],
                    ) as Building;
                    const bottomFloor = this.game.objectRegister.getById(
                        obj.layerObjIds[1],
                    ) as Building;
                    if (topFloor) dfs(topFloor);
                    if (bottomFloor) dfs(bottomFloor);
                    break;
            }
        };
        dfs(this);
    }

    puzzlePieceToggled(piece: Obstacle): void {
        assert(this.puzzle);
        // don't accept new inputs while we are running a reset ticker
        if (this.puzzle.resetTicker > 0) return;

        const puzzleDef = MapObjectDefs.typeToDef(this.type, "building").puzzle!;

        this.puzzle.idleResetTicker = 0;

        this.puzzle.inputCode.push(piece.puzzlePiece!);

        let puzzleName = puzzleDef.name;
        if (this.game.map.woodsMode && puzzleName === "bunker_eye_02") {
            puzzleName = "bunker_eye_02_woods";
        }

        const puzzleCode = Puzzles[puzzleName];

        if (this.puzzle.inputCode.join("-") === puzzleCode.join("-")) {
            this.puzzle.interactedBy = piece?.interactedBy;
            this.puzzle.solved = true;
            if (this.parentStructure) {
                const def = MapObjectDefs.typeToDef(this.parentStructure.type, "structure");
                if (def.interiorSound?.puzzle === puzzleDef.name) {
                    this.parentStructure.interiorSoundAlt = true;
                    this.parentStructure.setDirty();
                }
            }
            this.setPartDirty();

            this.startReset(puzzleDef.completeOffDelay);
            this.puzzle.completeTicker = puzzleDef.completeUseDelay;
        } else if (this.puzzle.inputCode.length >= puzzleCode.length) {
            this.puzzle.errSeq++;
            this.setPartDirty();

            this.startReset(puzzleDef.errorResetDelay);
        } else {
            this.puzzle.idleResetTicker = puzzleDef.pieceResetDelay;
        }
    }

    onGoreRegionKill() {
        for (const obj of this.childObjects) {
            if (obj.__type === ObjectType.Decal && obj.hasGore) {
                obj.goreKills++;
                obj.setDirty();
            }
        }
    }

    startReset(time: number) {
        assert(this.puzzle);

        // lock buttons until the reset is finished
        for (const piece of this.childObjects) {
            if (
                piece.__type === ObjectType.Obstacle
                && piece.isButton
                && piece.puzzlePiece
            ) {
                piece.button!.canUse = false;
                piece.setDirty();
            }
        }
        this.puzzle.resetTicker = time;
    }

    resetPuzzle(): void {
        assert(this.puzzle);
        this.puzzle.inputCode.length = 0;
        this.puzzle.idleResetTicker = 0;
        this.puzzle.resetTicker = 0;

        for (const piece of this.childObjects) {
            if (
                piece.__type === ObjectType.Obstacle
                && piece.isButton
                && piece.puzzlePiece
            ) {
                piece.button!.canUse = !this.puzzle.solved;
                piece.button!.onOff = false;
                piece.button!.seq++;
                piece.setDirty();
            }
        }
        this.setPartDirty();
    }
}
