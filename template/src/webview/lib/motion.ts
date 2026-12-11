/**
 * [kit · 由模板仓同步，勿在插件里改] 动效 token（与 Cindy 设计系统 §14.4 同名同值）。
 *
 * 风格：轻、快、不弹跳。只动 opacity / 位移 / 尺寸，**禁止放大（scale > 1）**、
 * 弹簧回弹、视差和装饰性循环。组件里不要再写数字时长，统一从这里取。
 */
import type { Transition } from "motion/react";

export const duration = {
	instant: 0.08, // 悬停反馈、轻浮层退出
	fast: 0.15, // 颜色/透明度变化、轻浮层进入
	base: 0.2, // 展开收起、尺寸变化
	enter: 0.25, // 对话框进入
	exit: 0.15, // 对话框退出
} as const;

export const ease = {
	out: [0.16, 1, 0.3, 1], // 进入 / 展开
	in: [0.4, 0, 1, 1], // 退出
	move: [0.4, 0, 0.2, 1], // 位置/尺寸插值
} as const;

export const transition = {
	fast: { duration: duration.fast, ease: ease.out },
	base: { duration: duration.base, ease: ease.move },
	enter: { duration: duration.enter, ease: ease.out },
	exit: { duration: duration.exit, ease: ease.in },
} satisfies Record<string, Transition>;

/** 轻浮层（Toast、Tip、列表项）：淡入 + 4px 位移，退出只淡出。 */
export const rise = (offset = 4) => ({
	initial: { opacity: 0, y: offset },
	animate: { opacity: 1, y: 0, transition: transition.fast },
	exit: { opacity: 0, transition: { duration: duration.instant, ease: ease.in } },
});

/** 对话框：淡入 + 6px 上移，不缩放。 */
export const dialog = {
	initial: { opacity: 0, y: 6 },
	animate: { opacity: 1, y: 0, transition: transition.enter },
	exit: { opacity: 0, y: 4, transition: transition.exit },
};

export const fade = {
	initial: { opacity: 0 },
	animate: { opacity: 1, transition: transition.fast },
	exit: { opacity: 0, transition: transition.exit },
};
