import type { SupabaseClient } from "@supabase/supabase-js";
import { UUID_PATTERN } from "./registration";

/*
 * 午餐照片（GLOSSARY「午餐照片」）：一份午餐至多一張，可有可無。
 * 總管理員上傳、更換、拿掉，報名開放後也行。檔案直接進存放空間，不經過網站伺服器。
 * 複製年度時各自拷一份，之後改一年不影響另一年。
 */

export const LUNCH_PHOTO_BUCKET = "lunch-photos";
/** 和存放空間的上限相同：5 MB。 */
export const LUNCH_PHOTO_MAX_BYTES = 5 * 1024 * 1024;

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const PHOTO_PATH = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp)$/;

export type LunchPhotoError = "not_admin" | "not_found" | "photo_invalid" | "photo_too_large" | "unavailable";

export type LunchPhotoResult = { ok: true; path: string | null } | { ok: false; error: LunchPhotoError };

/** 報名表用的公開網址。沒有照片、或網站網址還沒設定時是 null。 */
export function lunchPhotoUrl(path: string | null): string | null {
  if (!path) return null;
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!base) return null;
  return `${base}/storage/v1/object/public/${LUNCH_PHOTO_BUCKET}/${path}`;
}

/** 換成這張照片。再傳一次就是換掉，舊檔刪除。 */
export async function replaceLunchPhoto(
  supabase: SupabaseClient,
  lunchId: string,
  file: Blob,
): Promise<LunchPhotoResult> {
  const invalid = validateFile(file);
  if (invalid) return invalid;
  const admin = await ensureAdmin(supabase);
  if (admin) return admin;

  const current = await loadLunch(supabase, lunchId);
  if ("error" in current) return current;

  const path = `${current.conferenceId}/${crypto.randomUUID()}.${EXTENSIONS[file.type]}`;
  const uploaded = await supabase.storage.from(LUNCH_PHOTO_BUCKET).upload(path, file, {
    contentType: file.type,
    upsert: false,
  });
  if (uploaded.error) return storageFailure(uploaded.error.message);

  const saved = await writePath(supabase, lunchId, path);
  if (!saved.ok) {
    await removeFiles(supabase, [path]);
    return saved;
  }
  if (current.photoPath && current.photoPath !== path) await removeFiles(supabase, [current.photoPath]);
  return { ok: true, path };
}

/** 拿掉照片。午餐還在，報名表只顯示名稱與說明。 */
export async function removeLunchPhoto(supabase: SupabaseClient, lunchId: string): Promise<LunchPhotoResult> {
  const admin = await ensureAdmin(supabase);
  if (admin) return admin;

  const current = await loadLunch(supabase, lunchId);
  if ("error" in current) return current;
  const saved = await writePath(supabase, lunchId, null);
  if (!saved.ok) return saved;
  if (current.photoPath) await removeFiles(supabase, [current.photoPath]);
  return { ok: true, path: null };
}

/**
 * 把新年度午餐照片的檔案從去年拷過去。
 * 年度列已經建立。沒拷成的那幾張清掉路徑，已經拷成的留下，避免報名表顯示破圖。
 * 清單本身讀不到時一張都還沒拷，新年度預寫的路徑全部清掉。
 */
export async function copyLunchPhotos(
  supabase: SupabaseClient,
  newConferenceId: string,
): Promise<{ ok: true } | { ok: false; error: "unavailable" }> {
  const plan = await supabase.rpc("lunch_photo_copy_plan", { p_new_conference_id: newConferenceId });
  if (plan.error) {
    console.error("讀取午餐照片複製清單失敗", plan.error);
    await clearConferencePhotoPaths(supabase, newConferenceId);
    return { ok: false, error: "unavailable" };
  }

  let failed = false;
  for (const row of plan.data ?? []) {
    const copied = await supabase.storage.from(LUNCH_PHOTO_BUCKET).copy(row.source_path, row.dest_path);
    if (!copied.error) continue;
    failed = true;
    console.error("複製午餐照片失敗", copied.error);
    const cleared = await supabase.from("lunch_options").update({ photo_path: null }).eq("photo_path", row.dest_path);
    if (cleared.error) console.error("清掉沒拷成的午餐照片路徑失敗", cleared.error);
  }
  return failed ? { ok: false, error: "unavailable" } : { ok: true };
}

/** 新年度一張都還沒拷成時，把 copy_conference 預寫的照片路徑清掉。 */
async function clearConferencePhotoPaths(supabase: SupabaseClient, conferenceId: string) {
  const cleared = await supabase
    .from("lunch_options")
    .update({ photo_path: null })
    .eq("conference_id", conferenceId)
    .not("photo_path", "is", null);
  if (cleared.error) console.error("清掉沒拷成的午餐照片路徑失敗", cleared.error);
}

/** 刪除午餐或場地時，一併刪掉已經不用的照片檔。刪不到只記下來，不把已經完成的刪除改成失敗。 */
export async function removeStoredLunchPhotos(supabase: SupabaseClient, paths: string[]) {
  await removeFiles(supabase, paths);
}

function validateFile(file: Blob): LunchPhotoResult | null {
  if (!EXTENSIONS[file.type]) return { ok: false, error: "photo_invalid" };
  if (file.size <= 0) return { ok: false, error: "photo_invalid" };
  if (file.size > LUNCH_PHOTO_MAX_BYTES) return { ok: false, error: "photo_too_large" };
  return null;
}

async function ensureAdmin(supabase: SupabaseClient): Promise<LunchPhotoResult | null> {
  const { data, error } = await supabase.rpc("is_staff_admin");
  if (error && error.code !== "42501") {
    console.error("確認總管理員失敗", error);
    return { ok: false, error: "unavailable" };
  }
  return data === true ? null : { ok: false, error: "not_admin" };
}

async function loadLunch(
  supabase: SupabaseClient,
  lunchId: string,
): Promise<{ conferenceId: string; photoPath: string | null } | { ok: false; error: LunchPhotoError }> {
  if (!UUID_PATTERN.test(lunchId)) return { ok: false, error: "not_found" };
  const { data, error } = await supabase
    .from("lunch_options")
    .select("conference_id, photo_path")
    .eq("id", lunchId)
    .maybeSingle();
  if (error) {
    console.error("讀取午餐照片失敗", error);
    return { ok: false, error: "unavailable" };
  }
  if (!data) return { ok: false, error: "not_found" };
  return { conferenceId: data.conference_id, photoPath: data.photo_path };
}

async function writePath(supabase: SupabaseClient, lunchId: string, path: string | null): Promise<LunchPhotoResult> {
  if (path !== null && !PHOTO_PATH.test(path)) return { ok: false, error: "photo_invalid" };
  const { data, error } = await supabase.from("lunch_options").update({ photo_path: path }).eq("id", lunchId).select("id");
  if (error) {
    if (error.code === "23514") return { ok: false, error: "photo_invalid" };
    console.error("儲存午餐照片失敗", error);
    return { ok: false, error: "unavailable" };
  }
  if (data.length === 0) return { ok: false, error: "not_found" };
  return { ok: true, path };
}

async function removeFiles(supabase: SupabaseClient, paths: string[]) {
  const files = paths.filter((path) => path);
  if (files.length === 0) return;
  const { error } = await supabase.storage.from(LUNCH_PHOTO_BUCKET).remove(files);
  if (error) console.error("刪除午餐照片失敗", error);
}

function storageFailure(message: string): LunchPhotoResult {
  const text = message.toLowerCase();
  if (text.includes("size") || text.includes("exceeded")) return { ok: false, error: "photo_too_large" };
  if (text.includes("mime") || text.includes("invalid")) return { ok: false, error: "photo_invalid" };
  console.error("上傳午餐照片失敗", message);
  return { ok: false, error: "unavailable" };
}
