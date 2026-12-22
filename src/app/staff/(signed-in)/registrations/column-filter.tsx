"use client";

import { ChevronsUpDown } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { LoadingOverlay } from "@/components/loading-overlay";

export type ColumnFilterOption = { label: string; href: string; selected: boolean };

/**
 * 名單表頭的篩選（肖像授權、狀態）：欄名旁有上下箭頭，點了選「全部／同意／不同意」這類選項，選完馬上換成篩選後的名單。
 * 用看不見的下拉選單蓋在欄名上，手機和電腦都用瀏覽器原本的選單，鍵盤也操作得到。
 * 下拉選單看不見，它自己的焦點框也看不見，所以用鍵盤移到這裡時在欄名外面畫框。
 * 每個選項的網址由伺服器算好（保留搜尋字、年度等其他條件）。換頁要等資料庫，等的時候蓋住整個畫面轉圈圈。
 */
export function ColumnFilter({ label, options }: { label: string; options: ColumnFilterOption[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const selected = options.findIndex((option) => option.selected);
  // 第一個選項是「全部」；選了別的，欄名後面標出目前只看哪一種。
  const active = selected > 0 ? options[selected] : undefined;

  return (
    <label className="relative inline-flex cursor-pointer items-center gap-1 rounded whitespace-nowrap outline-offset-2 hover:underline has-[select:focus-visible]:outline-2 has-[select:focus-visible]:outline-ring">
      <span>
        {label}
        {active && `：${active.label}`}
      </span>
      <ChevronsUpDown aria-hidden className="size-4 shrink-0" />
      <select
        aria-label={`${label}篩選`}
        value={String(Math.max(selected, 0))}
        onChange={(event) => {
          const option = options[Number(event.target.value)];
          if (option) startTransition(() => router.push(option.href));
        }}
        className="absolute inset-0 cursor-pointer opacity-0"
      >
        {options.map((option, index) => (
          <option key={option.label} value={index}>
            {option.label}
          </option>
        ))}
      </select>
      <LoadingOverlay show={pending} label="載入中…" />
    </label>
  );
}
