// src/components/chat/EntryIntro.tsx
import DiamondMark from "../DiamondMark";

const DIAMOND_FADE_MASK =
  "radial-gradient(ellipse at center, #000 58%, transparent 100%)";

export default function EntryIntro() {
  return (
    <div 
      dir="ltr"
      className="flex h-full min-h-[60vh] flex-col items-center justify-center gap-6 px-6 text-center animate-in fade-in duration-700"
    >
      <div style={{ WebkitMaskImage: DIAMOND_FADE_MASK, maskImage: DIAMOND_FADE_MASK }}>
        <DiamondMark size={110} />
      </div>

      <div className="flex flex-col items-center gap-3" dir="ltr">
        <h1 className="text-3xl font-bold leading-tight tracking-tight text-center">
          Hello, I'm <span className="text-primary drop-shadow-[0_0_15px_rgba(57,255,136,0.4)]">Mass Diamond</span>
        </h1>
        <p className="text-sm font-medium text-text-subtle text-center" dir="ltr">
          One app. Every need. Anywhere in the world.
        </p>
      </div>

      <p className="mx-auto max-w-xs text-xs leading-6 text-text-subtle/70 mt-4 text-center" dir="ltr">
        Type or speak in any language to begin.
      </p>
    </div>
  );
}
