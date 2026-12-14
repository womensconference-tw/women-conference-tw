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
    "本肖像使用授權同意書（以下簡稱「本同意書」）係由 Intellectual Reserve, Inc.（以下簡稱「IRI」）與下列讓與人雙方所訂立之協議及授權文件：",
  ],
  grantorLabel: "讓與人：",
  sections: [
    {
      heading: "條款及條件",
      paragraphs: ["基於本轉讓書雙方同意之保證及約定，且為其他良好有利之考量，讓與人與 IRI 茲同意："],
    },
    {
      paragraphs: [
        "1. 讓與人茲不可撤回地授予 IRI 及其被授權人、繼承人、及受讓人（統稱「IRI」）下列許可及全部權利：",
        "a. 訪問讓與人，並就該採訪，錄製或以其他方法錄音／錄影、重製、或紀錄該訪問之內容；",
        "b. 在 IRI 製作之任何作品內永久於全球使用，包括書籍、雜誌、文章、或其他任何出版品，及／或於任何及一切現有已知或未來開發之媒體內，包括但不限於戲劇、電視、動畫、網路、及相關媒體，及於任何與此有關之廣告或文宣內，錄製、複製、重製、改編、剪輯、概述、取得版權、出版、展示、經銷、演出、及以其他方法利用該訪問之內容或成果及讓與人提供予 IRI 之資料（不論是全部或一部、以所有語言、亦不論是否註明為讓與人所提供者皆然），且得以無限制之權利，完全展現、直接引用、改述、編輯、評論、或以其他方法使用該訪問及資料之作品；並且",
        "c. 全部或一部地敘述或描繪讓與人及／或讓與人任何生平事件或傳記史，及使用讓與人姓名，及任何讓與人之圖片、照片、或畫像（單獨或與其他人一起皆可，包括讓與人之家人），該圖片、照片、或畫像係由讓與人提供予 IRI，或由 IRI 自其就有關該訪問所創作或取得之新聞資料內所得。",
      ],
    },
    {
      paragraphs: [
        "2. 讓與人茲同意，其就本轉讓書所載任何 IRI 之作品、出版品、或任何資料，並無權利（包括但不限於著作權）、所有權、或利益。且讓與人不得因 IRI 行使依本轉讓書所授予之任何權利，而對 IRI 提出任何種類或性質之請求。IRI 不須因本轉讓書所載任何事項而擔保使用任何本轉讓書中所列之權利。",
      ],
    },
    {
      paragraphs: [
        "3. 除讓與人事先已取得 IRI 書面同意外，讓與人不得就有關本轉讓書及 IRI，發佈或授權發表任何新聞報導或宣傳廣告。讓與人及任何經讓與人管控、授權，或與讓與人有關係之任一第三人（以下簡稱「第三人」），皆不得聲明或暗示 IRI 為讓與人或讓與人之行為，予以核准、贊助或背書；讓與人或任一第三人亦不得允許任何有關該核准、贊助或背書之聲明或臆測持續延伸，不論該核准、贊助或背書，是否係被宣稱或暗指其消息係來自於 IRI，或是起因於 IRI 使用或行使本轉讓書授與之權利者皆然。",
      ],
    },
    {
      paragraphs: [
        "4. 讓與人向 IRI 聲明並保證，讓與人得自由簽訂本轉讓書，且讓與人就本轉讓書之履行，將不致與讓與人可能為當事人之任何其他合約或協議相衝突。若第三人有任何要求，讓與人同意為 IRI 加以辯護，並賠償 IRI 因此所遭受之任何費用、支出、及／或損失，包括因讓與人就本轉讓書所為任何陳述或保證之違約，所生之合理律師費用及花費。",
      ],
    },
    {
      paragraphs: [
        "5. 讓與人茲承認並同意，若 IRI 因其對讓與人之義務，產生違約或疑似違約之情事，讓與人僅得依法就損害請求賠償，且讓與人無權終止或撤銷本轉讓書。本轉讓書約束並適用於雙方當事人、其繼承人、子嗣、受讓人、及法定代理人，且除法律衝突原則外，依猶他州法律管理及解釋。若因本轉讓書或有關本轉讓書所生之任何爭議，當事人應透過聯繫、相互協調、及其他調停方式，盡全力和解糾紛。若當事人無法以此方式化解爭端，雙方同意依本轉讓書就該行為所示目的，提交猶他州管轄法院仲裁。",
      ],
    },
  ],
};

export const PORTRAIT_RELEASES: Record<Locale, Release> = { zh: RELEASE_ZH, en: RELEASE_EN };
