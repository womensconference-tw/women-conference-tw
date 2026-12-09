"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoadingOverlay } from "@/components/loading-overlay";
import { buttonVariants } from "@/components/ui/button";
import {
  removeLunchPhoto,
  replaceLunchPhoto,
  lunchPhotoUrl,
  type LunchPhotoError,
} from "@/lib/lunch-photo";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { alertClass, buttonClass } from "../../ui";

const ERRORS: Record<LunchPhotoError, string> = {
  not_admin: "只有總管理員能編輯午餐照片。",
  not_found: "找不到這份午餐，可能已經被刪除。",
  photo_invalid: "請選 JPG、PNG 或 WebP。",
  photo_too_large: "照片超過 5 MB，請先縮小再傳。",
  unavailable: "系統暫時出了問題，請稍後再試。",
};

/**
 * 上傳、更換或拿掉一份午餐的照片。檔案直接進存放空間，不經過網站伺服器。
 * 上傳到重新載入畫面完成前都蓋上遮蔽層轉圈圈，管理員才不會以為沒按到而一按再按。
 */
export function LunchPhotoEditor({
  lunchId,
  name,
  photoPath,
}: {
  lunchId: string;
  name: string;
  photoPath: string | null;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [saving, setSaving] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const pending = saving || refreshing;
  const [error, setError] = useState<string | null>(null);
  const photoUrl = lunchPhotoUrl(photoPath);

  async function upload(file: File) {
    setSaving(true);
    setError(null);
    const result = await replaceLunchPhoto(createClient(), lunchId, file);
    setSaving(false);
    if (input.current) input.current.value = "";
    if (!result.ok) {
      setError(ERRORS[result.error]);
      return;
    }
    startRefresh(() => router.refresh());
  }

  async function remove() {
    setSaving(true);
    setError(null);
    const result = await removeLunchPhoto(createClient(), lunchId);
    setSaving(false);
    if (!result.ok) {
      setError(ERRORS[result.error]);
      return;
    }
    startRefresh(() => router.refresh());
  }

  return (
    <div className="flex flex-col gap-3">
      <span className="font-semibold">午餐照片</span>
      {photoUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photoUrl} alt={name} className="max-h-40 max-w-full object-contain" />
      )}
      <p className="text-sm text-muted-foreground">JPG、PNG 或 WebP，單張最大 5 MB。報名表上完整顯示，不裁切。</p>
      {error && <p className={alertClass}>{error}</p>}
      <div className="flex flex-wrap gap-3">
        <label className={cn(buttonVariants({ variant: "outline" }), buttonClass, pending && "pointer-events-none opacity-50")}>
          {photoPath ? "更換照片" : "上傳照片"}
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={pending}
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void upload(file);
            }}
          />
        </label>
        {photoPath && (
          <button
            type="button"
            disabled={pending}
            onClick={() => void remove()}
            className={cn(buttonVariants({ variant: "outline" }), buttonClass)}
          >
            拿掉照片
          </button>
        )}
      </div>
      <LoadingOverlay show={pending} label="處理中…" />
    </div>
  );
}
