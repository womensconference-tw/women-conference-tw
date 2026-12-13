import type { Locale } from "./locale";

/*
 * 報名表上的肖像使用授權同意書（Release to Use Image）。只有英文具法律約束力；中文是參考譯文，
 * 中文頁面在譯文後附上英文原文。中英文的段落數不同，所以不放在 messages.ts 的對照檔裡。
 */

/** 肖像使用授權同意書的內容：標題、開頭幾段、各條（條文標題可以沒有）。 */
export type Release = {
  /** 這一份是翻譯時：說明只有英文具法律約束力，並附上英文原文。 */
  translation?: { note: string; originalLabel: string };
  title: string;
  intro: string[];
  /** 開頭之後、授權人名字那一行的標籤（含冒號），例如「授權人：」。 */
  grantorLabel: string;
  sections: { heading?: string; paragraphs: string[] }[];
};

/** 肖像使用授權同意書的英文原文：只有英文具法律約束力，中文頁面也附上這一份。 */
const RELEASE_EN: Release = {
  title: "Release to Use Image",
  intro: [
    "This Release to Use Image (hereinafter, “Release”) is an agreement and release between Intellectual Reserve, Inc. (IRI), and:",
  ],
  grantorLabel: "Grantor: ",
  sections: [
    {
      heading: "Terms and Conditions",
      paragraphs: [
        "In consideration of the mutual promises and covenants hereinafter contained, and for other good and valuable consideration, Grantor and IRI hereby agree:",
      ],
    },
    {
      paragraphs: [
        "1. Grantor hereby irreversibly grants to IRI, its related entities, and their respective employees, agents, and representatives (collectively “IRI”), the full right to create and obtain, in the past, now, and in the future, images, photographs, video, audio, interviews, stories, personal histories, and any other recordings, documents, or materials Grantor may make available to IRI (in whole or in part, in any and all languages, and with or without credit to Grantor), in any now known or future media, of Grantor’s name, image, voice, likeness, personal information, or other items (collectively “Grantor’s Image”). Grantor further authorizes IRI to copyright, adapt, edit, summarize, reproduce, perform, display, distribute, publish, license, sell, broadcast, post or stream over the Internet, create derivative works from, and otherwise use any and all parts of Grantor’s Image, forever and throughout the world, in any and all manners, and in any and all forms of media that IRI believes suitable.",
      ],
    },
    {
      paragraphs: [
        "2. Grantor hereby agrees that Grantor shall have no right (including, without limitation, copyright), title, or interest in or to Grantor’s Image or to any IRI work or publication or any material included therein pursuant to this Release and that Grantor shall have no claim of any kind or nature whatsoever against IRI based on the exercise of any rights granted hereunder. Nothing herein will constitute any obligation on the part of IRI to make any use of any of the rights set forth herein. Grantor waives any and all right to payment or other compensation arising from or related to Grantor’s Image. Grantor will not state or imply, or allow others to state or imply, that IRI approves of or endorses Grantor or Grantor’s activities.",
      ],
    },
    {
      paragraphs: [
        "3. Grantor represents and warrants to IRI that Grantor is free to enter into this Release and that Grantor’s performance hereunder will not conflict with any other agreement or understanding to which Grantor may be a party.",
      ],
    },
    {
      paragraphs: [
        "4. Grantor hereby acknowledges and agrees that in the event of any breach or alleged breach by IRI of any of its obligations to Grantor, Grantor shall be limited to Grantor’s remedies at law for damages and shall not be entitled to terminate or rescind this Release. This Release shall be binding upon and inure to the benefit of the parties, their successors, heirs, assigns, and legal representatives and shall be governed by and construed in accordance with the laws of the State of Utah, excluding conflict-of-law principles. If any dispute arises out of or relates to this Release the parties agree to the jurisdiction of the courts in the State of Utah for purposes of any action instituted pursuant to this Release.",
      ],
    },
    {
      paragraphs: [
        "5. Grantor authorizes IRI to maintain and transfer to the United States records containing Grantor’s personal information as part of Grantor’s Image. Such records may include but is not limited to likeness, name, age, address, e-mail address, and other contact details. IRI uses this information to help administer the use of Grantor’s Image and to allow IRI to identify and contact Grantor as needed and for no other purpose.",
      ],
    },
  ],
};

/** 肖像使用授權同意書的中文：僅供參考。 */
const RELEASE_ZH: Release = {
  translation: { note: "*中文僅供參考，僅英文內容具備法律約束力。", originalLabel: "英文原文（具法律約束力）" },
  title: "肖像使用授權同意書",
  intro: [
    "本肖像使用授權同意書（以下簡稱「本同意書」）係由 Intellectual Reserve, Inc.（以下簡稱「IRI」）與下列授權人雙方所訂立之協議及授權文件：",
  ],
  grantorLabel: "授權人：",
  sections: [
    {
      heading: "條款與條件（Terms and Conditions）",
      paragraphs: [
        "基於本同意書所載雙方相互作出的承諾與約定，以及其他充分且有價值之對價，授權人與 Intellectual Reserve, Inc.（以下簡稱「IRI」）茲同意下列條款：",
      ],
    },
    {
      heading: "第一條　肖像及相關資料之授權使用",
      paragraphs: [
        "授權人茲不可撤銷地授予 IRI、其關係企業，以及各該企業之員工、代理人及代表（以下合稱「IRI」）完整之權利，得就授權人之姓名、影像、聲音、肖像、個人資料或其他相關事項，於過去、現在及未來製作及取得影像、照片、影片、錄音、訪談、故事、個人歷史，以及授權人可能提供予 IRI 之任何其他錄製內容、文件或資料（無論全部或部分、使用任何語言，以及是否註明授權人姓名），並得以目前已知或未來開發之任何媒體形式使用之（以下合稱「授權人之肖像資料」）。",
        "授權人進一步授權 IRI，得就授權人之肖像資料之全部或任何部分，進行著作權登記、改編、編輯、摘要、重製、公開演出、公開展示、散布、出版、授權、銷售、廣播、透過網際網路發布或串流傳輸、創作衍生著作，以及其他形式之使用。",
        "上述授權為永久性、全球性之授權，IRI 得依其認為適當之任何方式及任何媒體形式使用授權人之肖像資料。",
      ],
    },
    {
      heading: "第二條　權利歸屬及報酬拋棄",
      paragraphs: [
        "授權人茲同意，對於依據本同意書所使用之授權人肖像資料，或 IRI 所製作、出版之任何作品、出版品及其中所包含之任何資料，授權人均不享有任何權利（包括但不限於著作權）、所有權或其他權益。",
        "授權人亦同意，不得因 IRI 行使本同意書所授予之任何權利，而對 IRI 提出任何形式或性質之請求或主張。",
        "本同意書之任何條款均不構成 IRI 必須行使本同意書所載任何權利之義務。",
        "授權人放棄因其肖像資料之使用所產生或與之相關之任何付款、報酬或其他補償請求權。",
        "授權人不得自行聲稱或暗示，亦不得允許他人聲稱或暗示，IRI 認可、支持或背書授權人或其活動。",
      ],
    },
    {
      heading: "第三條　授權人之聲明與保證",
      paragraphs: [
        "授權人向 IRI 聲明並保證，其有權自由簽訂本同意書，且履行本同意書所載義務，不會與授權人作為當事人之任何其他協議或約定發生衝突。",
      ],
    },
    {
      heading: "第四條　違約救濟、契約效力及準據法",
      paragraphs: [
        "授權人茲確認並同意，如 IRI 違反或被指稱違反其對授權人所負之任何義務，授權人僅得依法律規定請求損害賠償，不得終止或撤銷本同意書。",
        "本同意書對雙方當事人及其繼受人、繼承人、受讓人與法定代理人均具有拘束力，並使其享有本同意書所定之利益。",
        "本同意書應以美國猶他州法律為準據法，並依該州法律解釋，但不適用其法律衝突原則。",
        "如因本同意書產生任何爭議，或發生與本同意書相關之爭議，雙方同意由美國猶他州法院就依據本同意書提起之任何訴訟行使管轄權。",
      ],
    },
    {
      heading: "第五條　個人資料之保存及跨境傳輸",
      paragraphs: [
        "授權人授權 IRI 保存包含授權人個人資料之紀錄，並得將該等紀錄傳輸至美國，作為授權人肖像資料之一部分。",
        "該等紀錄可能包括但不限於授權人之肖像、姓名、年齡、地址、電子郵件地址及其他聯絡資訊。",
        "IRI 使用上述個人資料之目的，僅限於協助管理授權人肖像資料之使用，以及在必要時辨識及聯絡授權人，不得用於其他目的。",
      ],
    },
  ],
};

export const PORTRAIT_RELEASES: Record<Locale, Release> = { zh: RELEASE_ZH, en: RELEASE_EN };
