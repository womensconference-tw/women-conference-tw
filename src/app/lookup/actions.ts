"use server";

import { refresh } from "next/cache";
import { getLocale } from "@/lib/i18n/server";
import { getLineGroups } from "@/lib/line-groups";
import { queueConfirmationEmail } from "@/lib/queue-confirmation-email";
import {
  cancelRegistration,
  changesOf,
  fromOutdatedLookupPage,
  fromOutdatedPage,
  lookupRegistration,
  optionsMayHaveChanged,
  OUTDATED_PAGE_RESULT,
  registrationInputFrom,
  submissionKeyOf,
  updateRegistration,
  type CancelResult,
  type LookupResult,
  type SubmitResult,
} from "@/lib/registration";
import { createServiceClient } from "@/lib/supabase/service";

/*
 * 查詢、修改、取消都用網站伺服器的身分（createServiceClient）呼叫報名服務：
 * 這些資料庫函式不開放訪客直接呼叫（ADR 0009）。比對、猜錯次數、名額仍由資料庫函式負責。
 */

/** 查詢表單送出。比對由資料庫函式負責。 */
export async function lookUp(input: unknown): Promise<LookupResult> {
  if (fromOutdatedLookupPage(input)) return { ok: false, errors: { form: "unknown" } };
  return lookupRegistration(createServiceClient(), lookupInputFrom(input), await getLocale());
}

/**
 * 修改報名送出：哪一筆、查詢時用的姓名與電話（或報名編號）、修改後的報名表內容，以及送出編號
 * （回應斷掉後重按沿用同一個，不會多改一次、多寄一封信）。
 * 是否報名中、姓名與電話是否符合、名額等由資料庫判斷。成功後寄確認信，並帶回完成頁要給她的 LINE 群組。
 */
export async function updateMine(input: unknown): Promise<SubmitResult> {
  const raw = (input ?? {}) as Record<string, unknown>;
  if (fromOutdatedPage(raw.changes)) return OUTDATED_PAGE_RESULT;
  const submissionKey = submissionKeyOf(raw.submissionKey);
  const result = await updateRegistration(createServiceClient(), {
    registrationId: typeof raw.registrationId === "string" ? raw.registrationId : "",
    lookup: lookupInputFrom(raw.lookup),
    // 姓名、支聯會、支會不能改，送來了也不用。
    changes: changesOf(registrationInputFrom(raw.changes)),
    submissionKey,
  });
  if (result.ok) queueConfirmationEmail(result.registration.id, "updated", submissionKey);
  if (optionsMayHaveChanged(result)) refresh();
  if (result.ok) return { ...result, lineGroups: await getLineGroups(createServiceClient, result.registration) };
  return result;
}

/**
 * 取消報名送出：哪一筆，以及查詢時用的姓名與電話（或報名編號）。
 * 是否報名中、姓名與電話是否符合由資料庫判斷。成功後寄確認信。
 */
export async function cancelMine(input: unknown): Promise<CancelResult> {
  const raw = (input ?? {}) as Record<string, unknown>;
  const registrationId = typeof raw.registrationId === "string" ? raw.registrationId : "";
  const result = await cancelRegistration(createServiceClient(), {
    registrationId,
    lookup: lookupInputFrom(raw.lookup),
  });
  if (result.ok) {
    // 已經取消的再按一次也成功（回應斷掉後重按）；取消信只寄一次（見 begin_confirmation_email）。
    queueConfirmationEmail(registrationId, "cancelled");
    // 名額釋出了，報名表上「已額滿」的標示要重新讀取。
    refresh();
  }
  return result;
}

// 任何人都能直接打這些動作，送來的不一定是表單的形狀；不是字串的當成空白，交給欄位檢查擋下。
function lookupInputFrom(input: unknown) {
  const raw = (input ?? {}) as Record<string, unknown>;
  const text = (key: string) => (typeof raw[key] === "string" ? (raw[key] as string) : "");
  return { name: text("name"), phoneOrNumber: text("phoneOrNumber") };
}
