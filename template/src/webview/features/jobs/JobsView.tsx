/**
 * 示例界面：任务列表。演示规范里的几件事——
 * - 结构固定：头部 / 输入行 / 列表 三块从不增减，加载、空、离线都在列表区内切换，不出现横幅；
 * - 少字：按钮用图标 + Tip，状态用图标表达，只有任务名和步数是文字；
 * - 所有命令走 rpc，结果由后台 Delta 推回来；失败统一用 Toast。
 */
import { BrushCleaning, Cpu, ListTodo, Play, RotateCw } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { type FormEvent, useEffect, useState } from "react";
import { Button, IconButton } from "../../components/ui/button";
import { confirm } from "../../components/ui/confirm";
import { Empty, Spinner } from "../../components/ui/feedback";
import { Input } from "../../components/ui/input";
import { Tip } from "../../components/ui/tip";
import { toast } from "../../components/ui/toast";
import { projection, rpc, useHost } from "../../lib/host";
import { useT } from "../../lib/i18n";
import { JobRow } from "./JobRow";

export function JobsView() {
	const { t } = useT();
	const phase = useHost((state) => state.phase);
	const jobs = useHost((state) => state.snapshot?.state.jobs);
	const error = useHost((state) => state.error);
	const [title, setTitle] = useState("");
	const [runtime, setRuntime] = useState<string | null>(null);

	// 有旧快照时离线只提示一次，不清空界面
	useEffect(() => {
		if (phase === "offline" && jobs && error)
			toast.error(t("offline"), { action: { label: t("retry"), run: projection.resync } });
	}, [phase, jobs, error, t]);

	useEffect(() => {
		if (phase !== "ready") return;
		rpc.system.info().then(
			(info) =>
				setRuntime(
					info.runtime === "node"
						? t("runtimeNode", { version: info.node ?? "", platform: info.platform ?? "" })
						: null,
				),
			() => setRuntime(null),
		);
	}, [phase, t]);

	const finished = jobs?.filter((job) => job.status !== "running").length ?? 0;

	const submit = async (event: FormEvent) => {
		event.preventDefault();
		const value = title.trim();
		if (!value) return;
		try {
			await rpc.jobs.start({ title: value });
			setTitle("");
		} catch {
			toast.error(t("failed"));
		}
	};

	const clear = async () => {
		const ok = await confirm({
			title: t("clearConfirm", { n: finished }),
			confirmText: t("clear"),
			cancelText: t("cancel"),
			danger: true,
		});
		if (!ok) return;
		try {
			const { removed } = await rpc.jobs.clearFinished();
			toast.success(t("cleared", { n: removed }));
		} catch {
			toast.error(t("failed"));
		}
	};

	return (
		<div className="mx-auto flex h-full max-w-180 flex-col px-4 pt-3 pb-4">
			<header className="flex h-9 shrink-0 items-center gap-1">
				<h1 className="m-0 flex-1 truncate text-14 font-medium">{t("title")}</h1>
				{runtime ? (
					<Tip content={runtime}>
						<span className="inline-flex size-8 items-center justify-center text-fg-3" role="img" aria-label={runtime}>
							<Cpu aria-hidden className="size-4" />
						</span>
					</Tip>
				) : null}
				<IconButton
					label={t("clearFinished")}
					icon={<BrushCleaning aria-hidden />}
					disabled={finished === 0}
					onClick={clear}
				/>
			</header>

			<form onSubmit={submit} className="mt-2 flex shrink-0 items-center gap-2">
				<Input
					value={title}
					onChange={(event) => setTitle(event.target.value)}
					placeholder={t("placeholder")}
					maxLength={80}
					aria-label={t("placeholder")}
				/>
				<Button type="submit" variant="primary" disabled={!title.trim() || phase !== "ready"}>
					<Play aria-hidden />
					{t("run")}
				</Button>
			</form>

			<section className="mt-3 min-h-0 flex-1 overflow-y-auto" aria-live="polite">
				{!jobs ? (
					phase === "offline" ? (
						<Empty
							icon={RotateCw}
							action={
								<Button size="sm" onClick={projection.resync}>
									{t("retry")}
								</Button>
							}
						>
							{t("offline")}
						</Empty>
					) : (
						<div className="flex h-full items-center justify-center">
							<Spinner />
						</div>
					)
				) : jobs.length === 0 ? (
					<Empty icon={ListTodo}>{t("empty")}</Empty>
				) : (
					<ul className="m-0 flex list-none flex-col gap-0.5 p-0">
						<AnimatePresence initial={false}>
							{jobs.map((job) => (
								<JobRow key={job.id} job={job} />
							))}
						</AnimatePresence>
					</ul>
				)}
			</section>
		</div>
	);
}
