// 只含手册的插件没有工具，这个入口只是满足宿主对 entry 的要求（不要删）。
// 顶层不要写 const cindy：宿主注入的全局 cindy 会与之冲突，整个脚本加载失败。
(function () {
	globalThis.cindy.onHostMessage(function () {});
})();
