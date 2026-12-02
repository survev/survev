import type { AtlasDef } from "../atlasDefs.ts";
import { BuildingSprites } from "./buildings.ts";

export const FactionAtlas: AtlasDef = {
    images: [
        "map/map-airdrop-03.svg",
        "map/map-airdrop-04.svg",
        "map/map-building-bridge-xlg-floor-01.svg",
        "map/map-building-bridge-xlg-floor-02.svg",

        ...BuildingSprites.greenhouse,
        ...BuildingSprites.bunker_chrys,

        "map/map-case-meteor-01.svg",
        "map/map-case-meteor-res-01.svg",
        "map/map-chest-03f.svg",

        ...BuildingSprites.warehouse_complex,
        // 50v50 main bridge only
        "map/map-complex-warehouse-floor-04.svg",
        "map/map-complex-warehouse-floor-04a.svg",
        "map/map-complex-warehouse-floor-04b.svg",

        "map/map-chute-02.svg",
        "map/map-crate-res-03f.svg",

        "map/map-crate-02f.svg",
        "map/map-crate-02fx.svg",

        "map/map-crate-12.svg",
        "map/map-crate-13.svg",
        "map/map-crate-22.svg",
        "map/map-crate-22x.svg",

        "map/map-statue-01.svg",
        "map/map-statue-top-01.svg",
        "map/map-statue-top-02.svg",
        "map/map-statue-top-03.svg",
        "map/map-statue-top-04.svg",

        "map/map-bush-01f.svg",
        "map/map-tree-08f.svg",

        "map/map-stone-03f.svg",
        "map/map-stone-res-02f.svg",

        "map/map-tree-10f.svg",
        "map/map-tree-15.svg",
        "map/map-tree-16.svg",
        "map/map-light-01.svg",
    ],
};
