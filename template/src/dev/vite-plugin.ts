/**
 * [kit · 由模板仓同步，勿在插件里改] `pnpm dev` 的模拟宿主（只在 vite serve 时加载，不进插件包）。
 *
 * 用同源 HTTP 端点模拟 Cindy 给插件页面的能力：
 *   GET  /wake            → 唤醒（固定成功）
 *   GET/PUT /kv           → 插件 KV，落在 .dev-data/kv.json（≤64KB，整体覆盖）
 *   GET  /app-context     → 宿主语言；页面带 ?locale=en 会写入 cookie
 *   POST /__dev/node      → 把 main.js 的 Node 请求交给本进程里的 src/node/worker.ts，
 *                          改动 src/node、src/contract、src/kit 后自动重建 worker（热重载）
 * worker 的 notify 经 Vite HMR 通道推给模拟宿主 iframe，转成 node-notification 事件。
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { Connect, Plugin, ViteDevServer } from "vite";

const KV_LIMIT = 64 * 1024;

interface DevWorker {
	handle(frame: string): Promise<string>;
	dispose(): Promise<void> | void;
}

async function readBody(request: Connect.IncomingMessage, limit: number): Promise<string> {
	let size = 0;
	const chunks: Buffer[] = [];
	for await (const chunk of request) {
		size += (chunk as Buffer).length;
		if (size > limit) throw Object.assign(new Error("Payload too large"), { status: 413 });
		chunks.push(chunk as Buffer);
	}
	return Buffer.concat(chunks).toString("utf8");
}

function json(response: Parameters<Connect.NextHandleFunction>[1], status: number, body?: unknown) {
	response.statusCode = status;
	if (body === undefined) return response.end();
	response.setHeader("content-type", "application/json; charset=utf-8");
	response.end(JSON.stringify(body));
}

export function cindyDevHost(options: { root: string; hasNode: boolean }): Plugin {
	const kvFile = resolve(options.root, ".dev-data/kv.json");
	let worker: Promise<DevWorker> | null = null;

	const loadWorker = (server: ViteDevServer) => {
		worker ??= server
			.ssrLoadModule("/node/worker.ts")
			.then((module) =>
				(module as { createWorker: (notify: (params: unknown) => void) => DevWorker }).createWorker((params) =>
					server.ws.send({ type: "custom", event: "cindy:node-notification", data: params }),
				),
			);
		return worker;
	};

	return {
		name: "cindy-dev-host",
		apply: "serve",
		configureServer(server) {
			server.watcher.on("change", (file) => {
				if (!worker || !/[\\/]src[\\/](node|contract|kit)[\\/]/.test(file)) return;
				const previous = worker;
				worker = null;
				void previous.then((instance) => instance.dispose()).catch(() => {});
			});

			server.middlewares.use(async (request, response, next) => {
				const url = new URL(request.url ?? "/", "http://127.0.0.1");
				try {
					if (url.pathname === "/") {
						response.statusCode = 302;
						response.setHeader("location", "/webview/");
						return response.end();
					}
					if (url.pathname === "/wake") return json(response, 200, { state: "running" });
					if (url.pathname === "/app-context") {
						const cookie = /(?:^|;\s*)cindy-dev-locale=([\w-]+)/.exec(request.headers.cookie ?? "")?.[1];
						const uiLocale = cookie ?? process.env.CINDY_DEV_LOCALE ?? "zh-CN";
						const locale = ["zh-CN", "en", "ja", "ko"].includes(uiLocale) ? uiLocale : "en";
						return json(response, 200, { ok: true, context: { region: "cn", locale, uiLocale } });
					}
					if (url.pathname === "/kv") {
						if (request.method === "GET") {
							const text = await readFile(kvFile, "utf8").catch(() => "{}");
							return json(response, 200, JSON.parse(text));
						}
						if (request.method === "PUT" || request.method === "POST") {
							const text = await readBody(request, KV_LIMIT);
							const value = JSON.parse(text) as unknown;
							if (!value || typeof value !== "object" || Array.isArray(value)) return json(response, 400);
							await mkdir(resolve(options.root, ".dev-data"), { recursive: true });
							await writeFile(kvFile, JSON.stringify(value, null, 2));
							return json(response, 204);
						}
						return json(response, 405);
					}
					if (url.pathname === "/__dev/node" && request.method === "POST") {
						if (!options.hasNode) return json(response, 200, { ok: false, message: "ghost.json 没有声明 node" });
						const { frame } = JSON.parse(await readBody(request, 256 * 1024)) as { frame: string };
						try {
							const instance = await loadWorker(server);
							return json(response, 200, { ok: true, result: { frame: await instance.handle(frame) } });
						} catch (error) {
							server.config.logger.error(`[cindy-dev] node worker: ${String(error)}`);
							worker = null;
							return json(response, 200, { ok: false, message: "Node 工作进程出错（见终端日志）" });
						}
					}
				} catch (error) {
					const status = (error as { status?: number }).status ?? 500;
					return json(response, status, { error: String(error) });
				}
				next();
			});
		},
	};
}
