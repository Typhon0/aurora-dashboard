/** Kiosk greeting, computed from the browser clock rather than hardcoded. */
export function greetingFor(date: Date): string {
	const hour = date.getHours();
	if (hour < 6) return "Good Night";
	if (hour < 12) return "Good Morning";
	if (hour < 18) return "Good Afternoon";
	return "Good Evening";
}
