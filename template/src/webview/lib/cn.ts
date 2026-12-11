import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/** 合并 className；告诉 tailwind-merge 本项目自定义的字号/圆角/阴影档位，避免被误判冲突。 */
const merge = extendTailwindMerge({
	extend: {
		classGroups: {
			"font-size": [{ text: ["11", "12", "13", "14", "16", "20"] }],
			rounded: [{ rounded: ["pill", "box", "inner", "key"] }],
			shadow: [{ shadow: ["float"] }],
		},
	},
});

export function cn(...inputs: ClassValue[]) {
	return merge(clsx(inputs));
}
