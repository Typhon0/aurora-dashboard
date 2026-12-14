/** Kiosk greeting, computed from the browser clock rather than hardcoded. */
export function greetingFor(date: Date): string {
	const hour = date.getHours();
	if (hour < 6) return "Bonne nuit";
	if (hour < 12) return "Bonjour";
	if (hour < 18) return "Bon après-midi";
	return "Bonsoir";
}
