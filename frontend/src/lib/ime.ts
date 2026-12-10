import type { KeyboardEvent } from "react";

/**
 * Returns true while an IME is composing text (including WebKit/Safari's
 * confirming Enter keydown where isComposing has already flipped to false
 * but keyCode is 229 / VK_PROCESSKEY).
 */
export function isImeComposing(e: KeyboardEvent): boolean {
  return e.nativeEvent.isComposing || e.keyCode === 229;
}
