// src/components/aurora/AuroraAreaCard.tsx
import { type EntityName, useEntity } from "@hakit/core";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";

interface Props {
	title: string;
	entityIds: EntityName[];
	className?: string;
}

function AreaEntityRow({ entityId }: { entityId: EntityName }) {
	const entity = useEntity(entityId, { returnNullIfNotFound: true });
	return (
		<li className="py-2 flex items-center justify-between text-white/80">
			<span className="truncate">
				{entity?.attributes?.friendly_name || entityId}
			</span>
			<span className="text-white/60">{String(entity?.state ?? "--")}</span>
		</li>
	);
}

export function AuroraAreaCard({ title, entityIds, className }: Props) {
	return (
		<Card className={`animate-fade-pop ${className ?? ""}`}>
			<CardHeader className="pb-3">
				<CardTitle className="text-white text-base font-semibold">
					{title}
				</CardTitle>
			</CardHeader>
			<CardContent className="p-5 pt-0">
				<ul className="divide-y divide-white/10">
					{entityIds.map((id) => (
						<AreaEntityRow key={id} entityId={id} />
					))}
				</ul>
			</CardContent>
		</Card>
	);
}
