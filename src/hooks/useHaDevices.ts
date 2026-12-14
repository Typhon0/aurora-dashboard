import { useHass } from "@hakit/core";
import type { Connection } from "home-assistant-js-websocket";
import { useEffect, useState } from "react";
import type {
	HaAreaEntry,
	HaDeviceEntry,
	HaRegistryEntity,
} from "../lib/deviceRegistry";

/**
 * The three registries a device picker needs, read once per connection.
 *
 * Home Assistant answers `config/device_registry/list`,
 * `config/entity_registry/list_for_display` and `config/area_registry/list`
 * over the websocket. A token without the admin role, a demo connection or an
 * add-on can refuse any of them: each command is read on its own and a refusal
 * is an empty list, never a thrown error that would blank the dialog.
 */

export interface HaRegistrySnapshot {
	devices: HaDeviceEntry[];
	registryEntities: HaRegistryEntity[];
	areas: HaAreaEntry[];
}

export interface HaDevicesResult extends HaRegistrySnapshot {
	loading: boolean;
}

const EMPTY: HaRegistrySnapshot = {
	devices: [],
	registryEntities: [],
	areas: [],
};

/** One read per connection: reopening a dialog never re-walks the registries. */
const registryCache = new WeakMap<object, HaRegistrySnapshot>();

const asRecord = (value: unknown): Record<string, unknown> | undefined =>
	value && typeof value === "object"
		? (value as Record<string, unknown>)
		: undefined;

const textOf = (value: unknown): string | undefined =>
	typeof value === "string" && value.trim() ? value.trim() : undefined;

const asList = (value: unknown): unknown[] => {
	if (Array.isArray(value)) return value;
	const record = asRecord(value);
	return Array.isArray(record?.entities) ? record.entities : [];
};

function parseDevice(raw: unknown): HaDeviceEntry | undefined {
	const entry = asRecord(raw);
	const id = textOf(entry?.id);
	if (!entry || !id) return undefined;
	const device: HaDeviceEntry = { id };
	const name = textOf(entry.name);
	const nameByUser = textOf(entry.name_by_user);
	const manufacturer = textOf(entry.manufacturer);
	const model = textOf(entry.model);
	const areaId = textOf(entry.area_id);
	if (name) device.name = name;
	if (nameByUser) device.name_by_user = nameByUser;
	if (manufacturer) device.manufacturer = manufacturer;
	if (model) device.model = model;
	if (areaId) device.area_id = areaId;
	return device;
}

function parseRegistryEntity(raw: unknown): HaRegistryEntity | undefined {
	const entry = asRecord(raw);
	if (!entry) return undefined;
	const entityId = textOf(entry.ei) ?? textOf(entry.entity_id);
	if (!entityId) return undefined;
	const entity: HaRegistryEntity = { ei: entityId };
	const deviceId = textOf(entry.di) ?? textOf(entry.device_id);
	const platform = textOf(entry.pl) ?? textOf(entry.platform);
	const areaId = textOf(entry.ai) ?? textOf(entry.area_id);
	const name = textOf(entry.en) ?? textOf(entry.name);
	const hidden = entry.hb ?? entry.hidden_by;
	if (deviceId) entity.di = deviceId;
	if (platform) entity.pl = platform;
	if (areaId) entity.ai = areaId;
	if (name) entity.en = name;
	if (typeof hidden === "boolean") entity.hb = hidden;
	if (typeof hidden === "string" && hidden) entity.hb = true;
	return entity;
}

function parseArea(raw: unknown): HaAreaEntry | undefined {
	const entry = asRecord(raw);
	const areaId = textOf(entry?.area_id);
	if (!areaId) return undefined;
	return { area_id: areaId, name: textOf(entry?.name) ?? areaId };
}

function parseAll<T>(
	value: unknown,
	parse: (raw: unknown) => T | undefined,
): T[] {
	const parsed: T[] = [];
	for (const raw of asList(value)) {
		const item = parse(raw);
		if (item) parsed.push(item);
	}
	return parsed;
}

async function sendList(
	connection: Connection,
	type: string,
): Promise<unknown> {
	try {
		return await connection.sendMessagePromise({ type });
	} catch {
		// An unreadable registry is an empty registry: the picker falls back to
		// the entities the live store exposes.
		return [];
	}
}

/** Reads the three registries; never rejects, whatever the connection says. */
export async function loadHaRegistry(
	connection: Connection,
): Promise<HaRegistrySnapshot> {
	const [devices, registryEntities, areas] = await Promise.all([
		sendList(connection, "config/device_registry/list"),
		sendList(connection, "config/entity_registry/list_for_display"),
		sendList(connection, "config/area_registry/list"),
	]);
	return {
		devices: parseAll(devices, parseDevice),
		registryEntities: parseAll(registryEntities, parseRegistryEntity),
		areas: parseAll(areas, parseArea),
	};
}

/**
 * The device catalogue of one connection. Fetches only when a picker opens,
 * reuses what it already read, and returns empty lists — never a throw — when
 * the connection is missing, a mock, or refuses a command.
 */
export function useHaDevices({
	enabled,
}: {
	enabled: boolean;
}): HaDevicesResult {
	const connection = useHass((state) => state.connection);
	const [snapshot, setSnapshot] = useState<HaRegistrySnapshot>(EMPTY);
	const [loading, setLoading] = useState(false);

	useEffect(() => {
		if (!enabled) return;
		const active = connection;
		// A mock or a not-yet-connected store has no registry to read.
		if (!active || typeof active.sendMessagePromise !== "function") return;

		const cached = registryCache.get(active);
		if (cached) {
			setSnapshot(cached);
			setLoading(false);
			return;
		}

		let cancelled = false;
		setLoading(true);
		void loadHaRegistry(active).then((next) => {
			registryCache.set(active, next);
			if (cancelled) return;
			setSnapshot(next);
			setLoading(false);
		});
		return () => {
			cancelled = true;
		};
	}, [connection, enabled]);

	return {
		devices: snapshot.devices,
		registryEntities: snapshot.registryEntities,
		areas: snapshot.areas,
		loading,
	};
}
