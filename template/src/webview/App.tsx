import { JobsView } from "./features/jobs/JobsView";

/** 主视图根组件。连接、Toast、Confirm 等由 mountPage 的 PageShell 统一提供。 */
export function App() {
	return <JobsView />;
}
