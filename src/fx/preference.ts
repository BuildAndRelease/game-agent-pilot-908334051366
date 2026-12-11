/**
 * Effect preference helpers with no Phaser dependency, so the page shell can
 * read and toggle the same setting without pulling the renderer into the
 * initial bundle.
 */

/** localStorage key for the player's effect preference. */
export const FX_STORAGE_KEY = "tetris.fx.enabled";

/** Player preference; defaults to on when storage is unavailable. */
export function effectsEnabledFromStorage(): boolean {
  try {
    const raw = window.localStorage.getItem(FX_STORAGE_KEY);
    return raw === null ? true : raw === "1";
  } catch {
    return true;
  }
}

export function storeEffectsEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(FX_STORAGE_KEY, enabled ? "1" : "0");
  } catch {
    // Storage can be blocked (private mode); the in-memory toggle still works.
  }
}

/** Honour the OS-level motion preference so effects degrade automatically. */
export function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}
