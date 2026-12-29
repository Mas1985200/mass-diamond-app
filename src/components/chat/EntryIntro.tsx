// src/components/chat/EntryIntro.tsx
import DiamondMark from "../DiamondMark";
import { useI18n } from "../../i18n/I18nProvider";

const DIAMOND_FADE_MASK =
  "radial-gradient(ellipse at center, #000 64%, transparent 99%)";

export default function EntryIntro() {
  const { language } = useI18n();
  const isFa = language === "fa";
  const dir = isFa ? "rtl" : "ltr";

  return (
    <div
      dir={dir}
      className="flex h-full min-h-[46vh] flex-col items-center justify-center gap-5 px-6 py-10 text-center animate-in fade-in duration-700"
    >
      <div
        className="flex items-center justify-center"
        style={{ filter: "drop-shadow(0 0 30px rgba(57, 255, 136, 0.34))", WebkitMaskImage: DIAMOND_FADE_MASK, maskImage: DIAMOND_FADE_MASK }}
      >
        <DiamondMark size={112} />
      </div>

      <div className="flex flex-col items-center gap-3" dir="ltr">
        <h1 className="text-3xl font-bold leading-tight tracking-tight text-white text-center sm:text-4xl">
          Hello, I&apos;m <span className="text-primary drop-shadow-[0_0_15px_rgba(57,255,136,0.4)]">Mass Diamond</span>
        </h1>
        <p className="text-sm font-medium text-text-subtle text-center" dir="ltr">
          One app. Every need. Anywhere in the world.
        </p>
      </div>

      <p className="mx-auto max-w-xs text-sm leading-7 text-text-subtle/85 text-center" dir={dir}>
        {isFa
          ? "به فارسی یا هر زبان دیگری بنویسید یا صحبت کنید تا شروع کنیم."
          : language === "zh"
            ? "用任何语言输入或语音，即可开始。"
            : language === "hi"
              ? "किसी भी भाषा में लिखें या बोलें और शुरू करें।"
              : "Type or speak in any language to begin."}
      </p>
    </div>
  );
}
