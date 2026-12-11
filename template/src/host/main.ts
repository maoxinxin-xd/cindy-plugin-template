/**
 * main.js 的可释放启动函数。生产入口（entry.ts）与开发模拟宿主（src/dev/brain.ts）
 * 调用的是同一个 start()；热重载时开发宿主先调用返回的 stop() 再重新 start()。
 */
import type { ContractRouterClient } from "@orpc/contract";
import { PLUGIN_ID, PROTOCOL_VERSION } from "../contract/meta";
import type { NodeContract } from "../contract/node";
import { startBrainBridge } from "../kit/brain-bridge";
import { type CindyBrain, createHostMessages } from "../kit/cindy";
import { createNodeClient } from "../kit/node-link";
import { createFrameServer } from "../kit/relay";
import { createKvStorage } from "../kit/store";
import { serveTools } from "../kit/tools";
import { createHost } from "./host";

declare const __CINDY_NODE__: boolean;

export async function start(cindy: CindyBrain): Promise<() => Promise<void>> {
	const messages = createHostMessages(cindy);
	const host = await createHost({
		storage: createKvStorage(),
		confirm: cindy.confirm?.bind(cindy),
		node: __CINDY_NODE__ ? createNodeClient<ContractRouterClient<NodeContract>>(cindy) : undefined,
	});
	const bridge = startBrainBridge({
		pluginId: PLUGIN_ID,
		protocolVersion: PROTOCOL_VERSION,
		handle: createFrameServer(host.router),
		store: host.store,
	});
	const tools = serveTools(cindy, messages, host.tools);
	const offContext = messages.on((message) => {
		if (message.type === "host-context-changed") bridge.publish({ kind: "context" });
	});

	return async () => {
		offContext();
		tools.dispose();
		bridge.dispose();
		await host.dispose();
	};
}
