/**
 * 插件身份常量。必须与 ghost.json 的 id 一致（src/manifest.test.ts 会校验）。
 * 频道名带版本号：协议不兼容地变更时把 v1 升为 v2，旧页面会自然失联而不是收到错位消息。
 */
export const PLUGIN_ID = "__PLUGIN_ID__";
export const PROTOCOL_VERSION = 1;
