// src/components/chat/ChatScreen.tsx
import {
  useCallback, useEffect, useRef, useState,
  type ChangeEvent, type CSSProperties, type KeyboardEvent, type ReactNode, type WheelEvent,
} from "react";
import { createPortal } from "react-dom";

import { supabase } from "../../lib/supabase";
import { useChat } from "../../hooks/useChat";
import { useVoiceInput } from "../../hooks/useVoiceInput";
import { useDeepgramVoiceInput } from "../../hooks/useDeepgramVoiceInput";
import { cleanTextForSpeech, useSpeechSynthesis } from "../../hooks/useSpeechSynthesis";
import { takeReadySpeechChunks } from "../../features/voice/speechText";
import { useI18n } from "../../i18n/I18nProvider";
import { VOICE_LABELS } from "../../features/voice/voiceMessages";
import { CHAT_ERROR_MESSAGES } from "../../features/chat/errorMessages";
import { joinAnswers, splitChoices } from "../../features/chat/choices";
import EntryIntro from "./EntryIntro";
import MarkdownText from "./MarkdownText";
import DirectionsButton from "./DirectionsButton";
import ChoiceRow from "./ChoiceRow";
import VoiceStatusBar from "./VoiceStatusBar";
import PhotosCard, { parsePhotosCard, type PhotosCardData } from "./PhotosCard";
import SourcesCard from "./SourcesCard";
import { parseSourcesCard, type SourcesCardData } from "./sourcesCard";
import PhotoStrip, { MessageThumbs } from "./PhotoStrip";
import AttachSheet from "./AttachSheet";
import { MAX_PHOTOS, addImages, type AttachErrorCode, type AttachedPhoto } from "../../lib/imageAttach";
import VideoIcon from "../../features/video/VideoIcon";
import FilmCard from "../../features/video/FilmCard";
import VideoCard from "../../features/video/VideoCard";
import { parseFilmCard, type FilmCardData } from "../../features/video/filmCard";
import { parseVideoCard, type VideoCardData } from "../../features/video/videoCard";
import {
  VIDEO_MODE_ID, VIDEO_TEXT, initialModeId, isVideoBlocked,
  modeAfterLeavingChat, modeAfterSending, pathForMode,
} from "../../features/video/videoMode";
import type { LanguageCode } from "../../i18n/types";

const ROUND_BUTTON_CLASS = "flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 transition-colors disabled:cursor-not-allowed disabled:opacity-40";
const STICK_THRESHOLD_PX = 80;
const RESIZE_GRACE_MS = 400;
const LOCATION_REFRESH_MS = 120_000;
const SEND_IMAGE_SRC = "/send-diamond-full.png";
const NO_PAGE_ZOOM = "pan-x pan-y";
const TILE_SIZE = 256;
const PREVIEW_ZOOM = 16;
const PREVIEW_HEIGHT = 168;
const VOICE_ERROR_VISIBLE_MS = 6_000;
const VOICE_CONTEXT_MESSAGES = 3;
const VOICE_CONTEXT_MESSAGE_CHARS = 200;

const CHAT_UI_TEXT = {
  fa: {
    placeholder: "چطور می‌تونم کمکت کنم؟", back: "بازگشت", signOut: "خروج", retry: "تلاش دوباره", preparingPhoto: "در حال آماده‌سازی عکس…",
    photoError: { unsupported: "فقط فایل عکس قابل پیوست است.", unreadable: "این عکس خوانده نشد.", limit: `حداکثر ${MAX_PHOTOS.toLocaleString("fa-IR")} عکس.` },
    cancelMode: "لغو", goToLast: "آخرین پیام", attachPhoto: "پیوست", send: "ارسال", voiceChat: "صوتی", listen: "شنیدن", pauseListen: "مکث", resumeListen: "ادامه", stopListen: "توقف", like: "مفید بود", dislike: "مفید نبود",
    voiceNotInstalled: "صدای این زبان روی دستگاه شما نصب نیست.", livePreviewUnavailable: "پیش‌نمایش زنده در این مرورگر در دسترس نیست؛ متن نهایی بعد از توقف ضبط نمایش داده می‌شود.", voiceLoading: "بار اول موتور صدای فارسی حدود ۴۶ مگابایت دانلود و روی گوشی ذخیره می‌شود؛ بعداً آفلاین کار می‌کند.", voicePlaybackError: "پخش صدا در این دستگاه انجام نشد.", voiceChatNoPersianVoice: "بارگذاری موتور صدای فارسی ناموفق بود. اتصال اینترنت را بررسی کن و دوباره تلاش کن.",
  },
  en: {
    placeholder: "How can I help you?", back: "Back", signOut: "Sign out", retry: "Retry", preparingPhoto: "Preparing photo...",
    photoError: { unsupported: "Only images are supported.", unreadable: "Photo could not be read.", limit: `Max ${MAX_PHOTOS} photos.` },
    cancelMode: "Cancel", goToLast: "Last message", attachPhoto: "Attach", send: "Send", voiceChat: "Voice", listen: "Listen", pauseListen: "Pause", resumeListen: "Resume", stopListen: "Stop", like: "Helpful", dislike: "Not helpful",
    voiceNotInstalled: "A voice for this language is not installed on this device.", livePreviewUnavailable: "Live preview is unavailable in this browser; the final transcript appears after recording stops.", voiceLoading: "First use downloads the Persian voice model (~46 MB) to this device; it is cached for offline use.", voicePlaybackError: "Audio playback failed on this device.", voiceChatNoPersianVoice: "The Persian voice model could not load. Check your connection and try again.",
  },
  zh: {
    placeholder: "我能帮你什么忙？", back: "返回", signOut: "退出", retry: "重试", preparingPhoto: "准备中...",
    photoError: { unsupported: "仅支持图片。", unreadable: "无法读取。", limit: `最多 ${MAX_PHOTOS} 张。` },
    cancelMode: "取消", goToLast: "最后", attachPhoto: "附加", send: "发送", voiceChat: "语音", listen: "收听", pauseListen: "暂停", resumeListen: "继续", stopListen: "停止", like: "有帮助", dislike: "没有帮助",
    voiceNotInstalled: "此设备未安装此语言的语音。", livePreviewUnavailable: "此浏览器不支持实时预览；停止录音后会显示最终文本。", voiceLoading: "首次使用会下载约 46 MB 的波斯语语音模型，并缓存以供离线使用。", voicePlaybackError: "此设备无法播放语音。", voiceChatNoPersianVoice: "波斯语语音模型加载失败，请检查网络后重试。",
  },
  hi: {
    placeholder: "मैं आपकी क्या मदद कर सकता हूँ?", back: "वापस", signOut: "साइन आउट", retry: "पुनः प्रयास", preparingPhoto: "तैयार हो रहा है...",
    photoError: { unsupported: "केवल चित्र।", unreadable: "पढ़ा नहीं जा सका।", limit: `अधिकतम ${MAX_PHOTOS}।` },
    cancelMode: "रद्द", goToLast: "अंतिम", attachPhoto: "संलग्न", send: "भेजें", voiceChat: "आवाज़", listen: "सुनें", pauseListen: "रोकें", resumeListen: "जारी रखें", stopListen: "बंद करें", like: "उपयोगी", dislike: "उपयोगी नहीं",
    voiceNotInstalled: "इस डिवाइस पर इस भाषा की आवाज़ इंस्टॉल नहीं है।", livePreviewUnavailable: "इस ब्राउज़र में लाइव पूर्वावलोकन उपलब्ध नहीं है; रिकॉर्डिंग रुकने के बाद अंतिम पाठ दिखेगा।", voiceLoading: "पहली बार लगभग 46 MB का फ़ारसी वॉइस मॉडल डाउनलोड होगा और ऑफ़लाइन उपयोग के लिए कैश होगा।", voicePlaybackError: "इस डिवाइस पर ऑडियो नहीं चल सका।", voiceChatNoPersianVoice: "फ़ारसी वॉइस मॉडल लोड नहीं हो सका। नेटवर्क जाँचकर फिर प्रयास करें।",
  }
};

function detectLanguageFromText(text: string): LanguageCode | null {
  if (/[\u0600-\u06FF]/.test(text)) return "fa";
  if (/[\u4E00-\u9FFF]/.test(text)) return "zh";
  if (/[\u0900-\u097F]/.test(text)) return "hi";
  if (/[a-zA-Z]/.test(text)) return "en";
  return null;
}

function getSpeechLang(text: string, fallbackLanguage: LanguageCode): string {
  const persianScript = /[\u067E\u0686\u0698\u06AF\u06A9\u06CC]/.test(text);
  const arabicScript = /[\u0600-\u06FF]/.test(text);
  if (/[\u4E00-\u9FFF]/.test(text)) return "zh-CN";
  if (/[\u0900-\u097F]/.test(text)) return "hi-IN";
  if (/[\u0400-\u04FF]/.test(text)) return "ru-RU";
  if (persianScript || (arabicScript && fallbackLanguage !== "ar")) return "fa-IR";
  if (arabicScript) return "ar-SA";

  const languageMap: Record<LanguageCode, string> = {
    fa: "fa-IR", en: "en-US", zh: "zh-CN", hi: "hi-IN",
    ar: "ar-SA", tr: "tr-TR", fr: "fr-FR", de: "de-DE",
    es: "es-ES", ru: "ru-RU", nl: "nl-NL", ja: "ja-JP",
    ko: "ko-KR",
  };
  return languageMap[fallbackLanguage] ?? "en-US";
}

interface PickedAnswers { readonly messageId: string; readonly answers: readonly (string | null)[]; }
interface ModeAction { readonly id: string; readonly label: string; readonly hint: string; readonly icon: ReactNode; }

const VIDEO_ACTION: ModeAction = { id: VIDEO_MODE_ID, label: VIDEO_TEXT.label, hint: VIDEO_TEXT.hint, icon: <VideoIcon /> };

const SEARCH_GLOW_CSS = `
@keyframes md-search-glow { 0%, 100% { box-shadow: 0 0 10px rgba(57,255,136,0.18); } 50% { box-shadow: 0 0 22px rgba(57,255,136,0.42); } }
.md-search-highlight { background: linear-gradient(135deg, rgba(57,255,136,0.20), rgba(57,255,136,0.04)); border-color: rgba(57,255,136,0.55); animation: md-search-glow 2.6s ease-in-out infinite; }
@keyframes md-thinking { 0%, 80%, 100% { opacity: 0.25; transform: scale(0.85); } 40% { opacity: 1; transform: scale(1); } }
.md-thinking-dot { animation: md-thinking 1.2s ease-in-out infinite; }
@keyframes md-rec { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: 0.35; transform: scale(0.8); } }
.md-rec-dot { animation: md-rec 1.1s ease-in-out infinite; }
.md-second-hand { transition: transform 0.3s cubic-bezier(0.4, 2.2, 0.55, 1); }
.md-gallery { scrollbar-width: none; }
.md-gallery::-webkit-scrollbar { display: none; }
.md-prose { width: 100%; }
.md-prose ol, .md-prose ul { padding-inline-start: 1.5rem !important; margin-inline-start: 0 !important; margin-block: 0.4rem !important; }
.md-prose li { padding-inline-start: 0.1rem !important; margin-block: 0.2rem !important; }
.md-prose p, .md-prose li { line-height: 1.75 !important; }
.md-prose p { margin-block: 0.4rem !important; }
@media (prefers-reduced-motion: reduce) { .md-search-highlight { animation: none; } .md-thinking-dot { animation: none; opacity: 0.7; } .md-rec-dot { animation: none; } .md-second-hand { transition: none; } }
`;

type Lang = "fa" | "en";
interface ClockCardData { readonly t: "clock"; readonly iso: string; readonly zone: string; readonly ref?: string; readonly label?: string; readonly lang: Lang; }
interface PlaceItem { readonly name: string; readonly address: string; readonly lat: number; readonly lon: number; readonly km?: number; }
interface PlacesCardData { readonly t: "places"; readonly lang: Lang; readonly items: readonly PlaceItem[]; }
type CardData = ClockCardData | PlacesCardData | PhotosCardData | SourcesCardData | VideoCardData | FilmCardData;

const MARKER_RE = /:::md-(?:clock~([^~\s]+)~([A-Za-z0-9_\/+-]+)~(fa|en)|card~([A-Za-z0-9_-]+)):::/g;
const PENDING_MARKER_RE = /:{2,3}(?:m[^\n]*)?$/;
type ContentPart = { readonly kind: "text"; readonly text: string } | { readonly kind: "card"; readonly card: CardData };

function isRecord(value: unknown): value is Record<string, unknown> { return typeof value === "object" && value !== null; }
function asText(value: unknown, max: number): string | null { return typeof value === "string" && value ? value.slice(0, max) : null; }
function asLang(value: unknown): Lang { return value === "en" ? "en" : "fa"; }

function parseCard(value: unknown): CardData | null {
  if (!isRecord(value)) return null;
  if (value.t === "clock") {
    const iso = asText(value.iso, 40); const zone = asText(value.zone, 64); if (!iso || !zone) return null;
    return { t: "clock", iso, zone, ref: asText(value.ref, 64) ?? undefined, label: asText(value.label, 80) ?? undefined, lang: asLang(value.lang) };
  }
  if (value.t === "places" && Array.isArray(value.items)) {
    const items: PlaceItem[] = [];
    for (const raw of value.items.slice(0, 3)) {
      if (!isRecord(raw)) continue;
      const name = asText(raw.name, 80); const address = asText(raw.address, 160) ?? ""; const lat = typeof raw.lat === "number" ? raw.lat : Number.NaN; const lon = typeof raw.lon === "number" ? raw.lon : Number.NaN;
      if (!name || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
      items.push({ name, address, lat, lon, km: typeof raw.km === "number" && Number.isFinite(raw.km) ? raw.km : undefined });
    }
    return items.length > 0 ? { t: "places", lang: asLang(value.lang), items } : null;
  }
  if (value.t === "photos") return parsePhotosCard(value);
  if (value.t === "sources") return parseSourcesCard(value);
  if (value.t === "video") return parseVideoCard(value);
  if (value.t === "film") return parseFilmCard(value);
  return null;
}

function decodeCard(body: string): CardData | null {
  try {
    const base64 = body.replace(/-/g, "+").replace(/_/g, "/"); const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4); const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0)); const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return parseCard(parsed);
  } catch { return null; }
}

function splitAssistantContent(raw: string): ContentPart[] {
  const parts: ContentPart[] = []; let cursor = 0;
  for (const match of raw.matchAll(MARKER_RE)) {
    const index = match.index ?? 0; const before = raw.slice(cursor, index).trim(); if (before) parts.push({ kind: "text", text: before });
    const iso = match[1]; const zone = match[2]; const lang = match[3]; const cardBody = match[4];
    let card: CardData | null = null;
    if (cardBody !== undefined) card = decodeCard(cardBody); else if (iso !== undefined && zone !== undefined) card = { t: "clock", iso, zone, lang: lang === "en" ? "en" : "fa" };
    if (card) parts.push({ kind: "card", card }); cursor = index + match[0].length;
  }
  const rest = raw.slice(cursor).replace(PENDING_MARKER_RE, "").trim(); if (rest) parts.push({ kind: "text", text: rest }); return parts;
}

function safeZone(zone: string): string { try { new Intl.DateTimeFormat("en-US", { timeZone: zone }); return zone; } catch { return "UTC"; } }
function browserZone(): string { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; } catch { return "UTC"; } }

function zoneOffsetMinutes(zone: string, date: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(date);
  const read = (type: string): number => Number(parts.find((part) => part.type === type)?.value ?? "0");
  const asUtc = Date.UTC(read("year"), read("month") - 1, read("day"), read("hour"), read("minute"), read("second")); const truncated = Math.floor(date.getTime() / 1000) * 1000;
  return Math.round((asUtc - truncated) / 60000);
}

function dateKey(zone: string, date: Date): string { return new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date); }

interface ClockParts { readonly hours: number; readonly minutes: number; readonly seconds: number; }
function clockParts(date: Date, zone: string): ClockParts {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(date);
  const read = (type: string): number => Number(parts.find((part) => part.type === type)?.value ?? "0");
  return { hours: read("hour"), minutes: read("minute"), seconds: read("second") };
}

function shortDateText(date: Date, zone: string, lang: Lang): string {
  try {
    if (lang === "fa") {
      const parts = new Intl.DateTimeFormat("fa-IR-u-ca-persian", { timeZone: zone, weekday: "long", day: "numeric", month: "long" }).formatToParts(date);
      const pick = (type: string): string => parts.find((part) => part.type === type)?.value ?? "";
      return [pick("weekday"), pick("day"), pick("month")].filter(Boolean).join(" ");
    }
    return new Intl.DateTimeFormat("en-US", { timeZone: zone, weekday: "short", month: "short", day: "numeric" }).format(date);
  } catch { return ""; }
}

type DayRelation = "same" | "tomorrow" | "yesterday";
function buildRelation(diff: number, day: DayRelation, lang: Lang): string {
  const abs = Math.abs(diff); const hours = Math.floor(abs / 60); const minutes = abs % 60; const number = (value: number): string => value.toLocaleString(lang === "fa" ? "fa-IR" : "en-US");
  const dayPrefix = day === "same" ? "" : day === "tomorrow" ? (lang === "fa" ? "فردا، " : "Tomorrow, ") : (lang === "fa" ? "دیروز، " : "Yesterday, ");
  if (diff === 0) return `${dayPrefix}${lang === "fa" ? "هم‌ساعت با شما" : "Same time as you"}`;
  if (lang === "fa") { const pieces: string[] = []; if (hours > 0) pieces.push(`${number(hours)} ساعت`); if (minutes > 0) pieces.push(`${number(minutes)} دقیقه`); return `${dayPrefix}${pieces.join(" و ")} ${diff > 0 ? "جلوتر از شما" : "عقب‌تر از شما"}`; }
  const pieces: string[] = []; if (hours > 0) pieces.push(`${hours}h`); if (minutes > 0) pieces.push(`${minutes}m`); return `${dayPrefix}${pieces.join(" ")} ${diff > 0 ? "ahead of you" : "behind you"}`;
}

interface ClockInfo { readonly hourAngle: number; readonly minuteAngle: number; readonly secondAngle: number; readonly digital: string; readonly dateLine: string; readonly title: string; readonly relation: string | null; }
function describeClock(card: ClockCardData, elapsedSeconds: number): ClockInfo | null {
  try {
    const base = new Date(card.iso); if (Number.isNaN(base.getTime())) return null;
    const zone = safeZone(card.zone); const refZone = safeZone(card.ref ?? browserZone()); const current = new Date(base.getTime() + elapsedSeconds * 1000);
    const start = clockParts(base, zone); const now = clockParts(current, zone);
    const secondsTotal = start.seconds + elapsedSeconds; const minuteFraction = start.minutes + secondsTotal / 60; const pad = (value: number): string => String(value).padStart(2, "0");
    const diff = zoneOffsetMinutes(zone, current) - zoneOffsetMinutes(refZone, current); const zoneKey = dateKey(zone, current); const refKey = dateKey(refZone, current);
    const day: DayRelation = zoneKey === refKey ? "same" : zoneKey > refKey ? "tomorrow" : "yesterday"; const showRelation = diff !== 0 || Boolean(card.label);
    return { hourAngle: ((start.hours % 12) + minuteFraction / 60) * 30, minuteAngle: minuteFraction * 6, secondAngle: secondsTotal * 6, digital: `${pad(now.hours)}:${pad(now.minutes)}`, dateLine: shortDateText(current, zone, card.lang), title: card.label ?? "", relation: showRelation ? buildRelation(diff, day, card.lang) : null };
  } catch { return null; }
}

function useElapsedSeconds(): number {
  const startRef = useRef<number>(Date.now()); const [elapsed, setElapsed] = useState(0);
  useEffect(() => { const timer = window.setInterval(() => { setElapsed(Math.round((Date.now() - startRef.current) / 1000)); }, 1000); return () => { window.clearInterval(timer); }; }, []);
  return elapsed;
}

function handStyle(angle: number): CSSProperties { return { transform: `rotate(${angle}deg)`, transformOrigin: "50px 50px" }; }

function ClockFace({ hourAngle, minuteAngle, secondAngle }: { readonly hourAngle: number; readonly minuteAngle: number; readonly secondAngle: number; }) {
  const ticks = Array.from({ length: 12 }, (_, index) => index); const numbers = Array.from({ length: 12 }, (_, index) => index + 1);
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" className="h-20 w-20 shrink-0 text-primary" style={{ filter: "drop-shadow(0 0 5px rgba(57,255,136,0.35))" }}>
      <circle cx="50" cy="50" r="46" fill="rgba(57,255,136,0.05)" stroke="currentColor" strokeOpacity="0.6" strokeWidth="1.5" />
      {ticks.map((index) => (<line key={index} x1="50" y1="6" x2="50" y2={index % 3 === 0 ? 11 : 9} stroke="currentColor" strokeOpacity="0.85" strokeWidth={index % 3 === 0 ? 1.8 : 1} strokeLinecap="round" transform={`rotate(${index * 30} 50 50)`} />))}
      {numbers.map((value) => { const angle = (value * 30 * Math.PI) / 180; const x = 50 + 33 * Math.sin(angle); const y = 50 - 33 * Math.cos(angle); return (<text key={value} x={x} y={y} fontSize="10" textAnchor="middle" dominantBaseline="central" fill="currentColor" fillOpacity="0.9">{value}</text>); })}
      <line x1="50" y1="50" x2="50" y2="34" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" style={handStyle(hourAngle)} />
      <line x1="50" y1="50" x2="50" y2="22" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" style={handStyle(minuteAngle)} />
      <line className="md-second-hand" x1="50" y1="58" x2="50" y2="16" stroke="currentColor" strokeOpacity="0.8" strokeWidth="1" strokeLinecap="round" style={handStyle(secondAngle)} />
      <circle cx="50" cy="50" r="2.6" fill="currentColor" />
    </svg>
  );
}

function ClockCard({ card }: { readonly card: ClockCardData }) {
  const elapsed = useElapsedSeconds(); const info = describeClock(card, elapsed); if (!info) return null; const rtl = card.lang === "fa";
  return (
    <div dir={rtl ? "rtl" : "ltr"} className="md-glass my-2 flex w-full max-w-[17rem] items-center gap-3 rounded-2xl px-3 py-2.5">
      <div className="min-w-0 flex-1">{info.title && <div className="truncate text-xs font-semibold text-text">{info.title}</div>}<div dir="ltr" className="text-3xl font-bold leading-none tabular-nums text-primary" style={{ textAlign: rtl ? "right" : "left" }}>{info.digital}</div><div className="mt-1 truncate text-xs text-text">{info.dateLine}</div>{info.relation && <div className="truncate text-[11px] leading-5 text-text-subtle">{info.relation}</div>}</div>
      <ClockFace hourAngle={info.hourAngle} minuteAngle={info.minuteAngle} secondAngle={info.secondAngle} />
    </div>
  );
}

function coord(value: number): string { return value.toFixed(6); }
function osmHref(item: PlaceItem): string { return `https://www.openstreetmap.org/?mlat=${coord(item.lat)}&mlon=${coord(item.lon)}#map=17/${coord(item.lat)}/${coord(item.lon)}`; }
function geoHref(item: PlaceItem): string { return `geo:${coord(item.lat)},${coord(item.lon)}?q=${coord(item.lat)},${coord(item.lon)}(${encodeURIComponent(item.name)})`; }
function embedSrc(item: PlaceItem, lonSpan: number): string { const latSpan = lonSpan / 2; const bbox = [item.lon - lonSpan, item.lat - latSpan, item.lon + lonSpan, item.lat + latSpan].map(coord).join(","); return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${coord(item.lat)},${coord(item.lon)}`; }
function distanceLabel(km: number, lang: Lang): string { if (km < 1) { const meters = Math.max(10, Math.round((km * 1000) / 10) * 10); return lang === "fa" ? `${meters.toLocaleString("fa-IR")} متر` : `${meters} m`; } return lang === "fa" ? `${km.toLocaleString("fa-IR", { maximumFractionDigits: 1 })} کیلومتر` : `${km.toLocaleString("en-US", { maximumFractionDigits: 1 })} km`; }

const PILL_CLASS = "rounded-full border border-[rgba(57,255,136,0.35)] px-3 py-1 text-xs text-primary transition-colors hover:bg-[rgba(57,255,136,0.08)]";

function tileFraction(lat: number, lon: number, zoom: number): { readonly x: number; readonly y: number } { const n = 2 ** zoom; const latRad = (lat * Math.PI) / 180; return { x: ((lon + 180) / 360) * n, y: ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n }; }

function MapPreview({ item, label }: { readonly item: PlaceItem; readonly label: string; }) {
  const n = 2 ** PREVIEW_ZOOM; const { x, y } = tileFraction(item.lat, item.lon, PREVIEW_ZOOM); const tiles: Array<{ readonly key: string; readonly src: string; readonly left: string; readonly top: string; }> = [];
  for (let tx = Math.floor(x - 0.9); tx <= Math.floor(x + 0.9); tx += 1) { for (let ty = Math.floor(y - 0.4); ty <= Math.floor(y + 0.4); ty += 1) { if (ty < 0 || ty >= n) continue; const wrapped = ((tx % n) + n) % n; tiles.push({ key: `${tx}/${ty}`, src: `https://tile.openstreetmap.org/${PREVIEW_ZOOM}/${wrapped}/${ty}.png`, left: `calc(50% + ${Math.round((tx - x) * TILE_SIZE)}px)`, top: `calc(50% + ${Math.round((ty - y) * TILE_SIZE)}px)` }); } }
  return (
    <div dir="ltr" className="relative w-full overflow-hidden bg-[#0b120d]" style={{ height: PREVIEW_HEIGHT }}>
      {tiles.map((tile) => (<img key={tile.key} src={tile.src} alt="" width={TILE_SIZE} height={TILE_SIZE} loading="lazy" draggable={false} referrerPolicy="origin" className="absolute max-w-none select-none" style={{ left: tile.left, top: tile.top, width: TILE_SIZE, height: TILE_SIZE }} />))}
      <svg width="30" height="38" viewBox="0 0 30 38" aria-hidden="true" style={{ position: "absolute", left: "50%", top: "50%", transform: "translate(-50%, -100%)", filter: "drop-shadow(0 2px 3px rgba(0,0,0,0.45))" }}><path d="M15 37C15 37 2 23.5 2 14.5a13 13 0 0 1 26 0C28 23.5 15 37 15 37Z" fill="#39ff88" stroke="#0b2415" strokeWidth="2" /><circle cx="15" cy="14.5" r="5" fill="#0b2415" /></svg>
      <span className="absolute left-2 top-2 rounded-full bg-black/70 px-3 py-1 text-[11px] text-primary">{label}</span>
      <span className="absolute bottom-1 right-1 rounded bg-white/80 px-1 text-[9px] text-black/70">© OpenStreetMap</span>
    </div>
  );
}

function MapViewer({ item, lang, onClose }: { readonly item: PlaceItem; readonly lang: Lang; readonly onClose: () => void; }) {
  const rtl = lang === "fa";
  useEffect(() => { const onKey = (event: { readonly key: string }): void => { if (event.key === "Escape") onClose(); }; window.addEventListener("keydown", onKey); return () => { window.removeEventListener("keydown", onKey); }; }, [onClose]);
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={item.name} dir={rtl ? "rtl" : "ltr"} className="fixed inset-0 z-[100] flex flex-col bg-[#060907]">
      <div className="flex items-center justify-between gap-3 px-4 py-3" style={{ touchAction: "none" }}><div className="min-w-0"><div dir="auto" className="truncate text-sm font-semibold text-text">{item.name}</div>{item.address && <div dir="auto" className="truncate text-xs text-text-subtle">{item.address}</div>}</div><button type="button" onClick={onClose} aria-label={rtl ? "بستن نقشه" : "Close map"} className="md-glass flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xl leading-none text-primary">×</button></div>
      <iframe src={embedSrc(item, 0.012)} title={item.name} referrerPolicy="no-referrer" className="min-h-0 w-full flex-1 border-0" />
      <div className="flex flex-wrap gap-2 px-4 py-3"><a href={geoHref(item)} className={PILL_CLASS}>{rtl ? "باز کردن در برنامه‌ی نقشه" : "Open in Maps app"}</a><DirectionsButton target={{ lat: item.lat, lon: item.lon, name: item.name }} rtl={rtl} className={PILL_CLASS} /><a href={osmHref(item)} target="_blank" rel="noopener noreferrer" className={PILL_CLASS}>OpenStreetMap</a></div>
    </div>, document.body
  );
}

function PlacesCard({ card }: { readonly card: PlacesCardData }) {
  const [viewer, setViewer] = useState<PlaceItem | null>(null); const closeViewer = useCallback((): void => setViewer(null), []); const first = card.items[0]; if (!first) return null; const rtl = card.lang === "fa";
  const handlePreviewKey = (event: KeyboardEvent<HTMLDivElement>) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setViewer(first); } };
  return (
    <div dir={rtl ? "rtl" : "ltr"} className="md-glass my-3 w-full max-w-sm overflow-hidden rounded-2xl">
      <div role="button" tabIndex={0} aria-label={rtl ? `نمایش نقشه‌ی ${first.name}` : `Show map of ${first.name}`} onClick={() => setViewer(first)} onKeyDown={handlePreviewKey} className="block cursor-pointer"><MapPreview item={first} label={rtl ? "بزرگ‌نمایی" : "Enlarge"} /></div>
      <ul className="divide-y divide-white/10">{card.items.map((item, index) => (<li key={`${item.lat}-${item.lon}-${index}`} className="px-4 py-3"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><div dir="auto" className="text-sm font-semibold text-text">{item.name}</div>{item.address && <div dir="auto" className="mt-0.5 text-xs leading-5 text-text-subtle">{item.address}</div>}</div>{item.km !== undefined && <span className="shrink-0 text-xs text-primary">{distanceLabel(item.km, card.lang)}</span>}</div><div className="mt-2 flex flex-wrap gap-2"><button type="button" onClick={() => setViewer(item)} className={PILL_CLASS}>{rtl ? "بزرگ‌نمایی" : "Enlarge"}</button><a href={geoHref(item)} className={PILL_CLASS}>{rtl ? "باز کردن در نقشه" : "Open in Maps"}</a><DirectionsButton target={{ lat: item.lat, lon: item.lon, name: item.name }} rtl={rtl} className={PILL_CLASS} /></div></li>))}</ul>
      {viewer && <MapViewer item={viewer} lang={card.lang} onClose={closeViewer} />}
    </div>
  );
}

function CardView({ card, initialImages }: { readonly card: CardData; readonly initialImages?: readonly string[] }) {
  switch (card.t) { case "clock": return <ClockCard card={card} />; case "places": return <PlacesCard card={card} />; case "photos": return <PhotosCard card={card} />; case "sources": return <SourcesCard card={card} />; case "video": return <VideoCard card={card} />; case "film": return <FilmCard card={card} initialImages={initialImages} />; }
}

interface LocationFix { readonly lat: number; readonly lon: number; readonly at: number; }
function round4(value: number): number { return Math.round(value * 10_000) / 10_000; }
function readPosition(timeoutMs: number, maximumAgeMs: number): Promise<LocationFix> { return new Promise((resolve, reject) => { if (typeof navigator === "undefined" || !navigator.geolocation) { reject(new Error("unsupported")); return; } navigator.geolocation.getCurrentPosition((position) => resolve({ lat: round4(position.coords.latitude), lon: round4(position.coords.longitude), at: Date.now() }), (failure) => reject(failure), { enableHighAccuracy: false, timeout: timeoutMs, maximumAge: maximumAgeMs }); }); }
function buildVoiceContext(messages: readonly { readonly role: string; readonly content: string }[], draft: string): string { const recent: string[] = []; for (let index = messages.length - 1; index >= 0; index -= 1) { const message = messages[index]; if (!message || message.role !== "user") continue; const text = message.content.replace(/\s+/g, " ").trim(); if (text) recent.unshift(text.slice(-VOICE_CONTEXT_MESSAGE_CHARS)); if (recent.length >= VOICE_CONTEXT_MESSAGES) break; } const current = draft.replace(/\s+/g, " ").trim(); return [...recent, ...(current ? [current] : [])].join(" "); }

export default function ChatScreen() {
  const { language, direction, setLanguage } = useI18n();
  const lang = language === "fa" ? "fa" : language === "zh" ? "zh" : language === "hi" ? "hi" : "en";
  const voiceLanguage = language;
  const uiText = CHAT_UI_TEXT[lang];

  const { messages, isSending, isStreaming, error, canRetry, sendMessage, retry, cancelCurrentResponse, reset, setMessageFeedback } = useChat();
  const [draft, setDraft] = useState("");
  const [voicePreview, setVoicePreview] = useState("");
  const [activeId, setActiveId] = useState<string | null>(() => initialModeId(window.location.pathname));
  const [viewportHeight, setViewportHeight] = useState<number | null>(null);
  const [showJump, setShowJump] = useState(false);
  const [photos, setPhotos] = useState<readonly AttachedPhoto[]>([]);
  const [photoError, setPhotoError] = useState<AttachErrorCode | null>(null);
  const [isPreparing, setIsPreparing] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [picked, setPicked] = useState<PickedAnswers | null>(null);
  const [voiceChatEnabled, setVoiceChatEnabled] = useState(false);
  const [voiceChatError, setVoiceChatError] = useState("");
  const [showVoiceConsent, setShowVoiceConsent] = useState(false);
  const [deepgramConsentAccepted, setDeepgramConsentAccepted] = useState(() => {
    try { return window.localStorage.getItem("md.deepgram-voice-consent") === "accepted"; } catch { return false; }
  });
  const [pendingVoiceText, setPendingVoiceText] = useState("");
  const voiceChatEnabledRef = useRef(false);
  const voiceChatAwaitingReplyRef = useRef(false);
  const voiceChatFallbackRef = useRef(false);
  const voiceSpeechQueueRef = useRef<string[]>([]);
  const voiceSpeechBufferRef = useRef("");
  const voiceSpeechCursorRef = useRef(0);
  const voiceSpeechMessageIdRef = useRef<string | null>(null);
  const voiceSpeechPreviousAssistantIdRef = useRef<string | null>(null);
  const voiceSpeechLanguageRef = useRef<string>(language);
  const voiceSpeechActiveRef = useRef(false);
  const voiceSpeechFinalRef = useRef(false);
  const voiceSpeechPumpRef = useRef<() => void>(() => undefined);

  const draftRef = useRef(draft); const messagesRef = useRef(messages);
  useEffect(() => { draftRef.current = draft; messagesRef.current = messages; });

  const baseDraftRef = useRef("");

  const voice = useVoiceInput({
    language: voiceLanguage,
    onText: (text: string): void => {
      setVoicePreview("");
      if (voiceChatEnabledRef.current) {
        voiceChatAwaitingReplyRef.current = true;
        setPendingVoiceText(text);
        return;
      }
      const base = baseDraftRef.current;
      setDraft(base.trim() ? base.trimEnd() + " " + text : text);
    },
    onInterimText: (text: string): void => {
      setVoicePreview(text);
    },
    getContext: (): string => buildVoiceContext(messagesRef.current, draftRef.current),
  });

  const interruptVoiceRef = useRef<() => void>(() => undefined);
  const liveVoice = useDeepgramVoiceInput({
    language: voiceLanguage,
    onText: (text: string): void => {
      setVoicePreview("");
      if (!voiceChatEnabledRef.current) return;
      voiceChatAwaitingReplyRef.current = true;
      setPendingVoiceText(text);
    },
    onInterimText: (text: string): void => setVoicePreview(text),
    onSpeechStarted: (): void => interruptVoiceRef.current(),
  });

  const speech = useSpeechSynthesis({
    onFinished: () => {
      voiceSpeechActiveRef.current = false;
      voiceSpeechPumpRef.current();
    },
  });

  const resetVoiceSpeechQueue = (): void => {
    voiceSpeechQueueRef.current = [];
    voiceSpeechBufferRef.current = "";
    voiceSpeechCursorRef.current = 0;
    voiceSpeechMessageIdRef.current = null;
    voiceSpeechPreviousAssistantIdRef.current = null;
    voiceSpeechActiveRef.current = false;
    voiceSpeechFinalRef.current = false;
  };

  voiceSpeechPumpRef.current = (): void => {
    if (voiceSpeechActiveRef.current) return;

    const next = voiceSpeechQueueRef.current.shift();
    if (!next) {
      if (voiceSpeechFinalRef.current) {
        voiceSpeechFinalRef.current = false;
        voiceSpeechMessageIdRef.current = null;
        voiceSpeechCursorRef.current = 0;
        voiceChatAwaitingReplyRef.current = false;
        if (voiceChatEnabledRef.current && voiceChatFallbackRef.current) {
          window.setTimeout(() => {
            if (voiceChatEnabledRef.current && voiceChatFallbackRef.current) {
              void voice.start({ autoStopOnSilence: true });
            }
          }, 350);
        }
      }
      return;
    }

    const messageId = voiceSpeechMessageIdRef.current;
    if (!messageId) return;

    voiceSpeechActiveRef.current = true;
    const spoken = speech.speak(next, voiceSpeechLanguageRef.current, messageId);
    if (!spoken.ok) {
      voiceSpeechActiveRef.current = false;
      voiceSpeechQueueRef.current = [];
      voiceSpeechBufferRef.current = "";
      voiceSpeechFinalRef.current = false;
      voiceSpeechMessageIdRef.current = null;
      voiceChatAwaitingReplyRef.current = false;
      voiceChatEnabledRef.current = false;
      setVoiceChatEnabled(false);
      liveVoice.cancel();
      setVoiceChatError(
        voiceSpeechLanguageRef.current.toLowerCase().startsWith("fa")
          ? uiText.voiceChatNoPersianVoice
          : uiText.voicePlaybackError,
      );
    }
  };

  interruptVoiceRef.current = (): void => {
    setPendingVoiceText("");
    voiceChatAwaitingReplyRef.current = false;
    resetVoiceSpeechQueue();
    speech.stop();
    cancelCurrentResponse();
  };
  
  const cancelVoice = voice.cancel; 
  const clearVoiceError = voice.clearError; 
  const voiceBusy = voiceChatEnabled
    ? voiceChatFallbackRef.current
      ? voice.state !== "idle"
      : liveVoice.state === "connecting"
    : voice.state !== "idle";
  const liveVoicePreview = Boolean(voicePreview && (voice.state === "recording" || voice.state === "transcribing"));
  const displayedDraft = liveVoicePreview ? `${draft}${draft.trim() ? " " : ""}${voicePreview}` : draft;

  const inputRef = useRef<HTMLTextAreaElement | null>(null); const fileInputRef = useRef<HTMLInputElement | null>(null); const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const sheetEntryRef = useRef(false); const skipPopRef = useRef(false); const mainRef = useRef<HTMLElement | null>(null); const listRef = useRef<HTMLUListElement | null>(null);
  const chatHistoryPushedRef = useRef(false); const stickToBottomRef = useRef(true); const touchingRef = useRef(false); const lastScrollTopRef = useRef(0); const lastResizeAtRef = useRef(0); const shiftHeldRef = useRef(false); const locationRef = useRef<LocationFix | null>(null);

  const hasMessages = messages.length > 0;
  const canSend = (draft.trim().length > 0 || photos.length > 0) && !isSending && !isPreparing && !voiceBusy && !isVideoBlocked(activeId);
  const showThinking = isSending && !isStreaming;
  const lastAssistant = [...messages].reverse().find((message) => message.role === "assistant");
  const choicesActiveId = !isSending && !isStreaming && lastAssistant ? lastAssistant.id : null;
  const activeAction = activeId === VIDEO_ACTION.id ? VIDEO_ACTION : null;
  
  const placeholder = activeAction?.hint ?? (hasMessages ? uiText.placeholder : "How can I help you?");

  const scrollToBottom = useCallback((): void => { const element = mainRef.current; if (!element) return; element.scrollTop = element.scrollHeight; lastScrollTopRef.current = element.scrollTop; }, []);
  const refreshLocation = useCallback(async (): Promise<void> => { try { locationRef.current = await readPosition(8000, 60_000); } catch { /* Keep the previous fix. */ } }, []);

  useEffect(() => { const root = document.documentElement; const previous = root.style.touchAction; root.style.touchAction = NO_PAGE_ZOOM; return () => { root.style.touchAction = previous; }; }, []);
  useEffect(() => { let cancelled = false; const start = async (): Promise<void> => { if (typeof navigator === "undefined" || !navigator.geolocation) return; let permission: PermissionState | "unknown" = "unknown"; try { const status = await navigator.permissions.query({ name: "geolocation" }); permission = status.state; status.onchange = () => { if (status.state === "denied") locationRef.current = null; else if (status.state === "granted") void refreshLocation(); }; } catch { permission = "unknown"; } if (cancelled || permission === "denied") return; try { const fix = await readPosition(12_000, 60_000); if (!cancelled) locationRef.current = fix; } catch { if (!cancelled) locationRef.current = null; } }; void start(); return () => { cancelled = true; }; }, [refreshLocation]);
  useEffect(() => { const viewport = window.visualViewport; if (!viewport) return; const update = () => { lastResizeAtRef.current = Date.now(); setViewportHeight(Math.round(viewport.height * viewport.scale)); if (viewport.scale <= 1.01) window.scrollTo(0, 0); }; update(); viewport.addEventListener("resize", update); viewport.addEventListener("scroll", update); return () => { viewport.removeEventListener("resize", update); viewport.removeEventListener("scroll", update); }; }, []);
  useEffect(() => { if (hasMessages) return; const element = mainRef.current; if (element) element.scrollTop = element.scrollHeight; }, [viewportHeight, hasMessages]);
  useEffect(() => { if (hasMessages && !chatHistoryPushedRef.current) { window.history.pushState({ mdChat: true }, ""); chatHistoryPushedRef.current = true; } if (!hasMessages) { chatHistoryPushedRef.current = false; stickToBottomRef.current = true; touchingRef.current = false; lastScrollTopRef.current = 0; setShowJump(false); } }, [hasMessages]);
  useEffect(() => { const handlePopState = () => { if (skipPopRef.current) { skipPopRef.current = false; return; } if (sheetEntryRef.current) { sheetEntryRef.current = false; setSheetOpen(false); return; } if (!chatHistoryPushedRef.current) return; chatHistoryPushedRef.current = false; voiceChatEnabledRef.current = false; voiceChatFallbackRef.current = false; voiceChatAwaitingReplyRef.current = false; resetVoiceSpeechQueue(); liveVoice.cancel(); cancelVoice(); speech.stop(); reset(); setDraft(""); setPhotos([]); setPhotoError(null); setActiveId((current) => modeAfterLeavingChat(current)); }; window.addEventListener("popstate", handlePopState); return () => { window.removeEventListener("popstate", handlePopState); }; }, [reset, cancelVoice, speech]);
  useEffect(() => { if (!voice.error || voice.canRetry) return; const timer = window.setTimeout(clearVoiceError, VOICE_ERROR_VISIBLE_MS); return () => { window.clearTimeout(timer); }; }, [voice.error, voice.canRetry, clearVoiceError]);
  useEffect(() => { const next = pathForMode(activeId, window.location.pathname); if (next !== null) window.history.replaceState(window.history.state, "", next); }, [activeId]);
  useEffect(() => { const element = inputRef.current; if (!element) return; element.style.height = "auto"; element.style.height = `${Math.min(element.scrollHeight, 160)}px`; }, [draft, voicePreview, activeId]);
  useEffect(() => { if (!hasMessages || !stickToBottomRef.current) return; if (!touchingRef.current) scrollToBottom(); const frame = requestAnimationFrame(() => { if (stickToBottomRef.current && !touchingRef.current) scrollToBottom(); }); return () => { cancelAnimationFrame(frame); }; }, [messages, showThinking, error, hasMessages, viewportHeight, scrollToBottom]);
  useEffect(() => { if (!hasMessages || typeof ResizeObserver === "undefined") return; const main = mainRef.current; const list = listRef.current; if (!main || !list) return; const observer = new ResizeObserver((entries) => { for (const entry of entries) { if (entry.target === main) lastResizeAtRef.current = Date.now(); } if (stickToBottomRef.current && !touchingRef.current) scrollToBottom(); }); observer.observe(main); observer.observe(list); return () => { observer.disconnect(); }; }, [hasMessages, scrollToBottom]);

  const handleScroll = () => { const element = mainRef.current; if (!element || !hasMessages) return; const previousTop = lastScrollTopRef.current; const currentTop = element.scrollTop; lastScrollTopRef.current = currentTop; const scrolledUp = currentTop < previousTop - 1; if (touchingRef.current) { if (scrolledUp) { stickToBottomRef.current = false; setShowJump(true); } return; } const distance = element.scrollHeight - currentTop - element.clientHeight; if (distance < STICK_THRESHOLD_PX) { stickToBottomRef.current = true; setShowJump(false); return; } const resizedRecently = Date.now() - lastResizeAtRef.current < RESIZE_GRACE_MS; if (scrolledUp && !resizedRecently) { stickToBottomRef.current = false; setShowJump(true); return; } if (stickToBottomRef.current) scrollToBottom(); else setShowJump(true); };
  const handleTouchStart = () => { touchingRef.current = true; };
  const handleTouchEnd = () => { touchingRef.current = false; const element = mainRef.current; if (!element) return; if (element.scrollHeight - element.scrollTop - element.clientHeight < STICK_THRESHOLD_PX) { stickToBottomRef.current = true; setShowJump(false); } };
  const handleWheel = (event: WheelEvent<HTMLElement>) => { if (event.deltaY < 0 && hasMessages) { stickToBottomRef.current = false; setShowJump(true); } };
  const handleJumpToBottom = () => { stickToBottomRef.current = true; setShowJump(false); scrollToBottom(); };

  const submit = async (raw: string) => { 
    const text = raw.trim(); 
    if ((!text && photos.length === 0) || isSending || isPreparing || voiceBusy || isVideoBlocked(activeId)) return; 
    
    resetVoiceSpeechQueue();
    speech.stop();

    if (text.length > 0) {
      const detected = detectLanguageFromText(text);
      if (detected && detected !== language) {
        setLanguage(detected);
      }
    }

    if (voiceChatEnabledRef.current && voiceChatAwaitingReplyRef.current) {
      voiceSpeechPreviousAssistantIdRef.current =
        [...messages].reverse().find((message) => message.role === "assistant")?.id ?? null;
    }

    const fix = locationRef.current; 
    if (fix && Date.now() - fix.at > LOCATION_REFRESH_MS) void refreshLocation(); 
    const attached = photos; 
    stickToBottomRef.current = true; 
    setShowJump(false); 
    setDraft(""); 
    setPhotos([]); 
    setPhotoError(null); 
    const sentMode = activeId === VIDEO_MODE_ID ? VIDEO_MODE_ID : undefined; 
    setActiveId((current) => modeAfterSending(current)); 
    await sendMessage(text, { photos: attached, ...(sentMode ? { mode: sentMode } : {}), ...(fix ? { location: { lat: fix.lat, lon: fix.lon } } : {}) }); 
  };

  useEffect(() => {
    if (!pendingVoiceText || voiceBusy || isSending || !voiceChatEnabled) return;
    const text = pendingVoiceText;
    setPendingVoiceText("");
    void submit(text);
  }, [pendingVoiceText, voiceBusy, isSending, voiceChatEnabled]);

  useEffect(() => {
    if (!voiceChatEnabled || !voiceChatAwaitingReplyRef.current) return;

    const latest = messages[messages.length - 1];
    if (!latest || latest.role !== "assistant") {
      if (!isSending && !isStreaming && !voiceBusy) {
        voiceChatAwaitingReplyRef.current = false;
        resetVoiceSpeechQueue();
      }
      return;
    }

    if (latest.id === voiceSpeechPreviousAssistantIdRef.current) return;

    if (voiceSpeechMessageIdRef.current !== latest.id) {
      resetVoiceSpeechQueue();
      voiceSpeechMessageIdRef.current = latest.id;
      voiceSpeechLanguageRef.current = getSpeechLang(latest.content, language);
    }

    const text = splitAssistantContent(latest.content)
      .filter((part): part is { kind: "text"; text: string } => part.kind === "text")
      .map((part) => part.text)
      .join(" ");
    const cleaned = cleanTextForSpeech(text);
    const cursor = Math.min(voiceSpeechCursorRef.current, cleaned.length);
    const delta = cleaned.slice(cursor);
    voiceSpeechCursorRef.current = cleaned.length;

    if (delta) {
      voiceSpeechBufferRef.current = [voiceSpeechBufferRef.current, delta]
        .filter(Boolean)
        .join(" ");
    }

    const final = !isSending && !isStreaming && !voiceBusy;
    const ready = takeReadySpeechChunks(voiceSpeechBufferRef.current, final);
    voiceSpeechBufferRef.current = ready.remainder;
    voiceSpeechQueueRef.current.push(...ready.chunks);

    if (final) voiceSpeechFinalRef.current = true;
    voiceSpeechPumpRef.current();
  }, [messages, isSending, isStreaming, voiceBusy, voiceChatEnabled, language, liveVoice.cancel]);

  const openSheet = () => { if (isSending || isPreparing || voiceBusy || photos.length >= MAX_PHOTOS) return; if (!sheetEntryRef.current) { window.history.pushState({ mdSheet: true }, ""); sheetEntryRef.current = true; } setSheetOpen(true); };
  const closeSheet = useCallback((): void => { setSheetOpen(false); if (sheetEntryRef.current) { sheetEntryRef.current = false; skipPopRef.current = true; window.history.back(); } }, []);
  const handleChoosePhotos = () => { closeSheet(); fileInputRef.current?.click(); };
  const handleTakePhoto = () => { closeSheet(); cameraInputRef.current?.click(); };
  const handleFilesChosen = async (event: ChangeEvent<HTMLInputElement>) => { const files = Array.from(event.target.files ?? []); event.target.value = ""; if (files.length === 0) return; setIsPreparing(true); setPhotoError(null); try { const result = await addImages(photos, files); setPhotos(result.photos); setPhotoError(result.error); } finally { setIsPreparing(false); } };
  const handleRemovePhoto = (id: string) => { setPhotos((previous) => previous.filter((photo) => photo.id !== id)); setPhotoError(null); };
  const handleSend = async () => { await submit(draft); };

  const handlePickChoice = (messageId: string, total: number, index: number, option: string) => { if (isSending || isPreparing || voiceBusy) return; const before = picked && picked.messageId === messageId ? picked.answers : []; const answers: (string | null)[] = Array.from({ length: total }, (_, position) => before[position] ?? null); answers[index] = option; const complete = answers.filter((answer): answer is string => answer !== null); if (complete.length === total) { setPicked(null); void submit(joinAnswers(complete)); return; } setPicked({ messageId, answers }); };
  
  const handleMic = () => { 
    if (voice.state === "recording") { voice.stop(); return; } 
    if (voice.state === "idle") { 
      speech.stop(); 
      baseDraftRef.current = draft;
      setVoicePreview("");
      void voice.start(); 
    } 
  };

  const startVoiceChat = (): void => {
    const startFallback = (): void => {
      if (!voice.supported) {
        voiceChatEnabledRef.current = false;
        setVoiceChatEnabled(false);
        setVoiceChatError(uiText.livePreviewUnavailable);
        return;
      }
      voiceChatFallbackRef.current = true;
      liveVoice.clearError();
      setVoiceChatError("تشخیص زنده در دسترس نیست؛ فعلاً از تشخیص معمولی فارسی استفاده می‌کنم.");
      void voice.start({ autoStopOnSilence: true });
    };

    resetVoiceSpeechQueue();
    voiceChatFallbackRef.current = false;
    voiceChatEnabledRef.current = true;
    setVoiceChatEnabled(true);
    setVoiceChatError("");
    setPendingVoiceText("");
    voiceChatAwaitingReplyRef.current = false;
    liveVoice.clearError();
    speech.unlockAudio();
    speech.stop();
    setVoicePreview("");

    if (!liveVoice.supported) {
      startFallback();
      return;
    }

    void liveVoice.start().then((started) => {
      if (!started && voiceChatEnabledRef.current) startFallback();
    });
  };

  const toggleVoiceChat = (): void => {
    if (voiceChatEnabledRef.current) {
      voiceChatEnabledRef.current = false;
      voiceChatFallbackRef.current = false;
      setVoiceChatEnabled(false);
      setVoiceChatError("");
      setPendingVoiceText("");
      voiceChatAwaitingReplyRef.current = false;
      resetVoiceSpeechQueue();
      liveVoice.cancel();
      voice.cancel();
      speech.stop();
      return;
    }
    if (!deepgramConsentAccepted) {
      setShowVoiceConsent(true);
      return;
    }
    startVoiceChat();
  };

  const acceptVoiceConsent = (): void => {
    try { window.localStorage.setItem("md.deepgram-voice-consent", "accepted"); } catch { /* Consent remains active for this page session. */ }
    setDeepgramConsentAccepted(true);
    setShowVoiceConsent(false);
    startVoiceChat();
  };

  const revokeVoiceConsent = (): void => {
    try { window.localStorage.removeItem("md.deepgram-voice-consent"); } catch { /* Continue with in-memory revocation. */ }
    setDeepgramConsentAccepted(false);
    setShowVoiceConsent(false);
    setVoiceChatError("");
    voiceChatEnabledRef.current = false;
    voiceChatFallbackRef.current = false;
    setVoiceChatEnabled(false);
    setPendingVoiceText("");
    voiceChatAwaitingReplyRef.current = false;
    resetVoiceSpeechQueue();
    liveVoice.cancel();
    voice.cancel();
    speech.stop();
  };

  const handleChange = (event: ChangeEvent<HTMLTextAreaElement>) => { const native = event.nativeEvent as InputEvent; if (native.inputType === "insertLineBreak" && !shiftHeldRef.current) { const { value, selectionStart } = event.target; const cut = selectionStart - 1; const cleaned = cut >= 0 && value[cut] === "\n" ? value.slice(0, cut) + value.slice(cut + 1) : value; void submit(cleaned); return; } setDraft(event.target.value); };
  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => { shiftHeldRef.current = event.shiftKey; const isEnter = event.key === "Enter" || event.keyCode === 13; if (isEnter && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void handleSend(); } };
  const handleKeyUp = (event: KeyboardEvent<HTMLTextAreaElement>) => { shiftHeldRef.current = event.shiftKey; };
  const handleBack = () => { if (chatHistoryPushedRef.current) { window.history.back(); return; } voiceChatEnabledRef.current = false; voiceChatFallbackRef.current = false; setVoiceChatEnabled(false); liveVoice.cancel(); cancelVoice(); speech.stop(); reset(); setDraft(""); setPhotos([]); setPhotoError(null); setActiveId(null); };
  const handleSignOut = () => { voiceChatEnabledRef.current = false; voiceChatFallbackRef.current = false; setVoiceChatEnabled(false); liveVoice.cancel(); cancelVoice(); speech.stop(); void supabase.auth.signOut(); };

  useEffect(() => {
    if (voiceChatEnabled && speech.status === "error" && speech.error) {
      voiceChatEnabledRef.current = false;
      voiceChatFallbackRef.current = false;
      setVoiceChatEnabled(false);
      voiceChatAwaitingReplyRef.current = false;
      resetVoiceSpeechQueue();
      liveVoice.cancel();
      voice.cancel();
      setVoiceChatError(uiText.voicePlaybackError);
    }
  }, [speech.error, speech.status, voiceChatEnabled, uiText, liveVoice.cancel]);

  useEffect(() => {
    if (voiceChatEnabled && !voiceChatFallbackRef.current && liveVoice.error) {
      setVoiceChatError(liveVoice.error);
    }
  }, [liveVoice.error, voiceChatEnabled]);

  useEffect(() => {
    if (!voiceChatEnabled || speech.status !== "error") return;
    voiceChatEnabledRef.current = false;
    setVoiceChatEnabled(false);
    liveVoice.cancel();
    voice.cancel();
    setVoiceChatError(
      speech.requestedLanguage?.toLowerCase().startsWith("fa")
        ? uiText.voiceChatNoPersianVoice
        : uiText.voicePlaybackError,
    );
  }, [speech.status, speech.requestedLanguage, voiceChatEnabled, voice.cancel, liveVoice.cancel, uiText]);

  const micClass = voice.state === "recording" ? `${ROUND_BUTTON_CLASS} border-red-400/60 bg-red-400/15 text-red-300` : `${ROUND_BUTTON_CLASS} text-primary hover:border-[rgba(57,255,136,0.4)]`;
  const micLabel = voice.state === "recording" ? VOICE_LABELS.micStop : voice.state === "transcribing" ? VOICE_LABELS.micBusy : VOICE_LABELS.micIdle;
  const voiceChatInputState = voiceChatFallbackRef.current ? voice.state : liveVoice.state;

  return (
    <div className="relative flex flex-col overflow-hidden" dir={direction} style={{ height: viewportHeight !== null ? `${viewportHeight}px` : "100dvh", touchAction: NO_PAGE_ZOOM }}>
      <style>{SEARCH_GLOW_CSS}</style>
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_20%,rgba(57,255,136,0.10),transparent_60%)]" />
      {voiceChatEnabled && (
        <section
          className="absolute inset-0 z-40 flex flex-col bg-[#050907]/[0.98] px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]"
          dir={direction}
          aria-label={language === "fa" ? "مکالمه صوتی" : "Voice conversation"}
        >
          <header className="flex items-center justify-between" dir="ltr">
            <span className="text-xs font-semibold tracking-[0.22em] text-primary">MASS DIAMOND</span>
            <button type="button" onClick={toggleVoiceChat} aria-label={language === "fa" ? "پایان مکالمه" : "End conversation"} className="flex h-11 w-11 items-center justify-center rounded-full border border-white/10 bg-white/5 text-text-subtle transition hover:border-primary/40 hover:text-primary">
              <span className="text-2xl leading-none">×</span>
            </button>
          </header>

          <div className="flex min-h-0 flex-1 flex-col items-center justify-center text-center">
            <div className="relative mb-10 flex h-64 w-64 max-w-[72vw] items-center justify-center">
              <div className={`absolute inset-5 rounded-full bg-primary/10 blur-3xl ${voiceChatInputState === "recording" ? "animate-pulse" : ""}`} />
              <div className={`absolute inset-7 rounded-full border border-primary/15 ${voiceChatInputState === "recording" || speech.isSpeaking ? "animate-ping" : ""}`} />
              <div className="absolute inset-12 rounded-full border border-primary/25" />
              <div className={`relative flex h-32 w-32 items-center justify-center rounded-full border border-primary/50 bg-[radial-gradient(circle_at_35%_30%,rgba(180,255,215,0.95),rgba(57,255,136,0.65)_28%,rgba(8,55,32,0.96)_72%)] shadow-[0_0_45px_rgba(57,255,136,0.30),inset_0_0_30px_rgba(255,255,255,0.16)] ${voiceChatInputState === "recording" || speech.isSpeaking ? "scale-105" : "scale-100"} transition-transform duration-700`}>
                <div className="h-14 w-14 rounded-full bg-[#eafff2]/70 blur-xl" />
              </div>
              <div className="absolute bottom-3 flex items-center gap-1.5">
                {[0, 1, 2, 3, 4].map((item) => (
                  <span key={item} className={`w-1 rounded-full bg-primary/80 ${voiceChatInputState === "recording" || speech.isSpeaking ? "animate-pulse" : ""}`} style={{ height: `${8 + (item % 3) * 5}px`, animationDelay: `${item * 110}ms` }} />
                ))}
              </div>
            </div>

            <p className="mb-3 text-lg font-medium text-text" aria-live="polite">
              {isSending || isStreaming
                ? (language === "fa" ? "دارم فکر می‌کنم…" : "Thinking…")
                : speech.isSpeaking
                  ? (language === "fa" ? "دارم پاسخ می‌دم…" : "Speaking…")
                  : voiceChatInputState === "connecting"
                    ? (language === "fa" ? "دارم به تشخیص گفتار وصل می‌شم…" : "Connecting to live speech…")
                    : voiceChatInputState === "recording"
                      ? (language === "fa" ? "دارم گوش می‌دم…" : "Listening…")
                      : (language === "fa" ? "گوش به زنگم؛ صحبت کن" : "I'm listening")}
            </p>
            <p className="mb-5 max-w-sm text-xs leading-6 text-text-subtle">
              {language === "fa" ? "هر وقت صحبتت تمام شد، کمی مکث کن تا پاسخ بدهم." : "Pause briefly when you finish speaking and I’ll respond."}
            </p>

            {(voicePreview || pendingVoiceText) && (
              <p className="mb-3 max-h-20 max-w-lg overflow-hidden text-sm leading-6 text-primary/90" dir="auto">{voicePreview || pendingVoiceText}</p>
            )}
            {messages.length > 0 && (
              <p className="max-h-24 max-w-lg overflow-hidden text-sm leading-6 text-text-subtle" dir="auto">
                {[...messages].reverse().find((message) => message.role === "assistant")?.content ?? ""}
              </p>
            )}
            {voiceChatError && <p role="alert" className="mt-4 text-xs text-amber-300">{voiceChatError}</p>}
          </div>

          <div className="flex items-center justify-center gap-5">
            <button
              type="button"
              onClick={() => {
                if (voiceChatFallbackRef.current) {
                  if (voice.state === "recording") voice.stop();
                  else if (voice.state === "idle") {
                    speech.unlockAudio();
                    speech.stop();
                    setVoiceChatError("");
                    void voice.start({ autoStopOnSilence: true });
                  }
                  return;
                }
                if (liveVoice.state === "recording") liveVoice.stop();
                else if (liveVoice.state === "idle") {
                  speech.unlockAudio();
                  speech.stop();
                  setVoiceChatError("");
                  void liveVoice.start();
                }
              }}
              disabled={voiceChatInputState === "connecting" || voiceChatInputState === "transcribing" || isSending || isStreaming}
              aria-label={voiceChatInputState === "recording" ? (language === "fa" ? "توقف شنیدن" : "Stop listening") : (language === "fa" ? "شروع شنیدن" : "Start listening")}
              className={`flex h-16 w-16 items-center justify-center rounded-full border transition disabled:opacity-40 ${voiceChatInputState === "recording" ? "border-red-300/50 bg-red-400/15 text-red-200" : "border-primary/50 bg-primary text-[#03140a] shadow-[0_0_28px_rgba(57,255,136,0.22)]"}`}
            >
              {voiceChatInputState === "recording" ? <StopIcon /> : <MicIcon />}
            </button>
            <button type="button" onClick={toggleVoiceChat} aria-label={language === "fa" ? "پایان مکالمه صوتی" : "End voice conversation"} className="flex h-12 items-center justify-center rounded-full border border-white/10 bg-white/5 px-5 text-sm text-text-subtle transition hover:border-red-400/40 hover:text-red-300">
              {language === "fa" ? "پایان مکالمه" : "End conversation"}
            </button>
            {deepgramConsentAccepted && (
              <button type="button" onClick={revokeVoiceConsent} className="text-xs text-text-subtle underline underline-offset-4">
                {language === "fa" ? "لغو اجازهٔ ارسال صدا" : "Revoke audio consent"}
              </button>
            )}
          </div>
        </section>
      )}


      <header className="z-10 flex items-center justify-between px-6 py-2" dir="ltr">
        <button type="button" onClick={handleSignOut} aria-label={uiText.signOut} className="flex h-10 w-10 items-center justify-center rounded-full text-text-subtle transition-colors hover:text-primary"><SignOutIcon /></button>
        {hasMessages ? (<button type="button" onClick={handleBack} aria-label={uiText.back} className="md-glass flex h-10 items-center gap-2 rounded-full px-4 text-sm text-primary transition-colors hover:border-[rgba(57,255,136,0.4)]"><span>{uiText.back}</span><BackIcon /></button>) : (<span className="h-10 w-10" />)}
      </header>

      <main ref={mainRef} onScroll={handleScroll} onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd} onTouchCancel={handleTouchEnd} onWheel={handleWheel} style={{ touchAction: NO_PAGE_ZOOM }} className="z-10 flex-1 overflow-y-auto px-6">
        {hasMessages ? (
          <ul ref={listRef} dir="ltr" className="mx-auto flex w-full max-w-2xl flex-col gap-5 py-6">
            {messages.map((message, messageIndex) => {
              if (message.role === "user") {
                return (
                  <li key={message.id} className="flex justify-end">
                    <div dir="auto" className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl border border-[rgba(57,255,136,0.35)] bg-[rgba(57,255,136,0.08)] px-4 py-3 text-[15px] leading-7 text-text">
                      {message.thumbs && message.thumbs.length > 0 && (
                        <div className={message.content ? "mb-2" : ""}>
                          <MessageThumbs thumbs={message.thumbs} />
                        </div>
                      )}
                      {message.content}
                    </div>
                  </li>
                );
              }

              const live = message.id === choicesActiveId;
              const total = live ? splitChoices(message.content).filter((piece) => piece.kind === "choices").length : 0;
              const chosenNow = picked && picked.messageId === message.id ? picked.answers : [];
              let groupIndex = 0;

              const parts = splitAssistantContent(message.content);
              const precedingImageMessage = [...messages.slice(0, messageIndex)].reverse().find(
                (candidate) => candidate.role === "user" && (candidate.imageData?.length ?? 0) > 0,
              );
              const initialImages = precedingImageMessage?.imageData;
              const textOnly = parts.filter((p): p is { kind: "text"; text: string } => p.kind === "text").map(p => p.text).join(" ");
              const speechLang = getSpeechLang(textOnly, language);

              return (
                <li key={message.id} className="w-full">
                  <div className="md-prose w-full px-1 text-[15px] text-text">
                    {parts.map((part, index) => {
                      if (part.kind === "card") return <CardView key={`card-${index}`} card={part.card} initialImages={initialImages} />;
                      return splitChoices(part.text).map((piece, pieceIndex) => {
                        if (piece.kind === "text") return <MarkdownText key={`text-${index}-${pieceIndex}`} text={piece.text} />;
                        const mine = groupIndex;
                        groupIndex += 1;
                        if (!live) return null;
                        return <ChoiceRow key={`choices-${index}-${pieceIndex}`} options={piece.options} chosen={chosenNow[mine] ?? null} onPick={(option) => handlePickChoice(message.id, total, mine, option)} />;
                      });
                    })}
                  </div>
                  
                  {textOnly.length > 0 && (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5" dir="ltr">
                      {speech.isSupported && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              if (speech.speakingId === message.id) {
                                if (speech.isPaused) speech.resume();
                                else speech.pause();
                              } else {
                                speech.unlockAudio();
                                speech.speak(textOnly, speechLang, message.id);
                              }
                            }}
                            aria-label={speech.speakingId === message.id ? (speech.isPaused ? uiText.resumeListen : uiText.pauseListen) : uiText.listen}
                            title={speech.speakingId === message.id ? (speech.isPaused ? uiText.resumeListen : uiText.pauseListen) : uiText.listen}
                            className={`flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs transition-colors ${speech.speakingId === message.id ? "bg-primary/20 text-primary" : speech.requestedLanguage?.toLowerCase() === speechLang.toLowerCase() && speech.status === "loading-voices" ? "bg-amber-400/10 text-amber-300" : speech.requestedLanguage?.toLowerCase() === speechLang.toLowerCase() && speech.status === "unsupported-language" ? "bg-red-400/10 text-red-300" : speech.requestedLanguage?.toLowerCase() === speechLang.toLowerCase() && speech.status === "error" ? "bg-red-400/10 text-red-300" : "text-text-subtle hover:bg-white/10"}`}
                          >
                            {speech.speakingId === message.id && !speech.isPaused ? <PauseIcon /> : speech.speakingId === message.id && speech.isPaused ? <PlayIcon /> : <SpeakerIcon />}
                            <span>{speech.speakingId === message.id ? (speech.isPaused ? uiText.resumeListen : uiText.pauseListen) : uiText.listen}</span>
                          </button>
                          {speech.speakingId === message.id && (
                            <button
                              type="button"
                              onClick={speech.stop}
                              aria-label={uiText.stopListen}
                              title={uiText.stopListen}
                              className="flex items-center gap-1 rounded-full px-2 py-1.5 text-xs text-text-subtle transition-colors hover:bg-white/10"
                            >
                              <StopIcon />
                              <span>{uiText.stopListen}</span>
                            </button>
                          )}
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => setMessageFeedback(message.id, "like")}
                        aria-label={uiText.like}
                        aria-pressed={message.feedback === "like"}
                        title={uiText.like}
                        className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors ${message.feedback === "like" ? "bg-primary/20 text-primary" : "text-text-subtle hover:bg-white/10"}`}
                      >
                        <ThumbUpIcon />
                      </button>
                      <button
                        type="button"
                        onClick={() => setMessageFeedback(message.id, "dislike")}
                        aria-label={uiText.dislike}
                        aria-pressed={message.feedback === "dislike"}
                        title={uiText.dislike}
                        className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors ${message.feedback === "dislike" ? "bg-red-400/15 text-red-300" : "text-text-subtle hover:bg-white/10"}`}
                      >
                        <ThumbDownIcon />
                      </button>
                      {speech.status === "unsupported-language" && speech.requestedLanguage?.toLowerCase() === speechLang.toLowerCase() && (
                        <span className="basis-full px-2 text-[10px] text-red-400">
                          {uiText.voiceNotInstalled}
                        </span>
                      )}
                      {speech.status === "loading-voices" && (
                        <span className="basis-full px-2 text-[10px] text-text-subtle">{uiText.voiceLoading}</span>
                      )}
                      {(speech.status === "error" || !speech.isSupported) && (
                        <span className="basis-full px-2 text-[10px] text-red-400">{uiText.voicePlaybackError}</span>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
            {showThinking && (<li className="flex w-full justify-start" dir="rtl" aria-live="polite"><div className="flex items-center gap-1.5 px-1 py-2" dir="ltr"><span className="md-thinking-dot h-2 w-2 rounded-full bg-primary" style={{ animationDelay: "0ms" }} /><span className="md-thinking-dot h-2 w-2 rounded-full bg-primary" style={{ animationDelay: "180ms" }} /><span className="md-thinking-dot h-2 w-2 rounded-full bg-primary" style={{ animationDelay: "360ms" }} /></div></li>)}
          </ul>
        ) : (
          <EntryIntro />
        )}
      </main>

      <footer className="relative z-10 px-6 pb-6 pt-2">
        {showJump && hasMessages && (<button type="button" onClick={handleJumpToBottom} aria-label={uiText.goToLast} className="md-glass absolute -top-12 left-1/2 flex h-9 w-9 -translate-x-1/2 items-center justify-center rounded-full text-primary transition-colors hover:border-[rgba(57,255,136,0.4)]"><DownIcon /></button>)}
        {error && (<div role="alert" dir="rtl" className="mx-auto mb-3 flex w-full max-w-xl items-center justify-between gap-3 rounded-xl border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm leading-6 text-red-300"><span>{CHAT_ERROR_MESSAGES[error.code]}{error.code === "AI_PROVIDER_ERROR" && error.detail && (<span dir="ltr" className="mt-1 block break-words text-[11px] leading-4 text-red-300/70">{error.detail.slice(0, 220)}</span>)}</span>{canRetry && (<button type="button" onClick={() => void retry()} disabled={isSending} className="shrink-0 rounded-lg border border-red-300/30 px-3 py-1 text-xs font-semibold text-red-200 transition-colors hover:bg-red-300/10 disabled:opacity-50">{uiText.retry}</button>)}</div>)}

        <div className="md-glass mx-auto w-full max-w-xl rounded-3xl px-4 py-3 shadow-lg" dir={direction}>
          {activeAction && (<div className="flex flex-wrap items-center gap-2 pb-2"><span className="inline-flex items-center gap-2 rounded-full border border-[rgba(57,255,136,0.35)] bg-[rgba(57,255,136,0.08)] px-3 py-1 text-xs text-primary"><span className="shrink-0">{activeAction.icon}</span><span>{activeAction.label}</span><button type="button" onClick={() => setActiveId(null)} aria-label={uiText.cancelMode} className="flex h-5 w-5 items-center justify-center rounded-full text-base leading-none text-text-subtle transition-colors hover:text-primary">×</button></span></div>)}
          {isVideoBlocked(activeId) && (<p role="status" className="pb-1 text-xs text-text-subtle">{VIDEO_TEXT.engineNotReady}</p>)}
          <PhotoStrip photos={photos} onRemove={handleRemovePhoto} disabled={isPreparing} />
          {(isPreparing || photoError) && (<p role="status" className="pb-1 text-xs text-text-subtle">{isPreparing ? uiText.preparingPhoto : photoError ? uiText.photoError[photoError] : ""}</p>)}
          <VoiceStatusBar state={voice.state} seconds={voice.seconds} error={voice.error} canRetry={voice.canRetry} onCancel={cancelVoice} onRetry={voice.retry} />
          {voiceChatError && <p role="alert" className="pb-1 text-xs leading-5 text-amber-300">{voiceChatError}</p>}
          {speech.status === "loading-voices" && speech.engine === "tiny-ava" && <p role="status" className="pb-1 text-xs text-text-subtle">{uiText.voiceLoading}</p>}
          {speech.engine === "tiny-ava" && <p className="pb-1 text-[10px] text-text-subtle">Powered by <a href="https://huggingface.co/mehdi-hf/tiny-ava" target="_blank" rel="noreferrer" className="underline">tiny-ava (Mehdi Allahyari / OncillaAI)</a>.</p>}
          {voiceChatEnabled && <p role="status" className="pb-1 text-xs text-primary">{voiceChatFallbackRef.current ? voice.state === "recording" ? "در حال شنیدن؛ بعد از مکث پاسخ می‌دهم." : voice.state === "transcribing" ? "در حال آماده‌سازی پاسخ صوتی…" : "چت صوتی در حالت سازگار فعال است." : liveVoice.state === "recording" ? "در حال شنیدن زنده؛ هر وقت تمام کنی پاسخ آماده می‌شود." : liveVoice.state === "connecting" ? "در حال اتصال به تشخیص گفتار زنده…" : "چت صوتی فعال است."}</p>}
          {voiceBusy && !voice.livePreviewSupported && !voiceChatEnabled && (
            <p role="status" className="pb-1 text-[11px] leading-5 text-text-subtle">{uiText.livePreviewUnavailable}</p>
          )}
          <div className="relative">
            <textarea
              ref={inputRef}
              value={displayedDraft}
              readOnly={voiceBusy}
              onChange={handleChange}
              onKeyDown={handleKeyDown}
              onKeyUp={handleKeyUp}
              rows={1}
              dir="auto"
              enterKeyHint="send"
              placeholder={placeholder}
              aria-label={placeholder}
              aria-live={liveVoicePreview ? "polite" : "off"}
              style={{ outline: "none", boxShadow: "none" }}
              className="relative block max-h-40 w-full resize-none bg-transparent px-1 py-2 text-sm leading-6 text-text placeholder:text-text-subtle"
            />
          </div>

          <div className="flex items-center justify-between pt-2" dir="ltr">
            <input ref={fileInputRef} type="file" accept="image/*" multiple className="hidden" onChange={(event: ChangeEvent<HTMLInputElement>) => void handleFilesChosen(event)} />
            <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(event: ChangeEvent<HTMLInputElement>) => void handleFilesChosen(event)} />
            <button type="button" onClick={openSheet} disabled={isSending || isPreparing || voiceBusy || photos.length >= MAX_PHOTOS} aria-label={uiText.attachPhoto} className={`${ROUND_BUTTON_CLASS} text-primary hover:border-[rgba(57,255,136,0.4)]`}><PlusIcon /></button>
            <div className="flex items-center gap-2">
              <button type="button" onClick={handleMic} disabled={!voice.supported || isSending || isPreparing || voice.state === "transcribing"} aria-label={micLabel} aria-pressed={voice.state === "recording"} className={micClass}>{voice.state === "recording" ? <StopIcon /> : <MicIcon />}</button>
              {canSend ? (<button type="button" onClick={() => void handleSend()} aria-label={uiText.send} className="flex h-10 w-[70px] shrink-0 items-center justify-center transition"><img src={SEND_IMAGE_SRC} alt="" draggable={false} className="h-full w-full select-none object-contain" /></button>) : (<button type="button" onClick={toggleVoiceChat} aria-label={uiText.voiceChat} aria-pressed={voiceChatEnabled} title={uiText.voiceChat} className={ROUND_BUTTON_CLASS + (voiceChatEnabled ? " bg-primary text-black" : " text-primary hover:border-[rgba(57,255,136,0.4)]")}><WaveIcon /></button>)}
            </div>
          </div>
        </div>
      </footer>
      {showVoiceConsent && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 p-5" role="dialog" aria-modal="true" aria-labelledby="voice-consent-title">
          <div className="w-full max-w-md rounded-2xl border border-primary/25 bg-[#08110c] p-5 shadow-2xl">
            <h2 id="voice-consent-title" className="mb-3 text-base font-semibold text-primary">{language === "fa" ? "اجازهٔ تشخیص زندهٔ صدا" : "Live speech recognition consent"}</h2>
            <p className="mb-3 text-sm leading-7 text-text-subtle" dir={language === "fa" ? "rtl" : "ltr"}>
              {language === "fa"
                ? "برای مکالمهٔ پیوسته، صدای میکروفون در تمام جلسه، حتی هنگام پخش پاسخ دستیار، به‌صورت زنده به Deepgram فرستاده می‌شود. مدل Flux v1.5 فعلاً از نقطهٔ دسترسی سراسری Deepgram استفاده می‌کند و پردازش اختصاصی اروپا برای این نسخه در دسترس نیست. صدا تابع سیاست‌های حریم خصوصی و نگهداری دادهٔ همان سرویس است."
                : "To keep the conversation continuous, microphone audio is streamed to Deepgram throughout the session, including while the assistant speaks. Flux v1.5 currently uses Deepgram’s global endpoint; EU-only regional processing is not yet available for this model. Audio is subject to the provider’s privacy and data-retention terms."}
            </p>
            <p className="mb-5 text-xs leading-6 text-text-subtle" dir={language === "fa" ? "rtl" : "ltr"}>
              {language === "fa"
                ? "میکروفون هنگام پاسخ باز می‌ماند تا بتوانی حرف دستیار را قطع کنی؛ برای جلوگیری از برگشت صدای دستیار و قطع ناخواسته، استفاده از هدفون بهتر است. هر جلسه حداکثر ۱۰ دقیقه است و برای ادامه باید دوباره شروع کنی. این مسیر ممکن است از اعتبار رایگان Deepgram استفاده کند. اگر اعتبار تمام شود و صورتحساب حساب ارائه‌دهنده فعال باشد، ممکن است هزینه ایجاد شود؛ Mass Diamond خودش پرداخت را فعال نمی‌کند. اگر با ارسال پیوستهٔ صدا به سرویس بیرونی موافق نیستی، از میکروفون معمولی استفاده کن."
                : "The microphone stays active while the assistant speaks so you can interrupt it; headphones are recommended to reduce speaker echo and accidental interruptions. Each session is capped at 10 minutes; restart to continue. This may use free Deepgram credits. If they run out while billing is enabled on the provider account, charges may apply; Mass Diamond does not enable billing. Decline if you do not want continuous audio sent to an external provider."}
            </p>
            <div className="flex items-center justify-end gap-3">
              <button type="button" onClick={() => setShowVoiceConsent(false)} className="rounded-full border border-white/15 px-4 py-2 text-sm text-text-subtle">{language === "fa" ? "فعلاً نه" : "Not now"}</button>
              <button type="button" onClick={acceptVoiceConsent} className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-[#03140a]">{language === "fa" ? "موافقم و ادامه بده" : "Agree and continue"}</button>
            </div>
          </div>
        </div>
      )}
      <AttachSheet open={sheetOpen} onClose={closeSheet} onCamera={handleTakePhoto} onPhotos={handleChoosePhotos} remaining={MAX_PHOTOS - photos.length} />
    </div>
  );
}

function iconProps() { return { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, className: "w-4 h-4" }; }
function PlusIcon() { return (<svg {...iconProps()}><path d="M12 5v14" /><path d="M5 12h14" /></svg>); }
function WaveIcon() { return (<svg {...iconProps()}><path d="M4 10v4" /><path d="M8 6v12" /><path d="M12 3v18" /><path d="M16 7v10" /><path d="M20 10v4" /></svg>); }
function MicIcon() { return (<svg {...iconProps()}><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0" /><path d="M12 18v3" /></svg>); }
function StopIcon() { return (<svg {...iconProps()}><rect x="7" y="7" width="10" height="10" rx="2" /></svg>); }
function SignOutIcon() { return (<svg {...iconProps()}><path d="M9 4H5v16h4" /><path d="m16 8 4 4-4 4" /><path d="M20 12H9" /></svg>); }
function BackIcon() { return (<svg {...iconProps()}><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></svg>); }
function DownIcon() { return (<svg {...iconProps()}><path d="M12 5v14" /><path d="m6 13 6 6 6-6" /></svg>); }
function SpeakerIcon() { return (<svg {...iconProps()}><path d="M11 5L6 9H2v6h4l5 4V5z" /><path d="M15.54 8.46a5 5 0 0 1 0 7.07" /><path d="M19.07 4.93a10 10 0 0 1 0 14.14" /></svg>); }

function PauseIcon() { return (<svg {...iconProps()}><path d="M8 5v14" /><path d="M16 5v14" /></svg>); }
function PlayIcon() { return (<svg {...iconProps()}><path d="m8 5 11 7-11 7z" /></svg>); }
function ThumbUpIcon() { return (<svg {...iconProps()}><path d="M7 10v11H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2z" /><path d="M7 10 11 3a2 2 0 0 1 2 2v4h5a2 2 0 0 1 2 2l-1.5 8a2 2 0 0 1-2 2H7" /></svg>); }
function ThumbDownIcon() { return (<svg {...iconProps()}><path d="M7 14V3H4a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2z" /><path d="m7 14 4 7a2 2 0 0 0 2-2v-4h5a2 2 0 0 0 2-2l-1.5-8a2 2 0 0 0-2-2H7" /></svg>); }

// end of ChatScreen.tsx
