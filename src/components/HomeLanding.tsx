import { useState } from "react";
import DiamondMark from "./DiamondMark";
import { useI18n } from "../i18n/I18nProvider";

type HomeLandingProps = {
  onEnter: () => void;
};

const copy = {
  fa: {
    nav: ["قابلیت‌ها", "چشم‌انداز", "ورود"],
    eyebrow: "جهانی از امکانات، در یک تجربه",
    headline: "یک همراه هوشمند،",
    headlineAccent: "برای تمام جهان.",
    description: "از گفتگو و جست‌وجو تا صدا، تصویر، ویدئو، آموزش و تجارت؛ همه‌چیز از یک نقطه شروع می‌شود.",
    prompt: "هر چیزی که در ذهن داری، از همین‌جا شروع کن...",
    cta: "ورود به دنیای Mass Diamond",
    secondary: "آشنایی با قابلیت‌ها",
    trust: ["یک تجربه یکپارچه", "طراحی‌شده برای همه‌جا", "همراه با زبان تو"],
    sectionEyebrow: "یک هسته، مسیرهای بی‌نهایت",
    sectionTitle: "همه نیازها، در یک جهان",
    sectionText: "Mass Diamond به‌تدریج ابزارهای هوشمند را در یک تجربه منسجم کنار هم قرار می‌دهد.",
    footer: "یک اپلیکیشن. تمام نیازها. در هر جای جهان.",
    menu: "باز کردن منو",
    close: "بستن منو",
    signIn: "ورود / ثبت‌نام",
    features: [
      ["گفتگو و حافظه", "یک فضای هوشمند برای فکر کردن، ساختن و ادامه دادن."],
      ["جست‌وجوی جهانی", "پیدا کردن پاسخ‌ها و اطلاعات از سراسر وب."],
      ["صدا و مکالمه زنده", "تعامل طبیعی با گفتار و شنیدن."],
      ["بینایی و تصویر", "درک، بررسی و کار با محتوای تصویری."],
      ["ساخت تصویر", "تبدیل ایده‌ها به محتوای بصری."],
      ["استودیوی ویدئو", "مسیر ساخت و ویرایش ویدئو در یک تجربه واحد."],
      ["آموزش هوشمند", "یادگیری و توضیح متناسب با نیاز تو."],
      ["تجارت و بازار", "ابزارهای تجارت، بازار و فرصت‌های جهانی."],
      ["کسب‌وکار", "فضای هوشمند برای کارها و فرایندهای کسب‌وکار."],
      ["املاک", "دسترسی یکپارچه به اطلاعات و ابزارهای حوزه املاک."],
      ["تبلیغات", "ابزارهای ساخت و مدیریت تجربه‌های تبلیغاتی."]
    ],
  },
  en: {
    nav: ["Capabilities", "Vision", "Sign in"],
    eyebrow: "A universe of possibilities, one experience",
    headline: "One intelligent companion,",
    headlineAccent: "for the whole world.",
    description: "From chat and search to voice, vision, video, learning and trade — everything begins in one place.",
    prompt: "Whatever is on your mind, start here...",
    cta: "Enter Mass Diamond",
    secondary: "Explore capabilities",
    trust: ["One connected experience", "Designed to go anywhere", "Speaks your language"],
    sectionEyebrow: "One core, limitless paths",
    sectionTitle: "Every need, in one universe",
    sectionText: "Mass Diamond brings intelligent tools together in one coherent experience, step by step.",
    footer: "One app. Every need. Anywhere in the world.",
    menu: "Open menu",
    close: "Close menu",
    signIn: "Sign in / Create account",
    features: [
      ["Chat & Memory", "One intelligent space to think, create and continue."],
      ["Global Search", "Find answers and information across the web."],
      ["Voice & Live Talk", "Natural interaction through speaking and listening."],
      ["Vision & Images", "Understand, inspect and work with visual content."],
      ["Image Creation", "Turn ideas into original visual content."],
      ["Video Studio", "A unified path to creating and editing video."],
      ["Education", "Learn and explore with guidance that adapts to you."],
      ["Trade & Marketplace", "Tools for commerce, markets and global opportunity."],
      ["Business", "An intelligent workspace for business workflows."],
      ["Real Estate", "Connected information and tools for property."],
      ["Advertising", "Tools for creating and managing ad experiences."]
    ],
  },
} as const;

const symbols = ["✦", "⌕", "◖", "◈", "✧", "▷", "⌘", "⇄", "▦", "⌂", "◎"];

function DiamondOrbit() {
  return (
    <div className="md-orbit-scene" aria-hidden="true">
      <div className="md-orbit md-orbit-one" />
      <div className="md-orbit md-orbit-two" />
      <div className="md-orbit md-orbit-three" />
      <div className="md-planet">
        <span className="md-planet-glow" />
        <span className="md-planet-land" />
      </div>
      <div className="md-hero-crystal">
        <svg viewBox="0 0 220 260" role="presentation">
          <defs>
            <linearGradient id="md-crystal-main" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#e2fff0" />
              <stop offset=".28" stopColor="#78ffb1" />
              <stop offset=".62" stopColor="#12a85d" />
              <stop offset="1" stopColor="#063c27" />
            </linearGradient>
            <linearGradient id="md-crystal-side" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#c5ffe0" />
              <stop offset="1" stopColor="#087345" />
            </linearGradient>
            <filter id="md-crystal-glow">
              <feGaussianBlur stdDeviation="9" result="blur" />
              <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
            </filter>
          </defs>
          <path d="M110 10 199 83 165 211 110 250 55 211 21 83Z" fill="#39ff88" opacity=".14" filter="url(#md-crystal-glow)" />
          <g filter="url(#md-crystal-glow)">
            <path d="M110 10 199 83 165 211 110 250 55 211 21 83Z" fill="url(#md-crystal-main)" stroke="#baffd4" strokeOpacity=".8" strokeWidth="1.5" />
            <path d="M110 10 110 250 55 211 21 83Z" fill="#0c8b52" opacity=".55" />
            <path d="M110 10 165 211 199 83Z" fill="#c6ffe0" opacity=".24" />
            <path d="M21 83 199 83 110 10Z" fill="#eafff3" opacity=".34" />
            <path d="M21 83 110 145 55 211Z" fill="#063d29" opacity=".28" />
            <path d="M199 83 110 145 165 211Z" fill="#eafff3" opacity=".18" />
            <path d="M55 211 110 145 165 211 110 250Z" fill="#052f20" opacity=".3" />
            <path d="M110 10 110 145 21 83M110 145 199 83M110 145 110 250" fill="none" stroke="#e0ffed" strokeOpacity=".55" strokeWidth="1.2" />
          </g>
        </svg>
      </div>
      <span className="md-orbit-spark md-spark-a" />
      <span className="md-orbit-spark md-spark-b" />
      <span className="md-orbit-spark md-spark-c" />
    </div>
  );
}

export default function HomeLanding({ onEnter }: HomeLandingProps) {
  const { language, setLanguage } = useI18n();
  const [menuOpen, setMenuOpen] = useState(false);
  const isPersian = language === "fa";
  const text = isPersian ? copy.fa : copy.en;

  const switchLanguage = () => setLanguage(isPersian ? "en" : "fa");

  return (
    <main className="md-home" dir={isPersian ? "rtl" : "ltr"}>
      <div className="md-home-stars" aria-hidden="true" />
      <div className="md-home-glow md-home-glow-top" aria-hidden="true" />
      <div className="md-home-glow md-home-glow-bottom" aria-hidden="true" />

      <header className="md-header">
        <a className="md-brand" href="#top" aria-label="Mass Diamond home">
          <DiamondMark size={34} title="Mass Diamond" />
          <span className="md-brand-name">MASS <b>DIAMOND</b></span>
        </a>

        <nav className="md-desktop-nav" aria-label="Main navigation">
          <a href="#capabilities">{text.nav[0]}</a>
          <a href="#vision">{text.nav[1]}</a>
          <button type="button" onClick={onEnter}>{text.nav[2]}</button>
        </nav>

        <div className="md-header-actions">
          <button className="md-language" type="button" onClick={switchLanguage} aria-label="Switch language">
            {isPersian ? "EN" : "فا"}
          </button>
          <button
            className="md-menu-button"
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-label={menuOpen ? text.close : text.menu}
            aria-expanded={menuOpen}
          >
            <span /><span /><span />
          </button>
        </div>
      </header>

      {menuOpen && (
        <div className="md-mobile-menu">
          <a href="#capabilities" onClick={() => setMenuOpen(false)}>{text.nav[0]}</a>
          <a href="#vision" onClick={() => setMenuOpen(false)}>{text.nav[1]}</a>
          <button type="button" onClick={onEnter}>{text.signIn}</button>
        </div>
      )}

      <section id="top" className="md-hero">
        <div className="md-hero-copy">
          <div className="md-eyebrow"><span />{text.eyebrow}</div>
          <h1>{text.headline}<br /><span>{text.headlineAccent}</span></h1>
          <p className="md-hero-description">{text.description}</p>

          <button className="md-prompt" type="button" onClick={onEnter}>
            <span className="md-prompt-icon">✦</span>
            <span className="md-prompt-text">{text.prompt}</span>
            <span className="md-prompt-arrow">↗</span>
          </button>

          <div className="md-hero-actions">
            <button className="md-primary-button" type="button" onClick={onEnter}>
              {text.cta}<span aria-hidden="true">↗</span>
            </button>
            <a className="md-secondary-link" href="#capabilities">{text.secondary}<span aria-hidden="true">⌄</span></a>
          </div>

          <div className="md-trust-row">
            {text.trust.map((item, index) => (
              <span key={item}><i>{index === 0 ? "✧" : index === 1 ? "◎" : "◈"}</i>{item}</span>
            ))}
          </div>
        </div>

        <div className="md-hero-art">
          <DiamondOrbit />
          <div className="md-art-caption"><span /> MASS DIAMOND · INTELLIGENCE, CONNECTED</div>
        </div>
      </section>

      <section id="vision" className="md-vision-strip">
        <div className="md-vision-line" />
        <p>{text.footer}</p>
        <div className="md-vision-line" />
      </section>

      <section id="capabilities" className="md-capabilities">
        <div className="md-section-heading">
          <span className="md-section-eyebrow">{text.sectionEyebrow}</span>
          <h2>{text.sectionTitle}</h2>
          <p>{text.sectionText}</p>
        </div>
        <div className="md-feature-grid">
          {text.features.map(([title, description], index) => (
            <article className="md-feature-card" key={title}>
              <span className="md-feature-symbol">{symbols[index]}</span>
              <div>
                <h3>{title}</h3>
                <p>{description}</p>
              </div>
              <span className="md-feature-index">{String(index + 1).padStart(2, "0")}</span>
            </article>
          ))}
        </div>
      </section>

      <footer className="md-footer">
        <div className="md-footer-brand"><DiamondMark size={25} /> MASS DIAMOND</div>
        <span>{text.footer}</span>
        <button type="button" onClick={onEnter}>{text.signIn} ↗</button>
      </footer>
    </main>
  );
}
