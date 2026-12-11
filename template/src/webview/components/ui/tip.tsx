/**
 * [kit · 由模板仓同步] 悬停提示。界面上"不写说明文字"的前提是：每个图标都有 Tip。
 */
import { Tooltip } from "radix-ui";
import type { ReactNode } from "react";

export function TipProvider({ children }: { children: ReactNode }) {
	return (
		<Tooltip.Provider delayDuration={400} skipDelayDuration={200}>
			{children}
		</Tooltip.Provider>
	);
}

export function Tip({
	content,
	children,
	side = "bottom",
}: {
	content: ReactNode;
	children: ReactNode;
	side?: "top" | "bottom" | "left" | "right";
}) {
	return (
		<Tooltip.Root>
			<Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
			<Tooltip.Portal>
				<Tooltip.Content
					side={side}
					sideOffset={6}
					collisionPadding={8}
					className="z-(--z-tooltip) max-w-60 rounded-inner border border-line bg-card px-2 py-1 text-12 text-fg shadow-float data-[state=closed]:animate-none"
				>
					{content}
				</Tooltip.Content>
			</Tooltip.Portal>
		</Tooltip.Root>
	);
}
