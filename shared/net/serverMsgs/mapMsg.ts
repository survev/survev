import type { MapDef, MapDefKey } from "../../defs/mapDefs.ts";
import type { Collider } from "../../utils/coldet.ts";
import type { MapRiverData } from "../../utils/terrainGen.ts";
import type { Vec2 } from "../../utils/v2.ts";
import { type AbstractServerMsg, Constants, ServerMsgType } from "../constants.ts";
import type { BitStream } from "../stream.ts";

function serializeMapRiver(s: BitStream, data: MapRiverData) {
    s.writeUint8(data.width);
    s.writeUint8(data.looped ? 1 : 0);

    s.writeArray(data.points, 8, (pos) => {
        s.writeMapPos(pos);
    });
}

function deserializeMapRiver(s: BitStream): MapRiverData {
    return {
        width: s.readUint8(),
        looped: !!s.readUint8(),
        points: s.readArray(8, () => s.readMapPos()),
    };
}

type Place = MapDef["mapGen"]["places"][number];

function serializeMapPlace(s: BitStream, place: Place) {
    s.writeString(place.name);
    s.writeVec(place.pos, 0, 0, 1, 1, 16);
}

function deserializeMapPlaces(s: BitStream): Place {
    return {
        name: s.readString(),
        pos: s.readVec(0, 0, 1, 1, 16),
    };
}

export interface GroundPatch {
    bound: Collider;
    color: number;
    roughness: number;
    offsetDist: number;
    order?: number;
    useAsMapShape?: boolean;
}

function serializeMapGroundPatch(s: BitStream, patch: GroundPatch) {
    s.writeCollider(patch.bound);
    s.writeUint32(patch.color);
    s.writeFloat32(patch.roughness);
    s.writeFloat32(patch.offsetDist);
    s.writeBits(patch.order!, 7);
    s.writeBoolean(patch.useAsMapShape!);
}

function deserializeMapGroundPatch(s: BitStream): GroundPatch {
    return {
        bound: s.readCollider(),
        color: s.readUint32(),
        roughness: s.readFloat32(),
        offsetDist: s.readFloat32(),
        order: s.readBits(7),
        useAsMapShape: s.readBoolean(),
    };
}

interface MapObj {
    pos: Vec2;
    scale: number;
    type: string;
    ori: number;
}

export class MapMsg implements AbstractServerMsg {
    readonly type = ServerMsgType.Map;

    mapName = "" as MapDefKey;
    seed = 0;
    width = 0;
    height = 0;
    shoreInset = 0;
    grassInset = 0;
    rivers: MapRiverData[] = [];
    places: Place[] = [];
    objects: MapObj[] = [];
    groundPatches: GroundPatch[] = [];

    serialize(s: BitStream) {
        /* STRIP_FROM_PROD_CLIENT:START */
        s.writeString(this.mapName, Constants.MapNameMaxLen);
        s.writeUint32(this.seed);
        s.writeUint16(this.width);
        s.writeUint16(this.height);
        s.writeUint16(this.shoreInset);
        s.writeUint16(this.grassInset);

        s.writeArray(this.rivers, 8, (river) => {
            serializeMapRiver(s, river);
        });

        s.writeArray(this.places, 8, (place) => {
            serializeMapPlace(s, place);
        });

        const byType: Record<string, MapObj[]> = {};

        for (const obj of this.objects) {
            byType[obj.type] ||= [];
            byType[obj.type].push(obj);
        }
        const types = Object.keys(byType);
        s.writeArray(types, 8, (type) => {
            s.writeMapType(type);
            const objs = byType[type];

            s.writeArray(objs, 12, (obj) => {
                s.writeMapPos(obj.pos);
                s.writeFloat(obj.scale, Constants.MapObjectMinScale, Constants.MapObjectMaxScale, 8);
                s.writeBits(obj.ori, 2);
            });
        });
        s.writeAlignToNextByte();

        s.writeArray(this.groundPatches, 8, (obj) => {
            serializeMapGroundPatch(s, obj);
        });
        /* STRIP_FROM_PROD_CLIENT:END */
    }

    deserialize(s: BitStream) {
        this.mapName = s.readString(Constants.MapNameMaxLen) as MapDefKey;
        this.seed = s.readUint32();
        this.width = s.readUint16();
        this.height = s.readUint16();
        this.shoreInset = s.readUint16();
        this.grassInset = s.readUint16();

        this.rivers = s.readArray(8, () => {
            return deserializeMapRiver(s);
        });

        this.places = s.readArray(8, () => {
            return deserializeMapPlaces(s);
        });

        s.readArray(8, () => {
            const type = s.readMapType();

            const objs = s.readArray(12, () => {
                return {
                    type,
                    pos: s.readMapPos(),
                    scale: s.readFloat(Constants.MapObjectMinScale, Constants.MapObjectMaxScale, 8),
                    ori: s.readBits(2),
                };
            });
            this.objects.push(...objs);
        });
        s.readAlignToNextByte();

        this.groundPatches = s.readArray(8, () => {
            return deserializeMapGroundPatch(s);
        });
    }
}
