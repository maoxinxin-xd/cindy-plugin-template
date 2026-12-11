/** 生产入口：打包成 dist/package/node/worker.cjs（单文件、无外部依赖）。 */
import { serveStdio } from "../kit/node-stdio";
import { createWorker } from "./worker";

serveStdio((notify) => createWorker(notify));
