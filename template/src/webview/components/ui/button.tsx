/**
 * [kit · 由模板仓同步] 按钮。胶囊外形（控件档），反馈只用底色/透明度，不缩放。
 * - primary：反相 CTA，一屏最多一个；secondary：描边；ghost：工具栏与行内操作；danger：危险动作。
 * - 只有图标的按钮用 <IconButton label="…">，label 同时作为读屏名与悬停提示，界面上不额外写字。
 */
import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../../lib/cn";
import { Tip } from "./tip";

export const buttonStyles = cva(
	[
		"inline-flex shrink-0 select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-pill font-medium",
		"transition-[background-color,color,border-color,opacity] duration-(--motion-fast) ease-out",
		"disabled:pointer-events-none disabled:opacity-40",
		"[&_svg]:pointer-events-none [&_svg]:shrink-0",
	],
	{
		variants: {
			variant: {
				primary: "bg-cta text-cta-fg hover:opacity-90 active:opacity-80",
				secondary: "border border-line bg-transparent text-fg hover:bg-hover active:bg-pressed",
				ghost: "bg-transparent text-fg-2 hover:bg-hover hover:text-fg active:bg-pressed",
				danger: "bg-transparent text-danger hover:bg-danger-bg active:bg-pressed",
			},
			size: {
				sm: "h-7 px-3 text-12 [&_svg]:size-3.5",
				md: "h-8 px-3.5 text-13 [&_svg]:size-4",
				"icon-sm": "size-7 [&_svg]:size-3.5",
				icon: "size-8 [&_svg]:size-4",
			},
		},
		defaultVariants: { variant: "secondary", size: "md" },
	},
);

export type ButtonProps = ComponentProps<"button"> &
	VariantProps<typeof buttonStyles> & {
		asChild?: boolean;
	};

export function Button({ className, variant, size, asChild, type = "button", ...props }: ButtonProps) {
	const Component = asChild ? Slot.Root : "button";
	return <Component type={type} className={cn(buttonStyles({ variant, size }), className)} {...props} />;
}

export type IconButtonProps = Omit<ButtonProps, "children" | "size"> & {
	/** 必填：读屏名 + 悬停提示。 */
	label: string;
	icon: ReactNode;
	size?: "icon" | "icon-sm";
};

export function IconButton({ label, icon, variant = "ghost", size = "icon", ...props }: IconButtonProps) {
	return (
		<Tip content={label}>
			<Button aria-label={label} variant={variant} size={size} {...props}>
				{icon}
			</Button>
		</Tip>
	);
}
