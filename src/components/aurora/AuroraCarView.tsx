import { type EntityName, useService, useStore } from "@hakit/core";
import {
	ContactShadows,
	Float,
	Html,
	OrbitControls,
	PerspectiveCamera,
} from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import {
	BatteryCharging,
	ChevronLeft,
	ChevronRight,
	Gauge,
	Lock,
	Settings,
	Thermometer,
	Unlock,
	Zap,
} from "lucide-react";
import { motion } from "motion/react";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
	CatmullRomCurve3,
	type MeshBasicMaterial,
	Shape,
	Vector3,
} from "three";
import { usePerformanceMode } from "../../lib/performance-profile";
import { cn } from "../../lib/utils";
import { getVehicleSignature, resolveVehicleSnapshot } from "../../lib/vehicle";

// --- Haptics ---
const hapticSuccess = () => {
	if (typeof navigator !== "undefined" && navigator.vibrate)
		navigator.vibrate([10, 30, 10]);
};

// --- Custom Shader / Material for Flowing Energy ---
function EnergyCable({
	start,
	end,
	active,
}: {
	start: Vector3;
	end: Vector3;
	active: boolean;
}) {
	const curve = useMemo(() => {
		// Create a nice curve from wall to car
		const mid1 = new Vector3(start.x, start.y, start.z + 2);
		const mid2 = new Vector3(end.x + 1, end.y - 0.5, end.z);
		return new CatmullRomCurve3([start, mid1, mid2, end]);
	}, [start, end]);

	const materialRef = useRef<MeshBasicMaterial>(null);

	useFrame((state) => {
		if (active && materialRef.current) {
			// Animate texture offset or color pulse
			const time = state.clock.getElapsedTime();
			materialRef.current.color.setHSL(0.4, 1, 0.5 + Math.sin(time * 10) * 0.2); // Pulse Green
		}
	});

	return (
		<mesh>
			<tubeGeometry args={[curve, 20, 0.05, 8, false]} />
			<meshBasicMaterial
				ref={materialRef}
				color={active ? "#00ff00" : "#333"}
				transparent
				opacity={active ? 0.8 : 0.3}
			/>
		</mesh>
	);
}

// --- Better Car Geometry (Profile Extrusion) ---
const BetterCar = ({ color = "#ffffff" }: { color?: string }) => {
	const shape = useMemo(() => {
		const s = new Shape();
		// Draw side profile of a Coupe (CLA style)
		s.moveTo(2.2, 0); // Front Bumper Bottom
		s.lineTo(2.25, 0.4); // Front Bumper Top
		s.lineTo(1.2, 0.75); // Hood Start
		s.lineTo(0.5, 0.8); // Windshield Start
		s.lineTo(-0.2, 1.35); // Roof Peak
		s.lineTo(-1.5, 1.1); // Rear Window Top
		s.lineTo(-2.0, 0.8); // Trunk Deck
		s.lineTo(-2.2, 0.5); // Trunk Edge
		s.lineTo(-2.1, 0.1); // Rear Bumper Bottom
		s.lineTo(2.2, 0); // Close loop
		return s;
	}, []);

	const extrudeSettings = useMemo(
		() => ({
			steps: 2,
			depth: 1.8, // Car Width
			bevelEnabled: true,
			bevelThickness: 0.1,
			bevelSize: 0.1,
			bevelSegments: 4,
		}),
		[],
	);

	return (
		<group>
			{/* Main Body (Extruded Profile) */}
			<mesh
				rotation={[0, Math.PI / 2, 0]}
				position={[0, 0.2, -0.9]}
				castShadow
				receiveShadow
			>
				<extrudeGeometry args={[shape, extrudeSettings]} />
				<meshPhysicalMaterial
					color={color}
					metalness={0.2}
					roughness={0.1}
					clearcoat={1}
					clearcoatRoughness={0.1}
				/>
			</mesh>

			{/* Black Glass Cabin Area (Simulated by another smaller shape or just painted on? Hard with extrusion. 
                Let's add a separate mesh for the glass bubble) */}
			<mesh position={[-0.5, 1.0, 0]}>
				<boxGeometry args={[1.8, 0.5, 1.4]} />
				<meshPhysicalMaterial color="#111" metalness={0.9} roughness={0.1} />
			</mesh>

			{/* Wheels */}
			<Wheel position={[1.4, 0.35, 0.8]} />
			<Wheel position={[-1.4, 0.35, 0.8]} />
			<Wheel position={[1.4, 0.35, -0.8]} />
			<Wheel position={[-1.4, 0.35, -0.8]} />

			{/* Headlights */}
			<mesh position={[2.2, 0.5, 0.6]} rotation={[0, 0.2, 0]}>
				<boxGeometry args={[0.1, 0.15, 0.4]} />
				<meshStandardMaterial
					color="#ccf"
					emissive="#ccf"
					emissiveIntensity={2}
				/>
			</mesh>
			<mesh position={[2.2, 0.5, -0.6]} rotation={[0, -0.2, 0]}>
				<boxGeometry args={[0.1, 0.15, 0.4]} />
				<meshStandardMaterial
					color="#ccf"
					emissive="#ccf"
					emissiveIntensity={2}
				/>
			</mesh>

			{/* Taillights */}
			<mesh position={[-2.15, 0.6, 0]}>
				<boxGeometry args={[0.1, 0.1, 1.6]} />
				<meshStandardMaterial
					color="#f00"
					emissive="#f00"
					emissiveIntensity={2}
				/>
			</mesh>
		</group>
	);
};

const Wheel = ({ position }: { position: [number, number, number] }) => {
	return (
		<group position={position} rotation={[Math.PI / 2, 0, 0]}>
			<mesh castShadow receiveShadow>
				<cylinderGeometry args={[0.32, 0.32, 0.22, 32]} />
				<meshStandardMaterial color="#1a1a1a" roughness={0.8} />
			</mesh>
			<mesh position={[0, 0.02, 0]}>
				<cylinderGeometry args={[0.22, 0.22, 0.24, 32]} />
				<meshStandardMaterial color="#ddd" metalness={0.8} roughness={0.2} />
			</mesh>
		</group>
	);
};

// --- Wallbox Charger ---
const Wallbox = ({ position }: { position: [number, number, number] }) => {
	return (
		<group position={position}>
			{/* Stand/Box */}
			<mesh position={[0, 1.5, 0]}>
				<boxGeometry args={[0.4, 0.6, 0.3]} />
				<meshStandardMaterial color="#333" />
			</mesh>
			{/* Pole */}
			<mesh position={[0, 0.75, 0]}>
				<cylinderGeometry args={[0.05, 0.05, 1.5]} />
				<meshStandardMaterial color="#222" />
			</mesh>
			{/* Status Light */}
			<mesh position={[0, 1.7, 0.16]}>
				<circleGeometry args={[0.05]} />
				<meshBasicMaterial color="#00ff00" />
			</mesh>
		</group>
	);
};

// --- Floating HUD Marker ---
const HUDMarker = ({
	position,
	label,
	value,
	sub,
	onClick,
	icon: Icon,
	align = "center",
}: any) => {
	const [hovered, setHover] = useState(false);
	// Removed useCursor to prevent potential issues in worker env

	return (
		<Html position={position} center zIndexRange={[100, 0]}>
			<motion.div
				initial={{ opacity: 0, scale: 0.8 }}
				animate={{ opacity: 1, scale: 1 }}
				className={cn(
					"absolute flex flex-col gap-2 pointer-events-auto select-none cursor-pointer", // Added cursor-pointer class instead of useCursor
					align === "left"
						? "items-start text-left"
						: align === "right"
							? "items-end text-right"
							: "items-center text-center",
				)}
				style={{
					transform: `translate(${align === "left" ? "20px" : align === "right" ? "-20px" : "0"}, 0)`,
				}}
				onMouseEnter={() => setHover(true)}
				onMouseLeave={() => setHover(false)}
				onClick={(e) => {
					e.stopPropagation();
					onClick?.();
				}}
			>
				{/* Dot on the car */}
				<div className="w-3 h-3 rounded-full bg-white shadow-[0_0_15px_white] mb-2" />

				{/* Card */}
				<motion.div
					className={cn(
						"border px-4 py-3 rounded-xl shadow-2xl transition-all duration-300 min-w-[160px]",
						hovered
							? "bg-zinc-900/95 border-white/50 scale-105"
							: "bg-zinc-900/90 border-white/15",
					)}
				>
					<div className="flex items-center gap-3 mb-1">
						{Icon && (
							<Icon
								className={cn(
									"w-4 h-4",
									hovered ? "text-white" : "text-zinc-400",
								)}
							/>
						)}
						<span className="text-[10px] uppercase tracking-wider text-zinc-400 font-semibold">
							{label}
						</span>
					</div>
					<div className="text-lg font-bold text-white">{value}</div>
					{sub && (
						<div className="text-xs text-emerald-400 mt-0.5 font-medium">
							{sub}
						</div>
					)}
				</motion.div>
			</motion.div>
		</Html>
	);
};

interface AuroraCarViewProps {
	onClose: () => void;
	vehicleEntityId?: EntityName;
	relatedEntityIds?: EntityName[];
}

export const AuroraCarView = ({
	onClose,
	vehicleEntityId,
	relatedEntityIds,
}: AuroraCarViewProps) => {
	const [isDrawerOpen, setDrawerOpen] = useState(false);
	const { enabled: perfMode } = usePerformanceMode();
	const lockService = useService("lock");
	const vehicleSig = useStore((s) =>
		vehicleEntityId
			? getVehicleSignature(s.entities, vehicleEntityId, relatedEntityIds)
			: "",
	);

	const snapshot = useMemo(() => {
		void vehicleSig;
		return vehicleEntityId
			? resolveVehicleSnapshot(
					useStore.getState().entities ?? {},
					vehicleEntityId,
					relatedEntityIds,
				)
			: undefined;
	}, [vehicleSig, vehicleEntityId, relatedEntityIds]);

	const toggleLock = async () => {
		if (!snapshot?.lockEntityId) return;
		try {
			if (snapshot.locked) {
				await lockService.unlock({ target: snapshot.lockEntityId });
			} else {
				await lockService.lock({ target: snapshot.lockEntityId });
			}
			hapticSuccess();
		} catch (err) {
			toast.error(err instanceof Error ? err.message : "Failed to toggle lock");
		}
	};

	if (!vehicleEntityId || !snapshot) {
		return (
			<div
				className="aurora-fade-panel fixed inset-0 z-50 flex flex-col items-center justify-center gap-6 font-sans text-zinc-100"
				style={{
					background:
						"radial-gradient(circle at 50% 30%, #2a2a35 0%, #111115 100%)",
				}}
			>
				<p className="text-sm text-zinc-400">
					No vehicle linked. Add a Vehicle card first.
				</p>
				<button
					onClick={onClose}
					className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-zinc-900/90 hover:bg-zinc-800/90 border border-white/15 transition-all hover:scale-105 active:scale-95 text-sm font-medium"
				>
					<ChevronLeft className="w-4 h-4" />
					<span>Dashboard</span>
				</button>
			</div>
		);
	}

	return (
		<div
			className="aurora-fade-panel fixed inset-0 z-50 flex flex-col overflow-hidden font-sans text-zinc-100"
			style={{
				// Lighter, more premium gradient
				background:
					"radial-gradient(circle at 50% 30%, #2a2a35 0%, #111115 100%)",
			}}
		>
			{/* --- HEADER --- */}
			<div className="absolute top-0 left-0 w-full h-24 z-40 flex items-start justify-between gap-3 p-4 sm:p-8 pointer-events-none">
				<button
					onClick={onClose}
					className="pointer-events-auto flex items-center gap-2 px-5 py-2.5 rounded-full bg-zinc-900/90 hover:bg-zinc-800/90 border border-white/15 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] transition-all hover:scale-105 active:scale-95 text-sm font-medium"
				>
					<ChevronLeft className="w-4 h-4" />
					<span>Dashboard</span>
				</button>

				<div className="flex flex-col items-end pointer-events-auto">
					<button
						onClick={() => setDrawerOpen(true)}
						className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-zinc-900/90 hover:bg-zinc-800/90 border border-white/15 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] transition-all hover:scale-105 active:scale-95 text-sm font-medium"
					>
						<Settings className="w-4 h-4" />
						<span>Controls</span>
					</button>
				</div>
			</div>

			{/* --- 3D SCENE --- */}
			<div className="absolute inset-0 z-0">
				<Canvas shadows dpr={perfMode ? 1 : [1, 2]}>
					<PerspectiveCamera makeDefault position={[8, 3, 8]} fov={35} />

					{/* High Quality Manual Lighting (No External HDRI) */}
					<hemisphereLight
						intensity={0.6}
						color="#ffffff"
						groundColor="#333333"
					/>
					<ambientLight intensity={0.5} />
					<directionalLight
						position={[10, 10, 5]}
						intensity={1.5}
						castShadow
						shadow-mapSize={perfMode ? [512, 512] : [2048, 2048]}
						shadow-bias={-0.0001}
					/>
					{/* Rim Light for edges */}
					<spotLight
						position={[-10, 5, -10]}
						intensity={3}
						angle={0.5}
						penumbra={1}
						color="#4f46e5"
					/>
					{/* Fill Light */}
					<pointLight position={[-5, 5, 5]} intensity={0.8} />

					<group position={[0, -0.5, 0]}>
						{/* The Car */}
						<Float speed={1.5} rotationIntensity={0.05} floatIntensity={0.1}>
							<BetterCar color="#f0f0f0" />

							{/* --- HUD MARKERS (Correctly Placed) --- */}

							{/* CHARGING / BATTERY -> Rear Right (Charge Port) */}
							<HUDMarker
								position={[-2, 0.8, -0.9]}
								label="Charging"
								value={
									snapshot.batteryPct !== undefined
										? `${snapshot.batteryPct}%`
										: "Unknown"
								}
								sub={snapshot.charging ? "Charging" : "Disconnected"}
								icon={BatteryCharging}
								align="right"
							/>

							{/* LOCK -> Driver Door */}
							<HUDMarker
								position={[0, 0.8, 0.9]}
								label="Security"
								value={
									snapshot.locked === true
										? "Locked"
										: snapshot.locked === false
											? "Unlocked"
											: "Unknown"
								}
								sub={snapshot.lockEntityId ? "Tap to toggle" : "No lock entity"}
								icon={snapshot.locked === true ? Lock : Unlock}
								onClick={toggleLock}
								align="center"
							/>

							{/* CLIMATE -> Windshield / Cabin */}
							<HUDMarker
								position={[0.5, 1.4, 0]}
								label="Climate"
								value={
									snapshot.interiorTempC !== undefined
										? `${snapshot.interiorTempC}°C`
										: "Unknown"
								}
								sub={snapshot.preconditioning ? "Preconditioning..." : "Idle"}
								icon={Thermometer}
								align="left"
							/>

							{/* TIRES -> Front Left Wheel */}
							<HUDMarker
								position={[1.4, 0.4, 0.9]}
								label="Front Left"
								value={
									snapshot.tyreBar?.fl !== undefined
										? `${snapshot.tyreBar.fl} Bar`
										: "Unknown"
								}
								sub="Tyre pressure"
								icon={Gauge}
								align="left"
							/>
						</Float>

						{/* Wallbox & Cable */}
						<Wallbox position={[-4, 0, -3]} />
						<EnergyCable
							start={new Vector3(-4, 1.2, -3)}
							end={new Vector3(-2, 0.6, -0.9)}
							active={snapshot.charging}
						/>

						{/* Floor */}
						<mesh
							rotation={[-Math.PI / 2, 0, 0]}
							position={[0, 0, 0]}
							receiveShadow
						>
							<planeGeometry args={[100, 100]} />
							<meshStandardMaterial
								color="#151515"
								roughness={0.3}
								metalness={0.5}
							/>
						</mesh>
						<gridHelper
							args={[100, 100, 0x444444, 0x222222]}
							position={[0, 0.01, 0]}
						/>
						<ContactShadows
							resolution={1024}
							scale={30}
							blur={2}
							opacity={0.6}
							far={4}
							color="#000000"
						/>
					</group>

					<OrbitControls
						enablePan={false}
						enableZoom={true}
						minPolarAngle={Math.PI / 4}
						maxPolarAngle={Math.PI / 2}
						minDistance={5}
						maxDistance={15}
					/>
				</Canvas>
			</div>

			{/* --- DRAWER --- */}
			{isDrawerOpen && (
				<>
					<div
						onClick={() => setDrawerOpen(false)}
						className="aurora-overlay absolute inset-0 bg-black/70 z-40"
					/>
					<div className="aurora-panel absolute right-0 top-0 bottom-0 w-full md:w-[400px] bg-[#18181b] border-l border-white/10 z-50 p-6 shadow-2xl">
						<div className="flex items-center justify-between mb-8">
							<h2 className="text-xl font-semibold">Vehicle Controls</h2>
							<button
								onClick={() => setDrawerOpen(false)}
								className="p-2 hover:bg-white/10 rounded-full"
							>
								<ChevronRight />
							</button>
						</div>
						<div className="space-y-6">
							<div className="p-4 bg-white/5 rounded-xl border border-white/5">
								<h3 className="text-sm text-zinc-400 mb-3">Quick Actions</h3>
								<div className="grid grid-cols-2 gap-2">
									<button
										onClick={toggleLock}
										disabled={!snapshot.lockEntityId}
										className="p-3 bg-black/20 hover:bg-white/10 rounded-lg flex items-center gap-2 transition-colors disabled:opacity-40 disabled:hover:bg-black/20"
									>
										<Lock className="w-4 h-4" />{" "}
										<span>{snapshot.locked === true ? "Unlock" : "Lock"}</span>
									</button>
									<button className="p-3 bg-black/20 hover:bg-white/10 rounded-lg flex items-center gap-2 transition-colors">
										<Zap className="w-4 h-4" /> <span>Charge Port</span>
									</button>
								</div>
							</div>
						</div>
					</div>
				</>
			)}
		</div>
	);
};
