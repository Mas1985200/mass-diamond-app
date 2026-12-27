import { useState } from "react";
import DiamondMark from "./DiamondMark";
import { useI18n } from "../i18n/I18nProvider";

type HomeLandingProps = { onEnter: () => void };

const copy = {
  fa: {
    eyebrow: "یک جهان هوشمند، بی‌مرز و یکپارچه",
    headline: "MASS DIAMOND",
    subtitle: "یک اپلیکیشن. تمام نیازها. در هر جای جهان.",
    prompt: "هر چیزی که نیاز داری، از اینجا شروع کن...",
    enter: "ورود به دنیای Mass Diamond",
    menu: "منوی اصلی",
    close: "بستن منو",
    items: ["خانه", "گفتگو و حافظه", "جست‌وجوی جهانی", "صدا و مکالمه زنده", "بینایی و تصویر", "ساخت تصویر", "استودیوی ویدئو", "آموزش", "تجارت و بازار", "کسب‌وکار", "املاک", "تبلیغات"],
    cards: [
      ["استودیوی صدا", "ساخت، شنیدن و گفتگوی صوتی", "♫"],
      ["استودیوی ویدئو", "خلق ویدئو و روایت تصویری", "▶"],
      ["تجارت جهانی", "بازار و فرصت‌های فرامرزی", "⇄"],
      ["دستیار هوشمند", "مرکز گفتگو، جست‌وجو و حافظه", "✧"],
    ],
    language: "EN",
  },
  en: {
    eyebrow: "One intelligent universe, without boundaries",
    headline: "MASS DIAMOND",
    subtitle: "One app. Every need. Anywhere in the world.",
    prompt: "Whatever you need, start here...",
    enter: "Enter Mass Diamond",
    menu: "Main menu",
    close: "Close menu",
    items: ["Home", "Chat & Memory", "Global Search", "Voice & Live Talk", "Vision & Images", "Image Creation", "Video Studio", "Education", "Trade & Marketplace", "Business", "Real Estate", "Advertising"],
    cards: [
      ["Audio Studio", "Create, listen and talk", "♫"],
      ["Video Studio", "Create video and visual stories", "▶"],
      ["Global Trade", "Markets and opportunities worldwide", "⇄"],
      ["AI Assistant", "The center for chat, search and memory", "✧"],
    ],
    language: "فا",
  },
} as const;

function EmeraldDiamond() {
  return (
    <div className="md-reference-diamond" aria-hidden="true">
      <div className="md-reference-diamond-halo" />
      <div className="md-reference-orbit md-reference-orbit-a" />
      <div className="md-reference-orbit md-reference-orbit-b" />
      <div className="md-reference-orbit md-reference-orbit-c" />
      <svg viewBox="0 0 300 340" role="presentation">
        <defs>
          <linearGradient id="md-diamond-front" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#e4fff0" />
            <stop offset=".22" stopColor="#8bffc0" />
            <stop offset=".58" stopColor="#20c978" />
            <stop offset="1" stopColor="#06452d" />
          </linearGradient>
          <linearGradient id="md-diamond-side" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#aaffce" />
            <stop offset="1" stopColor="#075b38" />
          </linearGradient>
          <filter id="md-diamond-light">
            <feGaussianBlur stdDeviation="13" result="blur" />
            <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
        </defs>
        <path d="M150 12 278 108 229 277 150 328 71 277 22 108Z" fill="#39ff88" opacity=".16" filter="url(#md-diamond-light)" />
        <g filter="url(#md-diamond-light)">
          <path d="M150 12 278 108 229 277 150 328 71 277 22 108Z" fill="url(#md-diamond-front)" stroke="#d4ffe5" strokeOpacity=".82" strokeWidth="2" />
          <path d="M150 12 150 328 71 277 22 108Z" fill="#087747" opacity=".72" />
          <path d="M150 12 229 277 278 108Z" fill="#d5ffe6" opacity=".28" />
          <path d="M22 108 278 108 150 12Z" fill="#f0fff6" opacity=".42" />
          <path d="M22 108 150 173 71 277Z" fill="#063e29" opacity=".34" />
          <path d="M278 108 150 173 229 277Z" fill="#eafff2" opacity=".2" />
          <path d="M71 277 150 173 229 277 150 328Z" fill="#032e1e" opacity=".38" />
          <path d="M150 12 150 173 22 108M150 173 278 108M150 173 150 328" fill="none" stroke="#edfff4" strokeOpacity=".66" strokeWidth="1.5" />
        </g>
      </svg>
      <i className="md-reference-spark md-reference-spark-one" />
      <i className="md-reference-spark md-reference-spark-two" />
      <i className="md-reference-spark md-reference-spark-three" />
    </div>
  );
}

function EarthPlanet() {
  return (
    <div className="md-reference-earth" aria-hidden="true">
      <div className="md-reference-earth-atmosphere" />
      <div className="md-reference-earth-surface" />
      <div className="md-reference-earth-shine" />
    </div>
  );
}

export default function HomeLanding({ onEnter }: HomeLandingProps) {
  const { language, direction, setLanguage } = useI18n();
  const [menuOpen, setMenuOpen] = useState(false);
  const isPersian = language === "fa";
  const text = isPersian ? copy.fa : copy.en;

  const switchLanguage = () => setLanguage(isPersian ? "en" : "fa");

  return (
    <main className="md-home md-reference-home" dir={direction}>
      <div className="md-home-stars" aria-hidden="true" />
      <div className="md-reference-nebula md-reference-nebula-left" aria-hidden="true" />
      <div className="md-reference-nebula md-reference-nebula-right" aria-hidden="true" />

      <header className="md-reference-header">
        <a className="md-brand" href="#top" aria-label="Mass Diamond home">
          <DiamondMark size={30} title="Mass Diamond" />
          <span className="md-brand-name">MASS <b>DIAMOND</b></span>
        </a>
        <div className="md-reference-header-actions">
          <button className="md-language" type="button" onClick={switchLanguage} aria-label="Switch language">{text.language}</button>
          <button className="md-reference-menu-trigger" type="button" onClick={() => setMenuOpen((open) => !open)} aria-label={menuOpen ? text.close : text.menu} aria-expanded={menuOpen}>
            <span /><span /><span />
          </button>
        </div>
      </header>

      {menuOpen && (
        <>
          <button className="md-reference-menu-backdrop" type="button" aria-label={text.close} onClick={() => setMenuOpen(false)} />
          <aside className="md-reference-drawer" aria-label={text.menu}>
            <div className="md-reference-drawer-heading">
              <span>{text.menu}</span>
              <button type="button" onClick={() => setMenuOpen(false)} aria-label={text.close}>×</button>
            </div>
            <nav>
              {text.items.map((item, index) => (
                <button key={item} type="button" className={index === 0 ? "active" : ""} onClick={() => { setMenuOpen(false); if (index !== 0) onEnter(); }}>
                  <span className="md-reference-nav-icon">{["⌂", "✧", "⌕", "♫", "◈", "✦", "▷", "⌘", "⇄", "▦", "⌖", "◎"][index]}</span>
                  <span>{item}</span>
                  <span className="md-reference-nav-arrow">‹</span>
                </button>
              ))}
            </nav>
            <button className="md-reference-drawer-enter" type="button" onClick={onEnter}>{text.enter}<span>↗</span></button>
          </aside>
        </>
      )}

      <section id="top" className="md-reference-stage">
        <div className="md-reference-visual-left"><EmeraldDiamond /></div>
        <div className="md-reference-center" dir={direction}>
          <div className="md-reference-eyebrow"><span />{text.eyebrow}<span /></div>
          <div className="md-reference-title-mark"><DiamondMark size={43} title="Mass Diamond" /></div>
          <h1>{text.headline}</h1>
          <p className="md-reference-subtitle">{text.subtitle}</p>
          <button className="md-reference-prompt" type="button" onClick={onEnter}>
            <span className="md-reference-prompt-symbol">✧</span>
            <span>{text.prompt}</span>
            <span className="md-reference-prompt-submit">↗</span>
          </button>
          <button className="md-reference-enter" type="button" onClick={onEnter}>{text.enter}<span>↗</span></button>
        </div>
        <div className="md-reference-visual-right"><EarthPlanet /></div>

        <div className="md-reference-feature-row">
          {text.cards.map(([title, description, symbol], index) => (
            <button className="md-reference-feature-card" key={title} type="button" onClick={onEnter}>
              <span className="md-reference-feature-icon">{symbol}</span>
              <span className="md-reference-feature-copy"><strong>{title}</strong><small>{description}</small></span>
              <span className="md-reference-feature-number">0{index + 1}</span>
            </button>
          ))}
        </div>
      </section>

      <footer className="md-reference-footer">
        <span>© MASS DIAMOND</span>
        <span>{text.subtitle}</span>
        <span>INTELLIGENCE · CONNECTED</span>
      </footer>
    </main>
  );
}
