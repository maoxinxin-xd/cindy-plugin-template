/**
 * [kit · 由模板仓同步] 进度条、加载圈、空状态。
 * 空状态只有一个图标 + 一行字，不放插画、不写教程；加载与空状态都占据同一块固定区域，不引起布局跳动。
 */
import { LoaderCircle, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../../lib/cn";

/** 4px 胶囊进度条：轨道 chip、填充正文色。value 为 0–1。 */
export function Progress({ value, className, label }: { value: number; className?: string; label?: string }) {
	const clamped = Math.min(1, Math.max(0, value));
	return (
		<div
			role="progressbar"
			aria-label={label}
			aria-valuemin={0}
			aria-valuemax={100}
			aria-valuenow={Math.round(clamped * 100)}
			className={cn("h-1 w-full overflow-hidden rounded-pill bg-chip", className)}
		>
			<div
				className="h-full rounded-pill bg-fg transition-[width] duration-(--motion-base) ease-move"
				style={{ width: `${clamped * 100}%` }}
			/>
		</div>
	);
}

export function Spinner({ className, label }: { className?: string; label?: string }) {
	return (
		<LoaderCircle
			role={label ? "status" : undefined}
			aria-label={label}
			aria-hidden={label ? undefined : true}
			className={cn("size-4 animate-spin text-fg-3", className)}
		/>
	);
}

export function Empty({
	icon: Icon,
	children,
	action,
	className,
}: {
	icon: LucideIcon;
	children: ReactNode;
	action?: ReactNode;
	className?: string;
}) {
	return (
		<div className={cn("flex h-full flex-col items-center justify-center gap-2 text-fg-3", className)}>
			<Icon aria-hidden className="size-5" strokeWidth={1.75} />
			<p className="m-0 text-13">{children}</p>
			{action}
		</div>
	);
}
