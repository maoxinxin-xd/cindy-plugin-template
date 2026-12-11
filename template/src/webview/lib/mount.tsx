/**
 * [kit · 由模板仓同步] 页面入口：`await mountPage(<App />)`。
 * - 浏览器联调时挂载模拟宿主（生产构建里整段移除）；
 * - 先按宿主语言加载文案，再渲染，首帧就是正确语言；
 * - `fit: true` 用于设置页等"高度随内容"的页面：html/body/#root 不再撑满 100%。
 */
import "@fontsource-variable/inter";
import "../styles/app.css";
import type { ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { PageShell } from "../components/ui/page-shell";
import { reloadLocale } from "./i18n";

export async function mountPage(page: ReactNode, options: { fit?: boolean } = {}) {
	if (import.meta.env.DEV && location.protocol !== "cindy-ghost:") await import("../../dev/boot");
	if (options.fit) document.documentElement.dataset.fit = "";
	await reloadLocale();
	const root = document.getElementById("root");
	if (!root) throw new Error("#root 不存在");
	createRoot(root).render(<PageShell>{page}</PageShell>);
}
