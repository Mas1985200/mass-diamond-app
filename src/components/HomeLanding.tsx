import { useState } from "react";
import DiamondMark from "./DiamondMark";
import { useI18n } from "../i18n/I18nProvider";

export type HomeLaunch = { prompt?: string; mode?: "video" };
type HomeLandingProps = { onLaunch: (launch: HomeLaunch) => void };

const copy = {
  fa: {
    tagline: "یک پلتفرم هوشمند، برای زندگی و کسب‌وکار شما در سراسر جهان",
    prompt: "چه کاری می‌خواهید انجام دهید؟...",
    enter: "ورود / ثبت‌نام",
    items: ["خانه", "چت و حافظه", "جست‌وجوی جهانی", "مکالمه صوتی", "بینایی و عکس", "ساخت تصویر", "استودیوی ویدئو", "آموزش", "تجارت و بازارگاه", "کسب‌وکار", "املاک", "تبلیغات"],
    cards: [
      ["استودیوی صدا", "مکالمه زنده و پاسخ صوتی\nو تبدیل گفتار به متن", "♫"],
      ["استودیوی ویدئو", "ساخت و ویرایش ویدئو\nبا هوش مصنوعی", "▣"],
      ["تجارت جهانی", "یافتن بهترین تأمین‌کننده\nدر بازارهای چین", "◎"],
      ["دستیار هوشمند", "همراه هوشمند شما\nدر همه کارها", "◇"],
    ],
    start: "شروع کنید",
    status: "آنلاین و آماده خدمت‌رسانی",
    slogan: "آینده را هوشمندانه\nبسازید...",
    language: "FA",
  },
  en: {
    tagline: "An intelligent platform for your life and business around the world",
    prompt: "What would you like to do?...",
    enter: "Sign in / Sign up",
    items: ["Home", "Chat & Memory", "Global Search", "Voice & Live Talk", "Vision & Photos", "Image Creation", "Video Studio", "Education", "Trade & Marketplace", "Business", "Real Estate", "Advertising"],
    cards: [
      ["Audio Studio", "Live voice chat\nand spoken replies", "♫"],
      ["Video Studio", "Create and edit video\nwith AI", "▣"],
      ["Global Trade", "Find the best suppliers\nin global markets", "◎"],
      ["AI Assistant", "Your intelligent companion\nfor everything", "◇"],
    ],
    start: "Get started",
    status: "Online and ready to help",
    slogan: "Build the future\nintelligently...",
    language: "EN",
  },
} as const;

function LineIcon({ kind }: { kind: string }) {
  const paths: Record<string, string> = {
    home: "M3 10.5 12 3l9 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 19.5z M9 21v-7h6v7",
    search: "M11 19a8 8 0 1 1 0-16 8 8 0 0 1 0 16Z M17 17l4 4",
    vision: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z",
    image: "M3 4h18v16H3z M3 16l5-5 4 4 3-3 6 6 M8 8h.01",
    education: "M2 9l10-5 10 5-10 5L2 9Z M6 11v5c3 3 9 3 12 0v-5 M22 9v7",
    business: "M3 21V7l9-4 9 4v14 M8 21v-6h8v6 M8 10h.01 M12 10h.01 M16 10h.01",
    realEstate: "M3 11 12 3l9 8 M5 10v11h14V10 M9 21v-7h6v7",
    advertising: "M3 11v2a2 2 0 0 0 2 2h2l9 5V4l-9 5H5a2 2 0 0 0-2 2Z M7 15l2 6 M18 9a4 4 0 0 1 0 6",
    trade: "M3 7h18l-2 12H5L3 7Z M3 7 2 3H1 M8 10v5 M16 10v5 M8 21a1 1 0 1 0 0 .01 M17 21a1 1 0 1 0 0 .01",
    video: "M4 5h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z M18 10l4-3v10l-4-3 M9 9l5 3-5 3z",
    audio: "M3 10v4 M7 6v12 M11 3v18 M15 7v10 M19 10v4 M23 11v2",
    assistant: "M12 3v3 M8 3h8 M5 10a7 7 0 0 1 14 0v5a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3z M9 11h.01 M15 11h.01 M9 15h6 M8 21h8",
    folder: "M3 6a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
    settings: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-1.8 1.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5v.1h-2.6v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1-1.8-1.8.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H6.3v-2.6h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.9l-.1-.1 1.8-1.8.1.1a1.7 1.7 0 0 0 1.9.3 1.7 1.7 0 0 0 1-1.5v-.1h2.6v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1 1.8 1.8-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.5 1h.1v2.6h-.1a1.7 1.7 0 0 0-1.5 1Z",
    support: "M4 13v-2a8 8 0 0 1 16 0v2 M4 13h3v6H6a2 2 0 0 1-2-2z M20 13h-3v6h1a2 2 0 0 0 2-2z M17 21h-5",
    bell: "M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9 M10 21h4",
    user: "M20 21a8 8 0 0 0-16 0 M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z",
    globe: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z M3 12h18 M12 3a14 14 0 0 1 0 18 M12 3a14 14 0 0 0 0 18",
  };
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d={paths[kind] ?? paths.assistant} /></svg>;
}

function EmeraldDiamond() {
  return (
    <div className="md-reference-diamond" aria-hidden="true">
      <div className="md-reference-diamond-halo" />
      <div className="md-reference-orbit md-reference-orbit-a" />
      <div className="md-reference-orbit md-reference-orbit-b" />
      <svg viewBox="0 0 420 310" role="presentation">
        <defs>
          <linearGradient id="md-diamond-main" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#f4fff9" /><stop offset=".25" stopColor="#8affd0" />
            <stop offset=".58" stopColor="#16e8b0" /><stop offset="1" stopColor="#00644c" />
          </linearGradient>
          <filter id="md-diamond-glow"><feGaussianBlur stdDeviation="9" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        </defs>
        <g filter="url(#md-diamond-glow)">
          <path d="M22 92 84 20 335 20 398 92 210 296Z" fill="url(#md-diamond-main)" stroke="#d8fff4" strokeWidth="3" />
          <path d="M22 92 84 20 125 92Z" fill="#cffff4" opacity=".8" />
          <path d="M84 20 210 92 125 92Z" fill="#6fffd4" opacity=".78" />
          <path d="M84 20 210 20 210 92Z" fill="#f3fffb" opacity=".72" />
          <path d="M210 20 335 20 294 92 210 92Z" fill="#16bd9d" opacity=".75" />
          <path d="M335 20 398 92 294 92Z" fill="#d5fff3" opacity=".75" />
          <path d="M22 92 125 92 210 296Z" fill="#008b70" opacity=".86" />
          <path d="M125 92 210 92 210 296Z" fill="#d5fff4" opacity=".42" />
          <path d="M210 92 294 92 210 296Z" fill="#003e38" opacity=".72" />
          <path d="M294 92 398 92 210 296Z" fill="#45ffcb" opacity=".62" />
          <path d="M22 92 398 92 M84 20 125 92 210 92 294 92 335 20 M125 92 210 20 294 92 M210 20 210 296" fill="none" stroke="#effffb" strokeOpacity=".78" strokeWidth="2" />
        </g>
      </svg>
      <i className="md-reference-spark md-reference-spark-one" /><i className="md-reference-spark md-reference-spark-two" />
    </div>
  );
}

function FeatureArt({ kind }: { kind: string }) {
  if (kind === "audio") return <svg viewBox="0 0 220 120" aria-hidden="true"><path d="M12 61h14l10-25 12 55 14-74 13 83 14-63 12 41 12-29 12 12h16" /><path d="M161 22v66a15 15 0 1 1-10-14V31l42-10v52a15 15 0 1 1-10-14V12z" /></svg>;
  if (kind === "video") return <svg viewBox="0 0 220 120" aria-hidden="true"><path d="M28 34h164v72H28z M28 34l18-23h164l-18 23z M61 11l-18 23 M108 11 90 34 M155 11l-18 23 M83 57l50 26-50 26z" /></svg>;
  if (kind === "trade") return <svg viewBox="0 0 220 120" aria-hidden="true"><circle cx="100" cy="60" r="48" /><path d="M52 60h96 M100 12c-19 20-19 76 0 96 M100 12c19 20 19 76 0 96 M151 45c0-13 10-23 23-23s23 10 23 23c0 19-23 42-23 42s-23-23-23-42z M174 45h.1" /></svg>;
  return <svg viewBox="0 0 220 120" aria-hidden="true"><path d="M110 8 190 44 162 95 110 113 58 95 30 44z M110 8 110 113 M30 44h160 M58 95l52-51 52 51 M30 44l80 69 80-69" /></svg>;
}

function EarthPlanet() {
  return <div className="md-reference-earth" aria-hidden="true"><div className="md-reference-earth-surface" /><div className="md-reference-earth-lights" /><div className="md-reference-earth-shine" /></div>;
}

export default function HomeLanding({ onLaunch }: HomeLandingProps) {
  const { setLanguage } = useI18n();
  const [homeLanguage, setHomeLanguage] = useState<"fa" | "en">("fa");
  const [menuOpen, setMenuOpen] = useState(true);
  const [prompt, setPrompt] = useState("");
  const isPersian = homeLanguage === "fa";
  const direction = isPersian ? "rtl" : "ltr";
  const text = isPersian ? copy.fa : copy.en;
  const switchLanguage = () => { const next = isPersian ? "en" : "fa"; setHomeLanguage(next); setLanguage(next); };
  const menuKinds = ["home", "assistant", "search", "audio", "vision", "image", "video", "education", "trade", "business", "realEstate", "advertising"];
  const launches: HomeLaunch[] = isPersian ? [
    {},
    { prompt: "می‌خواهم از چت هوشمند Mass Diamond استفاده کنم. پاسخ‌ها را با توجه به گفت‌وگوهای قبلی و حافظه من تنظیم کن." },
    { prompt: "برای موضوعی که می‌نویسم جست‌وجوی وب انجام بده؛ اطلاعات تازه را از منابع معتبر پیدا کن و لینک منابع را هم نشان بده: " },
    { prompt: "می‌خواهم از مکالمه زنده صوتی استفاده کنم. پاسخ‌ها را کوتاه و طبیعی بده و اگر لازم است راهنمای فعال‌کردن میکروفون را بگو." },
    { prompt: "عکسی را پیوست می‌کنم؛ آن را دقیق بررسی کن، فقط چیزهایی را که واقعاً در تصویر می‌بینی توضیح بده و اگر مطمئن نیستی بگو." },
    { prompt: "می‌خواهم یک تصویر با هوش مصنوعی تولید کنم. اگر موتور تولید تصویر در این نسخه فعال نیست، صریح بگو و هیچ تصویر یا نتیجه ساختگی نشان نده." },
    { mode: "video" },
    { prompt: "نقش یک مدرس دقیق را داشته باش. موضوع را مرحله‌به‌مرحله آموزش بده، سطح من را در نظر بگیر، مثال و تمرین بده و برای اطلاعات علمی منابع معتبر بیاور: " },
    { prompt: "در نقش دستیار تجارت بین‌الملل کمکم کن. بازار و تأمین‌کنندگان را با جست‌وجوی به‌روز بررسی کن، هزینه‌ها و ریسک‌ها را جدا کن و هیچ شرکت یا قیمت تأییدنشده‌ای را قطعی معرفی نکن: " },
    { prompt: "در نقش مشاور کسب‌وکار عمل کن. بازار هدف، رقبا، مدل درآمد، هزینه‌ها، ریسک‌ها و برنامه اجرایی را با فرضیات شفاف تحلیل کن: " },
    { prompt: "برای موضوع املاک، بازار و آگهی‌های به‌روز را بررسی کن. موقعیت، قیمت، هزینه‌های جانبی و ریسک حقوقی را از هم جدا کن و اطلاعات تأییدنشده را مشخص کن: " },
    { prompt: "برای محصول یا کسب‌وکار من یک کمپین تبلیغاتی طراحی کن: مخاطب، پیام، پیشنهاد، کانال، بودجه فرضی، شاخص‌های سنجش و متن آگهی. اجرای واقعی یا انتشار را انجام‌شده فرض نکن: " },
  ] : [
    {},
    { prompt: "I want to use Mass Diamond's AI chat and memory. Use relevant context from this conversation when answering." },
    { prompt: "Search the web for the topic I provide. Prioritize current, reliable sources and include source links: " },
    { prompt: "I want to use live voice conversation. Keep replies natural and concise, and tell me if microphone permission or setup is needed." },
    { prompt: "I will attach a photo. Inspect only what is actually visible, describe it carefully, and state uncertainty rather than guessing." },
    { prompt: "I want to create an image with AI. If direct image generation is not enabled in this version, say so clearly and do not pretend to have generated one." },
    { mode: "video" },
    { prompt: "Act as a careful tutor. Teach the topic step by step for my level, include examples and practice, and cite reliable sources for factual claims: " },
    { prompt: "Act as an international trade assistant. Research current markets and suppliers, separate costs from risks, cite sources, and never present an unverified supplier or price as confirmed: " },
    { prompt: "Act as a business advisor. Analyze the target market, competitors, revenue model, costs, risks, and execution steps. Make assumptions explicit: " },
    { prompt: "Research the real-estate market and current listings for the topic I provide. Separate location, asking price, extra costs, and legal risks; flag unverified information: " },
    { prompt: "Design an advertising campaign for my product or business: audience, message, offer, channels, assumed budget, KPIs, and ad copy. Do not imply that anything has been published or launched: " },
  ];

  return (
    <main className="md-home md-reference-home" dir={isPersian ? "rtl" : "ltr"}>
      <div className="md-home-stars" aria-hidden="true" />
      <header className="md-reference-header">
        <div className="md-reference-header-left">
          <button className="md-reference-tool-button md-reference-bell" type="button" aria-label="Notifications"><LineIcon kind="bell" /><i /></button>
          <button className="md-reference-tool-button md-reference-language" type="button" onClick={switchLanguage}><LineIcon kind="globe" /><span>{text.language}</span><b>⌄</b></button>
          <button className="md-reference-tool-button" type="button" aria-label="Profile" onClick={() => onLaunch({})}><LineIcon kind="user" /></button>
        </div>
        <a className="md-brand" href="#top" aria-label="Mass Diamond home"><DiamondMark size={54} title="Mass Diamond" /><span className="md-brand-name">Mass <b>Diamond</b></span></a>
        <button className="md-reference-menu-trigger" type="button" onClick={() => setMenuOpen(open => !open)} aria-label={menuOpen ? "Close menu" : "Open menu"} aria-expanded={menuOpen}><span /><span /><span /></button>
      </header>

      {menuOpen && <aside className="md-reference-drawer" aria-label="Main menu">
        <button className="md-reference-drawer-close" type="button" onClick={() => setMenuOpen(false)} aria-label="Close menu">×</button>
        <nav>{text.items.map((item, index) => <button key={item} type="button" className={index === 0 ? "active" : ""} onClick={() => { setMenuOpen(false); if (index !== 0) onLaunch(launches[index] ?? {}); }}>
          <span className="md-reference-nav-label">{item}</span><span className="md-reference-nav-icon"><LineIcon kind={menuKinds[index]} /></span>
        </button>)}</nav>
        <button className="md-reference-drawer-enter" type="button" onClick={() => onLaunch({})}><span>{text.enter}</span><LineIcon kind="user" /></button>
      </aside>}

      <section id="top" className="md-reference-stage">
        <div className="md-reference-visual-left"><EmeraldDiamond /></div>
        <div className="md-reference-center" dir="ltr">
          <div className="md-reference-eyebrow"><span className="md-reference-live-dot" />One app. Every need. Anywhere in the world.</div>
          <h1><span>Hello, I’m</span><strong>Mass Diamond</strong></h1>
          <p className="md-reference-subtitle" dir={direction}>{text.tagline}</p>
          <form className="md-reference-prompt" onSubmit={(event) => { event.preventDefault(); onLaunch({ prompt: prompt.trim() }); }} dir="ltr">
            <span className="md-reference-prompt-symbol" aria-hidden="true">✧</span><input className="md-reference-prompt-text" dir={direction} value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder={text.prompt} aria-label={text.prompt} /><button className="md-reference-prompt-submit" type="submit" aria-label={isPersian ? "ارسال" : "Send"}>➜</button>
          </form>
        </div>
        <div className="md-reference-visual-right"><EarthPlanet /></div>
        <div className="md-reference-feature-row">
          {text.cards.map(([title, description, symbol], index) => <button className="md-reference-feature-card" key={title} type="button" onClick={() => onLaunch(index === 0 ? (launches[3] ?? {}) : index === 1 ? (launches[6] ?? {}) : index === 2 ? (launches[8] ?? {}) : (launches[1] ?? {}))}>
            <span className="md-reference-feature-icon"><FeatureArt kind={symbol === "♫" ? "audio" : symbol === "▣" ? "video" : symbol === "◎" ? "trade" : "diamond"} /></span><strong>{title}</strong><small>{description}</small><span className="md-reference-feature-start">{text.start}<b>›</b></span>
          </button>)}
        </div>
        <div className="md-reference-slogan" dir={direction}>{text.slogan}</div>
        <div className="md-reference-status" dir={direction}><span>{text.status}</span><i>▥</i></div>
      </section>
    </main>
  );
}
