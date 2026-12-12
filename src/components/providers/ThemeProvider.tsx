import {
	type ThemeProviderProps as NextThemeProps,
	ThemeProvider as NextThemesProvider,
} from "next-themes";
import type { ReactNode } from "react";

export interface ThemeProviderProps extends Partial<NextThemeProps> {
	children: ReactNode;
	attribute?: "class" | "data-theme";
}

export function ThemeProvider({
	children,
	attribute = "class",
	defaultTheme = "dark",
	enableSystem = true,
	themes = ["light", "dark"],
}: ThemeProviderProps) {
	return (
		<NextThemesProvider
			attribute={attribute}
			defaultTheme={defaultTheme}
			enableSystem={enableSystem}
			themes={themes}
		>
			{children}
		</NextThemesProvider>
	);
}
