/**
 * [kit · 由模板仓同步，勿在插件里改] 模拟宿主里的"main.js"。
 *
 * - 加载的是真实的 src/host/main.ts，与生产包同一份代码；
 * - 用 Web Locks 保证同一浏览器里只有一个后台在跑（多开标签页时其余待命，持锁页关闭后自动接管）；
 * - 后台代码热更新：先 stop() 旧实例（清定时器、落盘），再 start() 新实例，界面经 hello 事件自动重新同步。
 */
import { PLUGIN_ID } from "../contract/meta";
import { start } from "../host/main";
import { createMockCindy } from "./mock-cindy";

declare const __CINDY_NODE__: boolean;

const mock = createMockCindy({ pluginId: PLUGIN_ID, hasNode: __CINDY_NODE__ });
(globalThis as { cindy?: unknown }).cindy = mock.cindy;

let release: () => void = () => {};
const stopped = new Promise<void>((resolve) => {
	release = resolve;
});

void navigator.locks.request(`${PLUGIN_ID}:dev-brain`, async () => {
	const stop = await start(mock.cindy);
	console.info(`[cindy-dev] ${PLUGIN_ID} 后台已启动`);
	await stopped;
	await stop();
});

if (import.meta.hot) {
	import.meta.hot.on("cindy:node-notification", (params: unknown) =>
		mock.emit({ type: "event", name: "node-notification", method: "event", params }),
	);
	import.meta.hot.dispose(() => {
		release();
		mock.dispose();
	});
	import.meta.hot.accept();
}
