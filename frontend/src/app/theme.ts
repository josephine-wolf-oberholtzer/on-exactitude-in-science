import { createTheme } from "@mui/material/styles";

export const theme = createTheme({
	colorSchemes: {
		dark: { palette: { primary: { main: "#fff" } } },
		light: true,
	},
	components: {
		// Counts are plain text, with no bubble behind them
		MuiBadge: {
			styleOverrides: {
				badge: ({ theme }) => ({
					backgroundColor: "transparent",
					color: (theme.vars ?? theme).palette.text.primary,
				}),
			},
		},
	},
	cssVariables: true,
});
