import { STREAM_TYPE_WEB_RTC } from "@hakit/core";
import { describe, expect, it, vi } from "vitest";
import { AuroraCameraPlayer } from "../components/aurora/camera/AuroraCameraPlayer";
import { renderAurora } from "./utils/renderAurora";

describe("AuroraCameraPlayer WebRTC", () => {
	it("queues remote ICE candidates until setRemoteDescription resolves", async () => {
		const callOrder: string[] = [];
		let resolveSetRemote!: () => void;

		class StubPeerConnection {
			ontrack: ((e: unknown) => void) | null = null;
			onicecandidate: ((e: unknown) => void) | null = null;
			addTransceiver = vi.fn();
			createDataChannel = vi.fn();
			createOffer = vi.fn(async () => ({ type: "offer", sdp: "v=0-offer" }));
			setLocalDescription = vi.fn(async () => {});
			setRemoteDescription = vi.fn(
				() =>
					new Promise<void>((resolve) => {
						callOrder.push("setRemote:start");
						resolveSetRemote = () => {
							callOrder.push("setRemote:end");
							resolve();
						};
					}),
			);
			addIceCandidate = vi.fn(async (c: RTCIceCandidateInit) => {
				callOrder.push(`addIce:${c.candidate}`);
			});
			close = vi.fn();
		}

		vi.stubGlobal("RTCPeerConnection", StubPeerConnection);
		vi.stubGlobal(
			"MediaStream",
			class {
				getTracks() {
					return [];
				}
			},
		);

		let emitOfferEvent!: (evt: unknown) => Promise<void> | void;
		renderAurora(
			<AuroraCameraPlayer
				entityId="camera.front"
				shouldRenderMJPEG={false}
				frontendStreamTypes={[STREAM_TYPE_WEB_RTC]}
			/>,
			{
				entities: [
					{
						entity_id: "camera.front",
						state: "idle",
						attributes: { friendly_name: "Front" },
					},
				],
				onSendMessagePromise: async () => ({
					configuration: {},
					getCandidatesUpfront: false,
				}),
				onSubscribeMessage: (_msg, cb) => {
					emitOfferEvent = cb as (evt: unknown) => Promise<void> | void;
					return () => {};
				},
			},
		);

		await vi.waitFor(() => {
			expect(emitOfferEvent).toBeTypeOf("function");
		});

		const answerPromise = emitOfferEvent({
			type: "answer",
			answer: "v=0-answer",
		});
		await emitOfferEvent({
			type: "candidate",
			candidate: { candidate: "cand-1" },
		});

		expect(callOrder).toEqual(["setRemote:start"]);

		resolveSetRemote();
		await answerPromise;

		expect(callOrder).toEqual([
			"setRemote:start",
			"setRemote:end",
			"addIce:cand-1",
		]);
		vi.unstubAllGlobals();
	});

	it("unsubscribes immediately if unmounted while subscribeMessage is pending", async () => {
		class StubPeerConnection {
			addTransceiver = vi.fn();
			createDataChannel = vi.fn();
			createOffer = vi.fn(async () => ({ type: "offer", sdp: "v=0-offer" }));
			setLocalDescription = vi.fn(async () => {});
			close = vi.fn();
		}
		vi.stubGlobal("RTCPeerConnection", StubPeerConnection);
		vi.stubGlobal(
			"MediaStream",
			class {
				getTracks() {
					return [];
				}
			},
		);

		const unsubSpy = vi.fn();
		let resolveSub!: (fn: () => void) => void;

		const view = renderAurora(
			<AuroraCameraPlayer
				entityId="camera.front"
				shouldRenderMJPEG={false}
				frontendStreamTypes={[STREAM_TYPE_WEB_RTC]}
			/>,
			{
				entities: [
					{
						entity_id: "camera.front",
						state: "idle",
						attributes: { friendly_name: "Front" },
					},
				],
				onSendMessagePromise: async () => ({
					configuration: {},
					getCandidatesUpfront: false,
				}),
				onSubscribeMessage: () =>
					new Promise<() => void>((resolve) => {
						resolveSub = resolve;
					}) as unknown as () => void,
			},
		);

		await vi.waitFor(() => {
			expect(resolveSub).toBeTypeOf("function");
		});

		view.unmount();
		resolveSub(unsubSpy);

		await vi.waitFor(() => {
			expect(unsubSpy).toHaveBeenCalledTimes(1);
		});
		vi.unstubAllGlobals();
	});
});
