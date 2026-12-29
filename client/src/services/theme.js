import { useSyncExternalStore } from "react";

const KEY = "cardioband-theme"; // also read by public/theme.js
const DARK_DEVICE = "(prefers-color-scheme: dark)";

/** What to save for a choice: nothing when it matches the device, so that the page follows the device again. */
export const themeToSave = (choice, deviceTheme) => (choice === deviceTheme ? null : choice);

const deviceTheme = () => (matchMedia(DARK_DEVICE).matches ? "dark" : "light");
const currentTheme = () => document.documentElement.dataset.theme ?? deviceTheme();
const listeners = new Set();

function apply(saved) {
  if (saved === "light" || saved === "dark") document.documentElement.dataset.theme = saved;
  else delete document.documentElement.dataset.theme;
  listeners.forEach((listener) => listener());
}

function setTheme(choice) {
  const saved = themeToSave(choice, deviceTheme());
  try {
    if (saved) localStorage.setItem(KEY, saved);
    else localStorage.removeItem(KEY);
  } catch {
    // Storage is blocked. The choice lasts until the page is reloaded.
  }
  apply(saved);
}

function subscribe(listener) {
  const device = matchMedia(DARK_DEVICE);
  // Another tab changed the choice. The key is null when all storage was cleared.
  const onStorage = (event) => (event.key === KEY || event.key === null) && apply(event.newValue);
  listeners.add(listener);
  device.addEventListener("change", listener);
  addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    device.removeEventListener("change", listener);
    removeEventListener("storage", onStorage);
  };
}

/** The theme on screen, "light" or "dark", and a function that changes it. */
export const useTheme = () => [useSyncExternalStore(subscribe, currentTheme), setTheme];
