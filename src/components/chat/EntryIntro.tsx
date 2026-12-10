// src/components/chat/EntryIntro.tsx
// The start screen of the chat, before the first message. It uses the i18n system
// for automatic language detection and shows capabilities cleanly in the center.

import DiamondMark from "../DiamondMark";
import { useI18n } from "../../i18n/I18nProvider";
import { CAPABILITIES } from "../../features/chat/capabilities";

const DIAMOND_FADE_MASK =
  "radial-gradient(ellipse at center, #000 58%, transparent 100%)";

interface EntryIntroProps {
  // Called when the person taps a capability link.
  readonly onCapability: (id: string) => void;
}

export default function EntryIntro({ onCapability }: EntryIntroProps) {
  const { t, language, direction } = useI18n();

  return (
    <div 
      dir={direction}
      className="flex min-h-full flex-col items-center justify-center gap-8 pb-10 pt-6 text-center animate-in fade-in duration-500"
    >
      {/* Brand & Greeting */}
      <div className="flex flex-col items-center gap-4">
        <div
          style={{
            WebkitMaskImage: DIAMOND_FADE_MASK,
            maskImage: DIAMOND_FADE_MASK,
          }}
        >
          <DiamondMark size={92} />
        </div>

        <div className="flex flex-col items-center gap-2">
          <h1 className="text-3xl font-bold leading-tight tracking-tight">
            {t("entryIntro.greeting")}{" "}
            <span className="text-primary drop-shadow-[0_0_15px_rgba(57,255,136,0.4)]">
              {t("entryIntro.brand")}
            </span>
          </h1>
          <p className="text-sm font-medium text-text-subtle">
            {t("entryIntro.tagline")}
          </p>
        </div>
      </div>

      {/* The Intro Line (Central Experience) */}
      <p className="mx-auto max-w-sm text-sm leading-7 text-text-subtle">
        {t("entryIntro.introLine")}
      </p>

      {/* Capabilities Grid */}
      <div className="mx-auto grid w-full max-w-md grid-cols-2 gap-3 px-4">
        {CAPABILITIES.map((cap) => (
          <button
            key={cap.id}
            type="button"
            onClick={() => onCapability(cap.id)}
            className="md-glass flex flex-col items-start gap-1.5 rounded-2xl border border-white/5 bg-white/[0.02] p-3 text-start transition-all hover:border-[rgba(57,255,136,0.4)] hover:bg-[rgba(57,255,136,0.04)]"
          >
            <span className="text-xs font-semibold text-primary">
              {t(`entryIntro.capabilities.${cap.id}`)}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
// end of EntryIntro.tsx
