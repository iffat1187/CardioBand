// Runs before the first paint, so that a saved light or dark choice does not flash the other one.
// It is a file of its own because the server's content security policy blocks inline scripts.
try {
  const saved = localStorage.getItem("cardioband-theme");
  if (saved === "light" || saved === "dark") document.documentElement.dataset.theme = saved;
} catch {
  // Storage is blocked. The page follows the device.
}
