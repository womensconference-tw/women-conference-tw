import type { SupabaseClient } from "@supabase/supabase-js";
import type { Registration } from "./registration";

export type LineGroupKind = "volunteer" | "choir";

export type LineGroupLink = { kind: LineGroupKind; url: string };

/** 報名完成頁要給她的 LINE 群組：連結名稱開頭要寫年度，所以連同年度一起給。 */
export type LineGroups = { year: number; links: LineGroupLink[] };

type VenueLineUrls = { volunteer_line_url: string | null; choir_line_url: string | null };

/**
 * 她那間教堂要給她的 LINE 群組（GLOSSARY「服務意願」）：勾了任一項服務（前一天準備、中翻英翻譯、當天接待、活動後復原）
 * 給志工群組，有選聲部給即席唱詩班群組。教堂沒填連結就不給那一個。確認信與報名完成頁共用。
 */
export function lineGroupLinks(
  details: { services: readonly string[]; choirPart: string | null },
  venue: VenueLineUrls,
): LineGroupLink[] {
  return [
    ...(details.services.length > 0 && venue.volunteer_line_url
      ? [{ kind: "volunteer" as const, url: venue.volunteer_line_url }]
      : []),
    ...(details.choirPart && venue.choir_line_url ? [{ kind: "choir" as const, url: venue.choir_line_url }] : []),
  ];
}

/**
 * 讀取報名完成頁要給她的 LINE 群組。群組連結訪客讀不到（只給報名的人），所以要用網站伺服器的身分讀
 * （connect 建立連線；沒有服務也沒有唱詩班時不必連）。
 * 沒有要給的群組時回傳 undefined；讀取失敗也一樣，報名已經成功，不因此顯示錯誤（確認信裡仍有連結）。
 */
export async function getLineGroups(
  connect: () => SupabaseClient,
  registration: Pick<Registration, "venueId" | "services" | "choirPart">,
): Promise<LineGroups | undefined> {
  if (registration.services.length === 0 && !registration.choirPart) return undefined;
  try {
    const { data, error } = await connect()
      .from("venues")
      .select("volunteer_line_url, choir_line_url, conferences!inner(year)")
      .eq("id", registration.venueId)
      .maybeSingle<VenueLineUrls & { conferences: { year: number } }>();
    if (error) throw error;
    if (!data) return undefined;
    const links = lineGroupLinks(registration, data);
    return links.length > 0 ? { year: data.conferences.year, links } : undefined;
  } catch (error) {
    console.error("讀取 LINE 群組連結失敗", error);
    return undefined;
  }
}
