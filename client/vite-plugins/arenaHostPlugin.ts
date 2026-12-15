import path from "node:path";
import type { Plugin } from "vite";

/**
 * The P2P arena host runs the server game code (server/src/game) inside a web worker.
 *
 * That code imports server/src/config.ts, which reads survev-config.hjson with nodejs fs.
 * This plugin swaps it with client/src/arena/host/serverConfig.ts when it's imported from the server source tree.
 * (node:util is aliased to client/src/arena/host/nodeUtilShim.ts on vite.config.mts)
 *
 * Paths are derived from the importer (instead of this file location) so it keeps working
 * when the repo is accessed through symlinks / mapped drives.
 */
export function arenaHostPlugin(): Plugin {
    const toPosix = (p: string) => p.split("?")[0].replaceAll("\\", "/");
    const marker = "/server/src/";

    return {
        name: "arena-host-plugin",
        enforce: "pre",
        resolveId(source, importer) {
            if (!importer) return null;
            const importerPath = toPosix(importer);
            const markerIdx = importerPath.toLowerCase().lastIndexOf(marker);
            if (markerIdx === -1) return null;

            const repoRoot = importerPath.slice(0, markerIdx);
            const shimDir = `${repoRoot}/client/src/arena/host`;

            if (source.startsWith(".")) {
                // join (not resolve) so windows drive paths aren't treated as relative
                const resolved = path.posix.join(path.posix.dirname(importerPath), source);
                if (resolved.toLowerCase() === `${repoRoot}/server/src/config.ts`.toLowerCase()) {
                    return `${shimDir}/serverConfig.ts`;
                }
            }
            return null;
        },
    };
}
