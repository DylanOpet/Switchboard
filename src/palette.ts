// Session-only comparison. Reopening Switchboard always restores the brand colors.
function applyPalette(blue: boolean) {
  document.documentElement.dataset.palette = blue ? "blue" : "orange";
  const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (icon) icon.href = blue ? "/switchboard-blue.svg" : "/switchboard.svg";
  window.dispatchEvent(new Event("switchboard-palette"));
}

function togglePalette(event: KeyboardEvent) {
  if (
    !event.altKey ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    event.repeat ||
    !["KeyO", "Digit0", "Numpad0"].includes(event.code)
  )
    return;
  event.preventDefault();
  applyPalette(document.documentElement.dataset.palette !== "blue");
}

if (import.meta.env.DEV && new URLSearchParams(location.search).get("palette") === "blue")
  applyPalette(true);
window.addEventListener("keydown", togglePalette);
import.meta.hot?.dispose(() => window.removeEventListener("keydown", togglePalette));
