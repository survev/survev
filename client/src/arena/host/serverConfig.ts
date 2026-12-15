/**
 * Browser replacement for server/src/config.ts used when the server game code runs
 * inside the arena host web worker (see client/vite-plugins/arenaHostPlugin.ts).
 *
 * The real one reads survev-config.hjson with nodejs fs, the browser just uses the defaults.
 */
import { getDefaultConfig } from "../../../../configDefaults.ts";

export const serverConfigPath = "";

export const Config = getDefaultConfig(true);

Config.rateLimitsEnabled = false;
Config.uniqueInGameNames = true;
Config.logging.logDate = false;
Config.logging.infoLogs = false;
Config.logging.debugLogs = false;
Config.logging.warnLogs = true;
Config.logging.errorLogs = true;
Config.debug.allowBots = false;
Config.debug.allowEditMsg = false;
