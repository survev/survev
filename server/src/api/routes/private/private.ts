import { and, eq, inArray } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { saveConfig } from "../../../../../config.ts";
import { QuestDefs } from "../../../../../shared/defs/gameObjects/questDefs.ts";
import { type MapDefKey, MapDefs } from "../../../../../shared/defs/mapDefs.ts";
import { GameObjectDefs } from "../../../../../shared/defs/register.ts";
import { TeamMode } from "../../../../../shared/gameConfig.ts";
import { zGiveItemParams, zRemoveItemParams } from "../../../../../shared/types/moderation.ts";
import { serverConfigPath } from "../../../config.ts";
import { isBehindProxy } from "../../../utils/proxyCheck.ts";
import {
    type SaveGameBody,
    zSetClientThemeBody,
    zSetForceLoginBody,
    zSetGameModeBody,
    zUpdateRegionBody,
} from "../../../utils/types.ts";
import { server } from "../../apiServer.ts";
import { databaseEnabledMiddleware, privateMiddleware, validateParams } from "../../auth/middleware.ts";
import { getRedisClient } from "../../cache/index.ts";
import { leaderboardCache } from "../../cache/leaderboard.ts";
import { db } from "../../db/index.ts";
import { itemsTable, type MatchDataTable, matchDataTable, userQuestTable, usersTable } from "../../db/schema.ts";
import type { Context } from "../../index.ts";
import { MOCK_USER_ID } from "../user/auth/mock.ts";
import { isBanned, logPlayerIPs, ModerationRouter } from "./ModerationRouter.ts";
import { incrementPassXp } from "./passXp.ts";

export const PrivateRouter = new Hono<Context>()
    .use(privateMiddleware)
    .route("/moderation", ModerationRouter)
    .post("/update_region", validateParams(zUpdateRegionBody), (c) => {
        const { regionId, data } = c.req.valid("json");

        server.updateRegion(regionId, data);
        return c.json({}, 200);
    })
    .post("/set_game_mode", validateParams(zSetGameModeBody), (c) => {
        const {
            index,
            map_name: mapName,
            team_mode: teamMode,
            enabled,
        } = c.req.valid("json");

        if (!MapDefs[mapName as MapDefKey]) {
            return c.json({ error: "Invalid map name" }, 400);
        }

        if (!server.modes[index]) {
            return c.json({ error: "Invalid mode index" }, 400);
        }

        server.modes[index] = {
            mapName: (mapName ?? server.modes[index].mapName) as MapDefKey,
            teamMode: teamMode ?? server.modes[index].teamMode,
            enabled: enabled ?? server.modes[index].enabled,
        };

        saveConfig(serverConfigPath, {
            modes: server.modes,
        });

        return c.json(
            { message: `Set mode ${index} to ${JSON.stringify(server.modes[index])}` },
            200,
        );
    })
    .post("/set_client_theme", validateParams(zSetClientThemeBody), (c) => {
        const { theme } = c.req.valid("json");

        if (!MapDefs[theme as MapDefKey]) {
            return c.json({ error: "Invalid map name" }, 400);
        }

        server.clientTheme = theme as MapDefKey;

        saveConfig(serverConfigPath, {
            clientTheme: server.clientTheme,
        });

        return c.json({ message: `Set client theme to ${theme}` }, 200);
    })
    .post("/set_force_login", validateParams(zSetForceLoginBody), (c) => {
        const { region, modeIndex, enabled } = c.req.valid("json");

        const regions = region === "all" ? Object.keys(server.regions) : [region];
        const modeIndices = modeIndex === 3 ? [0, 1, 2] : [modeIndex];

        for (const r of regions) {
            if (!server.forceLogin[r]) {
                server.forceLogin[r] = {};
            }
            for (const m of modeIndices) {
                server.forceLogin[r][m] = enabled;
            }
        }

        saveConfig(serverConfigPath, {
            forceLogin: server.forceLogin,
        });

        return c.json(
            { message: `Set forceLogin for ${region} mode ${modeIndex} to ${enabled}` },
            200,
        );
    })
    .post(
        "/toggle_captcha",
        validateParams(
            z.object({
                enabled: z.boolean(),
            }),
        ),
        (c) => {
            const { enabled } = c.req.valid("json");

            server.captchaEnabled = enabled;

            saveConfig(serverConfigPath, {
                captchaEnabled: enabled,
            });

            return c.json({ state: enabled }, 200);
        },
    )
    .post("/save_game", databaseEnabledMiddleware, async (c) => {
        const data = (await c.req.json()) as SaveGameBody;

        const matchData = data.matchData;

        if (!matchData.length) {
            return c.json({ error: "Empty match data" }, 400);
        }

        await db.insert(matchDataTable).values(matchData).onConflictDoNothing();

        await logPlayerIPs(matchData);
        try {
            await leaderboardCache.invalidateCache(matchData);
        } catch (e) {
            server.logger.error("Failed to invalidate leaderboard cache", e);
        }
        server.logger.info(`Saved game data for ${matchData[0].gameId}`);
        return c.json({}, 200);
    })
    .post(
        "/quest_progress",
        databaseEnabledMiddleware,
        validateParams(
            z.object({
                userId: z.string(),
                progress: z
                    .array(
                        z.object({
                            id: z.string(),
                            delta: z.number().positive(),
                        }),
                    )
                    .refine(
                        (entries) => new Set(entries.map((e) => e.id)).size === entries.length,
                        { message: "duplicate quest ids" },
                    ),
            }),
        ),
        async (c) => {
            const { userId, progress } = c.req.valid("json");

            if (progress.length === 0) {
                return c.json({ success: true }, 200);
            }

            const validEntries = progress
                .map((e) => ({ id: e.id, delta: Math.round(e.delta) }))
                .filter((e) => QuestDefs[e.id] && e.delta > 0);

            if (validEntries.length === 0) {
                return c.json({ success: true }, 200);
            }

            const userQuests = await db.query.userQuestTable.findMany({
                where: and(
                    eq(userQuestTable.userId, userId),
                    inArray(
                        userQuestTable.questType,
                        validEntries.map((e) => e.id),
                    ),
                ),
            });

            if (userQuests.length === 0) {
                return c.json({ success: true }, 200);
            }

            let xpGain = 0;
            const deltaById = new Map(validEntries.map((e) => [e.id, e.delta]));

            await db.transaction(async (tx) => {
                for (const quest of userQuests) {
                    const delta = deltaById.get(quest.questType) ?? 0;
                    if (delta <= 0) continue;

                    const def = QuestDefs[quest.questType];
                    if (!def) continue;
                    const nextProgress = Math.min(quest.target, quest.progress + delta);
                    const wasComplete = quest.complete;
                    const nowComplete = nextProgress >= quest.target;

                    if (!wasComplete && nowComplete) {
                        xpGain += def.xp;
                    }

                    if (nextProgress === quest.progress && wasComplete === nowComplete) {
                        continue;
                    }

                    await tx
                        .update(userQuestTable)
                        .set({
                            progress: nextProgress,
                            complete: nowComplete,
                        })
                        .where(eq(userQuestTable.id, quest.id));
                }

                if (xpGain <= 0) return;

                await incrementPassXp(tx, userId, xpGain);
            });

            return c.json({ success: true }, 200);
        },
    )
    .post(
        "/give_item",
        databaseEnabledMiddleware,
        validateParams(zGiveItemParams),
        async (c) => {
            const { item, slug, source } = c.req.valid("json");

            const def = GameObjectDefs.typeToDefSafe(item);

            if (!def) {
                return c.json({ message: "Invalid item type" }, 200);
            }

            const userId = await db.query.usersTable.findFirst({
                where: eq(usersTable.slug, slug),
                columns: {
                    id: true,
                },
            });

            if (!userId) {
                return c.json({ message: "User not found" }, 200);
            }

            const existing = await db.query.itemsTable.findFirst({
                where: and(eq(itemsTable.userId, userId.id), eq(itemsTable.type, item)),
                columns: {
                    type: true,
                },
            });

            if (existing) {
                return c.json({ message: "User already has item" }, 200);
            }

            await db.insert(itemsTable).values({
                userId: userId.id,
                type: item,
                source,
                timeAcquired: Date.now(),
            });

            return c.json({ message: `Item "${item}" given to ${slug}` }, 200);
        },
    )
    .post(
        "/remove_item",
        databaseEnabledMiddleware,
        validateParams(zRemoveItemParams),
        async (c) => {
            const { item, slug } = c.req.valid("json");

            const user = await db.query.usersTable.findFirst({
                where: eq(usersTable.slug, slug),
                columns: {
                    id: true,
                },
            });

            if (!user) {
                return c.json({ message: "User not found" }, 200);
            }

            await db
                .delete(itemsTable)
                .where(and(eq(itemsTable.userId, user.id), eq(itemsTable.type, item)));

            return c.json({ message: `Item "${item}" removed from ${slug}` }, 200);
        },
    )
    .post("/clear_cache", async (c) => {
        const client = await getRedisClient();
        await client.flushAll();
        return c.json({ message: "Successfully cleared leaderboard cache" }, 200);
    })
    .post(
        "/check_ip",
        validateParams(
            z.object({
                ip: z.string(),
            }),
        ),
        async (c) => {
            const { ip } = c.req.valid("json");

            const banData = await isBanned(ip, false);
            if (banData) {
                return c.json({ banned: true, banData: banData, behindProxy: false });
            }

            const isProxied = await isBehindProxy(ip, false);
            if (isProxied) {
                return c.json({ banned: false, banData: undefined, behindProxy: true });
            }

            return c.json({ banned: false, banData: undefined, behindProxy: false });
        },
    )
    .post(
        "/test/insert_game",
        databaseEnabledMiddleware,
        validateParams(
            z.object({
                kills: z.number().default(1),
            }),
        ),
        async (c) => {
            if (process.env.NODE_ENV === "production") {
                return c.json({}, 403);
            }

            const data = c.req.valid("json");
            const matchData: MatchDataTable = {
                gameId: crypto.randomUUID(),
                userId: MOCK_USER_ID,
                createdAt: new Date(),
                region: "na",
                mapId: 0,
                mapSeed: 9834567801234,
                username: MOCK_USER_ID,
                playerId: 9834,
                teamMode: TeamMode.Solo,
                teamCount: 4,
                teamTotal: 25,
                teamId: 7,
                timeAlive: 842,
                rank: 3,
                died: true,
                damageDealt: 1247,
                damageTaken: 862,
                killerId: 18765,
                killedIds: [
                    12543,
                    13587,
                    14298,
                    15321,
                    16754,
                ],
                ...data,
            };
            await leaderboardCache.invalidateCache([matchData]);
            await db.insert(matchDataTable).values(matchData);
            return c.json({ success: true }, 200);
        },
    );

export type PrivateRouteApp = typeof PrivateRouter;
