import type { Hono } from "hono";
import type { UpgradeWebSocket } from "hono/ws";
import type { SiteInfoRes } from "../../../shared/types/api.ts";
import { Config } from "../config.ts";
import { TeamMenu } from "../teamMenu.ts";
import { GIT_VERSION } from "../utils/gitRevision.ts";
import { defaultLogger, ServerLogger } from "../utils/logger.ts";
import type { FindGamePrivateBody, FindGamePrivateRes } from "../utils/types.ts";

class Region {
    data: (typeof Config)["regions"][string];
    playerCount = 0;

    lastUpdateTime = Date.now();

    constructor(readonly id: string) {
        this.data = Config.regions[this.id];
    }

    async fetch<Data extends object>(endPoint: string, body: object) {
        const url = `http${this.data.https ? "s" : ""}://${this.data.address}/${endPoint}`;

        try {
            const res = await fetch(url, {
                method: "POST",
                headers: {
                    "content-type": "application/json",
                    "survev-api-key": Config.secrets.SURVEV_API_KEY,
                },
                body: JSON.stringify(body),
            });

            if (res.ok) {
                return (await res.json()) as Data;
            }

            defaultLogger.warn(`Region ${this.id} returned status ${res.statusText}`);
        } catch (err) {
            defaultLogger.error(`Error fetching region ${this.id}`, err);
        }
    }

    async findGame(body: FindGamePrivateBody): Promise<FindGamePrivateRes> {
        const data = await this.fetch<FindGamePrivateRes>("api/find_game", body);
        if (!data) {
            return { error: "find_game_failed" };
        }
        return data;
    }
}

interface RegionData {
    playerCount: number;
}

export class ApiServer {
    readonly logger = new ServerLogger("Server");

    teamMenu = new TeamMenu(this);

    regions = new Map<string, Region>();

    modes = [...Config.modes];
    clientTheme = Config.clientTheme;

    captchaEnabled = Config.captchaEnabled;

    forceLogin = Config.forceLogin;

    constructor() {
        for (const region in Config.regions) {
            this.regions.set(region, new Region(region));
        }

        for (const region of Object.keys(Config.regions)) {
            if (!this.forceLogin[region]) {
                this.forceLogin[region] = {};
            }
            for (let m = 0; m <= 2; m++) {
                if (this.forceLogin[region][m] === undefined) {
                    this.forceLogin[region][m] = false;
                }
            }
        }
    }

    init(app: Hono, upgradeWebSocket: UpgradeWebSocket) {
        this.teamMenu.init(app, upgradeWebSocket);
    }

    getSiteInfo(): SiteInfoRes {
        const data: SiteInfoRes = {
            modes: this.modes,
            pops: {},
            youtube: { name: "", link: "" },
            twitch: [],
            country: "US",
            gitRevision: GIT_VERSION,
            captchaEnabled: this.captchaEnabled,
            clientTheme: this.clientTheme,
            forceLogin: this.forceLogin,
        };

        for (const [regionId, region] of this.regions.entries()) {
            data.pops[regionId] = {
                playerCount: region.playerCount,
                l10n: Config.regions[regionId].l10n,
            };
        }
        return data;
    }

    updateRegion(regionId: string, regionData: RegionData) {
        const region = this.regions.get(regionId);
        if (!region) {
            this.logger.warn("updateRegion: Invalid region", regionId);
            return;
        }
        region.playerCount = regionData.playerCount;
        region.lastUpdateTime = Date.now();
    }

    async findGame(body: FindGamePrivateBody): Promise<FindGamePrivateRes> {
        const region = this.regions.get(body.region);
        if (region) {
            return await region.findGame(body);
        }
        return { error: "invalid_region" };
    }
}

export const server = new ApiServer();
