/**
 * [kit · 由模板仓同步，勿在插件里改] 界面侧的状态投影（Snapshot + Delta）。
 *
 * 顺序：先订阅事件（缓冲）→ 拉快照 → 回放缓冲里能接上的 Delta。
 * 任何对不上的情况（instance 变化、base ≠ 当前 revision、收到 hello）都重新拉快照，
 * 所以面板被宿主销毁重建、后台被回收重启、热重载，界面都能在一次往返内无损恢复。
 */
import { createStore, type StoreApi } from "zustand/vanilla";
import type { HostEvent, Snapshot } from "./protocol";

export type ProjectionPhase = "connecting" | "ready" | "offline";

export interface ProjectionState<S> {
	phase: ProjectionPhase;
	snapshot: Snapshot<S> | null;
	/** 最近一次同步失败的说明（给 Toast 用），成功后清空。 */
	error: string | null;
}

export interface ProjectionOptions<S> {
	load: (signal: AbortSignal) => Promise<Snapshot<S>>;
	subscribe: (listener: (event: HostEvent) => void) => () => void;
	onContextChange?: () => void;
	/** 离线重试的最长间隔，缺省 10s。 */
	maxBackoffMs?: number;
}

export interface Projection<S> {
	store: StoreApi<ProjectionState<S>>;
	start(): () => void;
	resync(): void;
}

export function createProjection<S extends object>(options: ProjectionOptions<S>): Projection<S> {
	const store = createStore<ProjectionState<S>>(() => ({ phase: "connecting", snapshot: null, error: null }));
	let buffer: Extract<HostEvent, { kind: "delta" }>[] = [];
	let loading: AbortController | null = null;
	let retryTimer: ReturnType<typeof setTimeout> | undefined;
	let failures = 0;
	let running = false;

	const apply = (event: Extract<HostEvent, { kind: "delta" }>): boolean => {
		const current = store.getState().snapshot;
		if (!current || event.instance !== current.instance) return false;
		if (event.revision <= current.revision) return true; // 旧事件，忽略
		if (event.base !== current.revision) return false; // 断档
		store.setState({
			snapshot: {
				instance: current.instance,
				revision: event.revision,
				state: { ...current.state, ...(event.patch as Partial<S>) },
			},
		});
		return true;
	};

	const resync = () => {
		if (!running) return;
		loading?.abort();
		clearTimeout(retryTimer);
		const controller = new AbortController();
		loading = controller;
		buffer = [];
		if (!store.getState().snapshot) store.setState({ phase: "connecting" });
		options.load(controller.signal).then(
			(snapshot) => {
				if (controller.signal.aborted) return;
				loading = null;
				failures = 0;
				store.setState({ phase: "ready", snapshot, error: null });
				const pending = buffer;
				buffer = [];
				for (const event of pending) if (!apply(event)) return resync();
			},
			(error: unknown) => {
				if (controller.signal.aborted) return;
				loading = null;
				failures += 1;
				store.setState({
					phase: "offline",
					error: error instanceof Error ? error.message : "无法连接插件后台",
				});
				const delay = Math.min(1000 * 2 ** (failures - 1), options.maxBackoffMs ?? 10_000);
				retryTimer = setTimeout(resync, delay);
			},
		);
	};

	const onEvent = (event: HostEvent) => {
		if (event.kind === "context") return options.onContextChange?.();
		if (event.kind === "hello") {
			if (event.instance !== store.getState().snapshot?.instance) resync();
			return;
		}
		if (loading) {
			buffer.push(event);
			return;
		}
		if (!apply(event)) resync();
	};

	return {
		store,
		resync,
		start() {
			running = true;
			const unsubscribe = options.subscribe(onEvent);
			const onVisible = () => {
				if (typeof document !== "undefined" && document.visibilityState === "visible") resync();
			};
			if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVisible);
			resync();
			return () => {
				running = false;
				unsubscribe();
				loading?.abort();
				clearTimeout(retryTimer);
				if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVisible);
			};
		},
	};
}
