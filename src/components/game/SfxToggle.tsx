"use client";

import { useEffect, useSyncExternalStore } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { primeSfx, setSfxEnabled, SFX_EVENT, sfxEnabled } from "@/lib/game/sfx";

const subscribe = (cb: () => void) => {
  window.addEventListener(SFX_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(SFX_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
};

/** 배틀 효과음 켜기/끄기 (이 브라우저에 저장) */
export function SfxToggle({ className = "" }: { className?: string }) {
  const on = useSyncExternalStore(subscribe, sfxEnabled, () => true);
  useEffect(() => primeSfx(), []);
  return (
    <button
      type="button"
      onClick={() => setSfxEnabled(!on)}
      className={`inline-flex items-center gap-1 rounded-full border border-white/30 px-2 py-1 text-xs text-white/85 hover:bg-white/10 ${className}`}
      aria-pressed={on}
      aria-label={on ? "효과음 끄기" : "효과음 켜기"}
      title={on ? "효과음 끄기" : "효과음 켜기"}
      data-sfx-toggle
    >
      {on ? <Volume2 className="h-3.5 w-3.5" aria-hidden /> : <VolumeX className="h-3.5 w-3.5" aria-hidden />}
    </button>
  );
}
