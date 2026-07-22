// 澎湖肌力動起來！健康增肌多元運動班 — 報名系統後端
// 架構跟 OCEAN POP! 海洋小勇士一樣：GitHub Pages 前台 + 這支 Apps Script（JSONP）+ Google 試算表
const SHEET_ID = "1YTbDOo6eUn2c5jBZyzrsNOMsYdl2ZSOKECYfQpgcLNU";

const SHEETS = {
  settings: "活動設定",
  registrations: "報名資料",
  faq: "Q&A"
};

const DEFAULT_SETTINGS = [
  ["活動名稱", "澎湖肌力動起來！健康增肌多元運動班", "前台主標題"],
  ["上課時間", "每週三晚上 19:30–21:00、每週日下午 14:30–16:00", "前台顯示上課時間"],
  ["報名狀態", "開放", "填「開放」才可以送出；其他文字會關閉報名"],
  ["截止公告", "感謝大家熱情報名，本期課程報名已截止！\n如有新班或空位將另行公告，請留意皇家樂活官方 LINE。\n\n⚠️ 請尚未轉帳的學員，於報名後五天內完成轉帳，以保留名額，感謝您的配合！", "報名關閉時前台會顯示這段文字，可自行修改（在格子裡按 Alt+Enter 可換行）"]
];

const FAQ_HEADERS = ["問題", "回答"];

const DEFAULT_FAQ = [
  ["上課時間是什麼時候？", "每週三晚上 19:30–21:00、每週日下午 14:30–16:00，報名時可以選擇您方便的時段喔！"],
  ["沒有運動經驗可以參加嗎？", "當然可以！課程由專業教練帶領，會依每個人的體能狀況調整強度，新手和長輩都能安心參加。"],
  ["費用怎麼繳？", "報名成功後，畫面會顯示轉帳資訊（郵局代號、戶名、帳號），依指示轉帳即可，我們會另行確認收款。"],
  ["協會會員價怎麼認定？", "只要是澎湖縣皇家樂活健康運動協會的會員，即可用會員價報名。不確定自己是不是會員，歡迎透過官方 LINE 詢問。"],
  ["可以先體驗一堂再決定嗎？", "可以！單堂課程體驗價只要 $250，歡迎先來體驗看看再報名完整課程。"],
  ["還有其他問題怎麼辦？", "歡迎加入皇家樂活官方 LINE 詢問，我們會盡快回覆您！"]
];

const REGISTRATION_HEADERS = [
  "時間",
  "姓名",
  "聯絡電話",
  "身分別",
  "報名方案",
  "應繳金額",
  "特殊狀況或備註",
  "轉帳後五碼",
  "繳費情況",
  "管理備註"
];

const PAYMENT_STATUS_OPTIONS = ["已繳費", "未繳費"];

// 價目表：金額一律以後端這份為準（前台只是顯示用，避免被改參數亂填金額）
const IDENTITIES = ["全民運動補助方案", "會員優惠價"];

// 舊名稱相容：前後台更新的空窗期若送來舊值，自動對應成新名稱
const IDENTITY_ALIAS = {
  "一般學員": "全民運動補助方案",
  "全民運動推廣價": "全民運動補助方案",
  "協會會員": "會員優惠價"
};

const PRICES = {
  "24堂完整班": { "全民運動補助方案": 3600, "會員優惠價": 3400, original: "原價 $6,000" },
  "12堂精選班": { "全民運動補助方案": 2000, "會員優惠價": 1900, original: "原價 $3,000" },
  "6堂體驗班": { "全民運動補助方案": 1100, "會員優惠價": 1050, original: "原價 $1,500" },
  "澎澄運動班（5堂+1）": { "全民運動補助方案": 1500, "會員優惠價": 1400, original: "單堂原價 $380" },
  "單堂課程體驗": { "全民運動補助方案": 250, "會員優惠價": 250, original: "" }
};

function doGet(e) {
  const params = e.parameter || {};
  const action = params.action || "status";
  const callback = sanitizeCallback_(params.callback);

  let result;

  try {
    setupSheets_();

    if (action === "submit") {
      result = submitRegistration_(params);
    } else if (action === "faq") {
      result = getFaq_();
    } else {
      result = getStatus_();
    }
  } catch (error) {
    result = {
      status: "error",
      message: error.message || "系統錯誤"
    };
  }

  return output_(result, callback);
}

// 第一次可手動執行這個，會自動建立後台工作表
function setupSheet() {
  setupSheets_();
}

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu("報名系統")
    .addItem("整理報名資料（依時間排序）", "sortRegistrations")
    .addItem("更新報名資料表頭（改名/新增欄位，保留既有資料）", "updateRegistrationHeaders")
    .addItem("重建報名資料表（更新欄位，僅在還沒有正式報名資料時使用）", "rebuildRegistrationSheet")
    .addToUi();
}

function updateRegistrationHeaders() {
  const sheet = getSs_().getSheetByName(SHEETS.registrations);
  sheet.getRange(1, 1, 1, REGISTRATION_HEADERS.length).setValues([REGISTRATION_HEADERS]);
  sheet.getRange(1, 1, 1, REGISTRATION_HEADERS.length).setFontWeight("bold").setBackground("#1F7A70").setFontColor("#ffffff");
  SpreadsheetApp.getActive().toast("已更新報名資料表頭欄位（既有資料不受影響）。", "完成", 5);
}

function rebuildRegistrationSheet() {
  const ss = getSs_();
  const reg = ss.getSheetByName(SHEETS.registrations);
  if (reg) ss.deleteSheet(reg);
  setupSheets_();
  SpreadsheetApp.getActive().toast("已重建「報名資料」表（套用最新欄位）。", "完成", 5);
}

// Q&A 分頁「問題」「回答」任何時候編輯，前台的 Q&A 小工具都會自動抓最新內容（不用重新部署）
function getFaq_() {
  const sheet = getSs_().getSheetByName(SHEETS.faq);
  const values = sheet.getDataRange().getValues().slice(1);

  const items = values
    .filter(function (row) { return String(row[0] || "").trim(); })
    .map(function (row) {
      return { q: String(row[0] || "").trim(), a: String(row[1] || "").trim() };
    });

  return {
    status: "success",
    items: items
  };
}

function getSs_() {
  return SpreadsheetApp.openById(SHEET_ID);
}

function setupSheets_() {
  const ss = getSs_();

  let settings = ss.getSheetByName(SHEETS.settings);
  if (!settings) {
    settings = ss.insertSheet(SHEETS.settings);
    settings.getRange(1, 1, DEFAULT_SETTINGS.length, 3).setValues(DEFAULT_SETTINGS);
    settings.autoResizeColumns(1, 3);
  }

  let reg = ss.getSheetByName(SHEETS.registrations);
  if (!reg) {
    reg = ss.insertSheet(SHEETS.registrations);
    reg.getRange(1, 1, 1, REGISTRATION_HEADERS.length).setValues([REGISTRATION_HEADERS]);
    reg.setFrozenRows(1);
    reg.getRange(1, 1, 1, REGISTRATION_HEADERS.length).setFontWeight("bold").setBackground("#1F7A70").setFontColor("#ffffff");
    reg.autoResizeColumns(1, REGISTRATION_HEADERS.length);
    applyPaymentStatusFormatting_(reg, REGISTRATION_HEADERS.indexOf("繳費情況") + 1);
  }

  let faq = ss.getSheetByName(SHEETS.faq);
  if (!faq) {
    faq = ss.insertSheet(SHEETS.faq);
    faq.getRange(1, 1, 1, FAQ_HEADERS.length).setValues([FAQ_HEADERS]);
    faq.getRange(2, 1, DEFAULT_FAQ.length, FAQ_HEADERS.length).setValues(DEFAULT_FAQ);
    faq.setFrozenRows(1);
    faq.getRange(1, 1, 1, FAQ_HEADERS.length).setFontWeight("bold").setBackground("#1F7A70").setFontColor("#ffffff");
    faq.setColumnWidth(1, 260);
    faq.setColumnWidth(2, 420);
    faq.getRange(2, 1, DEFAULT_FAQ.length, FAQ_HEADERS.length).setWrap(true);
  }
}

// 「繳費情況」下拉選單 + 未繳費整列自動變粉紅色
function applyPaymentStatusFormatting_(sheet, statusCol) {
  if (statusCol < 1) return;
  const maxRows = Math.max(sheet.getMaxRows(), 500);

  const rule = SpreadsheetApp.newDataValidation()
    .requireValueInList(PAYMENT_STATUS_OPTIONS, true)
    .setAllowInvalid(true)
    .build();
  sheet.getRange(2, statusCol, maxRows - 1, 1).setDataValidation(rule);

  const colLetter = columnToLetter_(statusCol);
  const fullRange = sheet.getRange(2, 1, maxRows - 1, REGISTRATION_HEADERS.length);

  const pinkRule = SpreadsheetApp.newConditionalFormatRule()
    .whenFormulaSatisfied('=$' + colLetter + '2="未繳費"')
    .setBackground("#F9C9D1")
    .setRanges([fullRange])
    .build();

  sheet.setConditionalFormatRules(sheet.getConditionalFormatRules().concat([pinkRule]));
}

function columnToLetter_(column) {
  let temp;
  let letter = "";
  while (column > 0) {
    temp = (column - 1) % 26;
    letter = String.fromCharCode(temp + 65) + letter;
    column = (column - temp - 2) / 26;
  }
  return letter;
}

function getSettings_() {
  const sheet = getSs_().getSheetByName(SHEETS.settings);
  const values = sheet.getDataRange().getValues();
  const map = {};

  values.forEach(function (row) {
    if (row[0]) map[row[0]] = row[1];
  });

  return {
    activityName: map["活動名稱"] || "",
    classTime: map["上課時間"] || "",
    registrationStatus: map["報名狀態"] || "",
    closedNotice: map["截止公告"] || ""
  };
}

function getStatus_() {
  const settings = getSettings_();

  return {
    status: "success",
    activity: settings
  };
}

function submitRegistration_(params) {
  const settings = getSettings_();

  if (String(settings.registrationStatus || "").trim() !== "開放") {
    return {
      status: "closed",
      message: "目前報名尚未開放或已關閉"
    };
  }

  const name = String(params.name || "").trim();
  const phone = String(params.phone || "").trim();
  let identity = String(params.identity || "").trim();
  identity = IDENTITY_ALIAS[identity] || identity; // 舊名稱自動對應成新名稱
  const plan = String(params.plan || "").trim();
  const note = String(params.note || "").trim();

  const required = {
    姓名: name,
    聯絡電話: phone,
    身分別: identity,
    報名方案: plan
  };

  for (const key in required) {
    if (!required[key]) {
      return {
        status: "error",
        message: "「" + key + "」為必填欄位"
      };
    }
  }

  if (IDENTITIES.indexOf(identity) === -1) {
    return { status: "error", message: "身分別選項不正確" };
  }

  if (!PRICES[plan]) {
    return { status: "error", message: "報名方案選項不正確" };
  }

  const price = PRICES[plan][identity];

  const sheet = getSs_().getSheetByName(SHEETS.registrations);

  // 同姓名 + 同電話 + 同方案 視為重複報名（仍會記錄，前台會提醒）
  const isDuplicate = sheet.getDataRange().getValues().slice(1).some(function (row) {
    return String(row[1]).trim() === name &&
      String(row[2]).trim() === phone &&
      String(row[4]).trim() === plan;
  });

  sheet.appendRow([
    new Date(),
    name,
    phone,
    identity,
    plan,
    price,
    note,
    "",
    "未繳費",
    ""
  ]);

  return {
    status: "success",
    duplicate: isDuplicate,
    name: name,
    price: price
  };
}

function sortRegistrations() {
  const sheet = getSs_().getSheetByName(SHEETS.registrations);
  const lastRow = sheet.getLastRow();

  if (lastRow > 2) {
    sheet.getRange(2, 1, lastRow - 1, REGISTRATION_HEADERS.length).sort({ column: 1, ascending: true });
  }

  SpreadsheetApp.getActive().toast("已依時間排序完成。", "完成", 5);
}

function output_(result, callback) {
  if (callback) {
    return ContentService
      .createTextOutput(callback + "(" + JSON.stringify(result) + ");")
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }

  return ContentService
    .createTextOutput(JSON.stringify(result))
    .setMimeType(ContentService.MimeType.JSON);
}

function sanitizeCallback_(callback) {
  const text = String(callback || "").trim();

  if (/^[A-Za-z_$][0-9A-Za-z_$]*(\.[A-Za-z_$][0-9A-Za-z_$]*)*$/.test(text)) {
    return text;
  }

  return "";
}
