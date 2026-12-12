export const CHECKLIST_STORAGE_KEY = "aurora-garbage-checklist-v1";

type ReadableStorage = Pick<Storage, "getItem">;
type WritableStorage = Pick<Storage, "getItem" | "setItem">;

function readAll(storage: ReadableStorage): Record<string, string[]> {
	try {
		const raw = storage.getItem(CHECKLIST_STORAGE_KEY);
		if (!raw) return {};
		const parsed: unknown = JSON.parse(raw);
		if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
			return {};
		}
		const out: Record<string, string[]> = {};
		for (const [key, value] of Object.entries(
			parsed as Record<string, unknown>,
		)) {
			if (Array.isArray(value)) {
				out[key] = value.filter((id): id is string => typeof id === "string");
			}
		}
		return out;
	} catch {
		// A corrupt or unavailable store must never break the card.
		return {};
	}
}

export function loadChecklist(
	storage: ReadableStorage,
	entityId: string,
): string[] {
	return readAll(storage)[entityId] ?? [];
}

export function toggleChecklist(
	storage: WritableStorage,
	entityId: string,
	pickupId: string,
): string[] {
	const all = readAll(storage);
	const current = all[entityId] ?? [];
	const next = current.includes(pickupId)
		? current.filter((id) => id !== pickupId)
		: [...current, pickupId];
	all[entityId] = next;
	try {
		storage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(all));
	} catch {
		// Storage can be full or blocked; the in-memory list still updates.
	}
	return next;
}
