/**
 * 界面文案。语言唯一来源是宿主 /app-context 的 `uiLocale ?? locale`，绝不读 navigator.language。
 * 插件没有的语言一律回退英文。新增文案时两张表同时加（en 的类型强制键完全对齐）。
 */
import { create } from "zustand";

const zh = {
	title: "__PLUGIN_NAME__",
	placeholder: "任务名称",
	run: "运行",
	cancel: "取消",
	clearFinished: "清除已结束",
	clearConfirm: "清除 {n} 个已结束的任务？",
	clear: "清除",
	cleared: "已清除 {n} 个任务",
	empty: "还没有任务",
	offline: "连不上插件后台",
	retry: "重试",
	failed: "操作没有完成，请重试",
	fromAgent: "由 Agent 发起",
	runtimeNode: "Node {version} · {platform}",
	status: { running: "运行中", done: "已完成", failed: "已中断", cancelled: "已取消" },
};

type Messages = typeof zh;
type Shape<T> = { [K in keyof T]: T[K] extends string ? string : Shape<T[K]> };

const en: Shape<Messages> = {
	title: "__PLUGIN_NAME_EN__",
	placeholder: "Job name",
	run: "Run",
	cancel: "Cancel",
	clearFinished: "Clear finished",
	clearConfirm: "Clear {n} finished jobs?",
	clear: "Clear",
	cleared: "Cleared {n} jobs",
	empty: "No jobs yet",
	offline: "Can't reach the plugin",
	retry: "Retry",
	failed: "That didn't finish. Try again.",
	fromAgent: "Started by the Agent",
	runtimeNode: "Node {version} · {platform}",
	status: { running: "Running", done: "Done", failed: "Interrupted", cancelled: "Cancelled" },
};

const dictionaries = { "zh-CN": zh, en } as const;
type Locale = keyof typeof dictionaries;

const useLocale = create<{ locale: Locale }>(() => ({ locale: "en" }));

function pick(tag: string | undefined): Locale {
	if (!tag) return "en";
	return tag.startsWith("zh") ? "zh-CN" : "en";
}

export async function reloadLocale() {
	try {
		const response = await fetch("/app-context");
		const body = (await response.json()) as { context?: { uiLocale?: string; locale?: string } };
		const locale = pick(body.context?.uiLocale ?? body.context?.locale);
		useLocale.setState({ locale });
		document.documentElement.lang = locale;
	} catch {
		// 读不到宿主上下文时保持英文
	}
}

function format(template: string, values?: Record<string, string | number>) {
	return values ? template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? "")) : template;
}

export function useT() {
	const locale = useLocale((state) => state.locale);
	const messages = dictionaries[locale] as Messages;
	return {
		locale,
		messages,
		t: (key: Exclude<keyof Messages, "status">, values?: Record<string, string | number>) =>
			format(messages[key], values),
	};
}
