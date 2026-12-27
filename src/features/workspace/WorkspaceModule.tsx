import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../../lib/supabase";
import { useI18n } from "../../i18n/I18nProvider";
import {
  createWorkspaceRecordInput,
  WORKSPACE_FIELD_KEYS,
  workspaceRecordToPrompt,
  type WorkspaceDomain,
} from "./recordSchema";

type WorkspaceRecord = {
  id: string;
  domain: WorkspaceDomain;
  title: string;
  status: "draft" | "active" | "archived";
  payload: Record<string, string>;
  created_at: string;
  updated_at: string;
};

type Props = {
  domain: WorkspaceDomain;
  onBack: () => void;
  onAskAI: (prompt: string) => void;
};

const DOMAIN_COPY: Record<WorkspaceDomain, {
  fa: { title: string; subtitle: string; titleLabel: string; save: string; update: string; newItem: string; ask: string };
  en: { title: string; subtitle: string; titleLabel: string; save: string; update: string; newItem: string; ask: string };
}> = {
  education: {
    fa: { title: "آموزش و یادگیری", subtitle: "برنامه‌ها و مسیرهای یادگیری خودت را ثبت و پیگیری کن.", titleLabel: "عنوان برنامه", save: "ذخیره برنامه", update: "ذخیره تغییرات", newItem: "برنامه جدید", ask: "از هوش مصنوعی کمک بگیر" },
    en: { title: "Education & Learning", subtitle: "Save and track your learning plans.", titleLabel: "Plan title", save: "Save plan", update: "Save changes", newItem: "New plan", ask: "Ask AI for help" },
  },
  trade: {
    fa: { title: "تجارت جهانی", subtitle: "محصول، بازار هدف و سرنخ‌های تأمین‌کننده را در یک جا نگه دار.", titleLabel: "عنوان پرونده تجارت", save: "ذخیره پرونده", update: "ذخیره تغییرات", newItem: "پرونده جدید", ask: "تحلیل با هوش مصنوعی" },
    en: { title: "Global Trade", subtitle: "Keep products, target markets and supplier leads together.", titleLabel: "Trade record title", save: "Save record", update: "Save changes", newItem: "New record", ask: "Analyze with AI" },
  },
  marketplace: {
    fa: { title: "بازارگاه من", subtitle: "پیش‌نویس کالاها و آگهی‌های خودت را مدیریت کن.", titleLabel: "نام کالا یا آگهی", save: "ذخیره پیش‌نویس", update: "ذخیره تغییرات", newItem: "آگهی جدید", ask: "بهبود آگهی با هوش مصنوعی" },
    en: { title: "My Marketplace", subtitle: "Manage your product and listing drafts.", titleLabel: "Product or listing title", save: "Save draft", update: "Save changes", newItem: "New listing", ask: "Improve listing with AI" },
  },
  business: {
    fa: { title: "مدیریت کسب‌وکار", subtitle: "اهداف، مشتریان، بودجه و یادداشت‌های اجرایی را ثبت کن.", titleLabel: "نام کسب‌وکار یا پروژه", save: "ذخیره پرونده", update: "ذخیره تغییرات", newItem: "پرونده جدید", ask: "بررسی با مشاور هوشمند" },
    en: { title: "Business Workspace", subtitle: "Track objectives, customers, budgets and operating notes.", titleLabel: "Business or project name", save: "Save record", update: "Save changes", newItem: "New record", ask: "Review with AI advisor" },
  },
  real_estate: {
    fa: { title: "املاک", subtitle: "اطلاعات ملک‌ها و فرصت‌های مورد بررسی را ذخیره کن.", titleLabel: "عنوان ملک", save: "ذخیره ملک", update: "ذخیره تغییرات", newItem: "ملک جدید", ask: "تحلیل ملک با هوش مصنوعی" },
    en: { title: "Real Estate", subtitle: "Save property details and opportunities you are researching.", titleLabel: "Property title", save: "Save property", update: "Save changes", newItem: "New property", ask: "Analyze with AI" },
  },
  advertising: {
    fa: { title: "استودیوی تبلیغات", subtitle: "ایده‌ها و پیش‌نویس کمپین‌ها را مدیریت کن؛ انتشار واقعی از این صفحه انجام نمی‌شود.", titleLabel: "نام کمپین", save: "ذخیره پیش‌نویس", update: "ذخیره تغییرات", newItem: "کمپین جدید", ask: "تکمیل کمپین با هوش مصنوعی" },
    en: { title: "Advertising Studio", subtitle: "Manage campaign ideas and drafts; this workspace does not publish ads.", titleLabel: "Campaign name", save: "Save draft", update: "Save changes", newItem: "New campaign", ask: "Build campaign with AI" },
  },
};

const FIELD_LABELS: Record<WorkspaceDomain, Record<string, [string, string]>> = {
  education: {
    subject: ["موضوع", "Subject"], level: ["سطح فعلی", "Current level"], goal: ["هدف یادگیری", "Learning goal"], deadline: ["زمان‌بندی", "Target date"],
  },
  trade: {
    product: ["محصول", "Product"], target_market: ["بازار هدف / کشور", "Target market / country"], supplier: ["تأمین‌کننده", "Supplier"], price: ["قیمت و ارز", "Price and currency"], minimum_order: ["حداقل سفارش", "Minimum order"], source_url: ["لینک منبع", "Source URL"], notes: ["یادداشت‌ها", "Notes"],
  },
  marketplace: {
    category: ["دسته‌بندی", "Category"], price: ["قیمت", "Price"], currency: ["واحد پول", "Currency"], quantity: ["موجودی", "Quantity"], location: ["موقعیت", "Location"], description: ["توضیحات آگهی", "Listing description"],
  },
  business: {
    industry: ["حوزه فعالیت", "Industry"], objective: ["هدف اصلی", "Main objective"], customer: ["مشتری هدف", "Target customer"], budget: ["بودجه", "Budget"], notes: ["یادداشت‌ها", "Notes"],
  },
  real_estate: {
    property_type: ["نوع ملک", "Property type"], location: ["موقعیت", "Location"], price: ["قیمت درخواستی", "Asking price"], area: ["متراژ", "Area"], source_url: ["لینک آگهی یا منبع", "Listing or source URL"], notes: ["یادداشت‌ها", "Notes"],
  },
  advertising: {
    product: ["محصول یا خدمت", "Product or service"], audience: ["مخاطب هدف", "Target audience"], platform: ["کانال تبلیغاتی", "Ad platform"], budget: ["بودجه فرضی", "Planned budget"], objective: ["هدف کمپین", "Campaign objective"], ad_copy: ["متن تبلیغ", "Ad copy"],
  },
};

const FIELD_PLACEHOLDERS: Record<string, string> = {
  source_url: "https://...",
  price: "مثلاً 250 USD",
  budget: "مثلاً 100 USD",
};

export default function WorkspaceModule({ domain, onBack, onAskAI }: Props) {
  const { language, direction } = useI18n();
  const isPersian = language === "fa" || language === "ar";
  const copy = DOMAIN_COPY[domain][isPersian ? "fa" : "en"];
  const fieldKeys = WORKSPACE_FIELD_KEYS[domain];
  const emptyFields = useMemo(() => Object.fromEntries(fieldKeys.map((key) => [key, ""])), [fieldKeys]);
  const [records, setRecords] = useState<WorkspaceRecord[]>([]);
  const [title, setTitle] = useState("");
  const [fields, setFields] = useState<Record<string, string>>(emptyFields);
  const [editing, setEditing] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const labels = isPersian
    ? { back: "بازگشت", private: "پرونده‌ها فقط برای حساب خودت قابل مشاهده‌اند. آگهی عمومی، پرداخت و انتشار تبلیغ هنوز فعال نیست.", saved: "پرونده‌های ذخیره‌شده", empty: "هنوز موردی ثبت نکرده‌ای.", delete: "حذف", cancel: "انصراف", loading: "در حال بارگذاری…", failed: "ذخیره یا دریافت اطلاعات انجام نشد. دوباره تلاش کن.", titleRequired: "عنوان و دست‌کم یک فیلد را تکمیل کن.", deleteConfirm: "این پرونده برای همیشه حذف شود؟" }
    : { back: "Back", private: "Records are private to your account. Public listings, payments and ad publishing are not enabled yet.", saved: "Saved records", empty: "Nothing saved yet.", delete: "Delete", cancel: "Cancel", loading: "Loading…", failed: "Could not load or save your data. Try again.", titleRequired: "Enter a title and at least one detail.", deleteConfirm: "Delete this record permanently?" };

  const loadRecords = useCallback(async () => {
    setLoading(true);
    setError("");
    const { data, error: queryError } = await supabase
      .from("workspace_records")
      .select("id, domain, title, status, payload, created_at, updated_at")
      .eq("domain", domain)
      .order("updated_at", { ascending: false })
      .limit(100);
    if (queryError) {
      setError(labels.failed);
      setRecords([]);
    } else {
      setRecords((data ?? []) as WorkspaceRecord[]);
    }
    setLoading(false);
  }, [domain, labels.failed]);

  useEffect(() => { void loadRecords(); }, [loadRecords]);

  const resetForm = () => {
    setEditing(null);
    setTitle("");
    setFields(emptyFields);
    setError("");
  };

  const saveRecord = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const input = createWorkspaceRecordInput(domain, title, fields);
    if (!input) {
      setError(labels.titleRequired);
      return;
    }
    setSaving(true);
    setError("");
    const query = editing
      ? supabase.from("workspace_records").update(input).eq("id", editing)
      : supabase.from("workspace_records").insert(input);
    const { error: saveError } = await query;
    setSaving(false);
    if (saveError) {
      setError(labels.failed);
      return;
    }
    resetForm();
    await loadRecords();
  };

  const editRecord = (record: WorkspaceRecord) => {
    setEditing(record.id);
    setTitle(record.title);
    setFields({ ...emptyFields, ...record.payload });
    setError("");
  };

  const deleteRecord = async (id: string) => {
    if (!window.confirm(labels.deleteConfirm)) return;
    const { error: deleteError } = await supabase.from("workspace_records").delete().eq("id", id);
    if (deleteError) setError(labels.failed);
    else {
      if (editing === id) resetForm();
      await loadRecords();
    }
  };

  const askAboutRecord = (record: WorkspaceRecord) => {
    onAskAI(workspaceRecordToPrompt(domain, record));
  };

  return (
    <main className="md-workspace" dir={direction}>
      <header className="md-workspace-header">
        <button type="button" className="md-workspace-back" onClick={onBack}>‹ {labels.back}</button>
        <span className="md-workspace-brand">MASS <b>DIAMOND</b></span>
        <span className="md-workspace-domain">{copy.title}</span>
      </header>
      <section className="md-workspace-content">
        <div className="md-workspace-intro">
          <span className="md-workspace-kicker">MASS DIAMOND · WORKSPACE</span>
          <h1>{copy.title}</h1>
          <p>{copy.subtitle}</p>
          <p className="md-workspace-private">{labels.private}</p>
        </div>

        <div className="md-workspace-grid">
          <section className="md-workspace-panel">
            <div className="md-workspace-panel-heading">
              <h2>{editing ? copy.update : copy.newItem}</h2>
              {editing && <button type="button" onClick={resetForm}>{labels.cancel}</button>}
            </div>
            <form onSubmit={saveRecord}>
              <label className="md-workspace-field">
                <span>{copy.titleLabel}</span>
                <input value={title} maxLength={120} onChange={(event) => setTitle(event.target.value)} required />
              </label>
              <div className="md-workspace-fields">
                {fieldKeys.map((key) => {
                  const [faLabel, enLabel] = FIELD_LABELS[domain][key] ?? [key, key];
                  const isLong = ["description", "notes", "ad_copy", "goal", "objective"].includes(key);
                  return <label className="md-workspace-field" key={key}>
                    <span>{isPersian ? faLabel : enLabel}</span>
                    {isLong
                      ? <textarea value={fields[key] ?? ""} maxLength={1500} rows={3} onChange={(event) => setFields((current) => ({ ...current, [key]: event.target.value }))} />
                      : <input value={fields[key] ?? ""} maxLength={1500} placeholder={FIELD_PLACEHOLDERS[key] ?? ""} onChange={(event) => setFields((current) => ({ ...current, [key]: event.target.value }))} />}
                  </label>;
                })}
              </div>
              {error && <p className="md-workspace-error" role="alert">{error}</p>}
              <button className="md-workspace-primary" type="submit" disabled={saving}>{saving ? labels.loading : editing ? copy.update : copy.save}</button>
            </form>
          </section>

          <section className="md-workspace-panel md-workspace-records">
            <div className="md-workspace-panel-heading">
              <h2>{labels.saved}</h2>
              <span>{records.length}</span>
            </div>
            {loading ? <p className="md-workspace-empty">{labels.loading}</p> : records.length === 0 ? <p className="md-workspace-empty">{labels.empty}</p> : (
              <div className="md-workspace-record-list">
                {records.map((record) => (
                  <article className="md-workspace-record" key={record.id}>
                    <div className="md-workspace-record-top">
                      <strong>{record.title}</strong>
                      <span>{new Date(record.updated_at).toLocaleDateString(isPersian ? "fa-IR" : "en-GB")}</span>
                    </div>
                    <dl>
                      {Object.entries(record.payload).slice(0, 4).map(([key, value]) => {
                        const [faLabel, enLabel] = FIELD_LABELS[domain][key] ?? [key, key];
                        return <div key={key}><dt>{isPersian ? faLabel : enLabel}</dt><dd>{value}</dd></div>;
                      })}
                    </dl>
                    <div className="md-workspace-record-actions">
                      <button type="button" onClick={() => askAboutRecord(record)}>{copy.ask}</button>
                      <button type="button" onClick={() => editRecord(record)}>{isPersian ? "ویرایش" : "Edit"}</button>
                      <button type="button" onClick={() => void deleteRecord(record.id)}>{labels.delete}</button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      </section>
    </main>
  );
}
