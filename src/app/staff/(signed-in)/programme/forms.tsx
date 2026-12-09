import type { ReactNode } from "react";
import { buttonVariants } from "@/components/ui/button";
import type { ItemKind, ProgrammeError, StoppableKind } from "@/lib/programme";
import { REGION_LABELS, REGIONS, type Region } from "@/lib/staff";
import { cn } from "@/lib/utils";
import { buttonClass, inputClass } from "../../ui";
import { deleteProgrammeItem, saveProgrammeItem, setProgrammeStopped } from "./actions";
import { SubmitButton } from "../../submit-button";

/* 課程安排兩個頁面共用的表單與訊息。 */

export const DONE: Record<string, string> = {
  saved: "已儲存。",
  deleted: "已刪除。",
  paired: "已設成成對課程。",
  unpaired: "已拆開成對課程。",
  stopped: "已停止報名。前台顯示為「已額滿」；已經選了的人保留位子。",
  reopened: "已重新開放報名。名額已滿的話，仍然不能選。",
};

export const ERRORS: Record<ProgrammeError, string> = {
  not_admin: "只有總管理員能編輯課程安排。",
  name_required: "請填中文名稱。",
  region_required: "請選場地在哪一區。",
  capacity_invalid: "名額要填正整數；不限人數請留空白。",
  position_invalid: "排序要填整數。",
  classroom_invalid: "教室最多 50 個字（中文、英文都是）。",
  classroom_en_without_zh: "填了教室（英文）也要填教室（中文）。",
  line_url_invalid: "LINE 群組連結要是 https://line.me/ 開頭的網址（在 LINE 群組的「邀請」裡複製），中間不能有空白。不用的話請留空白。",
  in_use:
    "已經有人報名選了這一項（包括已取消的報名），不能刪除，報名紀錄才不會少了它。請先處理這些報名。",
  programme_locked: "報名已經開放，不能再新增、刪除或換時段；只能修正文字、調整名額、排序與教室，以及停止報名。午餐照片仍可更換或拿掉。",
  course_pair_invalid:
    "成對課程要是同一場地、連續兩個場次的兩堂課，而且每門課只能屬於一組；已設成對時，兩堂中間不能再加場次。",
  course_pair_stopped_apart:
    "成對課程的兩堂要一起停止或一起開放報名。要把兩堂設成一組，請先讓兩堂的停止狀態一樣；剛剛同時有人修改的話，請重新整理後再試一次。",
  not_found: "找不到這一項，可能已經被刪除。",
  unavailable: "系統暫時出了問題，請稍後再試。",
};

/** 新增或修改一個項目的表單。共通的隱藏欄位在這裡，各種項目的欄位放在 children。 */
export function ItemForm({
  kind,
  id,
  conferenceId,
  venueId,
  parentId,
  submitLabel,
  children,
}: {
  kind: ItemKind;
  id?: string;
  conferenceId: string;
  /** 做完回到哪個場地的編輯頁；新增場地時不填。 */
  venueId?: string;
  parentId?: string;
  submitLabel: string;
  children: ReactNode;
}) {
  return (
    <form action={saveProgrammeItem} className="flex flex-col gap-3">
      <input type="hidden" name="kind" value={kind} />
      {id && <input type="hidden" name="id" value={id} />}
      <input type="hidden" name="conferenceId" value={conferenceId} />
      {venueId && <input type="hidden" name="venueId" value={venueId} />}
      {parentId && <input type="hidden" name="parentId" value={parentId} />}
      {children}
      <SubmitButton className={cn(buttonVariants(), buttonClass, "self-start font-bold")}>{submitLabel}</SubmitButton>
    </form>
  );
}

/** 場地所在的區。課務組、報報組依這個看得到報名這個場地的人。 */
export function RegionField({ region }: { region?: Region }) {
  return (
    <label className="flex flex-col gap-1 sm:max-w-xs">
      <span className="font-semibold">
        區<span className="text-destructive">＊</span>
      </span>
      <select name="region" defaultValue={region ?? ""} required className={inputClass}>
        <option value="" disabled>
          請選擇
        </option>
        {REGIONS.map((candidate) => (
          <option key={candidate} value={candidate}>
            {REGION_LABELS[candidate]}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * 場地的兩個 LINE 群組連結（選填）。報名這個場地、勾了任一項服務或參加即席唱詩班的人，
 * 確認信裡會有對應的連結與 QR Code。每年群組不同，複製新年度時不沿用。
 */
export function LineGroupFields({
  volunteerLineUrl,
  choirLineUrl,
}: {
  volunteerLineUrl: string | null;
  choirLineUrl: string | null;
}) {
  const fields = [
    { name: "volunteerLineUrl", label: "志工 LINE 群組連結", value: volunteerLineUrl, who: "勾了任一項服務（前一天準備、中翻英翻譯、當天接待、活動後復原）的人" },
    { name: "choirLineUrl", label: "即席唱詩班 LINE 群組連結", value: choirLineUrl, who: "參加即席唱詩班的人" },
  ];
  return (
    <div className="flex flex-col gap-3">
      {fields.map((field) => (
        <label key={field.name} className="flex flex-col gap-1">
          <span className="font-semibold">{field.label}</span>
          <input
            name={field.name}
            // 用 text 不用 url：格式不對時顯示我們的說明，不是瀏覽器各自的提示。
            type="text"
            inputMode="url"
            defaultValue={field.value ?? ""}
            placeholder="https://line.me/R/ti/g/…"
            className={inputClass}
          />
          <span className="text-sm text-muted-foreground">
            {field.who}會在確認信裡收到這個連結與 QR Code。沒有群組請留空白。
          </span>
        </label>
      ))}
    </div>
  );
}

/** 名額與排序。名額空白表示不限；沒有名額的項目（場地、場次）只有排序。 */
export function NumberFields({ capacity, position = 0 }: { capacity?: number | null; position?: number }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {capacity !== undefined && (
        <label className="flex flex-col gap-1">
          <span className="font-semibold">名額</span>
          <input
            name="capacity"
            type="number"
            min={1}
            step={1}
            defaultValue={capacity ?? ""}
            placeholder="不限"
            className={inputClass}
          />
          <span className="text-sm text-muted-foreground">不限人數請留空白。</span>
        </label>
      )}
      <label className="flex flex-col gap-1">
        <span className="font-semibold">排序</span>
        <input name="position" type="number" step={1} defaultValue={position} className={inputClass} />
        <span className="text-sm text-muted-foreground">數字小的排在前面。</span>
      </label>
    </div>
  );
}

/** 刪除按鈕。不用跳出視窗，展開後再按一次才刪除。 */
export function DeleteItem({
  kind,
  id,
  venueId,
  label,
  warning,
}: {
  kind: ItemKind;
  id: string;
  venueId: string;
  label: string;
  warning?: string;
}) {
  return (
    <details>
      <summary className="cursor-pointer font-semibold text-destructive">刪除{label}</summary>
      <form action={deleteProgrammeItem} className="mt-3 flex flex-col gap-2">
        <input type="hidden" name="kind" value={kind} />
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="venueId" value={venueId} />
        <p>{warning ?? `確定要刪除這個${label}嗎？刪除後不能復原。`}</p>
        <SubmitButton
          className={cn(buttonVariants(), buttonClass, "self-start bg-destructive text-white hover:bg-destructive/80")}
        >
          確定刪除
        </SubmitButton>
      </form>
    </details>
  );
}

/** 名額的顯示文字。 */
export function capacityLabel(capacity: number | null) {
  return capacity === null ? "不限" : `${capacity} 人`;
}

/**
 * 停止或重新開放報名的按鈕（GLOSSARY「停止報名」），報名開放前後都可以按。
 * 成對課程（partnered）兩堂一起停止、一起重新開放。
 */
export function StopToggle({
  kind,
  id,
  venueId,
  stopped,
  partnered = false,
}: {
  kind: StoppableKind;
  id: string;
  venueId: string;
  stopped: boolean;
  partnered?: boolean;
}) {
  return (
    <form action={setProgrammeStopped} className="flex flex-col gap-1">
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="venueId" value={venueId} />
      <input type="hidden" name="stopped" value={String(!stopped)} />
      <SubmitButton
        className={cn(buttonVariants({ variant: stopped ? "default" : "outline" }), buttonClass, "self-start")}
      >
        {stopped ? "重新開放報名" : "停止報名"}
      </SubmitButton>
      {partnered && <span className="text-sm text-muted-foreground">成對課程的兩堂會一起{stopped ? "重新開放" : "停止"}。</span>}
    </form>
  );
}
