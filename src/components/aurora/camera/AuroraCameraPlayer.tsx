import {
	STREAM_TYPE_HLS,
	STREAM_TYPE_WEB_RTC,
	type StreamType,
	useStore,
} from "@hakit/core";
import { Camera } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "../../../lib/utils";

interface WebRTCClientConfiguration {
	configuration: RTCConfiguration;
	dataChannel?: string;
	getCandidatesUpfront: boolean;
}

type WebRtcOfferEvent =
	| { type: "session"; session_id: string }
	| { type: "answer"; answer: string }
	| { type: "candidate"; candidate: RTCIceCandidateInit }
	| { type: "error"; code: string; message: string };

interface AuroraCameraPlayerProps {
	entityId: string;
	streamUrl?: string;
	posterUrl?: string;
	mjpegUrl?: string;
	shouldRenderMJPEG: boolean;
	frontendStreamTypes: StreamType[];
	muted?: boolean;
	controls?: boolean;
	className?: string;
}

const isDemoProxyUrl = (url?: string) =>
	Boolean(url?.includes("demo.internal/api/camera_proxy"));

/**
 * Renders the highest-fidelity available Home Assistant camera feed inside an open inspector:
 * 1. WebRTC (camera/webrtc/get_client_config + camera/webrtc/offer) when supported
 * 2. Native HLS video stream when available and supported
 * 3. Live MJPEG proxy stream or fallback poster snapshot
 */
export function AuroraCameraPlayer({
	entityId,
	streamUrl,
	posterUrl,
	mjpegUrl,
	shouldRenderMJPEG,
	frontendStreamTypes,
	muted = true,
	controls = true,
	className,
}: AuroraCameraPlayerProps) {
	const connection = useStore((s) => s.connection);
	const videoRef = useRef<HTMLVideoElement | null>(null);
	const streamKey = `${entityId}|${streamUrl ?? ""}`;
	const [failedKeys, setFailedKeys] = useState<{
		webrtc?: string;
		hls?: string;
		mjpeg?: string;
	}>({});

	const webrtcFailed = failedKeys.webrtc === streamKey;
	const hlsFailed = failedKeys.hls === streamKey;
	const mjpegFailed = failedKeys.mjpeg === streamKey;

	const canWebRTC =
		!webrtcFailed &&
		frontendStreamTypes.includes(STREAM_TYPE_WEB_RTC) &&
		typeof RTCPeerConnection !== "undefined" &&
		Boolean(connection);

	useEffect(() => {
		if (!canWebRTC || !connection) return;

		let disposed = false;
		let peerConnection: RTCPeerConnection | undefined;
		let remoteStream: MediaStream | undefined;
		let unsubOffer: (() => Promise<void>) | undefined;
		let sessionId: string | undefined;
		const queuedCandidates: RTCIceCandidate[] = [];

		const cleanup = () => {
			disposed = true;
			if (unsubOffer) {
				void unsubOffer();
				unsubOffer = undefined;
			}
			if (remoteStream) {
				for (const track of remoteStream.getTracks()) {
					track.stop();
				}
				remoteStream = undefined;
			}
			if (peerConnection) {
				peerConnection.onicecandidate = null;
				peerConnection.ontrack = null;
				peerConnection.oniceconnectionstatechange = null;
				peerConnection.close();
				peerConnection = undefined;
			}
			if (videoRef.current) {
				videoRef.current.srcObject = null;
			}
		};

		const startWebRTC = async () => {
			try {
				const clientConfig =
					await connection.sendMessagePromise<WebRTCClientConfiguration>({
						type: "camera/webrtc/get_client_config",
						entity_id: entityId,
					});
				if (disposed) return;

				const pc = new RTCPeerConnection(clientConfig?.configuration);
				peerConnection = pc;
				remoteStream = new MediaStream();
				if (videoRef.current) {
					videoRef.current.srcObject = remoteStream;
				}

				pc.ontrack = (event) => {
					if (event.streams?.[0] && videoRef.current) {
						videoRef.current.srcObject = event.streams[0];
						return;
					}
					remoteStream?.addTrack(event.track);
				};

				pc.oniceconnectionstatechange = () => {
					if (
						pc.iceConnectionState === "failed" ||
						pc.iceConnectionState === "disconnected"
					) {
						setFailedKeys((prev) => ({ ...prev, webrtc: streamKey }));
					}
				};

				pc.onicecandidate = (event) => {
					if (!event.candidate) return;
					if (!sessionId) {
						queuedCandidates.push(event.candidate);
						return;
					}
					void connection.sendMessagePromise({
						type: "camera/webrtc/candidate",
						entity_id: entityId,
						session_id: sessionId,
						candidate: event.candidate.toJSON(),
					});
				};

				pc.addTransceiver("audio", { direction: "recvonly" });
				pc.addTransceiver("video", { direction: "recvonly" });
				if (clientConfig?.dataChannel) {
					pc.createDataChannel(clientConfig.dataChannel);
				}

				const offer = await pc.createOffer();
				await pc.setLocalDescription(offer);
				if (disposed || !offer.sdp) return;

				let remoteDescriptionSet = false;
				const pendingRemoteCandidates: RTCIceCandidateInit[] = [];

				const subscription =
					await connection.subscribeMessage<WebRtcOfferEvent>(
						async (event) => {
							if (disposed) return;
							if (event.type === "session") {
								sessionId = event.session_id;
								for (const candidate of queuedCandidates.splice(0)) {
									void connection.sendMessagePromise({
										type: "camera/webrtc/candidate",
										entity_id: entityId,
										session_id: sessionId,
										candidate: candidate.toJSON(),
									});
								}
							} else if (event.type === "answer") {
								await pc.setRemoteDescription({
									type: "answer",
									sdp: event.answer,
								});
								if (disposed) return;
								remoteDescriptionSet = true;
								for (const candidate of pendingRemoteCandidates.splice(0)) {
									await pc.addIceCandidate(candidate);
								}
							} else if (event.type === "candidate") {
								if (!remoteDescriptionSet) {
									pendingRemoteCandidates.push(event.candidate);
									return;
								}
								await pc.addIceCandidate(event.candidate);
							} else if (event.type === "error") {
								setFailedKeys((prev) => ({ ...prev, webrtc: streamKey }));
							}
						},
						{
							type: "camera/webrtc/offer",
							entity_id: entityId,
							offer: offer.sdp,
						},
					);
				if (disposed) {
					subscription();
					return;
				}
				unsubOffer = subscription;
			} catch {
				if (!disposed) {
					setFailedKeys((prev) => ({ ...prev, webrtc: streamKey }));
				}
			}
		};

		void startWebRTC();
		return cleanup;
	}, [canWebRTC, connection, entityId, streamKey]);

	if (canWebRTC) {
		return (
			<video
				ref={videoRef}
				autoPlay
				playsInline
				muted={muted}
				controls={controls}
				poster={posterUrl}
				className={cn("w-full h-full object-contain bg-black", className)}
			/>
		);
	}

	const canHls =
		!hlsFailed &&
		Boolean(streamUrl) &&
		frontendStreamTypes.includes(STREAM_TYPE_HLS);

	if (canHls && streamUrl) {
		return (
			<video
				src={streamUrl}
				poster={posterUrl}
				autoPlay
				playsInline
				muted={muted}
				controls={controls}
				onError={() => setFailedKeys((prev) => ({ ...prev, hls: streamKey }))}
				className={cn("w-full h-full object-contain bg-black", className)}
			/>
		);
	}

	const activeImageUrl =
		shouldRenderMJPEG && !mjpegFailed && mjpegUrl && !isDemoProxyUrl(mjpegUrl)
			? mjpegUrl
			: posterUrl;

	if (activeImageUrl) {
		return (
			<img
				src={activeImageUrl}
				alt={`${entityId} feed`}
				onError={() => {
					if (activeImageUrl === mjpegUrl && !mjpegFailed) {
						setFailedKeys((prev) => ({ ...prev, mjpeg: streamKey }));
					}
				}}
				className={cn("w-full h-full object-contain bg-black", className)}
			/>
		);
	}

	return (
		<div className="w-full h-full flex flex-col items-center justify-center gap-2 text-zinc-500">
			<Camera className="w-12 h-12 opacity-30" />
			<span className="text-xs">Camera stream unavailable</span>
		</div>
	);
}
