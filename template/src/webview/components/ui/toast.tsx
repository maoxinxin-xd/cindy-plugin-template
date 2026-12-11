/**
 * [kit · 由模板仓同步] 统一 Toast：顶部居中的浮层，**不占布局、不推动内容**。
 * - 同一时间只显示一条，新的替换旧的；宽度固定，长文换行而不是撑宽；
 * - 普通提示 3.2s、带操作 6s 自动消失，悬停或聚焦时暂停；错误不自动消失，需手动关闭；
 * - 错误先说发生了什么，再给一个恢复操作（重试），不铺大面积红底。
 */
import { CircleAlert, CircleCheck, Info, X } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import { useEffect, useState } from "react";
import { create } from "zustand";
import { cn } from "../../lib/cn";
import { rise } from "../../lib/motion";
import { Button } from "./button";

type Tone = "info" | "success" | "error";

interface ToastItem {
	id: number;
	tone: Tone;
	message: string;
	action?: { label: string; run: () => void };
	closeLabel?: string;
}

const useToastStore = create<{ current: ToastItem | null }>(() => ({ current: null }));
let seq = 0;

type ToastOptions = { action?: ToastItem["action"]; closeLabel?: string };

function show(tone: Tone, message: string, options: ToastOptions = {}) {
	useToastStore.setState({
		current: { id: ++seq, tone, message, action: options.action, closeLabel: options.closeLabel },
	});
}

/** 未传 closeLabel 时按页面语言（reloadLocale 会设置 html lang）给读屏文字。 */
const defaultCloseLabel = () => (document.documentElement.lang.startsWith("zh") ? "关闭" : "Close");

export const toast = {
	info: (message: string, options?: ToastOptions) => show("info", message, options),
	success: (message: string, options?: ToastOptions) => show("success", message, options),
	error: (message: string, options?: ToastOptions) => show("error", message, options),
	dismiss: () => useToastStore.setState({ current: null }),
};

const icons = { info: Info, success: CircleCheck, error: CircleAlert } as const;

/** 在根组件挂一次。 */
export function ToastHost() {
	const current = useToastStore((state) => state.current);
	const [paused, setPaused] = useState(false);

	useEffect(() => {
		if (!current || paused || current.tone === "error") return;
		const timer = setTimeout(toast.dismiss, current.action ? 6000 : 3200);
		return () => clearTimeout(timer);
	}, [current, paused]);

	return (
		<div className="pointer-events-none fixed inset-x-0 top-3 z-(--z-toast) flex justify-center px-4">
			<AnimatePresence mode="wait" initial={false}>
				{current ? (
					<m.div
						key={current.id}
						{...rise(-6)}
						role={current.tone === "error" ? "alert" : "status"}
						onPointerEnter={() => setPaused(true)}
						onPointerLeave={() => setPaused(false)}
						onFocus={() => setPaused(true)}
						onBlur={() => setPaused(false)}
						className="pointer-events-auto flex w-[min(340px,100%)] items-start gap-2 rounded-box border border-line bg-card py-2 pr-2 pl-3 text-13 text-fg shadow-float"
					>
						<ToastIcon tone={current.tone} />
						<p className="m-0 min-w-0 flex-1 py-0.5 break-words">{current.message}</p>
						{current.action ? (
							<Button
								size="sm"
								variant="secondary"
								onClick={() => {
									current.action?.run();
									toast.dismiss();
								}}
							>
								{current.action.label}
							</Button>
						) : null}
						{current.tone === "error" ? (
							<Button
								size="icon-sm"
								variant="ghost"
								aria-label={current.closeLabel ?? defaultCloseLabel()}
								onClick={toast.dismiss}
							>
								<X aria-hidden />
							</Button>
						) : null}
					</m.div>
				) : null}
			</AnimatePresence>
		</div>
	);
}

function ToastIcon({ tone }: { tone: Tone }) {
	const Icon = icons[tone];
	return (
		<Icon
			aria-hidden
			className={cn(
				"mt-0.5 size-4 shrink-0",
				tone === "error" ? "text-danger" : tone === "success" ? "text-success" : "text-fg-2",
			)}
		/>
	);
}
