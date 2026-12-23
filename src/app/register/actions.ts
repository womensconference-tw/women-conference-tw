"use server";

import { refresh } from "next/cache";
import { getLocale } from "@/lib/i18n/server";
import { getLineGroups } from "@/lib/line-groups";
import { queueConfirmationEmail } from "@/lib/queue-confirmation-email";
import {
  fromOutdatedPage,
  OUTDATED_PAGE_RESULT,
  optionsMayHaveChanged,
  registrationInputFrom,
  submissionKeyOf,
  submitRegistration,
  type SubmitResult,
} from "@/lib/registration";
import { createServiceClient } from "@/lib/supabase/service";

/**
 * 報名表送出。用網站伺服器的身分呼叫報名服務（送出函式只開放給伺服器，ADR 0009）；是否報名中等規則由資料庫判斷。
 * 報名語言是送出當下的畫面語言（語言 cookie）。成功後寄確認信，並帶回完成頁要給她的 LINE 群組。
 * submissionKey 是這次送出的送出編號：回應斷掉後重按沿用同一個，不會多一筆報名、多寄一封信。
 */
export async function register(input: unknown, submissionKey?: unknown): Promise<SubmitResult> {
  if (fromOutdatedPage(input)) return OUTDATED_PAGE_RESULT;
  const supabase = createServiceClient();
  const key = submissionKeyOf(submissionKey);
  const result = await submitRegistration(supabase, registrationInputFrom(input), await getLocale(), key);
  if (result.ok) queueConfirmationEmail(result.registration.id, "registered", key);
  if (optionsMayHaveChanged(result)) refresh();
  if (result.ok) return { ...result, lineGroups: await getLineGroups(createServiceClient, result.registration) };
  return result;
}
