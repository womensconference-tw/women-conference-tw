import type { SupabaseClient } from "@supabase/supabase-js";
import type { TransactionSql } from "postgres";
import QRCode from "qrcode";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { adminClient, anonClient, databaseClient, must, serverClient } from "../../test/supabase";
import {
  createResendSender,
  QR_OPTIONS,
  sendConfirmationEmail,
  type EmailMessage,
  type SendEmail,
} from "./confirmation-email";
import type { Locale } from "./i18n/locale";
import { submitRegistration, updateRegistration, type RegistrationInput } from "./registration";

const admin = adminClient();
const DAY = 24 * 60 * 60 * 1000;
const VOLUNTEER_URL = "https://line.me/R/ti/g/WQGIYmZRaj";
const CHOIR_URL = "https://line.me/R/ti/g/Vf76re_K2L";
const OTHER_VOLUNTEER_URL = "https://line.me/R/ti/g/bpNETvzSHQ";
const OTHER_CHOIR_URL = "https://line.me/R/ti/g/zEJaMRvqH-";

let previousCurrentIds: string[] = [];
let conferenceId: string | undefined;
let stakeId: string | undefined;
let venueId: string;
let wardId: string;
let sessionId: string;
let courseId: string;
let otherCourseId: string;

// 每個測試都有一個報名中的 2099 年度大會：一個場地、一個場次兩門課、一個支聯會一個支會。
beforeEach(async () => {
  const current = must(await admin.from("conferences").select("id").eq("is_current", true));
  previousCurrentIds = current.map((row) => row.id);
  must(await admin.from("conferences").update({ is_current: false }).eq("is_current", true));

  const now = Date.now();
  conferenceId = must(
    await admin
      .from("conferences")
      .insert({
        year: 2099,
        conference_date: "2099-05-15",
        announce_at: new Date(now - 2 * DAY).toISOString(),
        registration_opens_at: new Date(now + DAY / 2).toISOString(),
        registration_closes_at: new Date(now + DAY).toISOString(),
        is_current: true,
      })
      .select("id")
      .single(),
  ).id;
  venueId = must(
    await admin
      .from("venues")
      .insert({ region: "north", conference_id: conferenceId, name_zh: "台北金華教堂", name_en: "Taipei Jinhua Chapel" })
      .select("id")
      .single(),
  ).id;
  // 另一間教堂的群組連結不該出現在報名金華教堂的人的信裡。
  must(
    await admin.from("venues").insert({
      region: "south",
      conference_id: conferenceId,
      name_zh: "鳥松教堂",
      volunteer_line_url: OTHER_VOLUNTEER_URL,
      choir_line_url: OTHER_CHOIR_URL,
    }),
  );
  sessionId = must(
    await admin
      .from("sessions")
      .insert({ conference_id: conferenceId, venue_id: venueId, position: 1, name_zh: "第一場 10:00", name_en: "Session 1, 10:00" })
      .select("id")
      .single(),
  ).id;
  courseId = must(
    await admin
      .from("courses")
      .insert({ conference_id: conferenceId, session_id: sessionId, position: 1, title_zh: "家譜入門", title_en: "Family history basics" })
      .select("id")
      .single(),
  ).id;
  otherCourseId = must(
    await admin
      .from("courses")
      .insert({ conference_id: conferenceId, session_id: sessionId, position: 2, title_zh: "插花", title_en: "Flower arranging" })
      .select("id")
      .single(),
  ).id;
  stakeId = must(
    await admin
      .from("stakes")
      .insert({ position: 1, region: "north", name_zh: "測試台北支聯會", name_en: "Test Taipei Stake" })
      .select("id")
      .single(),
  ).id;
  wardId = must(
    await admin
      .from("wards")
      .insert({ stake_id: stakeId, name_zh: "測試新店支會", name_en: "Test Xindian Ward" })
      .select("id")
      .single(),
  ).id;
  // 場次與課程建好之後才開放報名。
  must(
    await admin
      .from("conferences")
      .update({ registration_opens_at: new Date(now - DAY).toISOString() })
      .eq("id", conferenceId),
  );
});

afterEach(async () => {
  // 刪掉年度大會時，它的場地、報名與寄信紀錄一起刪除。
  if (conferenceId) must(await admin.from("conferences").delete().eq("id", conferenceId));
  conferenceId = undefined;
  if (stakeId) {
    must(await admin.from("wards").delete().eq("stake_id", stakeId));
    must(await admin.from("stakes").delete().eq("id", stakeId));
  }
  stakeId = undefined;
  if (previousCurrentIds.length > 0) {
    must(await admin.from("conferences").update({ is_current: true }).in("id", previousCurrentIds));
  }
});

async function registered(overrides: Partial<RegistrationInput> = {}, locale: Locale = "zh") {
  const result = await submitRegistration(
    serverClient(),
    {
      name: "王小美",
      phone: "0912345678",
      noPhone: false,
      email: "xiaomei@example.com",
      lineId: "",
      stakeId: stakeId!,
      wardId,
      venueId,
      courseIds: [courseId],
      lunchOptionId: null,
      choirPart: null,
      services: [],
      printedHandbook: true,
      portraitConsent: true,
      role: "attendee",
      ...overrides,
    },
    locale,
  );
  if (!result.ok) throw new Error(JSON.stringify(result));
  return result.registration;
}

/** 不實際寄信：記下要寄的信，回傳指定的結果。 */
function fakeSender(result: Awaited<ReturnType<SendEmail>> = { ok: true, id: "resend-1" }) {
  const sent: EmailMessage[] = [];
  const send: SendEmail = async (message) => {
    sent.push(message);
    return result;
  };
  return { sent, send };
}

async function emailLogs(registrationId: string) {
  return must(
    await admin
      .from("email_logs")
      .select("kind, recipient, status, error, provider_message_id, finished_at")
      .eq("registration_id", registrationId)
      .order("created_at"),
  );
}

describe("寄確認信", () => {
  it("報名完成後寄一封中文確認信到她的 Email，內容含完整報名資料，寄信紀錄記下已寄出", async () => {
    const registration = await registered();
    const { sent, send } = fakeSender();

    await sendConfirmationEmail(serverClient(), registration.id, "registered", send);

    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe("xiaomei@example.com");
    expect(sent[0].subject).toContain("報名完成");
    for (const text of ["王小美", "0912345678", "測試新店支會", "台北金華教堂", "第一場 10:00", "家譜入門"]) {
      expect(sent[0].html).toContain(text);
      expect(sent[0].text).toContain(text);
    }
    const [log] = await emailLogs(registration.id);
    expect(log).toMatchObject({
      kind: "registered",
      recipient: "xiaomei@example.com",
      status: "sent",
      error: null,
      provider_message_id: "resend-1",
    });
    expect(log.finished_at).not.toBeNull();
  });

  it("用英文報名的，確認信是英文", async () => {
    const registration = await registered({}, "en");
    const { sent, send } = fakeSender();

    await sendConfirmationEmail(serverClient(), registration.id, "registered", send);

    expect(sent[0].subject).toContain("registered");
    expect(sent[0].html).toContain("Taipei Jinhua Chapel");
    expect(sent[0].html).toContain("Family history basics");
    expect(sent[0].html).not.toContain("台北金華教堂");
  });

  it.each([
    { locale: "zh", line: "身分類別：講師" },
    { locale: "en", line: "Role: Instructor" },
  ] as const)("確認信列出她選的身分類別（$locale）", async ({ locale, line }) => {
    const registration = await registered({ role: "speaker" }, locale);
    const { sent, send } = fakeSender();

    await sendConfirmationEmail(serverClient(), registration.id, "registered", send);

    expect(sent[0].text).toContain(line);
  });

  async function cancel(id: string) {
    must(
      await admin
        .from("registrations")
        .update({ status: "cancelled", cancelled_at: new Date().toISOString() })
        .eq("id", id),
    );
  }

  it.each(["updated", "cancelled"] as const)("%s 也各寄一封，依報名時的語言", async (kind) => {
    const registration = await registered({}, "en");
    if (kind === "cancelled") await cancel(registration.id);
    const { sent, send } = fakeSender();

    await sendConfirmationEmail(serverClient(), registration.id, kind, send);

    expect(sent).toHaveLength(1);
    expect(sent[0].subject).toContain(kind === "updated" ? "changed" : "cancelled");
    expect(sent[0].html).toContain("Family history basics");
    expect(await emailLogs(registration.id)).toMatchObject([{ kind, status: "sent" }]);
  });

  it("報名後馬上取消，晚一步寄的報名、修改信就不寄了", async () => {
    const registration = await registered();
    await cancel(registration.id);
    const { sent, send } = fakeSender();

    expect(await sendConfirmationEmail(serverClient(), registration.id, "registered", send)).toBe("skipped");
    expect(await sendConfirmationEmail(serverClient(), registration.id, "updated", send)).toBe("skipped");

    expect(sent).toEqual([]);
  });

  it("取消信只寄一次，已取消的再按取消不會再寄", async () => {
    const registration = await registered();
    await cancel(registration.id);
    const { sent, send } = fakeSender();

    await sendConfirmationEmail(serverClient(), registration.id, "cancelled", send);
    expect(await sendConfirmationEmail(serverClient(), registration.id, "cancelled", send)).toBe("skipped");

    expect(sent).toHaveLength(1);
  });

  // 和修改報名的動作一樣：存下修改後，用同一個送出編號寄信。回應斷掉後她再按一次，送出編號沿用。
  async function updateAndSend(registration: { id: string }, key: string, send: SendEmail) {
    const result = await updateRegistration(serverClient(), {
      registrationId: registration.id,
      lookup: { name: "王小美", phoneOrNumber: "0912345678" },
      changes: {
        phone: "0912345678",
        noPhone: false,
        email: "xiaomei@example.com",
        lineId: "",
        venueId,
        courseIds: [otherCourseId],
        lunchOptionId: null,
        choirPart: null,
        services: [],
        printedHandbook: true,
        portraitConsent: true,
        role: "attendee",
      },
      submissionKey: key,
    });
    if (!result.ok) throw new Error(JSON.stringify(result));
    return sendConfirmationEmail(serverClient(), registration.id, "updated", send, undefined, key);
  }

  it("修改報名用同一個送出編號送兩次，只寄一封修改信", async () => {
    const registration = await registered();
    const { sent, send } = fakeSender();
    const key = crypto.randomUUID();

    await updateAndSend(registration, key, send);
    expect(await updateAndSend(registration, key, send)).toBe("skipped");

    expect(sent).toHaveLength(1);
    expect(await emailLogs(registration.id)).toMatchObject([{ kind: "updated", status: "sent" }]);
  });

  it("第一次的修改信沒寄成，用同一個送出編號重送時再寄", async () => {
    const registration = await registered();
    const failing = fakeSender({ ok: false, error: "Resend 暫時無法使用" });
    const { sent, send } = fakeSender();
    const key = crypto.randomUUID();

    await updateAndSend(registration, key, failing.send);
    expect(await updateAndSend(registration, key, send)).toBe("sent");

    expect(sent).toHaveLength(1);
    // Resend 若其實收下了第一封，同一個編號不會再寄（見 createResendSender）。
    expect(failing.sent[0].idempotencyKey).toBe(`updated/${key}`);
    expect(sent[0].idempotencyKey).toBe(`updated/${key}`);
    expect(await emailLogs(registration.id)).toMatchObject([
      { kind: "updated", status: "failed" },
      { kind: "updated", status: "sent" },
    ]);
  });

  it("不同的送出編號各寄一封修改信", async () => {
    const registration = await registered();
    const { sent, send } = fakeSender();

    await updateAndSend(registration, crypto.randomUUID(), send);
    await updateAndSend(registration, crypto.randomUUID(), send);

    expect(sent).toHaveLength(2);
  });

  it("報名用同一個送出編號送兩次，只寄一封報名信", async () => {
    const { sent, send } = fakeSender();
    const key = crypto.randomUUID();
    const input: RegistrationInput = {
      name: "王小美", phone: "0912345678", noPhone: false, email: "xiaomei@example.com", lineId: "",
      stakeId: stakeId!, wardId, venueId, courseIds: [courseId], lunchOptionId: null,
      choirPart: null, services: [], printedHandbook: true, portraitConsent: true, role: "attendee",
    };

    for (let attempt = 0; attempt < 2; attempt++) {
      const result = await submitRegistration(serverClient(), input, "zh", key);
      if (!result.ok) throw new Error(JSON.stringify(result));
      await sendConfirmationEmail(serverClient(), result.registration.id, "registered", send, undefined, key);
    }

    expect(sent).toHaveLength(1);
  });

  it("沒有電話的報名者，信裡有報名編號", async () => {
    const registration = await registered({ phone: "", noPhone: true });
    const { sent, send } = fakeSender();

    await sendConfirmationEmail(serverClient(), registration.id, "registered", send);

    expect(sent[0].html).toContain(registration.registrationNumber!);
    expect(sent[0].text).toContain(registration.registrationNumber!);
  });

  it("Email 是空的就不寄，不報錯，也沒有寄信紀錄", async () => {
    const registration = await registered({ email: "" });
    const { sent, send } = fakeSender();

    await expect(
      sendConfirmationEmail(serverClient(), registration.id, "registered", send),
    ).resolves.toBe("skipped");

    expect(sent).toEqual([]);
    expect(await emailLogs(registration.id)).toEqual([]);
  });

  it("寄信失敗時不丟出錯誤，寄信紀錄記下失敗與原因", async () => {
    const registration = await registered();
    const { send } = fakeSender({ ok: false, error: "rate limited" });

    await expect(
      sendConfirmationEmail(serverClient(), registration.id, "registered", send),
    ).resolves.toBe("failed");

    expect(await emailLogs(registration.id)).toMatchObject([
      { status: "failed", error: "rate limited", recipient: "xiaomei@example.com" },
    ]);
  });

  it("寄信服務丟出例外時，寄信紀錄也記下失敗", async () => {
    const registration = await registered();
    const send: SendEmail = async () => {
      throw new Error("network down");
    };

    await expect(
      sendConfirmationEmail(serverClient(), registration.id, "registered", send),
    ).resolves.toBe("failed");

    expect(await emailLogs(registration.id)).toMatchObject([{ status: "failed", error: "network down" }]);
  });

  // ADR 0008：清除前已開始、清除後才結束的寄信，寫回時只更新寄送結果。
  it("寄信期間該年度清除了個資時，只記下失敗，不寫入含個資的錯誤回應與收件地址", async () => {
    const registration = await registered();
    const send: SendEmail = async (message) => {
      // 模擬清除個資（#26）：在信寄出、結果還沒寫回之前完成。
      must(await admin.from("registrations").update({ email: null }).eq("id", registration.id));
      must(await admin.from("email_logs").update({ recipient: null }).eq("registration_id", registration.id));
      must(
        await admin
          .from("conferences")
          .update({ personal_data_cleared_at: new Date().toISOString() })
          .eq("id", conferenceId!),
      );
      return { ok: false, error: `invalid recipient ${message.to} (王小美)` };
    };
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      await sendConfirmationEmail(serverClient(), registration.id, "registered", send);

      // 伺服器日誌清除個資時清不到，所以也不能有收件地址或姓名。
      const logged = JSON.stringify(consoleError.mock.calls);
      expect(logged).not.toContain("xiaomei@example.com");
      expect(logged).not.toContain("王小美");
    } finally {
      consoleError.mockRestore();
    }
    const [log] = await emailLogs(registration.id);
    expect(log).toMatchObject({ status: "failed", error: null, recipient: null });
    expect(log.finished_at).not.toBeNull();
  });

  it("開始寄信前就出錯時，伺服器日誌也不記錯誤內容", async () => {
    const failing = {
      rpc: () => ({
        abortSignal: async () => ({
          data: null,
          error: { code: "XX000", message: "xiaomei@example.com 王小美", details: "xiaomei@example.com" },
        }),
      }),
    } as unknown as SupabaseClient;
    const { sent, send } = fakeSender();
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      expect(await sendConfirmationEmail(failing, "00000000-0000-0000-0000-000000000000", "registered", send)).toBe(
        "failed",
      );

      const logged = JSON.stringify(consoleError.mock.calls);
      expect(logged).not.toContain("xiaomei@example.com");
      expect(logged).not.toContain("王小美");
      expect(logged).toContain("XX000");
    } finally {
      consoleError.mockRestore();
    }
    expect(sent).toEqual([]);
  });

  it("寫回寄送結果暫時失敗時重試，不重寄信", async () => {
    const registration = await registered();
    const server = serverClient();
    let finishCalls = 0;
    // 第一次寫回時資料庫暫時沒回應，之後正常。
    const flaky = {
      rpc: (name: string, args: object) => {
        if (name === "finish_email_log" && finishCalls++ === 0) {
          return { abortSignal: async () => ({ data: null, error: { message: "503 Service Unavailable" } }) };
        }
        return server.rpc(name, args);
      },
    } as unknown as SupabaseClient;
    const { sent, send } = fakeSender();

    expect(await sendConfirmationEmail(flaky, registration.id, "registered", send)).toBe("sent");

    expect(sent).toHaveLength(1);
    expect(finishCalls).toBe(2);
    expect(await emailLogs(registration.id)).toMatchObject([{ status: "sent" }]);
  });

  it("寄信時已經不是目前年度，信裡仍有她報名的場地與課程", async () => {
    const registration = await registered();
    must(await admin.from("conferences").update({ is_current: false }).eq("id", conferenceId!));
    const { sent, send } = fakeSender();

    await sendConfirmationEmail(serverClient(), registration.id, "registered", send);

    expect(sent[0].html).toContain("台北金華教堂");
    expect(sent[0].html).toContain("家譜入門");
  });

  it("已清除個資的年度不再寄信", async () => {
    const registration = await registered();
    must(
      await admin
        .from("conferences")
        .update({ personal_data_cleared_at: new Date().toISOString() })
        .eq("id", conferenceId!),
    );
    const { sent, send } = fakeSender();

    await expect(
      sendConfirmationEmail(serverClient(), registration.id, "registered", send),
    ).resolves.toBe("skipped");

    expect(sent).toEqual([]);
  });

  it("姓名裡的 HTML 會被跳脫，不會變成信裡的標籤", async () => {
    const registration = await registered({ name: '<a href="https://evil.example">點我</a>' });
    const { sent, send } = fakeSender();

    await sendConfirmationEmail(serverClient(), registration.id, "registered", send);

    expect(sent[0].html).not.toContain('<a href="https://evil.example">');
    expect(sent[0].html).toContain("&lt;a href=&quot;https://evil.example&quot;&gt;");
  });
});

describe("確認信開頭的報名摘要", () => {
  it("列出年度、教堂、報名時間（台北時間）、支聯會／支會與大會時間", async () => {
    must(
      await admin.from("conferences").update({ start_time: "09:00", end_time: "15:30" }).eq("id", conferenceId!),
    );
    const registration = await registered();
    const { sent, send } = fakeSender();

    await sendConfirmationEmail(serverClient(), registration.id, "registered", send);

    const { created_at } = must(
      await admin.from("registrations").select("created_at").eq("id", registration.id).single(),
    );
    const registeredAt = new Intl.DateTimeFormat("zh-TW", {
      timeZone: "Asia/Taipei",
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(created_at));
    for (const body of [sent[0].text, sent[0].html]) {
      expect(body).toContain("您已報名參加 2099 年台灣姐妹大會（台北金華教堂）！感謝您完成報名與選課，以下是您的資訊：");
      expect(body).toContain(`報名時間（台北時間）：${registeredAt}`);
      expect(body).toContain("教堂：台北金華教堂");
      expect(body).toContain("支聯會／支會：測試台北支聯會／測試新店支會");
      expect(body).toContain("大會時間：2099年5月15日（星期五）上午9:00 – 下午3:30");
    }
  });

  it("英文信也有摘要；大會沒填時間時只寫日期", async () => {
    const registration = await registered({}, "en");
    const { sent, send } = fakeSender();

    await sendConfirmationEmail(serverClient(), registration.id, "registered", send);

    expect(sent[0].text).toContain("You are registered for the 2099 Taiwan Women's Conference (Taipei Jinhua Chapel)!");
    expect(sent[0].text).toContain("Stake / ward: Test Taipei Stake / Test Xindian Ward");
    expect(sent[0].text).toContain("Conference time: Friday, May 15, 2099\n");
  });

  it("取消信沒有摘要", async () => {
    const registration = await registered();
    must(
      await admin
        .from("registrations")
        .update({ status: "cancelled", cancelled_at: new Date().toISOString() })
        .eq("id", registration.id),
    );
    const { sent, send } = fakeSender();

    await sendConfirmationEmail(serverClient(), registration.id, "cancelled", send);

    expect(sent[0].text).not.toContain("您已報名參加");
  });
});

describe("確認信的 LINE 群組", () => {
  const VOLUNTEER_HINT =
    "如果您已報名參加大會的服務工作（前一天準備、中翻英翻譯、當天接待或活動後復原），請點選下列連結加入 LINE 群組";
  const CHOIR_HINT = "如果您已報名參加即席唱詩班，請點選下列連結加入 LINE 群組";

  async function setLinks(links: { volunteer_line_url?: string | null; choir_line_url?: string | null }) {
    must(await admin.from("venues").update(links).eq("id", venueId));
  }

  /** 信裡附的 QR Code 圖片，依 content_id。 */
  function qrOf(message: EmailMessage, contentId: string) {
    return message.attachments?.find((attachment) => attachment.contentId === contentId);
  }

  beforeEach(() => setLinks({ volunteer_line_url: VOLUNTEER_URL, choir_line_url: CHOIR_URL }));

  it.each(["setup", "translation", "reception", "cleanup"] as const)(
    "勾了任一項服務（%s）的人，只收到她那間教堂的志工群組連結與 QR Code",
    async (service) => {
    const registration = await registered({ services: [service] });
    const { sent, send } = fakeSender();

    await sendConfirmationEmail(serverClient(), registration.id, "registered", send);

    const [message] = sent;
    for (const body of [message.text, message.html]) {
      expect(body).toContain(VOLUNTEER_HINT);
      expect(body).toContain(VOLUNTEER_URL);
      expect(body).not.toContain(CHOIR_HINT);
      expect(body).not.toContain(CHOIR_URL);
      expect(body).not.toContain(OTHER_VOLUNTEER_URL);
    }
    // 群組名稱開頭是年度，連結用紅字。
    expect(message.text).toContain(`2099台北金華教堂志工群組\n${VOLUNTEER_URL}`);
    expect(message.html).toContain(
      `<a href="${VOLUNTEER_URL}" style="color:#c00;font-weight:bold">2099台北金華教堂志工群組</a>`,
    );
    expect(message.html).toContain('src="cid:line-volunteer"');
    expect(message.attachments).toHaveLength(1);
    const qr = qrOf(message, "line-volunteer")!;
    expect(qr.filename).toBe("line-volunteer.png");
    // QR Code 是由連結產生的圖片，手機掃了就是這個群組。
    expect(Buffer.from(qr.content, "base64")).toEqual(await QRCode.toBuffer(VOLUNTEER_URL, QR_OPTIONS));
  },
  );

  it("參加即席唱詩班（有選聲部）的人，只收到唱詩班群組連結與 QR Code", async () => {
    const registration = await registered({ choirPart: "alto" });
    const { sent, send } = fakeSender();

    await sendConfirmationEmail(serverClient(), registration.id, "registered", send);

    const [message] = sent;
    expect(message.text).toContain(CHOIR_HINT);
    expect(message.text).toContain(`2099台北金華教堂即席唱詩班群組\n${CHOIR_URL}`);
    expect(message.text).not.toContain(VOLUNTEER_HINT);
    expect(message.text).not.toContain(OTHER_CHOIR_URL);
    expect(message.html).toContain('src="cid:line-choir"');
    expect(message.attachments?.map((attachment) => attachment.contentId)).toEqual(["line-choir"]);
    expect(Buffer.from(qrOf(message, "line-choir")!.content, "base64")).toEqual(
      await QRCode.toBuffer(CHOIR_URL, QR_OPTIONS),
    );
  });

  it("兩項都有就兩段都有；後台重寄、修改報名的信也一樣", async () => {
    const registration = await registered({ services: ["setup", "reception"], choirPart: "soprano" });

    for (const kind of ["registered", "resent", "updated"] as const) {
      const { sent, send } = fakeSender();
      await sendConfirmationEmail(serverClient(), registration.id, kind, send);
      expect(sent[0].text).toContain(VOLUNTEER_URL);
      expect(sent[0].text).toContain(CHOIR_URL);
      expect(sent[0].attachments?.map((attachment) => attachment.contentId)).toEqual(["line-volunteer", "line-choir"]);
    }
  });

  it("沒勾服務也沒參加唱詩班，就沒有群組段落，也沒有附圖", async () => {
    const registration = await registered({ services: [] });
    const { sent, send } = fakeSender();

    await sendConfirmationEmail(serverClient(), registration.id, "registered", send);

    expect(sent[0].text).not.toContain("LINE 群組");
    expect(sent[0].attachments ?? []).toEqual([]);
  });

  it("教堂沒填連結時不出現那一段，信照常寄出", async () => {
    await setLinks({ volunteer_line_url: null });
    const registration = await registered({ services: ["setup"], choirPart: "alto" });
    const { sent, send } = fakeSender();

    expect(await sendConfirmationEmail(serverClient(), registration.id, "registered", send)).toBe("sent");

    expect(sent[0].text).not.toContain(VOLUNTEER_HINT);
    expect(sent[0].text).toContain(CHOIR_URL);
    expect(sent[0].attachments?.map((attachment) => attachment.contentId)).toEqual(["line-choir"]);
  });

  it("取消信沒有群組段落", async () => {
    const registration = await registered({ services: ["setup"], choirPart: "alto" });
    must(
      await admin
        .from("registrations")
        .update({ status: "cancelled", cancelled_at: new Date().toISOString() })
        .eq("id", registration.id),
    );
    const { sent, send } = fakeSender();

    await sendConfirmationEmail(serverClient(), registration.id, "cancelled", send);

    expect(sent[0].text).not.toContain(VOLUNTEER_URL);
    expect(sent[0].attachments ?? []).toEqual([]);
  });

  it("英文確認信有英文說明", async () => {
    const registration = await registered({ services: ["setup"], choirPart: "alto" }, "en");
    const { sent, send } = fakeSender();

    await sendConfirmationEmail(serverClient(), registration.id, "registered", send);

    expect(sent[0].text).toContain(
      "If you signed up to serve at the conference (preparing the day before, translation, reception or cleanup), please use this link to join the LINE group",
    );
    expect(sent[0].text).toContain(
      "If you signed up for the impromptu choir, please use this link to join the LINE group",
    );
    expect(sent[0].text).not.toContain(VOLUNTEER_HINT);
  });
});

describe("確認信的自備物品提醒", () => {
  const REMINDER = "提醒您：以下課程需要自備物品，大會當天請記得帶來：";

  beforeEach(async () => {
    must(
      await admin
        .from("courses")
        .update({ description_zh: "剪刀1把、小瓷碗1個", description_en: "A pair of scissors and a small bowl" })
        .eq("id", otherCourseId),
    );
  });

  it("選了要自備物品的課，開頭摘要後面用紅字提醒，資料表的課名下面也標出", async () => {
    const registration = await registered({ courseIds: [otherCourseId] });
    const { sent, send } = fakeSender();

    await sendConfirmationEmail(serverClient(), registration.id, "registered", send);

    const [message] = sent;
    expect(message.text).toContain(`${REMINDER}\n• 插花：剪刀1把、小瓷碗1個`);
    expect(message.text).toContain("第一場 10:00：插花\n  自備物品：剪刀1把、小瓷碗1個");
    // 提醒在 LINE 群組與報名資料之前。
    expect(message.text.indexOf(REMINDER)).toBeLessThan(message.text.indexOf("以下是您完整的報名資料"));
    expect(message.html).toContain(`<p style="color:#c00;font-weight:bold">${REMINDER}<br>`);
    expect(message.html).toContain('<span style="color:#c00;font-weight:bold">自備物品：剪刀1把、小瓷碗1個</span>');
  });

  it("選的課不用自備物品時，沒有提醒", async () => {
    const registration = await registered({ courseIds: [courseId] });
    const { sent, send } = fakeSender();

    await sendConfirmationEmail(serverClient(), registration.id, "registered", send);

    expect(sent[0].text).not.toContain("自備物品");
    expect(sent[0].html).not.toContain("自備物品");
  });

  it("英文信用英文的自備物品", async () => {
    const registration = await registered({ courseIds: [otherCourseId] }, "en");
    const { sent, send } = fakeSender();

    await sendConfirmationEmail(serverClient(), registration.id, "registered", send);

    expect(sent[0].text).toContain(
      "Reminder: please bring these items for your classes on the day:\n• Flower arranging: A pair of scissors and a small bowl",
    );
    expect(sent[0].text).toContain("Please bring: A pair of scissors and a small bowl");
  });

  it.each(["zh", "en"] as const)("取消信（%s）只列課名，完全不提自備物品", async (locale) => {
    const registration = await registered({ courseIds: [otherCourseId] }, locale);
    must(
      await admin
        .from("registrations")
        .update({ status: "cancelled", cancelled_at: new Date().toISOString() })
        .eq("id", registration.id),
    );
    const { sent, send } = fakeSender();

    await sendConfirmationEmail(serverClient(), registration.id, "cancelled", send);

    const [message] = sent;
    expect(message.text).toContain(locale === "zh" ? "第一場 10:00：插花" : "Session 1, 10:00: Flower arranging");
    for (const body of [message.text, message.html]) {
      for (const word of ["自備物品", "Please bring", "Reminder", "剪刀", "scissors"]) {
        expect(body, word).not.toContain(word);
      }
    }
  });

  it("女高音2 也收到唱詩班的聲部", async () => {
    const registration = await registered({ choirPart: "soprano2" });
    const { sent, send } = fakeSender();

    await sendConfirmationEmail(serverClient(), registration.id, "registered", send);

    expect(sent[0].text).toContain("即席唱詩班（女高音2）");
  });
});

describe("場地的 LINE 群組連結", () => {
  it("只接受 https://line.me/ 開頭的網址", async () => {
    for (const url of ["https://evil.example/line.me/", "http://line.me/R/ti/g/x", "https://line.me/ x", "https://line.me/"]) {
      const { error } = await admin.from("venues").update({ volunteer_line_url: url }).eq("id", venueId);
      expect(error?.code, url).toBe("23514");
    }
  });

  it("前台訪客讀不到群組連結，但讀得到場地名稱", async () => {
    const { error } = await anonClient().from("venues").select("volunteer_line_url").eq("id", venueId);
    expect(error?.code).toBe("42501");
    expect(must(await anonClient().from("venues").select("name_zh").eq("id", venueId))).toEqual([
      { name_zh: "台北金華教堂" },
    ]);
  });
});

/**
 * 用另一條資料庫連線開一個交易，做完 hold 後先不提交；接著執行 run，
 * 等到 run 呼叫的資料庫函式（functionName）確實被這個交易擋住，才提交交易，回傳 run 的結果。
 */
async function whileHolding<T>(
  hold: (tx: TransactionSql) => Promise<unknown>,
  run: () => Promise<T>,
  functionName: string,
): Promise<T> {
  const sql = databaseClient();
  const watcher = databaseClient();
  let release!: () => void;
  const mayCommit = new Promise<void>((resolve) => (release = resolve));
  let held!: (pid: number) => void;
  const holding = new Promise<number>((resolve) => (held = resolve));
  const transaction = sql.begin(async (tx) => {
    const [{ pid }] = await tx<{ pid: number }[]>`select pg_backend_pid() as pid`;
    await hold(tx);
    held(pid);
    await mayCommit;
  });
  try {
    const holderPid = await Promise.race([
      holding,
      transaction.then(() => {
        throw new Error("交易結束了卻沒有進入等待狀態");
      }),
    ]);
    const running = run();
    for (let waited = 0; ; waited += 50) {
      const [{ blocked }] = await watcher<{ blocked: boolean }[]>`
        select exists (
          select 1 from pg_stat_activity
          where ${holderPid}::int = any(pg_blocking_pids(pid)) and query like ${`%${functionName}%`}
        ) as blocked`;
      if (blocked) break;
      if (waited > 3000) throw new Error(`${functionName} 沒有等那個交易的鎖：可能沒有上鎖`);
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    release();
    await transaction;
    return await running;
  } finally {
    release();
    await transaction.catch(() => {});
    await Promise.all([sql.end(), watcher.end()]);
  }
}

describe("同時進行的修改、取消與清除個資", () => {
  it("修改還沒提交時開始寄信，信裡是修改後的資料與課程，不會一半新一半舊", async () => {
    const registration = await registered();
    const { sent, send } = fakeSender();

    await whileHolding(
      async (tx) => {
        await tx`update public.registrations set line_id = 'new-line-id' where id = ${registration.id}`;
        await tx`delete from public.registration_courses where registration_id = ${registration.id}`;
        await tx`
          insert into public.registration_courses (registration_id, venue_id, session_id, course_id)
          values (${registration.id}, ${venueId}, ${sessionId}, ${otherCourseId})`;
      },
      () => sendConfirmationEmail(serverClient(), registration.id, "updated", send),
      "begin_confirmation_email",
    );

    expect(sent[0].html).toContain("new-line-id");
    expect(sent[0].html).toContain("插花");
    expect(sent[0].html).not.toContain("家譜入門");
  });

  it("同一筆的取消信同時開始寄兩次，只寄一封", async () => {
    const registration = await registered();
    must(
      await admin
        .from("registrations")
        .update({ status: "cancelled", cancelled_at: new Date().toISOString() })
        .eq("id", registration.id),
    );
    const { sent, send } = fakeSender();

    // 另一個寄取消信的工作已經寫下紀錄、還沒提交。
    const result = await whileHolding(
      (tx) => tx`
        insert into public.email_logs (registration_id, kind, recipient)
        values (${registration.id}, 'cancelled', 'xiaomei@example.com')`,
      () => sendConfirmationEmail(serverClient(), registration.id, "cancelled", send),
      "begin_confirmation_email",
    );

    expect(result).toBe("skipped");
    expect(sent).toEqual([]);
    expect(await emailLogs(registration.id)).toHaveLength(1);
  });

  // 清除個資（#26）在同一個交易裡清掉報名的 Email、寄信紀錄的收件地址，並記下清除時間。
  function clearPersonalData(registrationId: string) {
    return async (tx: TransactionSql) => {
      await tx`update public.registrations set email = null where id = ${registrationId}`;
      await tx`update public.email_logs set recipient = null, error = null where registration_id = ${registrationId}`;
      await tx`update public.conferences set personal_data_cleared_at = now() where id = ${conferenceId!}`;
    };
  }

  it("清除個資先拿到鎖時，開始寄信等它完成，之後就不寄", async () => {
    const registration = await registered();
    const { sent, send } = fakeSender();

    const result = await whileHolding(
      clearPersonalData(registration.id),
      () => sendConfirmationEmail(serverClient(), registration.id, "registered", send),
      "begin_confirmation_email",
    );

    expect(result).toBe("skipped");
    expect(sent).toEqual([]);
    expect(await emailLogs(registration.id)).toEqual([]);
  });

  it("寄信已開始、清除個資先拿到寄信紀錄的鎖時，寫回結果等它完成，只記下寄送結果", async () => {
    const registration = await registered();
    const begun = must(
      await serverClient().rpc("begin_confirmation_email", {
        p_registration_id: registration.id,
        p_kind: "registered",
      }),
    ) as { log_id: string };

    await whileHolding(
      clearPersonalData(registration.id),
      async () =>
        must(
          await serverClient().rpc("finish_email_log", {
            p_log_id: begun.log_id,
            p_sent: false,
            p_error: "invalid recipient xiaomei@example.com",
            p_provider_message_id: null,
          }),
        ),
      "finish_email_log",
    );

    expect(await emailLogs(registration.id)).toMatchObject([{ status: "failed", error: null, recipient: null }]);
  });
});

describe("寄信紀錄的權限", () => {
  it("訪客讀不到寄信紀錄，也不能呼叫寄信用的資料庫函式", async () => {
    const registration = await registered();
    await sendConfirmationEmail(serverClient(), registration.id, "registered", fakeSender().send);

    const { data } = await anonClient().from("email_logs").select("*");
    expect(data ?? []).toEqual([]);
    const begin = await anonClient().rpc("begin_confirmation_email", {
      p_registration_id: registration.id,
      p_kind: "registered",
    });
    expect(begin.error).not.toBeNull();
    const finish = await anonClient().rpc("finish_email_log", {
      p_log_id: registration.id,
      p_sent: true,
      p_error: null,
      p_provider_message_id: null,
    });
    expect(finish.error).not.toBeNull();
  });
});

describe("Resend 寄信", () => {
  const message: EmailMessage = { to: "xiaomei@example.com", subject: "主旨", html: "<p>內容</p>", text: "內容" };

  it("用環境變數的 API key 與寄件人呼叫 Resend，回傳信件編號", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const send = createResendSender(
      { RESEND_API_KEY: "re_test", EMAIL_FROM: "台灣姐妹大會 <noreply@example.org>" },
      async (url, init) => {
        calls.push({ url: String(url), init: init! });
        return new Response(JSON.stringify({ id: "abc" }), { status: 200 });
      },
    );

    expect(await send(message)).toEqual({ ok: true, id: "abc" });
    expect(calls[0].url).toBe("https://api.resend.com/emails");
    expect(new Headers(calls[0].init.headers).get("authorization")).toBe("Bearer re_test");
    expect(JSON.parse(String(calls[0].init.body))).toEqual({
      from: "台灣姐妹大會 <noreply@example.org>",
      to: ["xiaomei@example.com"],
      subject: "主旨",
      html: "<p>內容</p>",
      text: "內容",
    });
  });

  it("帶了重送用的編號時交給 Resend：Resend 已收下、回應才斷掉時，重送不會再寄", async () => {
    const calls: RequestInit[] = [];
    const send = createResendSender(
      { RESEND_API_KEY: "re_test", EMAIL_FROM: "noreply@example.org" },
      async (_url, init) => {
        calls.push(init!);
        return new Response(JSON.stringify({ id: "abc" }), { status: 200 });
      },
    );

    await send({ ...message, idempotencyKey: "updated/key-1" });
    await send(message);

    expect(new Headers(calls[0].headers).get("idempotency-key")).toBe("updated/key-1");
    expect(new Headers(calls[1].headers).has("idempotency-key")).toBe(false);
  });

  it("QR Code 圖片以內嵌附件交給 Resend（content_id）", async () => {
    const bodies: unknown[] = [];
    const send = createResendSender(
      { RESEND_API_KEY: "re_test", EMAIL_FROM: "noreply@example.org" },
      async (_url, init) => {
        bodies.push(JSON.parse(String(init!.body)));
        return new Response(JSON.stringify({ id: "abc" }), { status: 200 });
      },
    );

    await send({ ...message, attachments: [{ filename: "line-choir.png", content: "iVBO", contentId: "line-choir" }] });

    expect(bodies[0]).toMatchObject({
      attachments: [{ filename: "line-choir.png", content: "iVBO", content_id: "line-choir" }],
    });
  });

  it("Resend 回應錯誤時回傳失敗與狀態", async () => {
    const send = createResendSender(
      { RESEND_API_KEY: "re_test", EMAIL_FROM: "noreply@example.org" },
      async () => new Response(JSON.stringify({ message: "Too many requests" }), { status: 429 }),
    );

    expect(await send(message)).toEqual({ ok: false, error: "429 Too many requests" });
  });

  it("沒有設定 API key 或寄件人時不呼叫 Resend，回傳失敗", async () => {
    let called = false;
    const send = createResendSender({}, async () => {
      called = true;
      return new Response("{}");
    });

    expect(await send(message)).toEqual({ ok: false, error: "RESEND_API_KEY or EMAIL_FROM not set" });
    expect(called).toBe(false);
  });
});
