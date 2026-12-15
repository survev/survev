import type { ConfigType } from "./configType.ts";
import { TeamMode } from "./shared/gameConfig.ts";

/**
 * Default config values, kept free of nodejs imports
 * so the browser (P2P arena host) can also use them
 */
export function getDefaultConfig(isProduction: boolean): ConfigType {
    const isDev = !isProduction;

    return {
        apiServer: {
            host: "0.0.0.0",
            port: 8000,
        },
        gameServer: {
            host: "0.0.0.0",
            port: 8001,
            apiServerUrl: "",
            thisRegion: "local",
            firstGamePort: 9000,
            maxGames: 64,
        },
        vite: {
            host: "127.0.0.1",
            port: 3000,
        },
        regions: {},
        proxies: {},
        modes: [
            { mapName: "main", teamMode: TeamMode.Solo, enabled: true },
            { mapName: "main", teamMode: TeamMode.Duo, enabled: true },
            { mapName: "main", teamMode: TeamMode.Squad, enabled: true },
        ],
        clientTheme: "main",
        passType: "pass_survivr2",
        gameTps: 100,
        netSyncTps: 33,
        logging: {
            logDate: true,
            infoLogs: true,
            debugLogs: isDev,
            warnLogs: true,
            errorLogs: true,
        },
        database: {
            enabled: true,
            host: "127.0.0.1",
            user: "survev",
            password: "survev",
            database: "survev",
            port: 5432,
        },
        oauthRedirectURI: "",
        oauthBasePath: "/",
        secrets: {
            SURVEV_API_KEY: "",
            SURVEV_IP_SECRET: "",
        },
        captchaEnabled: false,
        cachingEnabled: false,
        rateLimitsEnabled: isProduction,
        uniqueInGameNames: true,
        debug: {
            spawnMode: "default",
            allowBots: isDev,
            allowEditMsg: isDev,
            allowMockAccount: isDev,
        },
        defaultItems: {},
    };
}
