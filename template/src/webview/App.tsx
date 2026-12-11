import { domMax, LazyMotion, MotionConfig } from "motion/react";
import { ConfirmHost } from "./components/ui/confirm";
import { TipProvider } from "./components/ui/tip";
import { ToastHost } from "./components/ui/toast";
import { JobsView } from "./features/jobs/JobsView";
import { useHostConnection } from "./lib/host";

export function App() {
	useHostConnection();
	return (
		<LazyMotion features={domMax} strict>
			<MotionConfig reducedMotion="user">
				<TipProvider>
					<JobsView />
					<ToastHost />
					<ConfirmHost />
				</TipProvider>
			</MotionConfig>
		</LazyMotion>
	);
}
