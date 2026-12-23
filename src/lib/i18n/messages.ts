import { REGISTRANT_ROLE_LABELS } from "../registration";
import type { Locale } from "./locale";

/*
 * 固定介面文字（按鈕、欄位名、錯誤訊息）的中英對照檔。每年會換的內容放資料庫，不放這裡。
 * 中文是基準：英文少了鍵或多了鍵，型別檢查都會失敗。
 * 要帶入資料的文字寫成函式，參數已經格式化好。
 */
const zh = {
  site: {
    title: "台灣姐妹大會",
    // 分頁標題與分享到 LINE 的標題：這個網站只做報名（大會介紹在大會網站）。
    shareTitle: "台灣姐妹大會報名",
    description: "報名台灣姐妹大會，或查詢、修改自己的報名。",
  },
  // 切換按鈕顯示「要切換過去的那個語言」，用該語言自己的寫法。
  languageSwitch: "English",
  languageSwitching: "切換中，請稍候…",
  // 後台的預覽報名首頁、預覽報名表：只有登入的工作人員看得到，最上方說明這是預覽。
  preview: {
    homeNotAnnounced: "預覽模式：訪客還看不到這些內容。",
    homeAnnounced: "預覽模式：這是訪客現在看到的報名首頁。",
    register: "預覽模式：這是報名表的樣子，不能送出，也不會寄信。",
    registerNoOptions: "還沒有場地或支聯會，報名表沒有東西可選。",
    submitDisabled: "預覽模式不能送出",
  },
  // 報名入口頁（/，ADR 0012）。
  landing: {
    title: (year: number) => `${year} 台灣姐妹大會報名`,
    registerButton: "我要報名",
    proxyButton: "幫家人或朋友報名",
    lookupButton: "查詢或修改報名",
    conferenceSite: "到大會網站看大會介紹與程序",
    comingSoon: "大會資訊即將公布，請稍後再來看看。",
    church: "耶穌基督後期聖徒教會",
    backToTop: "回到最上面",
    // 前面寫「大會日期」，才不會被當成報名日期（下面的報名狀態卡也有日期）。
    conferenceDay: (date: string) => `大會日期：${date}`,
    conferenceTime: (start: string, end: string) => `${start} – ${end}`,
    conferenceStartsAt: (start: string) => `${start} 開始`,
    registrationOpensSoon: "報名開放時間即將公布",
    notOpenHeading: "報名還沒開始",
    opensOn: (dateTime: string) => `開放報名：${dateTime}`,
    closesOn: (dateTime: string) => `報名截止：${dateTime}`,
    openHeading: "現在可以報名",
    canChangeUntil: (date: string) => `${date}以前都可以自己修改。`,
    closedHeading: "報名已經截止",
    closedDescription: "已報名的姐妹可以查詢自己的資料。報名截止後，網站上不能修改或取消。如有疑問，請聯絡您所屬支會或分會的慈助會會長。",
    lookupOnlyButton: "查詢我的報名",
  },
  register: {
    title: "報名台灣姐妹大會",
    proxyIntro: "您正在幫家人或朋友報名：姓名請填她的名字，電話可以填您自己的。",
    anotherIntro: "已帶入上一位的電話、Email、支聯會、支會和場地。請填這一位的姓名；不一樣的地方可以直接修改。",
    stepProgress: (current: number, total: number, title: string) =>
      `第 ${current} 步（共 ${total} 步）：${title}`,
    stepTitles: ["基本資料", "選擇場地", "選擇課程", "午餐與服務", "肖像權同意與確認"],
    nameLabel: "姓名",
    phoneLabel: "電話",
    phoneHint: "手機或家裡電話都可以。幫家人報名，可以填您自己的電話。",
    noPhoneLabel: "我沒有電話（送出後系統會給您一組報名編號）",
    emailLabel: "Email（選填）",
    emailHint: "填了 Email 才會收到確認信。",
    emailShortLabel: "Email",
    lineIdShortLabel: "LINE ID",
    lineIdLabel: "LINE ID（選填）",
    stakeLabel: "支聯會",
    wardLabel: "支會",
    wardsOf: (stake: string) => `請選擇${stake}的支會`,
    findWardButton: "不知道支聯會？直接找支會",
    findWardLabel: "輸入支會名稱的一部分，例如「新店」",
    findWardNoMatch: "找不到符合的支會。請換個字試試，或從上面的支聯會找。",
    wardWithStake: (ward: string, stake: string) => `${ward}（${stake}）`,
    roleLabel: "身分類別",
    roleHint: "大多數姐妹請選「與會姐妹」。",
    roleNames: REGISTRANT_ROLE_LABELS,
    venueLabel: "場地",
    venueHint: "任何一個場地都可以選，不限所屬的支聯會。",
    coursesHint: "每個場次請選一門課；這個時段不上課的話，請選「不選課」。標示「已額滿」的課程不能選。",
    noCourses: "這個場地不用選課，請按「下一步」。",
    full: "已額滿",
    noCourse: "不選課",
    speakerLabel: "講師",
    // 課程的說明欄位當成自備物品，報名表、報名資料與確認信都用紅字標出。
    suppliesLabel: "自備物品",
    showSupplies: "展開",
    hideSupplies: "收起",
    pairedWith: (session: string, course: string) => `兩堂連續的課：選這堂會一起選${session}的「${course}」。`,
    sessionAllFull: "這個場次的課程都額滿了。可以選「不選課」，或回上一步改選其他場地。",
    lunchLabel: "午餐",
    lunchHint: "請選一份午餐；不在大會用餐請選「不需要」。標示「已額滿」的不能選。",
    noLunch: "不需要",
    servicesLabel: "服務意願（選填）",
    servicesShortLabel: "服務意願",
    servicesHint: "願意幫忙的服務請勾選，可以選好幾項；沒有也沒關係。",
    choirLabel: "即席唱詩班",
    choirHint: "願意參加的話，請選您的聲部。",
    noChoir: "不參加",
    choirParts: { soprano: "女高音1", soprano2: "女高音2", alto: "女低音" },
    serviceNames: {
      setup: "前一天準備",
      translation: "中翻英翻譯",
      reception: "當天接待",
      cleanup: "活動後復原",
    },
    choirWithPart: (part: string) => `即席唱詩班（${part}）`,
    noServices: "無",
    serviceListSeparator: "、",
    printedHandbookLabel: "紙本手冊",
    printedHandbookYes: "需要紙本手冊（給真正需要的姐妹）",
    printedHandbookNo: "不需要紙本手冊（無紙化愛地球）",
    printedHandbookShortYes: "需要",
    printedHandbookShortNo: "不需要",
    // 同意書的內文在 portrait-release.ts（中英文段落數不同，不放在這個對照檔）。
    portraitConsentHeading: "肖像使用授權同意",
    portraitConsentSummary: "本活動期間將進行拍照及錄影，作為活動紀錄、教會刊物、網站及相關宣傳用途。",
    portraitConsentReadFull: "閱讀完整肖像使用授權同意書",
    portraitConsentAgree: "我已閱讀並同意肖像使用授權。",
    portraitConsentDecline: "我不同意肖像使用授權。",
    portraitConsentOptionalHint: "不同意肖像使用授權，不影響您參加本次姐妹大會。",
    reviewHeading: "請確認您的資料",
    reviewEditHint: "要修改哪裡，請按下面的按鈕回到那一步。改好後可以直接回到這一頁。",
    editButtons: ["修改基本資料", "修改場地", "修改課程", "修改午餐與服務"],
    backToReviewButton: "改好了，回到確認頁",
    notProvided: "未填",
    noPhone: "沒有電話",
    nextButton: "下一步",
    backButton: "回上一步",
    submitButton: "確認送出報名",
    submittingButton: "送出中，請稍候…",
    fixErrors: "有資料需要修改，請看紅字的說明。",
    notOpenHeading: "目前不在報名期間",
    notOpenDescription: "報名開放與截止的時間請看報名首頁。",
    homeButton: "回報名首頁",
    errors: {
      nameRequired: "請填寫姓名。",
      nameTooLong: "姓名太長了，請填 50 個字以內。",
      phoneRequired: "請填寫電話。如果沒有電話，請勾選下方的「我沒有電話」。",
      phoneInvalid: "電話號碼格式不對，請只填數字，例如 0912345678 或 02-23456789。",
      emailInvalid: "Email 格式不對，請檢查有沒有「@」和「.」，例如 name@example.com。沒有 Email 可以不填。",
      lineIdTooLong: "LINE ID 太長了，請填 50 個字以內。",
      stakeRequired: "請選擇支聯會。",
      stakeUnavailable: "您選的支聯會已經不能選了，請重新選擇。",
      wardRequired: "請選擇支會。",
      wardUnavailable: "您選的支會已經不能選了，請重新選擇。",
      venueRequired: "請選擇場地。",
      venueUnavailable: "您選的場地已經不能選了，請重新選擇。",
      courseRequired: "每個場次都要選一門課或「不選課」，請選擇還沒選的場次。",
      coursePairRequired: "兩堂連續的課要一起選，請兩堂都選，或兩個場次都改選其他課程。",
      courseFull: "您選的課程剛剛被選滿了，請改選其他課程。其他資料都還在，不用重填。",
      lunchRequired: "請選一份午餐，或選「不需要」。",
      lunchUnavailable: "您選的午餐已經不能選了，請重新選擇。",
      lunchFull: "您選的午餐剛剛被訂完了，請改選其他午餐。其他資料都還在，不用重填。",
      servicesInvalid: "服務意願有無法辨識的選項，請重新勾選。",
      printedHandbookRequired: "請選擇是否需要紙本手冊。",
      portraitConsentRequired: "請選擇是否同意肖像使用授權。",
      roleInvalid: "請選擇身分類別。",
      notOpen: "目前不在報名期間，報名沒有送出。",
      alreadyRegistered: "這個姓名和電話已經報名過了，報名沒有再送出一次。要看或修改報名資料，請回報名首頁按「查詢或修改報名」。如果是幫同一支電話的家人報名，請確認姓名有沒有填錯。",
      notFound: "找不到這筆報名，可能已經取消了。請重新查詢。",
      cancelled: "這筆報名已經取消，不能修改。要參加的話，請重新報名。",
      tooManyAttempts: "這個姓名查詢失敗太多次，請過一小時再試。",
      unknown: "系統暫時出了問題，報名沒有送出。請稍後再試一次。",
    },
    done: {
      heading: "報名完成",
      registrationNumberLabel: "報名編號",
      registrationNumberHint: "查詢報名時，請用姓名和這組報名編號。請一定要記下來。",
      screenshotHint: "您沒有填 Email，請把上面的報名資料截圖保存，或請家人幫忙記下來。",
      anotherButton: "再幫一位報名",
      // 有報名服務或即席唱詩班時，報名資料下面列出要加入的 LINE 群組（名稱和確認信一樣，見 email.lineGroups）。
      lineGroupsHeading: "請點下面的連結加入 LINE 群組：",
    },
  },
  lookup: {
    title: "查詢我的報名",
    description: "請輸入報名時填的姓名和電話。沒有電話的姐妹，請填報名編號。",
    nameLabel: "姓名",
    phoneOrNumberLabel: "電話或報名編號",
    phoneOrNumberHint: "如果是家人幫您報名，請填報名時用的那支電話。",
    submitButton: "查詢",
    submittingButton: "查詢中，請稍候…",
    resultHeading: "您的報名資料",
    cancelled: "這筆報名已經取消。",
    closedHeading: "報名已截止，現在只能查詢",
    closedDescription: "報名截止後，網站上不能修改或取消報名。如有疑問，請聯絡您所屬支會或分會的慈助會會長。",
    editButton: "修改這筆報名",
    errors: {
      nameRequired: "請填寫姓名。",
      phoneOrNumberRequired: "請填寫電話。沒有電話的姐妹，請填報名編號。",
      phoneOrNumberInvalid:
        "電話或報名編號的格式不對。電話請只填數字，例如 0912345678；報名編號是 6 個數字。",
      notFound:
        "找不到符合的報名。請確認姓名和電話（或報名編號）跟報名時填的一樣，再試一次。如有疑問，請聯絡您所屬支會或分會的慈助會會長。",
      tooManyAttempts: "這個姓名查詢失敗太多次，請過一小時再試。",
      unknown: "系統暫時出了問題，請稍後再試一次。",
    },
  },
  // 修改報名：沿用報名表的步驟與確認頁，只有這些地方的文字不同。
  edit: {
    title: "修改報名",
    stepTitles: ["聯絡資料與身分類別", "選擇場地", "選擇課程", "午餐與服務", "確認修改"],
    editButtons: ["修改聯絡資料與身分類別", "修改場地", "修改課程", "修改午餐與服務"],
    fixedDetailsHint: "姓名和支會不能在這裡修改。",
    reviewHeading: "請確認修改後的資料",
    submitButton: "確認送出修改",
    cancelButton: "不修改了，回到查詢結果",
    doneHeading: "修改完成",
    backToLookupButton: "回到查詢結果",
    errors: {
      notOpen: "目前不在報名期間，修改沒有送出。",
      // 連線中斷時修改可能已經存下，所以不說「沒有送出」。
      unknown:
        "系統暫時出了問題，不確定修改有沒有存下來。請再按一次「確認送出修改」；還是不行的話，請稍後重新查詢，看看目前的資料。",
    },
  },
  // 取消報名：在查詢結果裡確認，不用彈出視窗。
  cancel: {
    button: "取消這筆報名",
    confirmHeading: "確定要取消這筆報名嗎？",
    confirmDescription:
      "取消後，您的課程、午餐等名額會讓給其他姐妹，不能恢復。之後想參加，要重新報名，原本的名額不一定還有。",
    confirmButton: "確定取消報名",
    confirmingButton: "取消中，請稍候…",
    keepButton: "不取消，保留報名",
    done: "已經取消這筆報名。",
    errors: {
      // 回應斷掉後跨過截止才重按時，其實可能已經取消了，所以不說「沒有取消」。
      notOpen: "目前不在報名期間，網站上無法取消。請重新查詢，看看這筆報名現在的狀態。",
      notFound:
        "找不到這筆報名，可能資料剛剛改過。請重新查詢後再試一次。",
      tooManyAttempts: "這個姓名查詢失敗太多次，請過一小時再試。",
      // 連線中斷時取消可能已經存下，所以不說「沒有取消」；再按一次也不會出錯。
      unknown:
        "系統暫時出了問題，不確定報名有沒有取消。請再按一次「確定取消報名」；還是不行的話，請稍後重新查詢。",
    },
  },
  // 報名、修改、取消後寄給報名者的確認信。
  email: {
    subjects: {
      registered: "台灣姐妹大會：報名完成",
      updated: "台灣姐妹大會：報名已修改",
      cancelled: "台灣姐妹大會：報名已取消",
      // 後台重寄的確認信：內容是重寄當下的報名資料。
      resent: "台灣姐妹大會：您的報名資料",
    },
    greeting: (name: string) => `${name} 姐妹，您好：`,
    intros: {
      // 信的開頭已經有「感謝您完成報名與選課」（summary.heading），這裡不再道謝。
      registered: "以下是您完整的報名資料，請保存這封信。",
      updated: "您的報名已經修改。以下是修改後的報名資料，請保存這封信。",
      cancelled: "您的報名已經取消，名額已經讓給其他姐妹。以下是取消的報名資料。要參加的話，請重新報名。",
      resent: "以下是您目前的報名資料，請保存這封信。",
    },
    // 報名、修改、重寄的信開頭的摘要（取消信沒有）。
    summary: {
      heading: (year: number, venue: string) =>
        `您已報名參加 ${year} 年台灣姐妹大會（${venue}）！感謝您完成報名與選課，以下是您的資訊：`,
      registeredAt: "報名時間（台北時間）",
      venue: "教堂",
      stakeAndWard: "支聯會／支會",
      pairSeparator: "／",
      conferenceTime: "大會時間",
    },
    // 她那間教堂的 LINE 群組（勾了前一天準備、參加即席唱詩班的人才有）。
    lineGroups: {
      volunteerHint:
        "如果您已報名參加大會的服務工作（前一天準備、中翻英翻譯、當天接待或活動後復原），請點選下列連結加入 LINE 群組",
      choirHint: "如果您已報名參加即席唱詩班，請點選下列連結加入 LINE 群組",
      // 群組名稱開頭是年度，例如「2027金華教堂志工群組」；報名完成頁也用。
      // 資料庫還是舊版（確認信拿不到年度）時 year 是 undefined，只寫教堂名稱。
      volunteerName: (year: number | undefined, venue: string) => `${year ?? ""}${venue}志工群組`,
      choirName: (year: number | undefined, venue: string) => `${year ?? ""}${venue}即席唱詩班群組`,
      scanHint: "在電腦上看信的話，請用手機的 LINE 掃描 QR Code 加入。",
      qrAlt: (group: string) => `${group}的 QR Code`,
    },
    // 選的課程要自備物品時，開頭摘要後面的紅字提醒；下面逐行列出「課名：物品」。
    suppliesReminder: "提醒您：以下課程需要自備物品，大會當天請記得帶來：",
    lookupHint: "要查詢、修改或取消報名，請到大會網站的「查詢我的報名」，輸入姓名和電話（沒有電話的姐妹，請填報名編號）。",
    lookupLink: "查詢我的報名",
    // 純文字版的信裡，標籤和內容之間的符號。
    labelSeparator: "：",
    footer: "這封信由系統自動寄出，請不要直接回覆。如有疑問，請聯絡您所屬支會或分會的慈助會會長。",
  },
};

export type Messages = typeof zh;

const en = {
  site: {
    title: "Taiwan Women's Conference",
    shareTitle: "Taiwan Women's Conference registration",
    description: "Register for the Taiwan Women's Conference, or look up and change your registration.",
  },
  languageSwitch: "中文",
  languageSwitching: "Switching, please wait…",
  preview: {
    homeNotAnnounced: "Preview mode: visitors can't see this yet.",
    homeAnnounced: "Preview mode: this is the registration home page visitors see now.",
    register: "Preview mode: this is how the registration form looks. It can't be submitted and sends no email.",
    registerNoOptions: "There are no venues or stakes yet, so the registration form has nothing to choose.",
    submitDisabled: "Can't submit in preview mode",
  },
  landing: {
    title: (year: number) => `${year} Taiwan Women's Conference registration`,
    registerButton: "Register now",
    proxyButton: "Register a family member or friend",
    lookupButton: "Look up or change a registration",
    conferenceSite: "About the conference and programme: visit the conference website",
    comingSoon: "Conference details are coming soon. Please check back later.",
    church: "The Church of Jesus Christ of Latter-day Saints",
    backToTop: "Back to top",
    conferenceDay: (date: string) => `Conference date: ${date}`,
    conferenceTime: (start: string, end: string) => `${start} – ${end} (Taiwan time)`,
    conferenceStartsAt: (start: string) => `Starts at ${start} (Taiwan time)`,
    registrationOpensSoon: "The registration opening date will be announced soon",
    notOpenHeading: "Registration hasn't opened yet",
    opensOn: (dateTime: string) => `Registration opens: ${dateTime} (Taiwan time)`,
    closesOn: (dateTime: string) => `Registration closes: ${dateTime} (Taiwan time)`,
    openHeading: "Registration is open",
    canChangeUntil: (date: string) => `You can change it yourself until ${date}.`,
    closedHeading: "Registration has closed",
    closedDescription:
      "If you have registered, you can still look up your details. Now that registration has closed, registrations can't be changed or cancelled on the website. If you have questions, please contact your ward or branch Relief Society president.",
    lookupOnlyButton: "Look up my registration",
  },
  register: {
    title: "Register for the Taiwan Women's Conference",
    proxyIntro:
      "You are registering a family member or friend: enter her name, and you can use your own phone number.",
    anotherIntro:
      "The phone number, email, stake, ward and venue from the previous person are already filled in. Enter this person's name, and change anything that is different.",
    stepProgress: (current: number, total: number, title: string) =>
      `Step ${current} of ${total}: ${title}`,
    stepTitles: [
      "Your details",
      "Choose a venue",
      "Choose your classes",
      "Lunch and service",
      "Photo consent and review",
    ],
    nameLabel: "Name",
    phoneLabel: "Phone number",
    phoneHint:
      "A mobile or home number is fine. If you are registering a family member, you can use your own number.",
    noPhoneLabel: "I don't have a phone (you will get a registration number after submitting)",
    emailLabel: "Email (optional)",
    emailHint: "You will only get a confirmation email if you enter an email address.",
    emailShortLabel: "Email",
    lineIdShortLabel: "LINE ID",
    lineIdLabel: "LINE ID (optional)",
    stakeLabel: "Stake",
    wardLabel: "Ward",
    wardsOf: (stake: string) => `Choose your ward in ${stake}`,
    findWardButton: "Don't know your stake? Find your ward",
    findWardLabel: "Type part of your ward's name, for example \"Xindian\"",
    findWardNoMatch: "No ward matches. Try different words, or choose your stake above.",
    wardWithStake: (ward: string, stake: string) => `${ward} (${stake})`,
    roleLabel: "Role",
    roleHint: "Most sisters should choose \"Attendee\".",
    roleNames: {
      attendee: "Attendee",
      committee: "Planning Committee Member",
      speaker: "Instructor",
      guest_leader: "Guest or Leader",
      team: "Staff",
      volunteer: "Volunteer",
    },
    venueLabel: "Venue",
    venueHint: "You can choose any venue, whichever stake you belong to.",
    coursesHint:
      "Please choose one class for each session, or \"No class\" if you won't attend a class then. Classes marked \"Full\" can't be chosen.",
    noCourses: "There are no classes to choose at this venue. Please press \"Next\".",
    full: "Full",
    noCourse: "No class",
    speakerLabel: "Speaker",
    suppliesLabel: "Please bring",
    showSupplies: "Show",
    hideSupplies: "Hide",
    pairedWith: (session: string, course: string) =>
      `Two-part class: choosing it also chooses "${course}" in ${session}.`,
    sessionAllFull:
      "All classes in this session are full. You can choose \"No class\", or go back and choose another venue.",
    lunchLabel: "Lunch",
    lunchHint:
      "Please choose a lunch, or \"No lunch\" if you won't eat at the conference. Lunches marked \"Full\" can't be chosen.",
    noLunch: "No lunch",
    servicesLabel: "Willing to serve (optional)",
    servicesShortLabel: "Serving",
    servicesHint: "Tick any ways you are willing to help. You can tick several, or none.",
    choirLabel: "Impromptu choir",
    choirHint: "If you would like to sing, please choose your voice part.",
    noChoir: "Not singing",
    choirParts: { soprano: "Soprano 1", soprano2: "Soprano 2", alto: "Alto" },
    serviceNames: {
      setup: "Setting up the day before",
      translation: "Chinese–English translation",
      reception: "Welcoming on the day",
      cleanup: "Cleaning up afterwards",
    },
    choirWithPart: (part: string) => `Impromptu choir (${part})`,
    noServices: "None",
    serviceListSeparator: ", ",
    printedHandbookLabel: "Printed handbook",
    printedHandbookYes: "I need a printed handbook (for sisters who truly need one)",
    printedHandbookNo: "I don't need a printed handbook (go paperless, care for the earth)",
    printedHandbookShortYes: "Yes",
    printedHandbookShortNo: "No",
    portraitConsentHeading: "Release to use image",
    portraitConsentSummary:
      "Photos and videos will be taken during the conference for the event record, Church publications, websites and related promotion.",
    portraitConsentReadFull: "Read the full Release to Use Image",
    portraitConsentAgree: "I have read and agree to the release to use my image.",
    portraitConsentDecline: "I do not agree to the release to use my image.",
    portraitConsentOptionalHint: "Not agreeing will not affect your attendance at the conference.",
    reviewHeading: "Please check your details",
    reviewEditHint:
      "To change something, press a button below to go back to that step. When you're done, you can come straight back here.",
    editButtons: ["Change my details", "Change venue", "Change classes", "Change lunch and service"],
    backToReviewButton: "Done, back to review",
    notProvided: "Not provided",
    noPhone: "No phone",
    nextButton: "Next",
    backButton: "Back",
    submitButton: "Submit my registration",
    submittingButton: "Submitting, please wait…",
    fixErrors: "Some details need fixing. Please read the red messages.",
    notOpenHeading: "Registration is not open right now",
    notOpenDescription: "See the registration home page for when registration opens and closes.",
    homeButton: "Back to the registration home page",
    errors: {
      nameRequired: "Please enter your name.",
      nameTooLong: "Your name is too long. Please use 50 characters or fewer.",
      phoneRequired:
        "Please enter a phone number. If you don't have a phone, tick \"I don't have a phone\" below.",
      phoneInvalid:
        "This phone number doesn't look right. Please use digits only, for example 0912345678 or 02-23456789.",
      emailInvalid:
        "This email address doesn't look right. Check that it has \"@\" and \".\", for example name@example.com. You can leave it blank.",
      lineIdTooLong: "Your LINE ID is too long. Please use 50 characters or fewer.",
      stakeRequired: "Please choose your stake.",
      stakeUnavailable: "The stake you chose is no longer available. Please choose again.",
      wardRequired: "Please choose your ward.",
      wardUnavailable: "The ward you chose is no longer available. Please choose again.",
      venueRequired: "Please choose a venue.",
      venueUnavailable: "The venue you chose is no longer available. Please choose again.",
      courseRequired: "Please choose a class or \"No class\" for each session.",
      coursePairRequired:
        "Two-part classes must be taken together. Please choose both parts, or other classes for both sessions.",
      courseFull:
        "A class you chose has just filled up. Please choose another class. Everything else you entered is still here.",
      lunchRequired: "Please choose a lunch, or \"No lunch\".",
      lunchUnavailable: "The lunch you chose is no longer available. Please choose again.",
      lunchFull:
        "The lunch you chose has just sold out. Please choose another lunch. Everything else you entered is still here.",
      servicesInvalid: "Some of your service choices weren't recognised. Please tick them again.",
      printedHandbookRequired: "Please choose whether you need a printed handbook.",
      portraitConsentRequired: "Please choose whether you agree to the release to use your image.",
      roleInvalid: "Please choose your role.",
      notOpen: "Registration is not open right now. Your registration was not submitted.",
      alreadyRegistered:
        "This name and phone number are already registered, so this registration was not submitted again. To see or change the registration, go back to the registration home page and choose \"Look up or change a registration\". If you are registering a family member who shares this phone, please check the name.",
      notFound:
        "We couldn't find this registration. It may have been cancelled. Please look it up again.",
      cancelled:
        "This registration has been cancelled, so it can't be changed. To attend, please register again.",
      tooManyAttempts:
        "There have been too many unsuccessful lookups for this name. Please try again in an hour.",
      unknown:
        "Something went wrong and your registration was not submitted. Please try again later.",
    },
    done: {
      heading: "You're registered",
      registrationNumberLabel: "Registration no.",
      registrationNumberHint:
        "Look up your registration with your name and this number. Please write it down.",
      screenshotHint:
        "You didn't give an email address. Please take a screenshot of your registration details above, or ask a family member to write them down.",
      anotherButton: "Register another person",
      lineGroupsHeading: "Please use these links to join the LINE groups:",
    },
  },
  lookup: {
    title: "Look up my registration",
    description:
      "Enter the name and phone number you registered with. If you have no phone, enter your registration number.",
    nameLabel: "Name",
    phoneOrNumberLabel: "Phone number or registration no.",
    phoneOrNumberHint:
      "If someone registered for you, use the phone number they entered.",
    submitButton: "Look up",
    submittingButton: "Looking up, please wait…",
    resultHeading: "Your registration",
    cancelled: "This registration has been cancelled.",
    closedHeading: "Registration has closed. You can only look up your registration now.",
    closedDescription:
      "Now that registration has closed, registrations can't be changed or cancelled on the website. If you have questions, please contact your ward or branch Relief Society president.",
    editButton: "Change this registration",
    errors: {
      nameRequired: "Please enter your name.",
      phoneOrNumberRequired:
        "Please enter your phone number. If you have no phone, enter your registration number.",
      phoneOrNumberInvalid:
        "That phone number or registration number doesn't look right. Phone numbers are digits only, e.g. 0912345678; registration numbers are 6 digits.",
      notFound:
        "We couldn't find a matching registration. Please check that your name and phone number (or registration number) are exactly as you registered, and try again. If you have questions, please contact your ward or branch Relief Society president.",
      tooManyAttempts:
        "There have been too many unsuccessful lookups for this name. Please try again in an hour.",
      unknown: "Something went wrong. Please try again later.",
    },
  },
  edit: {
    title: "Change my registration",
    stepTitles: ["Contact details and role", "Choose a venue", "Choose your classes", "Lunch and service", "Review changes"],
    editButtons: ["Change contact details and role", "Change venue", "Change classes", "Change lunch and service"],
    fixedDetailsHint:
      "Your name and ward can't be changed here.",
    reviewHeading: "Please check your changed details",
    submitButton: "Save my changes",
    cancelButton: "Don't change anything, back to my registration",
    doneHeading: "Your changes are saved",
    backToLookupButton: "Back to my registration",
    errors: {
      notOpen: "Registration is not open right now. Your changes were not saved.",
      unknown:
        "Something went wrong, and we're not sure whether your changes were saved. Please press \"Save my changes\" again. If that doesn't work, look up your registration again later to check your details.",
    },
  },
  cancel: {
    button: "Cancel this registration",
    confirmHeading: "Are you sure you want to cancel this registration?",
    confirmDescription:
      "Once cancelled, your places in classes, lunch and other activities go to other sisters, and this can't be undone. To attend later, you'll need to register again, and your places may no longer be available.",
    confirmButton: "Yes, cancel my registration",
    confirmingButton: "Cancelling, please wait…",
    keepButton: "No, keep my registration",
    done: "This registration has been cancelled.",
    errors: {
      notOpen:
        "Registration is not open right now, so you can't cancel on the website. Please look up your registration again to check its current status.",
      notFound:
        "We couldn't find this registration. Its details may have just changed. Please look it up again and try again.",
      tooManyAttempts:
        "There have been too many unsuccessful lookups for this name. Please try again in an hour.",
      unknown:
        "Something went wrong, and we're not sure whether your registration was cancelled. Please press \"Yes, cancel my registration\" again. If that doesn't work, look up your registration again later.",
    },
  },
  email: {
    subjects: {
      registered: "Taiwan Women's Conference: you're registered",
      updated: "Taiwan Women's Conference: your registration has been changed",
      cancelled: "Taiwan Women's Conference: your registration has been cancelled",
      resent: "Taiwan Women's Conference: your registration details",
    },
    greeting: (name: string) => `Dear ${name},`,
    intros: {
      registered: "Your full registration details are below. Please keep this email.",
      updated: "Your registration has been changed. Your updated details are below. Please keep this email.",
      cancelled:
        "Your registration has been cancelled, and your places have gone to other sisters. The cancelled registration is below. To attend, please register again.",
      resent: "Your current registration details are below. Please keep this email.",
    },
    summary: {
      heading: (year: number, venue: string) =>
        `You are registered for the ${year} Taiwan Women's Conference (${venue})! Thank you for registering and choosing your classes. Here are your details:`,
      registeredAt: "Registered at (Taipei time)",
      venue: "Chapel",
      stakeAndWard: "Stake / ward",
      pairSeparator: " / ",
      conferenceTime: "Conference time",
    },
    lineGroups: {
      volunteerHint:
        "If you signed up to serve at the conference (preparing the day before, translation, reception or cleanup), please use this link to join the LINE group",
      choirHint: "If you signed up for the impromptu choir, please use this link to join the LINE group",
      volunteerName: (year: number | undefined, venue: string) => `${year ? `${year} ` : ""}${venue} volunteer group`,
      choirName: (year: number | undefined, venue: string) =>
        `${year ? `${year} ` : ""}${venue} impromptu choir group`,
      scanHint: "If you are reading this on a computer, scan the QR code with LINE on your phone to join.",
      qrAlt: (group: string) => `QR code for ${group}`,
    },
    suppliesReminder: "Reminder: please bring these items for your classes on the day:",
    lookupHint:
      "To look up, change or cancel your registration, go to \"Look up my registration\" on the conference website and enter your name and phone number (or your registration number if you have no phone).",
    lookupLink: "Look up my registration",
    labelSeparator: ": ",
    footer:
      "This email was sent automatically. Please don't reply to it. If you have questions, please contact your ward or branch Relief Society president.",
  },
} satisfies Messages;

// `satisfies` 擋住缺鍵和多鍵；這行再擋住參數比中文少的函式（例如英文漏掉日期）。
// 這行出現「Type 'true' does not satisfy the expected type 'false'」就是英文和中文的形狀不同。
true satisfies Equal<Shape<typeof en>, Shape<Messages>>;

// 比較形狀前把文字一律當成 string、拿掉 readonly，`as const` 這種寫法才不會被誤判。
type Shape<T> = T extends string
  ? string
  : T extends (...args: infer Args) => string
    ? (...args: Args) => string
    : { -readonly [K in keyof T]: Shape<T[K]> };

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;

export const messages: Record<Locale, Messages> = { zh, en };
