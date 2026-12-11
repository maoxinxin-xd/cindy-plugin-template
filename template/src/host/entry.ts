/** 生产入口：打包成 dist/package/main.js（IIFE，浏览器沙箱，无 Node API）。 */
import { getCindy } from "../kit/cindy";
import { start } from "./main";

const stopping = start(getCindy());
// 宿主停用/更新/卸载时页面被卸载：尽力落盘并释放定时器
addEventListener("pagehide", () => {
	void stopping.then((stop) => stop());
});
