/**
 * [kit · 由模板仓同步] 对话框（结构对齐 Cindy ConfirmDialog）。
 * - 点遮罩不关闭，只能用按钮或 Esc 关；
 * - 按钮顺序：取消在左，主操作在右；
 * - 淡入 + 6px 上移，不缩放。
 */
import { AnimatePresence, m } from "motion/react";
import { Dialog as Radix } from "radix-ui";
import type { ReactNode } from "react";
import { cn } from "../../lib/cn";
import { dialog, fade } from "../../lib/motion";

export interface DialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	title: ReactNode;
	description?: ReactNode;
	children?: ReactNode;
	footer?: ReactNode;
	className?: string;
}

export function Dialog({ open, onOpenChange, title, description, children, footer, className }: DialogProps) {
	return (
		<Radix.Root open={open} onOpenChange={onOpenChange}>
			<AnimatePresence>
				{open && (
					<Radix.Portal forceMount>
						<Radix.Overlay asChild forceMount>
							<m.div {...fade} className="fixed inset-0 z-(--z-dialog) bg-scrim backdrop-blur-[4px]" />
						</Radix.Overlay>
						<div className="pointer-events-none fixed inset-0 z-(--z-dialog) grid place-items-center p-4">
							<Radix.Content
								asChild
								forceMount
								onPointerDownOutside={(event) => event.preventDefault()}
								onInteractOutside={(event) => event.preventDefault()}
							>
								<m.div
									{...dialog}
									className={cn(
										"pointer-events-auto w-full max-w-90 rounded-box border border-line bg-card p-4 shadow-float",
										className,
									)}
								>
									<Radix.Title className="m-0 text-14 font-medium text-fg">{title}</Radix.Title>
									{description ? (
										<Radix.Description className="mt-1.5 mb-0 text-13 text-fg-2">{description}</Radix.Description>
									) : (
										<Radix.Description className="sr-only">{title}</Radix.Description>
									)}
									{children ? <div className="mt-3">{children}</div> : null}
									{footer ? <div className="mt-4 flex justify-end gap-2">{footer}</div> : null}
								</m.div>
							</Radix.Content>
						</div>
					</Radix.Portal>
				)}
			</AnimatePresence>
		</Radix.Root>
	);
}
