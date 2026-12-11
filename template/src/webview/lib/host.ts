/**
 * 界面与后台的唯一接线点：类型化 RPC 客户端 + 状态投影。
 * 组件里只用 `rpc.xxx()` 发命令、用 `useHost()` 读状态，不要自己 new BroadcastChannel。
 */
import type { ContractRouterClient } from "@orpc/contract";
import { useEffect } from "react";
import { useStore } from "zustand";
import { PLUGIN_ID, PROTOCOL_VERSION } from "../../contract/meta";
import type { AppState } from "../../contract/state";
import type { UiContract } from "../../contract/ui";
import { createProjection, type ProjectionState } from "../../kit/projection";
import { createRelayClient } from "../../kit/relay";
import { createWebviewLink } from "../../kit/webview-link";
import { reloadLocale } from "./i18n";

const link = createWebviewLink({ pluginId: PLUGIN_ID, protocolVersion: PROTOCOL_VERSION });

export const rpc = createRelayClient<ContractRouterClient<UiContract>>(link.exchange);

export const projection = createProjection<AppState>({
	load: (signal) => rpc.state.snapshot(undefined, { signal }),
	subscribe: link.subscribe,
	onContextChange: () => void reloadLocale(),
});

/** 在根组件调用一次：开始同步，卸载时释放。 */
export function useHostConnection() {
	useEffect(() => projection.start(), []);
}

export function useHost<T>(selector: (state: ProjectionState<AppState>) => T): T {
	return useStore(projection.store, selector);
}
