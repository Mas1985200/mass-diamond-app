import { useEffect, useState } from "react";
import { useI18n } from "../i18n/I18nProvider";
import { homePromptLaunch, type HomeLaunch } from "./homeLaunch";
import "../home-v2.css";

export type { HomeLaunch } from "./homeLaunch";
type HomeLandingProps = { onLaunch: (launch: HomeLaunch) => void };

const copy = {
  fa: {
    heroLine1: "Hello, I’m",
    heroLine2: "Mass Diamond",
    taglineEn: "One app. Every need. Anywhere in the world.",
    subtitle: "یک پلتفرم هوشمند، برای زندگی و کسب‌وکار شما در سراسر جهان",
    prompt: "چه کاری می‌خواهید انجام دهید؟...",
    enter: "ورود / ثبت‌نام",
    slogan1: "آینده را هوشمندانه",
    slogan2: "بسازید...",
    status: "آنلاین و آماده خدمت‌رسانی",
    start: "شروع کنید",
    close: "بستن",
    menu: [
      ["خانه", "home"],
      ["تجارت جهانی", "cart"],
      ["استودیوی ویدیو", "video"],
      ["استودیوی صدا", "audio"],
      ["دستیار هوشمند", "robot"],
      ["پروژه‌های من", "folder"],
      ["تنظیمات", "settings"],
      ["پشتیبانی", "support"],
    ],
    cards: [
      ["استودیوی صدا", "تبدیل صدا به آهنگ\nو ساخت موسیقی حرفه‌ای", "audio"],
      ["استودیوی ویدیو", "ساخت و ویرایش ویدیو\nبا هوش مصنوعی", "video"],
      ["تجارت جهانی", "یافتن بهترین تأمین‌کننده\nدر بازارهای جهان", "trade"],
      ["دستیار هوشمند", "همراه هوشمند شما\nدر همه کارها", "diamond"],
    ],
    settingsTitle: "تنظیمات زبان",
    settingsSub: "زبان رابط کاربری را انتخاب کنید",
    supportText: "برای راهنمایی، مستقیم از دستیار هوشمند Mass Diamond بپرسید.",
    supportCta: "پرسش از دستیار",
    notifText: "سامانه آنلاین و آماده پاسخ‌گویی است.",
  },
  en: {
    heroLine1: "Hello, I’m",
    heroLine2: "Mass Diamond",
    taglineEn: "One app. Every need. Anywhere in the world.",
    subtitle: "An intelligent platform for your life and business around the world",
    prompt: "What would you like to do?...",
    enter: "Sign in / Sign up",
    slogan1: "Build the future",
    slogan2: "intelligently...",
    status: "Online and ready to help",
    start: "Get started",
    close: "Close",
    menu: [
      ["Home", "home"],
      ["Global Trade", "cart"],
      ["Video Studio", "video"],
      ["Audio Studio", "audio"],
      ["AI Assistant", "robot"],
      ["My Projects", "folder"],
      ["Settings", "settings"],
      ["Support", "support"],
    ],
    cards: [
      ["Audio Studio", "Turn voice into music\nand pro audio tracks", "audio"],
      ["Video Studio", "Create and edit video\nwith AI", "video"],
      ["Global Trade", "Find the best suppliers\nin global markets", "trade"],
      ["AI Assistant", "Your smart companion\nfor everything", "diamond"],
    ],
    settingsTitle: "Language settings",
    settingsSub: "Choose your interface language",
    supportText: "Ask the Mass Diamond AI assistant for direct help.",
    supportCta: "Ask assistant",
    notifText: "All systems are online and ready.",
  },
} as const;

function NavIcon({ kind }: { kind: string }) {
  const common = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" } as const;
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...common}>
      {kind === "home" && <><path d="M3.5 10.5 12 3.5l8.5 7" /><path d="M5.5 9.5V20h13V9.5" /><path d="M10 20v-6h4v6" /></>}
      {kind === "cart" && <><path d="M2.5 4h2.4l2.3 11.2a1.5 1.5 0 0 0 1.5 1.3h9.7a1.5 1.5 0 0 0 1.5-1.2L21.5 7H6" /><circle cx="9" cy="20" r="1.2" fill="currentColor" /><circle cx="18" cy="20" r="1.2" fill="currentColor" /></>}
      {kind === "video" && <><rect x="2.5" y="5" width="13" height="14" rx="2.5" /><path d="m15.5 10 6-3v10l-6-3" /><path d="m8 9.5 3.5 2.5L8 14.5z" /></>}
      {kind === "audio" && <><path d="M4 10v4M8 6v12M12 3v18M16 7v10M20 10v4" /></>}
      {kind === "robot" && <><rect x="4" y="7" width="16" height="11" rx="3" /><path d="M12 7V3.5M9 3.5h6" /><circle cx="9" cy="12" r="1" fill="currentColor" /><circle cx="15" cy="12" r="1" fill="currentColor" /><path d="M9.5 15.5h5M2 11v3M22 11v3" /></>}
      {kind === "folder" && <path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h5l2 2.2h8A1.5 1.5 0 0 1 21 8.7V18a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18z" />}
      {kind === "settings" && <><circle cx="12" cy="12" r="3.2" /><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1" /></>}
      {kind === "support" && <><path d="M4 14v-2a8 8 0 0 1 16 0v2" /><rect x="3" y="13" width="4" height="6" rx="1.5" /><rect x="17" y="13" width="4" height="6" rx="1.5" /><path d="M18 19v1a1.5 1.5 0 0 1-1.5 1.5H13" /></>}
      {kind === "user" && <><circle cx="12" cy="8" r="4" /><path d="M4.5 21a7.5 7.5 0 0 1 15 0" /></>}
      {kind === "userPlus" && <><circle cx="10" cy="8" r="3.8" /><path d="M3 20.5a7 7 0 0 1 14 0" /><path d="M19 8v6M16 11h6" /></>}
      {kind === "bell" && <><path d="M18 9a6 6 0 0 0-12 0c0 6.5-3 7.5-3 9h18c0-1.5-3-2.5-3-9" /><path d="M10 21h4" /></>}
      {kind === "globe" && <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.8 3 3.8 6 3.8 9s-1 6-3.8 9c-2.8-3-3.8-6-3.8-9s1-6 3.8-9Z" /></>}
    </svg>
  );
}

function DiamondArt({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 220 175" aria-hidden="true">
      <defs>
        <linearGradient id="dv2-g1" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f2fff8" />
          <stop offset=".45" stopColor="#54ffc0" />
          <stop offset="1" stopColor="#00b97a" />
        </linearGradient>
        <linearGradient id="dv2-g2" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#b8ffe4" />
          <stop offset="1" stopColor="#008f68" />
        </linearGradient>
      </defs>
      <g stroke="#e8fff4" strokeOpacity=".85" strokeWidth="1.5" strokeLinejoin="round">
        <polygon points="110,16 180,30 212,68 8,68 40,30" fill="url(#dv2-g1)" />
        <polygon points="8,68 212,68 110,162" fill="url(#dv2-g2)" />
        <polygon points="40,30 74,68 110,16" fill="#dcfff2" opacity=".85" />
        <polygon points="110,16 146,68 74,68" fill="#ffffff" opacity=".9" />
        <polygon points="110,16 180,30 146,68" fill="#19e2a4" opacity=".85" />
        <polygon points="8,68 74,68 110,162" fill="#00d899" opacity=".7" />
        <polygon points="74,68 110,68 110,162" fill="#eafff5" opacity=".55" />
        <polygon points="110,68 146,68 110,162" fill="#004f3c" opacity=".7" />
        <polygon points="146,68 212,68 110,162" fill="#52ffc4" opacity=".75" />
        <path d="M8 68h204M40 30l34 38M180 30l-34 38M110 16v52M110 68v94" fill="none" />
      </g>
    </svg>
  );
}

function FeatureArt({ kind }: { kind: string }) {
  if (kind === "audio") {
    return (
      <svg viewBox="0 0 180 96" className="md-v2-art-svg" aria-hidden="true">
        <g fill="none" stroke="#39ff88" strokeLinecap="round">
          <path strokeWidth="3" d="M22 48v0M31 40v16M40 32v32M49 22v52M58 30v36M67 14v68M76 28v40M85 38v20M94 26v44M103 36v24M112 30v36" />
          <path strokeWidth="2.5" strokeLinejoin="round" d="M146 20v50a9 9 0 1 1-6-8V30l24-6v42a9 9 0 1 1-6-8V14z" />
        </g>
      </svg>
    );
  }
  if (kind === "video") {
    return (
      <svg viewBox="0 0 180 96" className="md-v2-art-svg" aria-hidden="true">
        <g fill="none" stroke="#39ff88" strokeWidth="2.8" strokeLinejoin="round" strokeLinecap="round">
          <rect x="46" y="30" width="88" height="52" rx="5" />
          <path d="M46 30 54 14h88l-8 16z" />
          <path d="m70 14-8 16M94 14l-8 16M118 14l-8 16" />
          <polygon points="80,44 108,56 80,68" fill="rgba(57,255,136,.28)" />
        </g>
      </svg>
    );
  }
  if (kind === "trade") {
    return (
      <svg viewBox="0 0 180 96" className="md-v2-art-svg" aria-hidden="true">
        <g fill="none" stroke="#39ff88" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="88" cy="48" r="34" />
          <ellipse cx="88" cy="48" rx="15" ry="34" />
          <path d="M54 48h68M60 32h56M60 64h56" />
          <path fill="#062e1c" d="M126 26c0-9 7-15 16-15s16 6 16 15c0 12-16 27-16 27s-16-15-16-27Z" />
          <circle cx="142" cy="26" r="4.5" />
        </g>
      </svg>
    );
  }
  return <DiamondArt className="md-v2-art-diamond" />;
}

export default function HomeLanding({ onLaunch }: HomeLandingProps) {
  const { setLanguage } = useI18n();
  const [homeLanguage, setHomeLanguage] = useState<"fa" | "en">("fa");
  const [menuOpen, setMenuOpen] = useState<boolean>(() =>
    typeof window === "undefined" ? true : window.innerWidth >= 1100,
  );
  const [prompt, setPrompt] = useState("");
  const [panel, setPanel] = useState<"settings" | "notifications" | null>(null);

  const isFa = homeLanguage === "fa";
  const t = isFa ? copy.fa : copy.en;
  const direction = isFa ? "rtl" : "ltr";

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setPanel(null);
        if (window.innerWidth < 1100) setMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const switchLanguage = (next?: "fa" | "en") => {
    const target = next ?? (isFa ? "en" : "fa");
    setHomeLanguage(target);
    setLanguage(target);
  };

  const runMenuItem = (index: number) => {
    setMenuOpen(window.innerWidth >= 1100);
    if (index === 0) return;
    if (index === 1) onLaunch({ mode: "workspace", domain: "trade" });
    else if (index === 2) onLaunch({ mode: "video" });
    else if (index === 3) onLaunch({ mode: "voice" });
    else if (index === 4) onLaunch({});
    else if (index === 5) onLaunch({ mode: "workspace", domain: "business" });
    else if (index === 6) setPanel("settings");
    else if (index === 7) onLaunch(homePromptLaunch(isFa ? "سلام، نیاز به راهنمایی برای استفاده از Mass Diamond دارم." : "Hi, I need help using Mass Diamond."));
  };

  const cardLaunches: HomeLaunch[] = [
    { mode: "voice" },
    { mode: "video" },
    { mode: "workspace", domain: "trade" },
    {},
  ];

  return (
    <main className="md-v2-home" dir={direction}>
      <div className="md-v2-backdrop" aria-hidden="true" />
      <div className="md-v2-shade" aria-hidden="true" />

      <header className="md-v2-header">
        <div className="md-v2-tools">
          <div className="md-v2-bell-wrap">
            <button type="button" className="md-v2-icon-btn" aria-label={isFa ? "اعلان‌ها" : "Notifications"} onClick={() => setPanel(panel === "notifications" ? null : "notifications")}>
              <NavIcon kind="bell" />
              <i className="md-v2-badge" />
            </button>
            {panel === "notifications" && <div className="md-v2-popover" role="status">{t.notifText}</div>}
          </div>
          <button type="button" className="md-v2-lang-btn" onClick={() => switchLanguage()} aria-label={isFa ? "تغییر زبان به انگلیسی" : "Switch language to Persian"}>
            <NavIcon kind="globe" />
            <span dir="ltr">{isFa ? "FA" : "EN"}</span>
            <b aria-hidden="true">⌄</b>
          </button>
          <button type="button" className="md-v2-icon-btn md-v2-account-btn" aria-label={isFa ? "حساب کاربری" : "Account"} onClick={() => onLaunch({})}>
            <NavIcon kind="user" />
          </button>
        </div>

        <a className="md-v2-brand" href="#md-home" aria-label="Mass Diamond home">
          <DiamondArt className="md-v2-brand-gem" />
          <span className="md-v2-brand-text">Mass <b>Diamond</b></span>
        </a>

        <button type="button" className="md-v2-burger" aria-label={menuOpen ? "Close menu" : "Open menu"} aria-expanded={menuOpen} onClick={() => setMenuOpen(open => !open)}>
          <span /><span /><span />
        </button>
      </header>

      {menuOpen && (
        <>
          <div className="md-v2-drawer-backdrop" aria-hidden="true" onClick={() => setMenuOpen(false)} />
          <aside className="md-v2-drawer" aria-label={isFa ? "منوی اصلی" : "Main menu"} dir="rtl">
            <button type="button" className="md-v2-drawer-close" onClick={() => setMenuOpen(false)} aria-label={t.close}>×</button>
            <nav className="md-v2-drawer-nav">
              {t.menu.map(([label, icon], index) => (
                <button key={label} type="button" className={index === 0 ? "is-active" : ""} onClick={() => runMenuItem(index)}>
                  <span className="md-v2-drawer-label">{label}</span>
                  <span className="md-v2-drawer-icon"><NavIcon kind={icon} /></span>
                </button>
              ))}
            </nav>
            <button type="button" className="md-v2-drawer-enter" onClick={() => onLaunch({})}>
              <NavIcon kind="userPlus" />
              <span>{t.enter}</span>
            </button>
          </aside>
        </>
      )}

      <section id="md-home" className="md-v2-hero" aria-label="Mass Diamond">
        <div className="md-v2-center">
          <p className="md-v2-tagline-pill"><i />{t.taglineEn}</p>
          <h1 className="md-v2-title" dir="ltr">
            <span className="md-v2-title-white">{t.heroLine1}</span>
            <span className="md-v2-title-green">{t.heroLine2}</span>
          </h1>
          <p className="md-v2-subtitle">{t.subtitle}</p>
          <form className="md-v2-prompt" dir="ltr" onSubmit={(event) => { event.preventDefault(); onLaunch(homePromptLaunch(prompt)); }}>
            <span className="md-v2-sparkle" aria-hidden="true">
              <svg viewBox="0 0 24 24"><path d="M12 2c.6 5.5 4.5 9.4 10 10-5.5.6-9.4 4.5-10 10-.6-5.5-4.5-9.4-10-10 5.5-.6 9.4-4.5 10-10Z" fill="currentColor" /><circle cx="19" cy="4" r="1.6" fill="currentColor" /></svg>
            </span>
            <input
              type="text"
              dir="auto"
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              placeholder={t.prompt}
              aria-label={t.prompt}
            />
            <button type="submit" className="md-v2-prompt-go" aria-label={isFa ? "ارسال" : "Send"}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
          </form>
        </div>

        <div className="md-v2-slogan" aria-hidden="true">
          <span>{t.slogan1}</span>
          <span>{t.slogan2}</span>
        </div>

        <div className="md-v2-cards" dir="ltr" role="list" aria-label={isFa ? "بخش‌های اصلی" : "Main features"}>
          {t.cards.map(([title, description, icon], index) => (
            <button key={title} type="button" role="listitem" className="md-v2-card" dir={direction} onClick={() => onLaunch(cardLaunches[index] ?? {})}>
              <span className="md-v2-card-art"><FeatureArt kind={icon} /></span>
              <strong className="md-v2-card-title">{title}</strong>
              <span className="md-v2-card-desc">{description}</span>
              <span className="md-v2-card-btn"><span>{t.start}</span><b aria-hidden="true">›</b></span>
            </button>
          ))}
        </div>

        <div className="md-v2-status">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 14v5M9 10v9M14 6v13M19 3v16" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" /></svg>
          <span>{t.status}</span>
        </div>
      </section>

      {panel === "settings" && (
        <div className="md-v2-modal-layer" role="dialog" aria-modal="true" aria-label={t.settingsTitle} onClick={() => setPanel(null)}>
          <div className="md-v2-modal" onClick={(event) => event.stopPropagation()}>
            <h2>{t.settingsTitle}</h2>
            <p>{t.settingsSub}</p>
            <div className="md-v2-modal-actions">
              <button type="button" className={isFa ? "active" : ""} onClick={() => { switchLanguage("fa"); setPanel(null); }}>فارسی</button>
              <button type="button" className={!isFa ? "active" : ""} onClick={() => { switchLanguage("en"); setPanel(null); }}>English</button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
