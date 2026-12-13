import type { SupabaseClient } from "@supabase/supabase-js";
import QRCode from "qrcode";
import { languageTags, parseLocale, type Locale } from "./i18n/locale";
import { localized } from "./i18n/localized";
import { messages, type Messages } from "./i18n/messages";
import {
  summarizeRegistration,
  type Details,
  type SummaryOptions,
  type SummaryRow,
} from "./registration-summary";

/*
 * 確認信：報名、修改、取消成功後，各寄一封到該筆報名的 Email（一位一封；Email 是空的就不寄）。
 * 信件用報名語言，內容與完成頁、查詢頁的報名資料清單相同（summarizeRegistration）。
 * 寄信失敗不影響報名，只記在寄信紀錄（email_logs）。
 * 開始寄信、寫回結果都由資料庫函式負責，只開放給網站伺服器（createServiceClient）。
 */

/** 確認信的類型：報名、修改、取消，以及後台重寄（#18）。與資料庫 email_logs_kind_valid 用同一組代碼。 */
export type EmailKind = "registered" | "updated" | "cancelled" | "resent";

/** 信裡內嵌的圖片（LINE 群組的 QR Code）。HTML 用 cid:<contentId> 顯示；content 是 base64。 */
export type EmailAttachment = { filename: string; content: string; contentId: string };

/** idempotencyKey：Resend 24 小時內看到同一個編號、同樣內容就不再寄（重送同一次送出時用）。 */
export type EmailMessage = {
  to: string;
  subject: string;
  html: string;
  text: string;
  attachments?: EmailAttachment[];
  idempotencyKey?: string;
};

export type SendResult = { ok: true; id: string | null } | { ok: false; error: string };

/** 實際寄信的方式。正式環境用 Resend（createResendSender），測試換成不寄信的假的。 */
export type SendEmail = (message: EmailMessage) => Promise<SendResult>;

// 資料庫卡住時不能一直等：寄信的工作被平台停掉，寄信紀錄就會停在寄送中。
const DATABASE_TIMEOUT_MS = 10_000;
// 寫回寄送結果失敗時（例如資料庫暫時沒回應）再試幾次、每次等多久。只重試寫回，不重寄信。
const FINISH_RETRY_DELAYS_MS = [500, 2_000];

/**
 * 寄一封確認信，並記在寄信紀錄。不丟出例外：寄信失敗或出錯時記下失敗，報名照樣成功。
 * 回傳 skipped 表示不寄（見 begin_confirmation_email）。
 * siteUrl 有值時，信裡附上「查詢我的報名」的連結。
 * submissionKey 是這次送出的送出編號：重送同一次送出時，同一個編號只寄一封（取消沒有編號，另外只寄一次）。
 * 伺服器日誌只記寄信紀錄的編號，不記錯誤內容：錯誤可能含收件地址或姓名，清除個資時清不到日誌。
 * 錯誤內容只寫進寄信紀錄，由 finish_email_log 依清除個資的狀態決定要不要留。
 */
export async function sendConfirmationEmail(
  supabase: SupabaseClient,
  registrationId: string,
  kind: EmailKind,
  send: SendEmail,
  siteUrl?: string,
  submissionKey?: string,
): Promise<"sent" | "failed" | "skipped"> {
  let logId: string | undefined;
  let result: SendResult;
  try {
    const begun = await supabase
      .rpc("begin_confirmation_email", {
        p_registration_id: registrationId,
        p_kind: kind,
        p_submission_key: submissionKey ?? null,
      })
      .abortSignal(AbortSignal.timeout(DATABASE_TIMEOUT_MS));
    if (begun.error) throw begun.error;
    const { log_id, registration } = begun.data as { log_id?: string; registration?: EmailRow };
    if (!log_id || !registration) return "skipped";
    logId = log_id;

    const locale = parseLocale(registration.locale);
    const t = messages[locale];
    const details = detailsOf(registration, locale);
    const registrationNumber = registration.registration_number;
    const summary = summarizeRegistration(details, optionsOf(registration, locale), t, {
      done: true,
      registrationNumber,
    });
    const lookupUrl = siteUrl ? new URL("/lookup", siteUrl).toString() : undefined;
    const content = await confirmationEmail(
      kind,
      details.name,
      registrationNumber,
      summary,
      // 資料庫還是舊版（還沒給年度大會資料）時不寫摘要，信照常寄出。
      kind === "cancelled" || !registration.conference
        ? null
        : headerOf(registration, registration.conference, details, locale, t),
      kind === "cancelled" ? [] : lineGroupsOf(registration, details, locale, t),
      t,
      lookupUrl,
    );
    result = await send({
      to: registration.email,
      ...content,
      // 寄信紀錄記成失敗、其實 Resend 已收下（回應斷掉）時，重送同一次送出不會再寄一封。
      ...(submissionKey ? { idempotencyKey: `${kind}/${submissionKey}` } : {}),
    });
  } catch (error) {
    if (!logId) {
      // 還沒開始寄信、也沒有寄信紀錄。資料庫的錯誤訊息可能帶出報名資料，所以只記錯誤代碼。
      const code = (error as { code?: unknown } | null)?.code;
      console.error("confirmation email not started", {
        registrationId,
        kind,
        code: typeof code === "string" ? code : error instanceof Error ? error.name : "unknown",
      });
      return "failed";
    }
    result = { ok: false, error: error instanceof Error ? error.message : String(error) };
  }

  if (!(await finishEmailLog(supabase, logId, result))) {
    // 寄信紀錄會停在寄送中；這時看 Resend 後台的紀錄才知道有沒有寄出。
    console.error("finish_email_log failed", { logId, sent: result.ok });
  }
  if (!result.ok) console.error("confirmation email failed", { logId });
  return result.ok ? "sent" : "failed";
}

/** 寫回寄送結果，失敗時有限次重試。重複寫回不會蓋掉第一次的結果（見 finish_email_log）。 */
async function finishEmailLog(supabase: SupabaseClient, logId: string, result: SendResult): Promise<boolean> {
  for (let attempt = 0; ; attempt++) {
    const { error } = await supabase
      .rpc("finish_email_log", {
        p_log_id: logId,
        p_sent: result.ok,
        p_error: result.ok ? null : result.error,
        p_provider_message_id: result.ok ? result.id : null,
      })
      .abortSignal(AbortSignal.timeout(DATABASE_TIMEOUT_MS));
    if (!error) return true;
    if (attempt >= FINISH_RETRY_DELAYS_MS.length) return false;
    await new Promise((resolve) => setTimeout(resolve, FINISH_RETRY_DELAYS_MS[attempt]));
  }
}

/** 信開頭的摘要：一句話與幾行重點，最後一行（大會時間）特別標出來。 */
type Header = { heading: string; rows: SummaryRow[]; highlight: SummaryRow };

/** 一個要給她的 LINE 群組。contentId 是 QR Code 圖片在信裡的編號。 */
type LineGroup = { hint: string; name: string; url: string; contentId: string };

/** QR Code 圖片的設定。用 PNG：多數郵件 App 不顯示 SVG。 */
export const QR_OPTIONS = { type: "png", width: 240, margin: 2, errorCorrectionLevel: "M" } as const;

/** 紅字：自備物品。 */
const SUPPLIES_COLOR = "#c00";

/**
 * 確認信的主旨與內容（HTML 與純文字兩個版本）。
 * 順序：開頭摘要、自備物品提醒、LINE 群組、報名資料表（報名編號放在最前面，和完成頁一樣）、查詢說明。
 * 選了的課程有自備物品時（取消信除外），開頭摘要後面用紅字提醒，資料表的課名下面也標出。
 */
async function confirmationEmail(
  kind: EmailKind,
  name: string,
  registrationNumber: string | null,
  { rows, courses, extraRows }: ReturnType<typeof summarizeRegistration>,
  header: Header | null,
  lineGroups: LineGroup[],
  t: Messages,
  lookupUrl: string | undefined,
): Promise<Omit<EmailMessage, "to">> {
  // 取消信只列課名，不提自備物品，免得她以為還要到場。
  const cancelled = kind === "cancelled";
  const allRows: (SummaryRow & { supplies?: string })[] = [
    ...(registrationNumber ? [{ label: t.register.done.registrationNumberLabel, value: registrationNumber }] : []),
    ...rows,
    ...courses.map(({ session, course, supplies }) => ({
      label: session,
      value: course,
      ...(supplies && !cancelled ? { supplies } : {}),
    })),
    ...extraRows,
  ];
  const supplies =
    cancelled
      ? []
      : courses.flatMap(({ course, supplies }) => (supplies ? [{ label: course, value: supplies }] : []));
  const suppliesLine = (supplies: string) => `${t.register.suppliesLabel}${t.email.labelSeparator}${supplies}`;
  const greeting = t.email.greeting(name.trim());
  const intro = t.email.intros[kind];

  const line = ({ label, value }: SummaryRow) => `${label}${t.email.labelSeparator}${value}`;

  const text = [
    greeting,
    "",
    ...(header
      ? [header.heading, "", ...header.rows.map((row) => `• ${line(row)}`), `★ ${line(header.highlight)}`, ""]
      : []),
    ...(supplies.length > 0 ? [t.email.suppliesReminder, ...supplies.map((row) => `• ${line(row)}`), ""] : []),
    // 連結單獨一行：有些郵件 App 會把緊接在後面的中文也當成連結的一部分。
    ...lineGroups.flatMap((group) => [group.hint, group.name, group.url, ""]),
    ...(lineGroups.length > 0 ? [t.email.lineGroups.scanHint, ""] : []),
    intro,
    "",
    ...allRows.flatMap(({ label, value, supplies }) => [
      `${label}${t.email.labelSeparator}${value}`,
      ...(supplies ? [`  ${suppliesLine(supplies)}`] : []),
    ]),
    "",
    t.email.lookupHint,
    ...(lookupUrl ? [lookupUrl] : []),
    "",
    t.email.footer,
  ].join("\n");

  const cell = "padding:4px 12px 4px 0;vertical-align:top;text-align:left";
  const html = `<!doctype html>
<html><body style="font-family:sans-serif;font-size:16px;line-height:1.6;color:#222">
<p>${escapeHtml(greeting)}</p>
${
  header
    ? `<p>${escapeHtml(header.heading)}</p>
<p>${header.rows.map((row) => `• ${escapeHtml(line(row))}`).join("<br>\n")}<br>
<strong>★ ${escapeHtml(line(header.highlight))}</strong></p>
`
    : ""
}${
  supplies.length > 0
    ? `<p style="color:${SUPPLIES_COLOR};font-weight:bold">${escapeHtml(t.email.suppliesReminder)}<br>
${supplies.map((row) => `• ${escapeHtml(line(row))}`).join("<br>\n")}</p>
`
    : ""
}${lineGroups
    .map(
      (group) => `<p>${escapeHtml(group.hint)}<br>
<a href="${escapeHtml(group.url)}">${escapeHtml(group.name)}</a><br>
<img src="cid:${group.contentId}" width="${QR_OPTIONS.width}" height="${QR_OPTIONS.width}" alt="${escapeHtml(t.email.lineGroups.qrAlt(group.name))}"></p>
`,
    )
    .join("")}${lineGroups.length > 0 ? `<p style="color:#666;font-size:14px">${escapeHtml(t.email.lineGroups.scanHint)}</p>\n` : ""}<p>${escapeHtml(intro)}</p>
<table style="border-collapse:collapse;margin:16px 0">
${allRows
  .map(
    ({ label, value, supplies }) =>
      `<tr><th style="${cell};white-space:nowrap">${escapeHtml(label)}</th><td style="${cell}">${escapeHtml(value)}${
        supplies ? `<br><span style="color:${SUPPLIES_COLOR};font-weight:bold">${escapeHtml(suppliesLine(supplies))}</span>` : ""
      }</td></tr>`,
  )
  .join("\n")}
</table>
<p>${escapeHtml(t.email.lookupHint)}${
    lookupUrl ? `<br><a href="${escapeHtml(lookupUrl)}">${escapeHtml(t.email.lookupLink)}</a>` : ""
  }</p>
<p style="color:#666;font-size:14px">${escapeHtml(t.email.footer)}</p>
</body></html>`;

  const attachments = await Promise.all(
    lineGroups.map(async ({ url, contentId }) => ({
      filename: `${contentId}.png`,
      content: (await QRCode.toBuffer(url, QR_OPTIONS)).toString("base64"),
      contentId,
    })),
  );
  return { subject: t.email.subjects[kind], html, text, ...(attachments.length > 0 ? { attachments } : {}) };
}

const TAIPEI = "Asia/Taipei";

/** 開頭摘要：年度、教堂、報名時間（台北時間）、支聯會／支會、大會時間。 */
function headerOf(
  row: EmailRow,
  conference: NonNullable<EmailRow["conference"]>,
  details: Details,
  locale: Locale,
  t: Messages,
): Header {
  const venue = localized(row.venue, "name", locale);
  const { summary } = t.email;
  return {
    heading: summary.heading(conference.year, venue),
    rows: [
      { label: summary.registeredAt, value: formatDateTime(new Date(row.created_at), locale) },
      { label: summary.venue, value: venue },
      { label: summary.stakeAndWard, value: `${details.stakeName}${summary.pairSeparator}${details.wardName}` },
    ],
    highlight: { label: summary.conferenceTime, value: conferenceTime(conference, locale) },
  };
}

function formatDateTime(moment: Date, locale: Locale): string {
  return new Intl.DateTimeFormat(languageTags[locale], {
    timeZone: TAIPEI,
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(moment);
}

/** 「2027年1月16日（星期六）上午9:00 – 下午3:00」；英文是「Saturday, January 16, 2027 9:00 AM – 3:00 PM」。沒填時間只寫日期。 */
function conferenceTime(conference: NonNullable<EmailRow["conference"]>, locale: Locale): string {
  const tag = languageTags[locale];
  // 大會日期是日曆上的一天，不是時間點：取台灣時間中午，換時區也不會跑到前後一天。
  const day = new Date(`${conference.conference_date}T12:00:00+08:00`);
  const date =
    locale === "en"
      ? new Intl.DateTimeFormat(tag, { timeZone: TAIPEI, weekday: "long", year: "numeric", month: "long", day: "numeric" }).format(day)
      : `${new Intl.DateTimeFormat(tag, { timeZone: TAIPEI, year: "numeric", month: "long", day: "numeric" }).format(day)}（${new Intl.DateTimeFormat(tag, { timeZone: TAIPEI, weekday: "long" }).format(day)}）`;
  const at = (time: string) =>
    new Intl.DateTimeFormat(tag, { timeZone: TAIPEI, hour: "numeric", minute: "2-digit" }).format(
      new Date(`${conference.conference_date}T${time.slice(0, 5)}:00+08:00`),
    );
  if (!conference.start_time) return date;
  // 中文日期以「）」結尾，後面不必空格。
  const time = conference.end_time ? `${at(conference.start_time)} – ${at(conference.end_time)}` : at(conference.start_time);
  return `${date}${locale === "en" ? " " : ""}${time}`;
}

/**
 * 她那間教堂的 LINE 群組（GLOSSARY「服務意願」）：勾了任一項服務（前一天準備、中翻英翻譯、當天接待、活動後復原）
 * 給志工群組，有選聲部給即席唱詩班群組。
 * 教堂沒填連結就不給那一個。
 */
function lineGroupsOf(row: EmailRow, details: Details, locale: Locale, t: Messages): LineGroup[] {
  const venue = localized(row.venue, "name", locale);
  const { lineGroups } = t.email;
  const groups: LineGroup[] = [];
  if (details.services.length > 0 && row.venue.volunteer_line_url) {
    groups.push({
      hint: lineGroups.volunteerHint,
      name: lineGroups.volunteerName(venue),
      url: row.venue.volunteer_line_url,
      contentId: "line-volunteer",
    });
  }
  if (details.choirPart && row.venue.choir_line_url) {
    groups.push({
      hint: lineGroups.choirHint,
      name: lineGroups.choirName(venue),
      url: row.venue.choir_line_url,
      contentId: "line-choir",
    });
  }
  return groups;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** begin_confirmation_email 回傳的報名資料。 */
type EmailRow = {
  name: string;
  phone: string | null;
  registration_number: string | null;
  email: string;
  line_id: string | null;
  stake_id: string;
  ward_id: string;
  venue_id: string;
  course_ids: string[];
  lunch_option_id: string | null;
  choir_part: string | null;
  services: string[];
  printed_handbook: boolean;
  role: string;
  locale: string;
  /** 報名時間。 */
  created_at: string;
  /** 舊版資料庫沒有這一項（見 confirmationEmail）。 */
  conference?: { year: number; conference_date: string; start_time: string | null; end_time: string | null };
  stake_name_zh: string;
  stake_name_en: string;
  ward_name_zh: string;
  ward_name_en: string;
  venue: {
    name_zh: string;
    name_en: string;
    volunteer_line_url: string | null;
    choir_line_url: string | null;
    sessions: {
      id: string;
      name_zh: string;
      name_en: string;
      /** 說明就是自備物品；舊版資料庫沒有這兩項。 */
      courses: { id: string; title_zh: string; title_en: string; description_zh?: string; description_en?: string }[];
    }[];
    lunch_options: { id: string; name_zh: string; name_en: string }[];
  };
};

/** 她報名的場地的名稱，依語言挑好。支聯會、支會的名稱放在 Details 裡（detailsOf），這裡不用。 */
function optionsOf(row: EmailRow, locale: Locale): SummaryOptions {
  const { venue } = row;
  return {
    venues: [
      {
        id: row.venue_id,
        name: localized(venue, "name", locale),
        sessions: venue.sessions.map((session) => ({
          name: localized(session, "name", locale),
          courses: session.courses.map((course) => ({
            id: course.id,
            name: localized(course, "title", locale),
            description: localized(
              { description_zh: course.description_zh ?? "", description_en: course.description_en ?? "" },
              "description",
              locale,
            ),
          })),
        })),
        lunchOptions: venue.lunch_options.map((lunch) => ({ id: lunch.id, name: localized(lunch, "name", locale) })),
      },
    ],
    stakes: [],
  };
}

function detailsOf(row: EmailRow, locale: Locale): Details {
  return {
    name: row.name,
    phone: row.phone,
    noPhone: row.phone === null,
    email: row.email,
    lineId: row.line_id,
    stakeId: row.stake_id,
    wardId: row.ward_id,
    venueId: row.venue_id,
    courseIds: row.course_ids,
    lunchOptionId: row.lunch_option_id,
    choirPart: row.choir_part,
    services: row.services,
    printedHandbook: row.printed_handbook,
    role: row.role,
    // 報名後支聯會、支會可能已停用，不在報名表的選項裡，所以名稱由資料庫給。
    stakeName: localized(row, "stake_name", locale),
    wardName: localized(row, "ward_name", locale),
  };
}

const RESEND_TIMEOUT_MS = 10_000;

/**
 * 用 Resend 寄信。API key（RESEND_API_KEY）與寄件人（EMAIL_FROM）只放在伺服器的環境變數；
 * 沒設定時不寄，回傳失敗，寄信紀錄會記下原因。
 */
export function createResendSender(
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): SendEmail {
  return async ({ to, subject, html, text, attachments, idempotencyKey }) => {
    const apiKey = env.RESEND_API_KEY;
    const from = env.EMAIL_FROM;
    if (!apiKey || !from) return { ok: false, error: "RESEND_API_KEY or EMAIL_FROM not set" };
    const response = await fetchImpl("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
        ...(idempotencyKey ? { "idempotency-key": idempotencyKey } : {}),
      },
      body: JSON.stringify({
        from,
        to: [to],
        subject,
        html,
        text,
        // 內嵌圖片：HTML 裡的 cid:<content_id> 顯示這張圖，不必連到外部的 QR Code 服務。
        ...(attachments?.length
          ? {
              attachments: attachments.map(({ filename, content, contentId }) => ({
                filename,
                content,
                content_id: contentId,
              })),
            }
          : {}),
      }),
      // Resend 卡住時不能一直等：寄信的工作被平台停掉，寄信紀錄就會停在寄送中，看不出失敗。
      signal: AbortSignal.timeout(RESEND_TIMEOUT_MS),
    });
    const body = (await response.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!response.ok) return { ok: false, error: `${response.status} ${body.message ?? response.statusText}` };
    return { ok: true, id: body.id ?? null };
  };
}
