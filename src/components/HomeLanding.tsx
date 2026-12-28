import { useState } from "react";
import { useI18n } from "../i18n/I18nProvider";
import type { WorkspaceDomain } from "../features/workspace/recordSchema";

export type HomeLaunch = {
  prompt?: string;
  mode?: "video" | "voice" | "image" | "workspace";
  domain?: WorkspaceDomain;
};
type HomeLandingProps = { onLaunch: (launch: HomeLaunch) => void };

const copy = {
  fa: {
    tagline: "یک جهان امکان، در یک تجربه هوشمند",
    description: "از ایده تا اجرا؛ همه‌چیز از همین‌جا شروع می‌شود.",
    prompt: "هر چیزی در ذهن دارید، از همین‌جا شروع کنید...",
    enter: "ورود به حساب",
    explore: "همه خدمات",
    close: "بستن",
    nav: ["گفت‌وگوی هوشمند", "جست‌وجوی جهانی", "استودیوهای خلاق", "راهکارهای کسب‌وکار"],
    items: ["چت و حافظه", "جست‌وجوی جهانی", "مکالمه صوتی", "بینایی و عکس", "ساخت تصویر", "استودیوی ویدئو", "آموزش", "تجارت جهانی", "بازارگاه", "کسب‌وکار", "املاک", "تبلیغات"],
    cards: [
      ["استودیوی صدا", "گفت‌وگوی زنده، تبدیل گفتار و پاسخ صوتی", "VOICE"],
      ["استودیوی ویدئو", "از یک ایده تا یک ویدئوی کامل", "MOTION"],
      ["تجارت جهانی", "فرصت‌ها و تأمین‌کنندگان در بازارهای جهان", "TRADE"],
      ["دستیار هوشمند", "یک همراه برای فکر کردن، ساختن و پیشرفت", "INTELLIGENCE"],
    ],
    start: "ورود به بخش",
    promptAction: "شروع",
    eyebrow: "یک فضای هوشمند برای همه‌چیز",
  },
  en: {
    tagline: "A world of possibility. One intelligent experience.",
    description: "From the first idea to the final result — begin here.",
    prompt: "Whatever is on your mind, start here...",
    enter: "Sign in",
    explore: "Explore all",
    close: "Close",
    nav: ["AI conversation", "Global search", "Creative studios", "Business solutions"],
    items: ["Chat & Memory", "Global Search", "Voice", "Vision & Photos", "Image Creation", "Video Studio", "Education", "Global Trade", "Marketplace", "Business", "Real Estate", "Advertising"],
    cards: [
      ["Audio Studio", "Live conversation, speech and spoken replies", "VOICE"],
      ["Video Studio", "Turn an idea into a finished video", "MOTION"],
      ["Global Trade", "Discover suppliers and opportunities worldwide", "TRADE"],
      ["AI Assistant", "A partner to think, create and move forward", "INTELLIGENCE"],
    ],
    start: "Explore",
    promptAction: "Start",
    eyebrow: "One intelligent space for everything",
  },
} as const;

export default function HomeLanding({ onLaunch }: HomeLandingProps) {
  const { setLanguage } = useI18n();
  const [language, setHomeLanguage] = useState<"fa" | "en">("fa");
  const [menuOpen, setMenuOpen] = useState(false);
  const [prompt, setPrompt] = useState("");
  const isFa = language === "fa";
  const t = isFa ? copy.fa : copy.en;
  const direction = isFa ? "rtl" : "ltr";
  const switchLanguage = () => {
    const next = isFa ? "en" : "fa";
    setHomeLanguage(next);
    setLanguage(next);
  };
  const launches: HomeLaunch[] = [
    { prompt: isFa ? "می‌خواهم از چت هوشمند Mass Diamond استفاده کنم." : "I want to use Mass Diamond AI chat." },
    { prompt: isFa ? "برای موضوعی که می‌نویسم جست‌وجوی وب انجام بده و منابع معتبر را نشان بده: " : "Search the web for this topic and cite reliable sources: " },
    { mode: "voice" },
    { prompt: isFa ? "تصویر پیوست‌شده را دقیق بررسی کن و فقط آنچه واقعاً می‌بینی توضیح بده." : "Inspect the attached image and describe only what is actually visible." },
    { mode: "image" },
    { mode: "video" },
    { mode: "workspace", domain: "education" },
    { mode: "workspace", domain: "trade" },
    { mode: "workspace", domain: "marketplace" },
    { mode: "workspace", domain: "business" },
    { mode: "workspace", domain: "real_estate" },
    { mode: "workspace", domain: "advertising" },
  ];

  return (
    <main className="md-luxe-home" dir={direction}>
      <div className="md-luxe-grain" aria-hidden="true" />
      <header className="md-luxe-header">
        <a className="md-luxe-brand" href="#home" aria-label="Mass Diamond home">
          <span className="md-luxe-brand-stone" aria-hidden="true" />
          <span> MASS <b>DIAMOND</b></span>
        </a>
        <nav className="md-luxe-nav" aria-label="Main navigation">
          {t.nav.map((item, index) => (
            <button key={item} type="button" onClick={() => onLaunch(launches[[0, 1, 4, 8][index]] ?? {})}>{item}</button>
          ))}
        </nav>
        <div className="md-luxe-actions">
          <button className="md-luxe-language" type="button" onClick={switchLanguage}>{isFa ? "EN" : "FA"}</button>
          <button className="md-luxe-signin" type="button" onClick={() => onLaunch({})}>{t.enter}</button>
        </div>
      </header>

      <section id="home" className="md-luxe-hero">
        <div className="md-luxe-orbit md-luxe-orbit-one" aria-hidden="true" />
        <div className="md-luxe-orbit md-luxe-orbit-two" aria-hidden="true" />
        <div className="md-luxe-crystal" aria-hidden="true">
          <div className="md-luxe-crystal-core" />
          <div className="md-luxe-crystal-face md-luxe-face-a" />
          <div className="md-luxe-crystal-face md-luxe-face-b" />
          <div className="md-luxe-crystal-face md-luxe-face-c" />
        </div>
        <div className="md-luxe-world" aria-hidden="true"><div className="md-luxe-world-map" /></div>

        <div className="md-luxe-copy">
          <p className="md-luxe-eyebrow"><span />{t.eyebrow}</p>
          <h1>Mass <em>Diamond</em></h1>
          <p className="md-luxe-tagline">{t.tagline}</p>
          <p className="md-luxe-description">{t.description}</p>
          <form className="md-luxe-prompt" onSubmit={(event) => { event.preventDefault(); if (prompt.trim()) onLaunch({ prompt: prompt.trim() }); }}>
            <input value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder={t.prompt} aria-label={t.prompt} />
            <button type="submit" disabled={!prompt.trim()}>{t.promptAction}</button>
          </form>
          <button className="md-luxe-explore" type="button" onClick={() => setMenuOpen(open => !open)}>
            {menuOpen ? t.close : t.explore}<span aria-hidden="true">↗</span>
          </button>
          {menuOpen && <div className="md-luxe-service-menu">
            {t.items.map((item, index) => <button key={item} type="button" onClick={() => { setMenuOpen(false); onLaunch(launches[index] ?? {}); }}>{item}</button>)}
          </div>}
        </div>

        <div className="md-luxe-bottomline" aria-hidden="true">
          <span>ONE APP. EVERY NEED.</span><span>BUILT FOR A WORLD WITHOUT LIMITS.</span><span>2026 — MASS DIAMOND</span>
        </div>
      </section>

      <section className="md-luxe-features" aria-label={isFa ? "بخش‌های اصلی" : "Featured experiences"}>
        {t.cards.map(([title, description, label], index) => (
          <button className="md-luxe-card" key={label} type="button" onClick={() => onLaunch(launches[[2, 5, 7, 0][index]] ?? {})}>
            <span className="md-luxe-card-index">0{index + 1} <i>{label}</i></span>
            <strong>{title}</strong>
            <span className="md-luxe-card-description">{description}</span>
            <span className="md-luxe-card-link">{t.start}<b aria-hidden="true">↗</b></span>
          </button>
        ))}
      </section>
      <footer className="md-luxe-footer"><span>MASS DIAMOND</span><span>{t.tagline}</span><span>ONE APP. EVERY NEED. ANYWHERE IN THE WORLD.</span></footer>
    </main>
  );
}
