import { Bot, CircleAlert, CircleCheck, CircleSlash, X } from "lucide-react";
import { m } from "motion/react";
import type { Job } from "../../../contract/state";
import { IconButton } from "../../components/ui/button";
import { Progress, Spinner } from "../../components/ui/feedback";
import { Tip } from "../../components/ui/tip";
import { toast } from "../../components/ui/toast";
import { rpc } from "../../lib/host";
import { useT } from "../../lib/i18n";
import { rise, transition } from "../../lib/motion";

export function JobRow({ job }: { job: Job }) {
	const { t, messages } = useT();
	const running = job.status === "running";

	const cancel = async () => {
		try {
			await rpc.jobs.cancel({ id: job.id });
		} catch {
			toast.error(t("failed"));
		}
	};

	return (
		<m.li
			layout="position"
			{...rise()}
			transition={transition.base}
			className="group flex h-11 items-center gap-2.5 rounded-inner px-2.5 hover:bg-hover"
		>
			<Tip content={messages.status[job.status]}>
				<span
					className="inline-flex size-4 shrink-0 items-center justify-center"
					role="img"
					aria-label={messages.status[job.status]}
				>
					<StatusIcon status={job.status} />
				</span>
			</Tip>
			<div className="flex min-w-0 flex-1 flex-col justify-center gap-1">
				<div className="flex min-w-0 items-center gap-1.5">
					<span className="truncate text-13 text-fg" title={job.title}>
						{job.title}
					</span>
					{job.source === "agent" ? (
						<Tip content={t("fromAgent")}>
							<Bot aria-label={t("fromAgent")} className="size-3.5 shrink-0 text-fg-3" />
						</Tip>
					) : null}
				</div>
				{running ? <Progress value={job.step / job.steps} label={job.title} /> : null}
			</div>
			<span className="tabular shrink-0 text-12 text-fg-3">
				{job.step}/{job.steps}
			</span>
			{/* 固定占位：取消按钮出现/消失不推动其它元素 */}
			<span className="inline-flex size-7 shrink-0 items-center justify-center">
				{running ? (
					<IconButton
						size="icon-sm"
						label={t("cancel")}
						icon={<X aria-hidden />}
						onClick={cancel}
						className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
					/>
				) : null}
			</span>
		</m.li>
	);
}

function StatusIcon({ status }: { status: Job["status"] }) {
	switch (status) {
		case "running":
			return <Spinner className="size-3.5 text-fg-2" />;
		case "done":
			return <CircleCheck aria-hidden className="size-4 text-success" />;
		case "failed":
			return <CircleAlert aria-hidden className="size-4 text-danger" />;
		case "cancelled":
			return <CircleSlash aria-hidden className="size-4 text-fg-3" />;
	}
}
