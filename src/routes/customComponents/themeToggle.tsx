import React from "react";
import { Moon, Sun } from "lucide-react";
import { IconButton, Tooltip } from "@/components/ui";
import { useSettingsStore } from "../../store/settings";

const ThemeToggle: React.FC = () => {
  const themeMode = useSettingsStore((s) => s.themeMode);
  const toggleTheme = useSettingsStore((s) => s.toggleTheme);

  const handleClick = async () => {
    await toggleTheme();
    // Settings are now saved automatically within toggleTheme
  };

  return (
    <Tooltip title={themeMode === "light" ? "Switch to dark mode" : "Switch to light mode"}>
      <IconButton onClick={handleClick} size="small" className="text-muted dark:text-muted">
        {themeMode === "light" ? <Moon size={24} /> : <Sun size={24} />}
      </IconButton>
    </Tooltip>
  );
};

export default ThemeToggle;

