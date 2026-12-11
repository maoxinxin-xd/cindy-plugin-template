/**
 * [kit · 由模板仓同步] 每个页面的根：连接后台、动效配置、Tip / Toast / Confirm 宿主。
 * 页面入口用 lib/mount.tsx 的 mountPage()，不要在页面里重复包这些 Provider。
 */
import { domMax, LazyMotion, MotionConfig } from "motion/react";
import type { ReactNode } from "react";
import { useHostConnection } from "../../lib/host";
import { ConfirmHost } from "./confirm";
import { TipProvider } from "./tip";
import { ToastHost } from "./toast";

export function PageShell({ children }: { children: ReactNode }) {
	useHostConnection();
	return (
		<LazyMotion features={domMax} strict>
			<MotionConfig reducedMotion="user">
				<TipProvider>
					{children}
					<ToastHost />
					<ConfirmHost />
				</TipProvider>
			</MotionConfig>
		</LazyMotion>
	);
}
