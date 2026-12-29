import { formatsFor } from "../format.ts";
import type { en } from "./en.tsx";

const format = formatsFor("zh-TW", "zh-TW", "digits");
const { number } = format;

/** Traditional Chinese as it is written in Taiwan. Texts for visitors are quoted in English, because they are. */
export const zhTW: typeof en = {
  lang: "zh-TW",
  format,

  frame: {
    skip: "跳到主要內容",
    sections: "主選單",
    links: "連結",
    sources: "來源",
    settings: "設定",
    look: "切換淺色或深色",
    logOut: "登出",
    copy: "複製",
    copied: "已複製",
    copyRefused: "無法複製",
    loginEnded: "登入已過期，無法確認這次有沒有儲存。你輸入的內容都還在。請在新分頁",
    logIn: "重新登入",
    loginEndedNext: "，再回到這裡按一次按鈕。",
  },

  done: {
    created: "連結已建立。",
    repeated: "這張表單剛才已經建立了下面的連結。",
    saved: "變更已儲存。",
    active: "連結恢復使用了。",
    deleted: "連結已刪除。名稱會保留，你隨時可以復原。",
    blocked: "連結已封鎖，立即生效。",
    bulk: "完成。",
    settings: "設定已儲存。",
    merged: "設定已儲存。有些設定同時在別處被改過，這裡顯示的是目前的值。",
    collection: "分類已儲存。",
    added: "來源已新增。",
    removed: "來源已移除，原有的數字會保留。",
  },

  nameProblems: {
    empty: "請輸入名稱。",
    long: "名稱最多 100 個字元。",
    characters: "名稱可以用英文字母 a 到 z、數字，以及夾在中間的「-」。要分資料夾請用「/」，例如 docs/setup。",
    reserved: "這個名稱保留給系統使用。名稱不能是「q」或「cdn-cgi」，也不能以「q/」或「cdn-cgi/」開頭。",
  },

  destinationProblems: {
    empty: "請輸入連結要前往的網址。",
    long: "網址太長了，最多 4,096 個字元。",
    invalid: "這不是完整的網址。完整的網址像這樣：https://example.com/page",
    scheme: "只能使用 http:// 或 https:// 開頭的網址。",
    login: "請拿掉網址裡的使用者名稱或密碼，這種網址常被用來騙人。",
    loop: "這是短網址服務自己的網址，連結會繞回這裡。",
  },

  problems: {
    note: "備註最多 1,000 個字元。",
    taken: "這個名稱正在使用，或曾經屬於另一個連結。用過的名稱不會再給別的連結。",
    stale: "你打開這個頁面之後，有人改了這個連結，所以這次沒有儲存。頁面現在顯示目前的值。",
    yours: "你輸入的內容是：",
    passedAll: "傳送訪客加在「?」後面的所有值：是",
    passedCampaign: "傳送訪客加在「?」後面的所有值：否",
    formUsed: "這張表單已經用來建立另一個連結。請檢查內容，再送出一次。",
    noRandomName: "找不到還沒用過的隨機名稱。請再試一次，或自己取一個名稱。",
    changedSince: "這次變更已儲存，但連結之後又被改過。頁面顯示的是目前的值。",
    collection: "分類名稱最多 50 個字元。",
    collectionStale: (chosen) => `沒有儲存：分類已在別處被改過。頁面顯示的是目前的分類，你剛才選的是「${chosen}」。`,
    changedMeanwhile: "其中有連結被改過或已經不在了，所以這次沒有做任何變更。請查看清單，再選取一次。",
    nothingSelected: "請先選取至少一個連結。",
    source: "來源可以用英文字母 a 到 z、數字和「-」，最多 32 個字元。",
    timeZone: "找不到這個時區。時區像這樣：Asia/Taipei",
    manyRequests: (requests, counted, limit) =>
      `今天大約有 ${number(requests)} 個請求。超過大約 ${number(counted)} 個就不再計算點擊。免費方案到 ${number(limit)} 個時，所有連結都會停用，直到 UTC 午夜。`,
    tooManyRequests: (requests, limit) =>
      `今天大約有 ${number(requests)} 個請求。為了讓連結繼續運作，今天不再計算點擊。免費方案到 ${number(limit)} 個時，所有連結都會停用，直到 UTC 午夜。`,
  },

  problemPages: {
    notChecked: { title: "請稍後再試", text: "Cloudflare 沒有回應，所以無法確認你的登入。" },
    notOwner: { title: "無法進入", text: "你已經登入，但這個電子郵件地址不在 OWNER_EMAILS 設定裡。" },
    noLogin: {
      title: "無法進入",
      text: "這個頁面需要透過 Cloudflare Access 登入。如果你沒有看到登入頁面，表示 Access 還沒有保護這個網址。",
    },
    notSent: { title: "沒有送出", text: "這個請求不是從管理頁面送出的。" },
    badForm: { title: "沒有儲存", text: "表單不完整。請回到上一頁，重新載入後再試一次。" },
    notFound: { title: "找不到頁面", text: "這裡什麼都沒有。" },
    broken: { title: "發生錯誤", text: "可能沒有儲存成功。請回到上一頁，重新載入並確認之後再試。" },
  },

  states: { active: "使用中", deleted: "已刪除", blocked: "已封鎖" },

  collection: {
    label: "分類",
    hint: "選一個，或輸入新的名稱；不分類就留空",
    save: "儲存分類",
  },

  list: {
    title: "連結",
    newLink: "新增連結",
    url: "要前往哪個網址？",
    name: "名稱",
    nameHint: "留空會隨機產生",
    note: "備註",
    noteHint: "只有你看得到",
    cancel: "取消",
    create: "建立連結",
    tabs: "依狀態顯示連結",
    search: "搜尋",
    allCollections: "所有分類",
    sort: "排序方式",
    newest: "最新建立",
    changed: "最近變更",
    byName: "名稱",
    noLinks: "還沒有連結",
    noLinksHint: "短網址會帶人前往長網址，而且你隨時可以改變目的地。",
    none: { active: "沒有使用中的連結", deleted: "沒有已刪除的連結", blocked: "沒有已封鎖的連結" },
    noMatch: "找不到符合的連結",
    noMatchHint: "換個關鍵字，或看看另外兩個分頁。",
    selectPage: "選取這一頁的所有連結",
    selectAll: "全選",
    select: (name) => `選取 ${name}`,
    copy: (name) => `複製 ${name}`,
    link: "連結",
    created: "建立日期",
    clicks: "7 天點擊",
    selected: "選取的連結",
    collect: "放進分類",
    continue: "繼續",
    pages: "頁碼",
    previous: "上一頁",
    page: (page, pages) => `第 ${page} 頁，共 ${pages} 頁`,
    next: "下一頁",
  },

  bulk: {
    restore: {
      label: "恢復使用",
      title: (count) => `恢復使用 ${number(count)} 個連結`,
      question: (count) => `要恢復使用 ${number(count)} 個連結嗎？`,
      effect: "這些連結會再次帶人前往目的地。",
    },
    delete: {
      label: "刪除",
      title: (count) => `刪除 ${number(count)} 個連結`,
      question: (count) => `要刪除 ${number(count)} 個連結嗎？`,
      effect: "訪客會看到「This link does not exist」（連結不存在）。你隨時可以復原。",
    },
    block: {
      label: "封鎖",
      title: (count) => `封鎖 ${number(count)} 個連結`,
      question: (count) => `要封鎖 ${number(count)} 個連結嗎？`,
      effect: "訪客會看到「This link was blocked」（連結已封鎖）。請用在危險的連結上。",
    },
    more: (count) => `還有 ${number(count)} 個`,
    collect: (count) => `把 ${number(count)} 個連結放進分類`,
    different: "這些連結目前在不同的分類。儲存後會全部移到同一個分類；如果欄位留空，就全部移出分類。",
  },

  link: {
    copy: "複製短網址",
    open: "開啟",
    url: "目標網址",
    comma: "、",
    oldNames: "仍然有效的舊名稱：",
    oldNamesReserved: "同樣保留的舊名稱：",
    share: "分享",
    qr: (address) => `${address} 的 QR Code`,
    svg: "印刷用 SVG",
    png: "PNG",
    print: (centimeters) =>
      `印出來至少要 ${centimeters} 公分寬，用深色圖案配淺色底，並先試印一張掃描看看。透過 QR Code 的造訪會分開計算。`,
    places: "每個分享的地方，各用一個網址",
    noSources: () => (
      <>
        <a href="/sources">新增你的來源</a>，例如 youtube 或 discord，就能知道點擊來自哪裡。
      </>
    ),
    copyFor: (source) => `複製 ${source} 用的網址`,
    edit: "編輯",
    name: "名稱",
    nameHint: "舊名稱仍然有效",
    note: "備註",
    passAll: "傳送訪客加在「?」後面的所有值",
    passAllHint: () => (
      <>
        不勾選時，只有活動參數（<code>utm_…</code>）會傳到目標網址。你自己設定的值永遠不會被取代。
      </>
    ),
    save: "儲存變更",
    delete: "刪除",
    block: "封鎖危險連結",
    unblock: "解除封鎖",
    restore: "復原",
    keepsName: "刪除或封鎖的連結會保留名稱，所以沒有人能接手已經印出去的網址。",
    history: "變更紀錄",
    when: "時間",
    ledTo: "目標網址",
    state: "狀態",
    passedAll: "傳送「?」後面的所有值",
    longHistory: "這裡只顯示最近 100 次變更，備份裡有全部的紀錄。",
  },

  design: {
    title: "QR Code 設計",
    lead: "所有連結共用一種設計。不管在這裡怎麼選，已經印出去的 QR Code 都能繼續使用。",
    preview: "預覽",
    previewOf: "使用這個設計的 QR Code 範例",
    example: "這是範例，不會前往任何連結。",
    afterSaving: "JavaScript 已關閉，所以儲存後才會更新預覽。",
    dark: "圖案",
    darkHint: "深色",
    light: "背景",
    lightHint: "要淺很多",
    image: "中間的圖片",
    imageHint: "簡單的圖形效果最好，圓環常常無法使用",
    onlyPng: "JavaScript 已關閉，所以圖片必須是 PNG，而且最大 128 × 128 像素。",
    unreadable: "無法把這個檔案當成圖片開啟。請改用 PNG、JPEG、WebP 或 SVG。",
    noImage: "不放圖片",
    save: "儲存設計",
    reset: "恢復成黑白",
    saveHint: "儲存前會先測試各種大小的 QR Code。如果出現 Cloudflare 的錯誤頁面，表示沒有儲存，請回到上一頁再試一次。",
    noHistory: "連結的變更紀錄不包含設計的變更。",
    refused: (reason) => `沒有儲存。${reason}`,
    reasons: {
      color: "請選擇兩個顏色，寫法像這樣：#1a2b3c",
      "light-on-dark": "圖案必須比背景深。反過來的話，很多手機掃不到。",
      contrast: "兩個顏色太接近了。請選更深的圖案或更淺的背景。",
      "image-is-code": "這張圖片本身就是 QR Code，手機可能會開啟它的網址。請換一張圖片，或只用顏色。",
      "image-is-corner":
        "圖片裡有圓環或方框，中間還有圖案，手機會誤認成 QR Code 的角落。請改用沒有外框的圖片、換一張，或只用顏色。",
      unreadable: "放上這張圖片後，測試的 QR Code 掃不到。請換一張簡單一點的圖片，或只用顏色。",
      "too-large": "圖片檔案太大了，最多 67,000 位元組。",
      "not-png": "這個圖片檔案不是 PNG。",
      size: "圖片太大了，最大 128 × 128 像素。",
      kind: "這裡不能用這種 PNG。請重新存成 8 位元全彩、非交錯式的 PNG。",
      damaged: "圖片檔案已損壞。請重新存檔，或換一張圖片。",
    },
    change: "改變所有 QR Code 的外觀",
    plainSvg: "黑白 SVG",
    plainPng: "黑白 PNG",
    pngWithoutImage: "這個 PNG 有顏色，但沒有中間的圖片。SVG 兩者都有。",
  },

  statistics: {
    title: "點擊",
    range: "期間",
    ranges: { "7": "7 天", "28": "28 天", "90": "90 天", all: "全部" },
    otherDays: "其他日期",
    from: "從",
    to: "到",
    show: "顯示",
    off: "設定裡已經關閉統計，這些是之前的數字。",
    only: "只看",
    filter: (part, value) => `${part}：${value} ×`,
    removeFilter: "取消這個條件",
    noMatch: "沒有符合條件的點擊。",
    noClicks: "有人打開連結後，這裡會顯示日期、國家或地區，以及裝置。",
    total: (clicks) => (
      <>
        <strong>{number(clicks)}</strong> 次點擊
      </>
    ),
    average: (clicks) => (
      <>
        <strong>{number(clicks)}</strong> 每日平均
      </>
    ),
    best: (clicks, day) => (
      <>
        <strong>{number(clicks)}</strong> 單日最高，{day}
      </>
    ),
    throughQr: (clicks) => (
      <>
        <strong>{number(clicks)}</strong> 來自 QR Code
      </>
    ),
    units: {
      Day: {
        name: "日期",
        tab: "日",
        chart: (highest) => `每日點擊次數，最高是 ${highest}。下方表格有所有數字。`,
      },
      Week: {
        name: "週",
        tab: "週",
        chart: (highest) => `每週點擊次數，最高是 ${highest}。下方表格有所有數字。`,
      },
      Month: {
        name: "月份",
        tab: "月",
        chart: (highest) => `每月點擊次數，最高是 ${highest}。下方表格有所有數字。`,
      },
    },
    unit: "加總單位",
    weekOf: (day) => `${day} 起一週`,
    bar: (label, clicks) => `${label}：${number(clicks)}`,
    table: "以表格顯示",
    clicks: "點擊",
    more: (count) => `還有 ${count} 項`,
    source: "來源",
    noTag: "沒有標籤",
    unknownTag: "不明標籤",
    country: "國家或地區",
    unknownCountry: "不明",
    tor: "Tor 網路",
    device: "裝置",
    devices: { phone: "手機", tablet: "平板", desktop: "電腦", other: "其他" },
    via: "開啟方式",
    vias: { link: "短網址", qr: "QR Code 網址" },
    nameUsed: "使用的名稱",
    kinds: { preview: "連結預覽", bot: "機器人", prefetch: "瀏覽器預先載入" },
    notIncluded: (kinds) => `未計入：${kinds}。`,
    limits: "這些數字無法告訴你的事",
    limitsList: (timeZone, created) => (
      <>
        <li>一次點擊就是一次造訪。同一個人點兩次，就算兩次。</li>
        <li>假裝成真人的機器人會算成真人，也可能有人故意多次打開連結。</li>
        <li>資料庫忙碌時，可能會漏算幾次點擊。</li>
        <li>「QR Code 網址」表示有人打開了 QR Code 裡的網址，但也可能是複製來的，不一定是掃描。</li>
        <li>
          日期和時段以 {timeZone} 時區為準。這個連結建立於 {created}。
        </li>
        <li>YouTube、Google Analytics 等服務的計算方式不同，所以數字不會一致。</li>
      </>
    ),
  },

  sources: {
    title: "來源",
    lead: () => (
      <>
        來源就是你分享連結的地方。每個連結在每個來源都有自己的網址，例如 <code>?tag=discord</code>
        ，連結的頁面會顯示點擊來自哪裡。
      </>
    ),
    name: "新來源",
    nameHint: "英文字母、數字和「-」",
    add: "新增來源",
    none: "還沒有來源。常見的有 youtube、discord、instagram 和 newsletter。",
    remove: "移除",
    removeOne: (source) => `移除 ${source}`,
    hint: "不在清單上的標籤會合併計算為「不明標籤」，陌生人就無法捏造來源。移除來源後，原有的數字會保留。",
  },

  settings: {
    title: "設定",
    statistics: "統計",
    basic: "基本",
    basicHint: "每個連結每天的次數：國家或地區、裝置類型、你的來源，以及是否使用 QR Code 網址。",
    off: "關閉",
    offHint: "不儲存任何造訪連結的資料。已有的數字會保留，只會繼續估算所有請求的總數。",
    timeZone: "時區",
    timeZoneHint: "決定一天從什麼時候開始，只影響新的點擊",
    randomLength: "隨機名稱的長度",
    randomLengthHint: (shortest, longest) => `${shortest} 到 ${longest} 個字元。越短越容易被猜到`,
    plan: "Cloudflare 方案",
    planHint: "Ginnel 所在的帳號",
    free: "免費",
    paid: "Workers Paid",
    searchEngines: "搜尋引擎",
    searchEnginesHint: "可以收錄你的短網址嗎？",
    hide: "請它們不要收錄",
    show: "可以",
    language: "語言",
    languageHint: "只影響管理頁面，不影響訪客看到的頁面",
    automatic: "自動，依照瀏覽器",
    save: "儲存設定",
    requests: "今天的請求",
    requestsPaid: (requests) => (
      <>
        從 UTC 午夜到現在，大約有 <strong>{number(requests)}</strong> 個。
      </>
    ),
    requestsFree: (requests, counted, limit) => (
      <>
        從 UTC 午夜到現在，大約有 <strong>{number(requests)}</strong> 個。免費方案今天大約到 {number(counted)}{" "}
        個請求就不再計算點擊，到 {number(limit)} 個時所有連結都會停用，直到下一個 UTC 午夜。
      </>
    ),
    backup: "備份",
    backupText: () => (
      <>
        在專案資料夾執行 <code>npm run backup</code>
        ，會把所有連結、變更紀錄和次數存成一個檔案。如果帳號不見了，放在同一個帳號裡的備份也沒有用，所以請把檔案存到別的地方。
      </>
    ),
  },

  details: {
    full: "完整",
    fullHint:
      "另外計算時段、作業系統、瀏覽器和參照網站（訪客從哪個網站點過來），每一項分開加總。參照網站可以造假，所以陌生人能讓捏造的網站名稱出現在你的統計裡。",
    privacy: () => (
      <>
        「基本」和「完整」只加總每天的次數，不儲存任何單次造訪。但如果連結一天只被打開一次，這些數字說的就是那一次。
        <a href="https://github.com/LeoriumDev/ginnel/blob/main/docs/privacy.md">會儲存哪些資料</a>
      </>
    ),
    level: "等級",
    rows: "每次點擊寫入列數",
    until: "免費方案計算到",
    requests: (requests) => `每天約 ${number(requests)} 個請求`,
    costs: (limit, counted) =>
      `Cloudflare 免費方案每天可以寫入 ${number(limit)} 列，用完後所有連結都會停用，直到 UTC 午夜。所以 Ginnel 大約寫到 ${number(counted)} 列就不再計算點擊。付費方案沒有每日上限。`,
    requestsOff: (requests, limit) => (
      <>
        從 UTC 午夜到現在，大約有 <strong>{number(requests)}</strong> 個。免費方案到 {number(limit)}{" "}
        個時，所有連結都會停用，直到下一個 UTC 午夜。
      </>
    ),
    requestsStopped: (requests, limit) => (
      <>
        從 UTC 午夜到現在，大約有 <strong>{number(requests)}</strong>{" "}
        個。為了讓連結繼續運作，今天不再計算點擊。免費方案到 {number(limit)} 個時，所有連結都會停用，直到下一個 UTC
        午夜。
      </>
    ),
    manyRequestsOff: (requests, limit) =>
      `今天大約有 ${number(requests)} 個請求。免費方案到 ${number(limit)} 個時，所有連結都會停用，直到 UTC 午夜。`,

    hour: "時段",
    system: "作業系統",
    browser: "瀏覽器",
    site: "參照網站",
    other: "其他",
    inApp: "App 內建瀏覽器",
    noSite: "未提供",
    unknownSite: "無法辨識",
    basis: (counted, clicks, since) =>
      `${counted < clicks ? `${number(clicks)} 次點擊中的 ${number(counted)} 次` : `${number(counted)} 次點擊`}，從 ${since} 開始計算`,
    chart: (highest) => `一天中各時段的點擊次數，最高是 ${highest}。下方表格有所有數字。`,
    mostSites: (count) => `只顯示次數最多的 ${number(count)} 個網站。`,
    turnOn: () => (
      <>
        目前沒有計算時段、作業系統、瀏覽器和參照網站。到<a href="/settings">設定</a>
        選擇「完整」，就會從那時開始計算。
      </>
    ),
    waiting: "下次有人點擊後，這裡會顯示時段、作業系統、瀏覽器和參照網站。",
    turnedOff: "設定裡已經關閉時段、作業系統、瀏覽器和參照網站的統計，這些是之前的數字。",
    none: (since) => `這段期間沒有計算時段、作業系統、瀏覽器和參照網站。這個連結從 ${since} 開始才有這些數字。`,
    notWithFilter:
      "只看部分點擊時，不會顯示時段、作業系統、瀏覽器和參照網站。這幾項分開計算，所以無法知道哪些屬於同一次點擊。",
    lastDays: (days) => `時段、作業系統、瀏覽器和參照網站只顯示這段期間的最後 ${number(days)} 天。`,
    limitsList: () => (
      <>
        <li>很多 iPad 會自稱是 Mac，Brave 等瀏覽器則會自稱是 Chrome。</li>
        <li>很多 App 和網站不會說明訪客從哪裡來，這些算在「未提供」。瀏覽器提供的網站也可能是捏造的。</li>
        <li>「無法辨識」是指不是一般網址的內容。如果某一天的網站已經太多，之後新出現的網站也算在這裡。</li>
      </>
    ),
  },
};
