import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import type { MockConnectionOptions } from "@/mocks/mockConnection";
import { type MockEntityInit, MockHassProvider } from "./mockHass";

interface RenderAuroraOptions {
	entities?: MockEntityInit[];
	onCallService?: MockConnectionOptions["onCallService"];
	onSubscribeMessage?: MockConnectionOptions["onSubscribeMessage"];
	onSendMessagePromise?: MockConnectionOptions["onSendMessagePromise"];
	resetEntities?: boolean;
}

export function renderAurora(
	ui: ReactElement,
	options: RenderAuroraOptions = {},
) {
	const {
		entities,
		onCallService,
		onSubscribeMessage,
		onSendMessagePromise,
		resetEntities,
	} = options;
	return render(
		<MockHassProvider
			entities={entities}
			onCallService={onCallService}
			onSubscribeMessage={onSubscribeMessage}
			onSendMessagePromise={onSendMessagePromise}
			resetEntities={resetEntities}
		>
			{ui}
		</MockHassProvider>,
	);
}
