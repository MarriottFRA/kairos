import React from "react";
import { useSettingsStore } from "../store/settings";

type Props = { children: React.ReactNode };

/**
 * Applies the user's light/dark choice. The palette lives in CSS variables
 * (src/styles/globals.css); dark mode is a `.dark` class on <html>, which is
 * also what Tailwind's `dark:` variant keys off.
 */
const AppThemeProvider: React.FC<Props> = ({ children }) => {
  const themeMode = useSettingsStore((s) => s.themeMode);

  // Settings are loaded by AppInitializer before this component renders.
  React.useLayoutEffect(() => {
    document.documentElement.classList.toggle("dark", themeMode === "dark");
  }, [themeMode]);

  return <>{children}</>;
};

export default AppThemeProvider;
