/**
 * [kit · 由模板仓同步] 统一确认弹窗：`await confirm({ body, confirmText, danger })` → boolean。
 * 界面里所有"确定要…吗"都走它（后台/Agent 发起的确认走宿主 cindy.confirm），
 * 不用 window.confirm，不在列表里就地插入确认条（会改变布局）。
 */
import { useState } from "react";
import { create } from "zustand";
import { Button } from "./button";
import { Dialog } from "./dialog";

interface ConfirmRequest {
	title: string;
	body?: string;
	confirmText: string;
	cancelText: string;
	danger?: boolean;
	resolve: (value: boolean) => void;
}

const useConfirmStore = create<{ request: ConfirmRequest | null }>(() => ({ request: null }));

/** 文案由调用方按当前语言传入（kit 不内置任何语言）。 */
export function confirm(input: Omit<ConfirmRequest, "resolve">) {
	useConfirmStore.getState().request?.resolve(false);
	return new Promise<boolean>((resolve) => {
		useConfirmStore.setState({ request: { ...input, resolve } });
	});
}

/** 在根组件挂一次。 */
export function ConfirmHost() {
	const request = useConfirmStore((state) => state.request);
	const [last, setLast] = useState<ConfirmRequest | null>(null);
	if (request && request !== last) setLast(request);
	const shown = request ?? last; // 退出动画期间保留文案

	const settle = (value: boolean) => {
		request?.resolve(value);
		useConfirmStore.setState({ request: null });
	};

	return (
		<Dialog
			open={Boolean(request)}
			onOpenChange={(open) => !open && settle(false)}
			title={shown?.title ?? ""}
			description={shown?.body}
			footer={
				<>
					<Button variant="secondary" onClick={() => settle(false)}>
						{shown?.cancelText}
					</Button>
					<Button
						variant={shown?.danger ? "secondary" : "primary"}
						className={shown?.danger ? "border-danger-line text-danger hover:bg-danger-bg" : undefined}
						onClick={() => settle(true)}
					>
						{shown?.confirmText}
					</Button>
				</>
			}
		/>
	);
}
