import { useState } from "react";
import { supabase } from "../../lib/supabase";
import { useI18n } from "../../i18n/I18nProvider";
import type { ImageAspectRatio } from "./imageRequest";

type Props = { onBack: () => void };
type ImageResponse = { success?: boolean; imageDataUrl?: string; error?: { code?: string } };

const RATIOS: readonly ImageAspectRatio[] = ["1:1", "16:9", "9:16"];

async function readErrorCode(error: unknown): Promise<string | null> {
  const context = (error as { context?: unknown } | null)?.context;
  if (!context || typeof context !== "object" || !("clone" in context)) return null;
  try {
    const response = context as Response;
    const body = await response.clone().json() as ImageResponse;
    return body.error?.code ?? null;
  } catch {
    return null;
  }
}

export default function ImageStudio({ onBack }: Props) {
  const { language, direction } = useI18n();
  const isPersian = language === "fa" || language === "ar";
  const [prompt, setPrompt] = useState("");
  const [aspectRatio, setAspectRatio] = useState<ImageAspectRatio>("1:1");
  const [imageDataUrl, setImageDataUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const copy = isPersian ? {
    back: "بازگشت به گفتگو", title: "استودیوی ساخت تصویر", subtitle: "ایده‌ات را توصیف کن تا تصویر واقعی با موتور تصویرسازی ساخته شود.",
    prompt: "توضیح تصویر", placeholder: "مثلاً: یک شهر زمردی آینده‌نگر در دل فضا، نور سینمایی و جزئیات دقیق…",
    ratio: "نسبت تصویر", create: "ساخت تصویر", creating: "در حال ساخت تصویر…", download: "ذخیره تصویر", retry: "تلاش دوباره",
    note: "ساخت تصویر به سهمیه رایگان ارائه‌دهنده وابسته است؛ محدودیت یا اتمام سهمیه با پیام روشن نمایش داده می‌شود.",
    required: "ابتدا توضیح تصویر را بنویس.", setup: "موتور ساخت تصویر هنوز روی سرور پیکربندی نشده است.",
    quota: "سهمیه رایگان امروز تمام شده است. بعداً دوباره تلاش کن.", limit: "درخواست‌ها زیاد است؛ کمی صبر کن و دوباره تلاش کن.",
    rejected: "این درخواست توسط فیلتر ایمنی ارائه‌دهنده پذیرفته نشد.", failed: "تصویر ساخته نشد. هیچ نتیجه ساختگی نمایش داده نمی‌شود.",
  } : {
    back: "Back to chat", title: "Image Studio", subtitle: "Describe your idea and generate a real image with the connected image engine.",
    prompt: "Image description", placeholder: "For example: a futuristic emerald city in deep space, cinematic lighting, intricate detail…",
    ratio: "Image shape", create: "Generate image", creating: "Generating image…", download: "Save image", retry: "Try again",
    note: "Image generation uses the provider's free allowance. Limits or exhausted quota are reported clearly.",
    required: "Enter an image description first.", setup: "The image engine is not configured on the server yet.",
    quota: "Today's free image allowance is exhausted. Please try again later.", limit: "Too many requests. Wait a little and try again.",
    rejected: "The provider's safety filter did not allow this request.", failed: "The image was not generated. No fake result is shown.",
  };

  const generate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanPrompt = prompt.trim();
    if (!cleanPrompt) {
      setError(copy.required);
      return;
    }
    setLoading(true);
    setError("");
    setImageDataUrl("");
    const { data, error: invokeError } = await supabase.functions.invoke("image-engine", {
      body: { prompt: cleanPrompt, aspectRatio },
    });
    if (invokeError) {
      const code = await readErrorCode(invokeError);
      setError(code === "IMAGE_ENGINE_NOT_CONFIGURED" ? copy.setup
        : code === "IMAGE_QUOTA_EXHAUSTED" ? copy.quota
        : code === "RATE_LIMITED" || code === "IMAGE_TIMEOUT" ? copy.limit
        : code === "CONTENT_REJECTED" ? copy.rejected
        : copy.failed);
      setLoading(false);
      return;
    }
    const result = data as ImageResponse | null;
    if (!result?.success || typeof result.imageDataUrl !== "string" || !result.imageDataUrl.startsWith("data:image/")) {
      const code = result?.error?.code;
      setError(code === "IMAGE_ENGINE_NOT_CONFIGURED" ? copy.setup
        : code === "IMAGE_QUOTA_EXHAUSTED" ? copy.quota
        : code === "CONTENT_REJECTED" ? copy.rejected
        : copy.failed);
      setLoading(false);
      return;
    }
    setImageDataUrl(result.imageDataUrl);
    setLoading(false);
  };

  return (
    <main className="md-image-studio" dir={direction}>
      <header className="md-image-studio-header">
        <button type="button" onClick={onBack}>‹ {copy.back}</button>
        <span>MASS <b>DIAMOND</b></span>
      </header>
      <section className="md-image-studio-content">
        <div className="md-image-studio-intro">
          <span className="md-workspace-kicker">MASS DIAMOND · CREATIVE</span>
          <h1>{copy.title}</h1>
          <p>{copy.subtitle}</p>
          <p className="md-image-studio-note">{copy.note}</p>
        </div>
        <form className="md-image-studio-form" onSubmit={generate}>
          <label>
            <span>{copy.prompt}</span>
            <textarea value={prompt} maxLength={1000} rows={4} placeholder={copy.placeholder} onChange={(event) => setPrompt(event.target.value)} />
          </label>
          <div className="md-image-studio-options">
            <span>{copy.ratio}</span>
            <div role="group" aria-label={copy.ratio}>
              {RATIOS.map((ratio) => <button key={ratio} type="button" className={aspectRatio === ratio ? "active" : ""} onClick={() => setAspectRatio(ratio)} aria-pressed={aspectRatio === ratio}>{ratio}</button>)}
            </div>
          </div>
          {error && <p className="md-image-studio-error" role="alert">{error}</p>}
          <button className="md-image-studio-create" type="submit" disabled={loading}>{loading ? copy.creating : imageDataUrl ? copy.retry : copy.create}</button>
        </form>
        <div className="md-image-studio-result">
          {loading ? <div className="md-image-studio-loading" role="status">{copy.creating}<i /></div>
            : imageDataUrl ? <><img src={imageDataUrl} alt={prompt} /><a href={imageDataUrl} download="mass-diamond-image.png">{copy.download}</a></>
            : <div className="md-image-studio-empty"><span>✧</span><p>{isPersian ? "تصویر ساخته‌شده اینجا نمایش داده می‌شود." : "Your generated image will appear here."}</p></div>}
        </div>
      </section>
    </main>
  );
}
