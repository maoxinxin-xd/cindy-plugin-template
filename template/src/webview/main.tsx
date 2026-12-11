import "@fontsource-variable/inter";
import "./styles/app.css";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { reloadLocale } from "./lib/i18n";

// 浏览器联调：注入默认主题并挂载模拟宿主（生产构建里这段会被整体移除）
if (import.meta.env.DEV && location.protocol !== "cindy-ghost:") await import("../dev/boot");

await reloadLocale();

const root = document.getElementById("root");
if (!root) throw new Error("#root 不存在");
createRoot(root).render(<App />);
