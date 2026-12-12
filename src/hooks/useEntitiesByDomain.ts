import { useStore } from "@hakit/core";
import { useMemo } from "react";

export interface EntityOption {
	entityId: string;
	friendlyName: string;
	state: string;
}

function matchesDomains(entityId: string, domains: string[]): boolean {
	if (domains.length === 0) return false;
	if (domains.includes("*")) return true;
	return domains.some((d) => entityId.startsWith(`${d}.`));
}

export function useEntitiesByDomain(domain: string | string[]): EntityOption[] {
	const domainKey = Array.isArray(domain)
		? domain.filter(Boolean).join(",")
		: domain;

	// Select a primitive signature scoped to `domains` so Zustand's Object.is
	// check skips re-renders whenever unrelated entities update.
	const domainSignature = useStore((state) => {
		const entities = state.entities;
		const domains = domainKey ? domainKey.split(",") : [];
		if (!entities || domains.length === 0) return "";
		let sig = "";
		for (const [entityId, entity] of Object.entries(entities)) {
			if (matchesDomains(entityId, domains)) {
				const e = entity as {
					state?: string;
					attributes?: { friendly_name?: string };
				};
				sig += `${entityId}:${e?.state ?? ""}:${e?.attributes?.friendly_name ?? ""}|`;
			}
		}
		return sig;
	});

	return useMemo(() => {
		const entities = useStore.getState().entities;
		const domains = domainKey ? domainKey.split(",") : [];
		if (!entities || domains.length === 0 || !domainSignature) return [];

		return Object.entries(entities)
			.filter(([entityId]) => matchesDomains(entityId, domains))
			.map(([entityId, entity]) => {
				const e = entity as {
					state?: string;
					attributes?: { friendly_name?: string };
				};
				return {
					entityId,
					friendlyName: e.attributes?.friendly_name || entityId,
					state: e.state || "unknown",
				};
			})
			.sort((a, b) => a.friendlyName.localeCompare(b.friendlyName));
	}, [domainKey, domainSignature]);
}
