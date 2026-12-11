/**
 * [kit · 由模板仓同步] 输入框。单行 = 胶囊，多行 = 8px 内层圆角；聚焦只换边线颜色，不放大不发光。
 */
import type { ComponentProps } from "react";
import { cn } from "../../lib/cn";

const field =
	"w-full min-w-0 border border-line bg-card text-13 text-fg outline-none transition-[border-color] duration-(--motion-fast) ease-out placeholder:text-placeholder focus-visible:border-focus focus-visible:outline-none disabled:opacity-40";

export function Input({ className, ...props }: ComponentProps<"input">) {
	return <input className={cn(field, "h-8 rounded-pill px-3.5", className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
	return <textarea className={cn(field, "min-h-16 resize-none rounded-inner px-3 py-2", className)} {...props} />;
}
