import { useEffect, useRef, useState } from "react";

export function useWakeLock(enabled: boolean): {
  isSupported: boolean;
  isActive: boolean;
} {
  const isSupported =
    typeof navigator !== "undefined" &&
    "wakeLock" in navigator &&
    typeof navigator.wakeLock?.request === "function";
  const [locked, setLocked] = useState(false);
  const sentinelRef = useRef<WakeLockSentinel | null>(null);

  useEffect(() => {
    if (!enabled || !isSupported) return;

    let active = true;
    let requesting = false;

    const acquire = () => {
      if (!active || requesting || sentinelRef.current) return;
      requesting = true;
      navigator.wakeLock
        .request("screen")
        .then((sentinel) => {
          requesting = false;
          if (!active) {
            sentinel.release().catch(() => {});
            return;
          }
          sentinelRef.current = sentinel;
          setLocked(true);
          sentinel.addEventListener("release", () => {
            if (sentinelRef.current === sentinel) {
              sentinelRef.current = null;
              setLocked(false);
            } else if (!active && sentinelRef.current === null) {
              setLocked(false);
            }
          });
        })
        .catch(() => {
          requesting = false;
        });
    };

    const handleVisibilityChange = () => {
      if (
        document.visibilityState === "visible" &&
        sentinelRef.current === null
      ) {
        acquire();
      }
    };

    const handlePointerDown = () => {
      if (sentinelRef.current === null) {
        acquire();
      }
    };

    acquire();
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pointerdown", handlePointerDown, {
      passive: true,
    });

    return () => {
      active = false;
      document.removeEventListener(
        "visibilitychange",
        handleVisibilityChange,
      );
      window.removeEventListener("pointerdown", handlePointerDown);
      const sentinel = sentinelRef.current;
      sentinelRef.current = null;
      if (sentinel) {
        sentinel.release().catch(() => {});
      }
    };
  }, [enabled, isSupported]);

  return {
    isSupported,
    isActive: enabled && isSupported && locked,
  };
}
