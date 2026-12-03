import { createTheme } from "@mui/material/styles";

/** Thème Material qui suit le réglage clair/sombre du système. */
export const makeTheme = (dark: boolean) =>
  createTheme({
    palette: { mode: dark ? "dark" : "light", primary: { main: dark ? "#8ab4f8" : "#1a56db" } },
    shape: { borderRadius: 12 },
    typography: { fontFamily: "system-ui, sans-serif" },
  });
