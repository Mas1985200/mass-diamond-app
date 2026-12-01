// src/components/chat/EntryIntro.tsx
// The start screen of the chat, before the first message: the diamond mark, a
// short greeting, one plain line about what the chat can do, and the single
// "make a video" link. Everything else is done by just typing or speaking in the
// box below, so nothing else is drawn here. Only what really works today is
// named: the picture maker is not connected yet, so it is not promised.

import DiamondMark from "../DiamondMark";
import VideoIcon from "../../features/video/VideoIcon";
import { VIDEO_TEXT } from "../../features/video/videoMode";

const DIAMOND_FADE_MASK =
  "radial-gradient(ellipse at center, #000 58%, transparent 100%)";

const INTRO_LINE =
  "یاد بگیر، متن بنویس، ویدیو بساز یا حرف بزن تا بنویسم. هر چه خواستی همین‌جا بنویس.";

interface EntryIntroProps {
  // Called when the person taps the "make a video" link.
  readonly onVideo: () => void;
}

export default function EntryIntro({ onVideo }: EntryIntroProps) {
  return (
    <div className="flex min-h-full flex-col items-center justify-center gap-6 pb-2 text-center">
      <div className="flex flex-col items-center gap-3">
        <div
          style={{
            WebkitMaskImage: DIAMOND_FADE_MASK,
            maskImage: DIAMOND_FADE_MASK,
          }}
        >
          <DiamondMark size={92} />
        </div>

        <div>
          <h1 className="text-2xl font-bold leading-tight">
            Hello, I'm <span className="text-primary">Mass Diamond</span>
          </h1>
          <p className="mt-1.5 text-sm text-text-subtle">
            Your Intelligent Assistant for a Bigger Tomorrow
          </p>
          <p
            dir="rtl"
            className="mx-auto mt-3 max-w-xs text-sm leading-6 text-text-subtle"
          >
            {INTRO_LINE}
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={onVideo}
        dir="rtl"
        className="md-glass inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-[13px] text-text transition-colors duration-180 hover:border-[rgba(57,255,136,0.4)]"
      >
        <span className="shrink-0 text-primary">
          <VideoIcon />
        </span>
        <span>{VIDEO_TEXT.label}</span>
      </button>
    </div>
  );
}

// end of EntryIntro.tsx
