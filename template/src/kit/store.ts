/**
 * [kit · 由模板仓同步，勿在插件里改] 后台权威状态仓（Host Store）。
 *
 * - 状态只在后台改：update() 产生一个 revision+1 的 Delta（顶层字段整体替换）。
 * - instance 每次后台启动都会换新；界面看到 instance 变化就重新拉快照。
 * - 可选持久化：把指定顶层字段防抖写入 /kv（或测试注入的内存存储）。
 */
import type { Snapshot } from "./protocol";

export interface StoreDelta<S> {
	kind: "delta";
	instance: string;
	base: number;
	revision: number;
	patch: Partial<S>;
}

export interface KeyValueStorage {
	read(): Promise<Record<string, unknown>>;
	write(value: Record<string, unknown>): Promise<void>;
}

export interface HostStore<S extends object> {
	readonly instance: string;
	get(): S;
	snapshot(): Snapshot<S>;
	update(patch: Partial<S> | ((state: S) => Partial<S>)): void;
	subscribe(listener: (delta: StoreDelta<S>) => void): () => void;
	/** 立即写盘（关闭前调用）。 */
	flush(): Promise<void>;
	dispose(): void;
}

export function createHostStore<S extends object>(
	initial: S,
	options: {
		storage?: KeyValueStorage;
		persist?: readonly (keyof S)[];
		debounceMs?: number;
		onPersistError?: (error: unknown) => void;
	} = {},
): HostStore<S> {
	const instance = crypto.randomUUID();
	let state = initial;
	let revision = 0;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let dirty = false;
	let disposed = false;
	const listeners = new Set<(delta: StoreDelta<S>) => void>();

	const persist = async () => {
		timer = undefined;
		if (!dirty || !options.storage || !options.persist?.length) return;
		dirty = false;
		const value: Record<string, unknown> = {};
		for (const key of options.persist) value[key as string] = state[key];
		try {
			await options.storage.write(value);
		} catch (error) {
			dirty = true;
			options.onPersistError?.(error);
		}
	};

	return {
		instance,
		get: () => state,
		snapshot: () => ({ instance, revision, state }),
		update(input) {
			if (disposed) return;
			const patch = typeof input === "function" ? input(state) : input;
			const keys = Object.keys(patch) as (keyof S)[];
			if (keys.length === 0) return;
			const base = revision;
			state = { ...state, ...patch };
			revision += 1;
			if (options.persist?.some((key) => keys.includes(key))) {
				dirty = true;
				clearTimeout(timer);
				timer = setTimeout(persist, options.debounceMs ?? 300);
			}
			const delta: StoreDelta<S> = { kind: "delta", instance, base, revision, patch };
			for (const listener of listeners) listener(delta);
		},
		subscribe(listener) {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		async flush() {
			clearTimeout(timer);
			await persist();
		},
		dispose() {
			disposed = true;
			clearTimeout(timer);
			listeners.clear();
		},
	};
}

/** main.js、界面与设置页同源共用的 /kv（每插件一份 JSON 对象，≤64KB，整体覆盖）。 */
export function createKvStorage(fetchImpl: typeof fetch = fetch): KeyValueStorage {
	return {
		async read() {
			const response = await fetchImpl("/kv");
			if (!response.ok) return {};
			const value = (await response.json()) as unknown;
			return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
		},
		async write(value) {
			const response = await fetchImpl("/kv", { method: "PUT", body: JSON.stringify(value) });
			if (!response.ok) throw new Error(`/kv 写入失败（${response.status}）`);
		},
	};
}

export function createMemoryStorage(seed: Record<string, unknown> = {}): KeyValueStorage & {
	value: Record<string, unknown>;
} {
	const box = { value: structuredClone(seed) };
	return {
		get value() {
			return box.value;
		},
		read: async () => structuredClone(box.value),
		write: async (value) => {
			box.value = structuredClone(value);
		},
	};
}
