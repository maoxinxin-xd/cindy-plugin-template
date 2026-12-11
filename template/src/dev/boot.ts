/**
 * [kit · 由模板仓同步，勿在插件里改] 浏览器联调引导（只在 pnpm dev 且不在 Cindy 里时加载）。
 *
 * - 注入 Cindy 默认主题变量（Cindy 里由宿主注入真实主题）；
 * - 挂一个隐藏 iframe 运行模拟宿主 + 真实后台代码；
 * - URL 参数：?theme=dark|light 固定明暗，?locale=en 切换宿主语言；
 * - 在控制台/浏览器自动化里用 `await cindyDev.tool("run_job", { title: "试一下" })` 模拟 Agent 调用工具。
 */
import "./host-tokens.css";
import { PLUGIN_ID } from "../contract/meta";
import { type DevMessage, devChannelName } from "./mock-cindy";

const params = new URLSearchParams(location.search);
const theme = params.get("theme");
if (theme === "dark" || theme === "light") document.documentElement.dataset.devTheme = theme;
const locale = params.get("locale");
// biome-ignore lint/suspicious/noDocumentCookie: 仅开发模拟宿主用 cookie 把语言传给 /app-context
if (locale) document.cookie = `cindy-dev-locale=${encodeURIComponent(locale)}; path=/; SameSite=Lax`;

if (!document.querySelector("iframe[data-cindy-dev-brain]")) {
	const frame = document.createElement("iframe");
	frame.src = "/dev/brain.html";
	frame.dataset.cindyDevBrain = "";
	frame.setAttribute("aria-hidden", "true");
	frame.tabIndex = -1;
	frame.style.cssText = "position:fixed;width:0;height:0;border:0;visibility:hidden";
	document.body.append(frame);
}

const dev = new BroadcastChannel(devChannelName(PLUGIN_ID));
const pending = new Map<string, (message: DevMessage) => void>();
dev.onmessage = ({ data }: MessageEvent<DevMessage>) => {
	if (data.kind === "tool-progress") console.info(`[cindy-dev] ${data.callId} 进度`, data.progress, "/", data.total);
	if (data.kind === "tool-result") pending.get(data.callId)?.(data);
	if (data.kind === "notify") console.info(`[cindy-dev] notify: ${data.text}`);
};

const cindyDev = {
	/** 模拟 Agent 调用插件工具，返回宿主会收到的 tool-result。 */
	tool(tool: string, args: Record<string, unknown> = {}) {
		const callId = `dev-${crypto.randomUUID()}`;
		return new Promise<DevMessage>((resolve) => {
			pending.set(callId, (message) => {
				pending.delete(callId);
				resolve(message);
			});
			dev.postMessage({ kind: "tool-call", callId, tool, args } satisfies DevMessage);
		});
	},
};
(window as unknown as { cindyDev: typeof cindyDev }).cindyDev = cindyDev;
