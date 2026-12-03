/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as React from "react";
import { useState, useEffect, Component, useRef } from "react";
import SignatureCanvas from "react-signature-canvas";
import { jsPDF } from "jspdf";
import html2canvas from "html2canvas";

import {
  collection,
  onSnapshot,
  addDoc,
  updateDoc,
  doc,
  query,
  orderBy,
  serverTimestamp,
  setDoc,
  getDoc,
  getDocs,
  deleteDoc,
  where,
  limit,
  Timestamp,
  writeBatch,
} from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import type { User } from "firebase/auth";
import {
  auth,
  db,
  loginWithGoogle,
  loginWithEmail,
  registerWithEmail,
  resetPassword,
  updateDisplayName,
  adminCreateUser,
  logout,
  verifyResetCode,
  confirmReset,
  reauthenticate,
  changePassword,
} from "./firebase";
import {
  Equipment,
  BorrowRecord,
  UserProfile,
  EquipmentStatus,
  Accessory,
  UniformItem,
  UniformRecord,
  UniformRecordItem,
  UniformCategory,
  AuditLog,
} from "./types";
import { cn } from "./lib/utils";
import {
  printSingleRecordVoucher,
  printMemberHistoryVoucher,
  createSingleRecordPDF,
} from "./utils/uniformPdfTemplates";
import { StatusBadge } from "./components/StatusBadge";
import * as XLSX from "xlsx";
import Papa from "papaparse";
import {
  Package,
  History,
  Plus,
  LogOut,
  LogIn,
  CheckCircle2,
  Clock,
  AlertCircle,
  CheckCircle,
  ChevronRight,
  Search,
  Filter,
  User as UserIcon,
  ArrowLeftRight,
  Shield,
  Hash,
  Calendar,
  FileText,
  QrCode,
  Camera,
  Settings,
  Trash2,
  Edit,
  X,
  Key,
  Lock,
  Check,
  RotateCcw,
  Menu,
  UserPlus,
  UserX,
  Shirt,
  Users,
  Minus,
  ArrowRight,
  ArrowRightLeft,
  List,
  RefreshCw,
  FileDown,
  FileSpreadsheet,
  Printer,
  Upload,
  AlertTriangle,
  MoreVertical,
  ChevronDown,
  LayoutDashboard,
  ClipboardList,
  ShieldCheck,
  MessageSquare,
  Send,
  Loader2,
} from "lucide-react";
import { Html5QrcodeScanner } from "html5-qrcode";
import {
  format,
  addDays,
  differenceInDays,
  parseISO,
  startOfDay,
  isBefore,
  isSameDay,
} from "date-fns";
import { QRCodeSVG } from "qrcode.react";

import AdminPanel from "./components/AdminPanel";
import UniformHistory from "./components/UniformHistory";
import FeedbackForm from "./components/FeedbackForm";

enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  };
}

function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) || [],
    },
    operationType,
    path,
  };
  console.error("Firestore Error: ", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

class ErrorBoundary extends Component<
  { children: React.ReactNode },
  { hasError: boolean; error: any }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: any) {
    return { hasError: true, error };
  }

  render() {
    if (this.state.hasError) {
      let message = "發生了一些錯誤 An unexpected error occurred.";
      if (this.state.error && this.state.error.message) {
        try {
          const parsed = JSON.parse(this.state.error.message);
          if (parsed.error && parsed.error.includes("insufficient permissions")) {
            message = "權限不足，無法執行此操作 Insufficient permissions to perform this action.";
          }
        } catch (e) {
          // Not a JSON error
        }
      }
      return (
        <div className="min-h-screen bg-m3-surface flex items-center justify-center p-6 font-sans">
          <div className="max-w-md w-full bg-m3-surface-container rounded-[32px] p-8 shadow-2xl border border-m3-outline/10 text-center">
            <div className="flex flex-col items-center gap-4 mb-6">
              <div className="w-16 h-16 bg-m3-error-container text-m3-on-error-container rounded-full flex items-center justify-center shadow-inner">
                <AlertCircle size={32} />
              </div>
              <h2 className="text-2xl font-bold text-m3-on-surface">
                系統錯誤 System Error
              </h2>
            </div>
            <p className="text-m3-on-surface-variant mb-8 font-medium">
              {message}
            </p>
            <button
              onClick={() => window.location.reload()}
              className="m3-button-primary w-full py-4 text-sm font-bold uppercase tracking-widest shadow-lg"
            >
              重新整理 Reload
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// Helper to check if equipment needs maintenance based on accessories
const formatDateTime = (date: any): string => {
  if (!date) return "-";
  try {
    let d: Date;
    if (date instanceof Timestamp) {
      d = date.toDate();
    } else if (date && typeof date.toDate === "function") {
      d = date.toDate();
    } else if (typeof date === "string" || typeof date === "number") {
      d = new Date(date);
    } else if (date instanceof Date) {
      d = date;
    } else if (date && typeof date.seconds === "number") {
      d = new Date(date.seconds * 1000);
    } else {
      d = new Date(date);
    }

    if (isNaN(d.getTime())) return String(date);
    return format(d, "yyyy-MM-dd HH:mm:ss");
  } catch (e) {
    return String(date);
  }
};

const checkMaintenanceNeeded = (
  accessories: Accessory[] | undefined | null,
): boolean => {
  if (!accessories || accessories.length === 0) return false;

  const today = startOfDay(new Date());
  return accessories.some((acc) => {
    if (!acc.expiryDate) return false;
    try {
      const expiryDate = parseISO(acc.expiryDate);
      return isBefore(expiryDate, today) || isSameDay(expiryDate, today);
    } catch (e) {
      return false;
    }
  });
};

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}

const CLOTHING_SIZES = [
  "XXXS",
  "XXS",
  "XS",
  "S",
  "M",
  "L",
  "XL",
  "XXL",
  "XXXL",
];
const SHOE_SIZES = [
  "US 5",
  "US 5.5",
  "US 6",
  "US 6.5",
  "US 7",
  "US 7.5",
  "US 8",
  "US 8.5",
  "US 9",
  "US 9.5",
  "US 10",
  "US 10.5",
  "US 11",
  "US 12",
  "US 13",
];
const BERET_SIZES = [
  "54",
  "55",
  "56",
  "57",
  "58",
  "59",
  "60",
  "61",
  "62",
  "63",
];
const RANKS = [
  "DP",
  "DSVP",
  "DVP",
  "ASUPT",
  "ASUPT(M)",
  "ASUPT(N)",
  "SAO",
  "AO",
  "SGT",
  "CPL",
  "M",
];

// i18n Dictionary
const translations = {
  zh: {
    menu: "選單",
    new_receiver: "新借用人",
    extension_process: "延期流程",
    borrow_process: "借用流程",
    returner: "歸還人",
    nav_cwb: "銅鑼灣支隊",
    nav_ops: "系統操作",
    nav_borrow: "借用裝備",
    nav_return: "歸還裝備",
    nav_exchange: "交換裝備",
    nav_extend: "延長借用",
    nav_qr: "QR 掃描",
    nav_feedback: "問題回報",
    feedback_title: "問題回報",
    feedback_subtitle: "Report an Issue / Submit Feedback",
    feedback_category: "問題類型",
    feedback_category_bug: "系統故障",
    feedback_category_suggest: "改善建議",
    feedback_category_other: "其他問題",
    feedback_desc_label: "問題詳情",
    feedback_desc_placeholder: "請詳細描述您遇到的問題、操作步驟或改善建議...",
    feedback_submit_btn: "提交回報 Submission",
    feedback_submitting: "正在提交...",
    feedback_success_title: "提交成功",
    feedback_success_msg: "感謝您的回報！我們已收到您的寶貴意見，並會盡快處理並以 Telegram 傳送給管理員。",
    feedback_error_title: "提交失敗",
    feedback_error_msg: "提交失敗，請稍後再試。原因: ",
    feedback_fill_fields: "請填寫所有欄位。",
    feedback_title_placeholder: "請輸入簡短主題...",
    nav_mgmt: "系統管理",
    nav_inventory: "庫存清單",
    nav_uniforms: "制服管理",
    nav_records: "借用紀錄",
    nav_uniform_records: "制服紀錄",
    nav_audit: "審核日誌",
    nav_users: "使用者管理",
    nav_logout: "登出",
    system_title: "銅鑼灣支隊",
    system_subtitle: "裝備追蹤系統",
    home: "主頁",
    confirm_borrow: "確認借用裝備",
    confirm_return: "確認歸還裝備",
    confirm_exchange: "確認交換裝備",
    search_placeholder: "搜尋裝備或類別...",
    all_status: "所有狀態",
    available: "可借用",
    borrowed: "借用中",
    maintenance: "維修中",
    equipment_code: "裝備編號",
    purchase_date: "購買日期",
    accessories: "配件及到期日",
    verify_identity: "驗證身份",
    rank: "職級",
    member_number: "隊員編號",
    change_password: "更改密碼",
    current_password: "原有密碼",
    new_password: "新密碼",
    confirm_new_password: "確認新密碼",
    password_min_length: "至少 6 位",
    updating: "更新中...",
    update: "更新",
    applicant: "申請人",
    equipment: "借用裝備",
    submit_success: "提交成功",
    record_written_success: "記錄已成功寫入系統。",
    login_success: "登入成功",
    logout_system: "登出系統",
    identity_verification: "身份驗證",
    verify_identity_to_borrow: "驗證身份以借用裝備",
    verify_identity_to_extend: "驗證身份以延長借用",
    duty_date: "值勤日期",
    duty_matter: "值勤事項",
    new_duty_date: "新值勤日期",
    new_duty_matter: "新值勤事項",
    start_scanning: "開始掃描",
    stop_scanning: "停止掃描",
    scan_qr_code: "掃描裝備 QR Code",
    inventory_management: "庫存管理",
    confirm_submit: "確認提交",
    confirm: "確認",
    reset_password: "重設密碼",
    resetting: "正在重設...",
    confirm_reset: "確認重設密碼",
    delete_confirmation: "刪除確認",
    import_confirmation: "導入確認",
    rank_required: "職級及編號為必填",
    invalid_user: "這職級及隊員編號組合無效",
    duty_required: "值勤日期及事項為必填",
    accessories_expiry: "配件及到期日",
    borrow_confirmation: "借用確認",
    date_and_matter: "日期與事項",
    verified: "驗證成功",
    available_list: "可借用清單",
    return_process: "歸還流程",
    no_expiry: "無到期日",
    accessories_and_expiry: "配件及到期日",
    select_to_borrow: "選取借用",
    select_to_return: "選取歸還",
    borrowed_by: "借用中: {name}",
    duty_date_label: "值勤日期",
    duty_matter_label: "值勤事項",
    processing: "正在處理...",
    ready_to_return: "準備歸還",
    return_summary: "歸還摘要",
    exchange_process: "交換流程",
    select_items: "選取項目",
    new_borrower: "新借用人",
    exchange_summary: "交換摘要",
    borrower_approval: "借用確認",
    borrowed_items_list: "已借出的裝備",
    reset: "重設",
    self_return: "我本人歸還",
    select_rank: "選擇階級",
    return_date: "歸還日期",
    borrowing_record: "借用紀錄",
    return_check: "歸還確認",
    ready_to_borrow: "準備借用",
    select: "選取",
    no_items_available: "目前沒有可借用的裝備",
    no_borrowed_items: "目前沒有已借出的裝備",
    add_user: "新增使用者",
    export_users: "匯出使用者",
    bulk_password: "批量密碼",
    users_count: "名使用者",
    enable_account: "啟用賬號",
    disable_account: "停用賬號",
    downgrade: "降級為普通用戶",
    upgrade: "升級為管理員",
    migrate_ids: "遷移舊 ID",
    batch_qr: "批量 QR Code",
    export_csv: "匯出 CSV",
    import_csv: "匯入 CSV",
    importing: "匯入中...",
    add_equipment: "新增裝備",
    edit_profile: "修改資料",
    edit_equipment: "修改裝備",
    delete_equipment: "刪除裝備",
    actions: "操作",
    name: "名稱",
    category: "類別",
    status: "狀態",
    description: "物品名稱",
    unit: "單位",
    quantity: "數量",
    out_of_stock: "缺貨",
    pending: "後補",
    loaned: "隊借出",
    item_remarks: "物品備註",
    size: "尺碼",
    please_select: "請選擇...",
    master_list: "物品清單",
    target_rank: "目標階級",
    search_items: "搜尋物品...",
    confirm_create_account: "確認建立帳號",
    display_name: "顯示名稱",
    member_no: "隊員編號",
    initial_password: "初始密碼",
    role: "權限",
    save_changes: "儲存修改",
    reset_password_bulk: "批量發出重設密碼電郵",
    select_all: "全選",
    deselect_all: "取消全選",
    send_reset_emails: "確認及批次發送",
    print_qr: "列印 QR Codes",
    view_qr_code: "查看 QR Code",
    close: "關閉",
    confirm_deletion: "確認刪除",
    import_all: "全部匯入 (包括覆蓋)",
    import_new_only: "僅匯入新增項 (跳過重複)",
    cancel_import: "取消匯入",
    delete_borrow_record: "刪除借用紀錄",
    enable_user: "啟用使用者",
    disable_user: "停用使用者",
    send_reset_email: "發出重設密碼電郵",
    reset_password_prompt: "您是否確定要向此使用者發出重設密碼要求？使用者將會收到一封包含重設連結的系統電郵。",
    reset_password_success: "驗證成功！為了您的帳戶安全，請設置首選登入密碼。",
    password_login_label: "登入密碼 (至少 6 位)",
    agree_and_send: "同意及發出",
    set_new_password: "設置新密碼",
    verification_success: "驗證成功！為了您的帳戶安全，請設置首選登入密碼。",
    confirm_set: "確認設置",
    reset_password_request_success: "密碼重設申請成功",
    reset_password_email_sent: "請查閱電子郵箱，包括垃圾郵件及 SPAM 郵箱。",
    auth_failed: "認證失敗，請檢查您的輸入。",
    user_not_found: "找不到此使用者。",
    wrong_password: "密碼錯誤。",
    invalid_credential: "電子郵件或密碼錯誤。",
    invalid_email: "電子郵件格式無效。",
    too_many_requests: "嘗試次數過多，請稍後再試。",
    operation_not_allowed: "此登入方式尚未在 Firebase 控制台中啟用，請聯絡管理員。",
    ok: "確定",
    verification_failed: "驗證失敗",
    borrow_success: "借用成功",
    return_success: "歸還成功",
    exchange_success: "交換成功",
    extend_success: "延長成功",
    extension_success_msg: "裝備延期成功：{name}",
    default_uniform_imported: "已匯入預設制服清單",
    password_mismatch: "新密碼與確認密碼不符",
    password_updated: "密碼更新成功！",
    record_deleted: "紀錄已成功刪除",
    bulk_import_complete: "批量匯入完成！",
    migrating_ids: "正在執行裝備 ID 遷移...",
    csv_parse_failed: "解析 CSV 檔案失敗。",
    borrow_failed: "借用失敗，請稍後再試",
    return_failed: "歸還失敗，請稍後再試",
    select_exchange_items_error: "請選擇要交換的裝備",
    exchange_success_msg: "裝備交換成功！",
    exchange_failed: "交換失敗，請稍後再試",
    cannot_change_own_role: "不能更改自己的權限",
    cannot_disable_self: "不能停用自己",
    select_at_least_one_user: "請至少選取一位使用者",
    equipment_deleted: "裝備已成功刪除",
    admin_only_migration: "只有管理員可以執行遷移",
    all_equipment_hex_id: "所有裝備已使用 6 位 Hex ID",
    csv_parse_error: "CSV 解析失敗",
    fill_member_profile: "請填寫隊員基本資料",
    uniform_item_added: "已新增制服項目",
    uniform_item_updated: "已更新制服項目",
    uniform_item_deleted: "已刪除制服項目",
    borrow_success_item: "成功借用: {name}",
    return_success_item: "成功歸還: {name}",
    delete_uniform_confirm: "確定要刪除此制服項目嗎？",
    fill_returner_info_error: "請先填寫歸還者的階級及隊員編號",
    borrower_info: "借用人資料",
    status_disabled: "已停用",
    status_normal: "正常",
    already_reversed: "此紀錄已經沖賬。",
    reversal_cannot_be_reversed: "沖賬紀錄不能再進行沖賬。",
    email_sent_success: "成功發出電郵",
    default_definition_not_found: "找不到此項目的預設定義",
    restore_default: "恢復預設",
    delete: "刪除",
    send_password_reset_success: "已成功向 {email} 發送重設密碼電郵",
    send_failed: "發送失敗: {error}",
    confirm_bulk_password_reset: "確定要為已選取的 {count} 位使用者發出重設密碼電郵嗎？",
    sending_bulk_password_reset: "正在批量發出重設密碼電郵...",
    bulk_send_complete: "發行完成: 成功 {success} 位, 失敗 {error} 位",
    bulk_send_success_alert: "成功發出電郵！\n(成功: {success} 位, 失敗: {error} 位)",
    bulk_send_failed: "批量發送失敗: {error}",
    fill_myself: "我本人借用",
    duty_matter_placeholder: "例如: 訓練 / 支援活動",
    nav_scan: "掃描",
    delete_equipment_confirm: "確定要刪除此裝備嗎？此操作無法復原。",
    duplicate_id_notice: "發現重複的裝備編號！請選擇處理方式：",
    delete_record_confirm: "確定要刪除這條紀錄嗎？此操作無法撤銷。",
    admin_system: "權限與管理",
    admin_console: "管理控制台",
    login_title: "裝備借用及歸還管理系統",
    login_subtitle: "請登入您的帳號以繼續操作電子化紀錄平台。",
    email: "電子郵件",
    password: "密碼",
    login: "登入系統",
    forgot_password: "忘記密碼？",
    email_label: "電子郵件 Email Address",
    password_label: "密碼 Password",
    login_secure: "登入系統 Secure Login",
    send_reset_email_action: "發送重設郵件",
    first_time_use: "首次使用？按此設置帳號",
    back_to_login: "返回登入 Back to Login",
    forgot_password_label: "忘記密碼？ Forgot Password",
    verified_identity: "驗證身份 Verify Identity",
    exchange_confirm: "確認交換裝備 Confirm Exchange",
    records_list: "歷史紀錄 History Records",
    uniform_items: "制服項目 Uniform Items",
    uniform_voucher: "制服換領券",
    audit_log_title: "系統審核日誌",
    confirm_create_equipment: "確認新增裝備",
    confirm_update_equipment: "確認修改裝備",
    logout: "登出",
    admin_status_notice: "* 手動更改狀態不會自動生成借還紀錄",
    add: "新增",
    equipment_count: "項裝備",
    import_confirm: "發現 {count1} 項現有裝備將被更新， {count2} 項新裝備將被加入。確定嗎？",
    import_success: "匯入完成！",
    import_error: "匯入過程中發生錯誤。",
    import_invalid: "CSV 檔案中沒有有效的裝備資料",
    import_failed: "解析 CSV 檔案失敗。",
    import_starting: "開始批量匯入使用者，請稍候...",
    import_result: "匯入完成！成功: {success}, 失敗: {error}",
    delete_confirm: "確定要刪除此裝備嗎？",
    confirm_exchange_action: "確認交換裝備",
    fill_receiver_info: "請填寫接收裝備方的完整資料",
    role_updated: "已成功將 {name} 的權限更改為 {role}",
    admin: "管理員",
    standard_user: "普通用戶",
    unknown: "未知",
    items_count: "{count} 項項目",
    cancel: "取消",
    exchange_warning: "更換警告",
    return_date_label: "歸還日期",
    scan_instruction: "請將裝備上的 QR Code 置於鏡頭中央",
    equipment_id: "裝備 ID",
    equipment_code_placeholder: "例如：AED-01",
    equipment_name_placeholder: "例如：AED 除顫器",
    category_placeholder: "例如：醫療器材",
    original_borrower: "原本借用人",
    original_borrower_info: "原本借用人資料",
    fill_myself_borrower: "我本人借用方",
    load_items: "讀取借用裝備 Load Items",
    select_exchange_items: "選擇要交換的裝備 Select Items to Exchange",
    receiver_party: "接收裝備方",
    receiver_info: "接收人資料",
    fill_myself_receiver: "我本人接收方",
    new_borrower_info: "新借出人詳情",
    verification_to_extend: "身份驗證",
    extend_details: "延長借用詳情",
    no_records_found: "暫無借用紀錄",
    no_items: "沒有項目",
    extend_details_subtitle: "新的值勤詳情",
    new_duty_date_label: "新的值勤日期",
    new_duty_matter_label: "新的值勤事項",
    renewable_list: "可延長借用清單",
    waiting_scan: "等待掃描...",
    scan_qr_details: "請掃描 QR Code 以查看詳情",
    extend_duty_placeholder: "例如: 延續訓練 / 額外支援",
    no_items_found_member: "找不到該名人士借用中的裝備 No items found for this member",
    enter_credentials_load: "請輸入階級及隊員編號以讀取裝備 Enter credentials to load items",
    extend_action: "延長借用",
    uniform_management: "制服申領管理",
    init_items: "初始化物品清單 Init Items",
    members_list: "隊員列表 Members",
    history: "歷史紀錄 History",
    member_basic_info: "隊員基本資料 Member Profile",
    select_from_list: "從隊員列表選取 Select from list",
    action_type: "申請類別 Action Type",
    issue_label: "發放",
    exchange_label: "更換",
    return_label: "歸還",
    reversal_label: "沖賬",
    restock_label: "補貨",
    backorder_label: "後補",
    full_name_placeholder: "輸入全名 Full Name",
    member_no_placeholder: "輸入編號 No.",
    division_label: "Division / Section",
    gender_label: "性別 Gender",
    return_section: "收回部分 Return Section",
    reissue_section: "重新派發部份 Re-issue Section",
    csv_header_name: "名稱",
    csv_header_category: "類別",
    csv_header_uid: "裝備編號",
    csv_header_purchase_date: "購入日期",
    csv_header_status: "狀態",
    csv_header_borrower: "目前借用人",
    csv_header_last_updated: "最後更新",
    csv_header_email: "電子郵件",
    csv_header_role: "權限",
    csv_header_rank: "階級",
    csv_header_member_no: "隊員編號",
    others_category: "其他",
    available_status: "可借用",
    borrowed_status: "借用中",
    timestamp: "日期時間",
    member_name: "隊員姓名",
    action_label: "動作",
    remarks_label: "備註",
    return_action: "收回",
    issue_action: "派發",
    st_john_title: "聖約翰救傷隊 銅鑼灣支隊",
    uniform_report_title: "制服管理往來紀錄報告",
    history_report_title: "制服管理歷史紀錄",
    time_label: "時間",
    member_info_label: "隊員資料",
    export_excel: "匯出 Excel",
    export_pdf_all: "匯出 PDF (全)",
    reversed_tag: "[已沖賬 REVERSED]",
    export_single_pdf: "印簽名單 Single PDF",
    reversed_status: "已沖賬 Reversed",
    reversal_status: "沖賬 Reversal",
    pending_label: "後補 PENDING",
    loaned_label: "隊借出 LOANED",
    remarks_bilingual: "Remarks 備註",
    no_uniform_records: "暫無制服往來紀錄",
    return_voucher_label: "選取歸還 Select to Return",
    borrowing_status_label: "借用中",
    returned_status_label: "已歸還",
    male: "Male (男)",
    female: "Female (女)",
    item_header: "裝備名稱 Item",
    borrower_header: "借用人 (編號) Borrower",
    rank_header: "階級 Rank",
    duty_header: "值勤事項 Duty",
    date_header: "日期 Date",
    status_header: "狀態 Status",
    fill_all_required_fields: "請填寫所有必要欄位（包括密碼）",
    user_created_success: "使用者帳號已成功建立！",
    user_created_failed: "建立使用者失敗。",
    email_already_in_use: "此電子郵件已被使用。",
    password_too_weak: "密碼太弱（至少 6 位）。",
    print_pdf: "列印 / 存為 PDF",
    uniform_history_report_title_long: "制服管理歷史紀錄報告 | UNIFORM TRANSACTION REPORT",
    return_tag: "[收回]",
    issue_tag: "[派發]",
    member_info_title: "長官/隊員資料 Officer/Member Information",
    name_label: "姓名 Name",
    member_no_label: "隊員編號 Member No.",
    rank_label: "階級 Rank",
    date_label: "日期 Date",
    type_label: "類型 Type",
    returned_items_title: "收回物品 Returned Items",
    reissued_items_title: "重新派發物品 Re-issued Items",
    and_more: "及更多...",
    reversal_of: "[沖賬 REVERSAL {id}]",
    reversal_against: "[沖賬 REVERSAL] 針對紀錄 ID: {id}. ",
    add_equipment_action: "新增裝備 Add",
    delete_equipment_action: "刪除裝備 Delete",
    borrow_equipment_action: "借用裝備 Borrow",
    return_equipment_action: "歸還裝備 Return",
    update_equipment_action: "更新裝備 Update",
    uniform_notification_title: "📦 銅鑼灣支隊 - 制服管理通知 (Voucher)",
    type_label_tg: "類型:",
    member_label_tg: "隊員:",
    items_label_tg: "項目:",
    general_remarks_label_tg: "總備註:",
    date_label_tg: "日期:",
    remark_short: "備註",
    submit_failed_retry: "提交失敗，請重試。",
    at_least_one_item: "請至少選擇一個項目並填寫數量",
    exchange_remarks_required: "更換制服時，若數量大於或等於 1，必須填寫該項目的「物品備註」 (例如：已退回舊件)",
    return_qty_negative: "收回部份的數量必定為負數",
    issue_qty_positive: "重新派發部份數量必定為正數",
    export_uniform_filename: "制服紀錄匯出",
    import_result_v2: "匯入完成！成功: {success}, 失敗/跳過: {error}",
    import_processing_error: "匯入過程中發生錯誤",
    effective_status: "有效 VALID",
    reversed_status_excel: "已沖賬 REVERSED",
    items_list_title: "項目列表 Items List",
    general_remarks_title: "總備註 General Remarks",
    receipt_footer: "聖約翰救傷隊 銅鑼灣支隊。僅供內部使用。 St. John Ambulance Brigade - Causeway Bay Division. Printed for official use only.",
    pic_signature_label: "負責人簽署 Person in Charge Signature",
    member_signature_label: "長官/隊員簽署 Officer/Member Signature",
    print_or_pdf: "列印 / 存為 PDF",
    officer_member_info: "長官/隊員資料 Officer/Member Information",
    record_details_title: "紀錄資料 Record Details",
    voucher_title: "制服管理紀錄憑證 | UNIFORM TRANSACTION VOUCHER",
    report_generated: "報表產生日期: ",
    header_date: "日期 Date",
    header_type: "類型 Type",
    header_member: "隊員 Member",
    header_items: "項目 Items",
    header_quantity: "數量 Quantity",
    header_pending: "後補 PENDING",
    header_loaned: "隊借出 LOANED",
    header_remarks: "備註 Remarks",
    setup_success: "首次使用設置成功！您已自動登入。",
    registration_failed: "註冊失敗。",
    reset_password_success_login: "密碼重設成功！請使用新密碼登入。",
    reset_password_failed: "重設密碼失敗，連結可能已過期。",
    update_failed: "更新失敗。",
    unknown_error: "未知錯誤",
    verifying_error: "驗證過程發生錯誤，請稍後再試。",
    data_mismatch: "資料不符請重新輸入",
    loading_module: "正在載入模組 Loading Module...",
    reversal_correction: "沖賬/修訂紀錄 REVERSAL / CORRECTION",
    adjust_items_below: "請於下方調整項目後提交",
    reversal_type: "沖賬 REVERSAL",
    general_remarks_upper: "總備註 GENERAL REMARKS",
    confirm_submit_reversal: "確認沖賬已更新之紀錄 Confirm Submit",
    digital_signature_preview: "數位簽署及預覽 DIGITAL SIGNATURE",
    sign_before_pdf: "產生正式憑證前請先於下方簽署",
    clear_sig: "重簽 Clear",
    confirm_sig: "確認 Confirm",
    re_sign: "重新簽署 Edit",
    generate_pdf_voucher: "產生正式憑證 Generate PDF",
    reset_password_label: "重設密碼",
    enter_new_password: "請輸入您的新密碼。",
    new_password_min: "新密碼 (至少 6 位)",
    loading_system: "正在啟動系統 Initializing System...",
    add_uniform_title: "新增制服項目",
    edit_uniform_title: "修改項目",
    uniform_remarks_label: "物品備註 Remarks",
    exchange_warning_label: "更換提醒 Exchange Warning",
    uniform_remarks_placeholder: "例如：只發一次",
    exchange_warning_placeholder: "例如：領取時須退回舊件",
    system_audit_subtitle: "System Operation Audit Trail",
    operator_label: "操作者 Operator",
    target_label: "對象 Target",
    details_label: "詳情 Details",
    no_logs_found: "暫無相關日誌",
    all_member_uniform_history: "該隊員所有相關制服借還往來紀錄 All Related Uniform Borrow & Return History",
    current_holding_summary: "現時制服借用及持有狀態總結 Current Uniform Holdings & Loans Summary",
    selected_transaction_title: "當次指定往來項目明細 Selected Transaction Items",
    active_status: "生效 ACTIVE",
    net_holding_qty: "現時持有淨數 Net Holdings",
    total_records_count: "相關往來紀錄總數 Total Records",
    no_other_records: "暫無其他借還紀錄 No other records",
    all_records_summary: "所有往來紀錄歷史 History of All Records",
    preview_print_voucher: "列印當次紀錄憑證",
    print_single_voucher: "列印當次紀錄憑證",
    print_single_voucher_short: "當次憑證",
    print_member_history: "列印隊員完整往來歷史",
    print_member_history_short: "完整歷史",
    member_history_voucher_title: "隊員制服完整往來歷史清單 Member Uniform Statement & History",
    single_record_voucher_title: "制服往來憑證 Uniform Transaction Voucher",
    exchanged_items_title: "更換項目 Exchanged Items",
    other_exchanged_items_title: "其他更換項目 Other Exchanged Items",
    verifier_signature_label: "核對/經手長官簽署 Verifying Officer Signature",
    member_confirm_signature_label: "隊員確認簽署 Member Confirmation Signature",
    sign_and_voucher: "簽名與憑證",
    generate_and_download_pdf: "產生並下載正式憑證 Generate & Download PDF",
    recipient_email_label: "憑證接收電子郵件 Recipient Email",
  },
  en: {
    menu: "Menu",
    nav_ops: "Operations",
    nav_borrow: "Borrow Equipment",
    nav_return: "Return Equipment",
    nav_exchange: "Exchange Equipment",
    nav_extend: "Extend Borrowing",
    nav_qr: "QR Scanner",
    nav_feedback: "Report Issue",
    feedback_title: "Report Issue",
    feedback_subtitle: "Report an Issue / Submit Feedback",
    feedback_category: "Category",
    feedback_category_bug: "Bug / Error",
    feedback_category_suggest: "Suggestion",
    feedback_category_other: "Other",
    feedback_desc_label: "Description",
    feedback_desc_placeholder: "Please describe the issue, reproduction steps, or suggestion in detail...",
    feedback_submit_btn: "Submit Feedback",
    feedback_submitting: "Submitting...",
    feedback_success_title: "Success",
    feedback_success_msg: "Thank you! Your feedback has been received and will be processed shortly and notified to administrator via Telegram.",
    feedback_error_title: "Error",
    feedback_error_msg: "Submission failed, please try again later. Error: ",
    feedback_fill_fields: "Please fill in all fields.",
    feedback_title_placeholder: "Enter title...",
    nav_mgmt: "Administration",
    nav_inventory: "Inventory",
    nav_uniforms: "Uniforms",
    nav_records: "Borrowing Records",
    nav_uniform_records: "Uniform Records",
    nav_audit: "Audit Log",
    nav_users: "User Management",
    nav_logout: "Logout",
    system_title: "Causeway Bay Division",
    system_subtitle: "Equipment Tracking System",
    home: "Home",
    confirm_borrow: "Confirm Borrow",
    confirm_return: "Confirm Return",
    confirm_exchange: "Confirm Exchange",
    search_placeholder: "Search Equipment...",
    all_status: "All Status",
    available: "Available",
    borrowed: "Borrowed",
    maintenance: "Maintenance",
    equipment_code: "Equipment Code",
    purchase_date: "Purchase Date",
    accessories: "Accessories & Expiry",
    verify_identity: "Verify Identity",
    rank: "Rank",
    member_number: "Member No.",
    change_password: "Change Password",
    current_password: "Current Password",
    new_password: "New Password",
    confirm_new_password: "Confirm New Password",
    password_min_length: "(min. 6 chars)",
    updating: "Updating...",
    update: "Update",
    submit_success: "Submitted Successfully",
    record_written_success: "The record has been successfully saved to the system.",
    login_success: "Login Successful",
    logout_system: "Logout System",
    identity_verification: "Identity Verification",
    verify_identity_to_borrow: "Verify Identity to Borrow",
    verify_identity_to_extend: "Verify Identity to Extend",
    duty_date: "Duty Date",
    duty_matter: "Duty Matter",
    new_duty_date: "New Duty Date",
    new_duty_matter: "New Duty Matter",
    start_scanning: "Start Scanning",
    stop_scanning: "Stop Scanning",
    scan_qr_code: "Scan Equipment QR Code",
    inventory_management: "Inventory Management",
    confirm_submit: "Confirm Submit",
    confirm: "Confirm",
    reset_password: "Reset Password",
    resetting: "Resetting...",
    confirm_reset: "Confirm Reset Password",
    delete_confirmation: "Delete Confirmation",
    import_confirmation: "Import Confirmation",
    rank_required: "Rank and Member No. are required",
    invalid_user: "Invalid Rank and Member No. combination",
    duty_required: "Duty Date and Matter are required",
    accessories_expiry: "Accessories & Expiry",
    borrow_confirmation: "Borrower Approval",
    date_and_matter: "Date & Matter",
    verified: "Verified",
    available_list: "Available Items",
    return_process: "Return Process",
    no_expiry: "No Expiry",
    accessories_and_expiry: "Accessories & Expiry",
    select_to_borrow: "Select to Borrow",
    select_to_return: "Select to Return",
    borrowed_by: "Borrowed by: {name}",
    duty_date_label: "Duty Date",
    duty_matter_label: "Duty Matter",
    processing: "Processing...",
    ready_to_return: "Ready to Return",
    return_summary: "Return Summary",
    exchange_process: "Exchange Process",
    select_items: "Select Items",
    new_borrower: "New Borrower",
    exchange_summary: "Exchange Summary",
    borrower_approval: "Borrower Approval",
    borrowed_items_list: "Borrowed Items",
    reset: "Reset",
    self_return: "Self Return",
    select_rank: "Select Rank",
    return_date: "Return Date",
    borrowing_record: "Borrowing Record",
    return_check: "Return Check",
    ready_to_borrow: "Ready to Borrow",
    select: "Select",
    no_items_available: "No items available",
    no_borrowed_items: "No borrowed items",
    add_user: "Add User",
    export_users: "Export Users",
    bulk_password: "Bulk Password",
    users_count: "Users",
    enable_account: "Enable Account",
    disable_account: "Disable Account",
    downgrade: "Downgrade to User",
    upgrade: "Upgrade to Admin",
    migrate_ids: "Migrate Old IDs",
    batch_qr: "Batch QR Codes",
    export_csv: "Export CSV",
    import_csv: "Import CSV",
    importing: "Importing...",
    add_equipment: "Add Equipment",
    edit_profile: "Edit Profile",
    edit_equipment: "Edit Equipment",
    delete_equipment: "Delete Equipment",
    actions: "Actions",
    name: "Name",
    category: "Category",
    status: "Status",
    description: "Description",
    unit: "Unit",
    quantity: "Quantity",
    out_of_stock: "O.S.",
    pending: "Pending",
    loaned: "Loaned",
    item_remarks: "Remarks",
    size: "Size",
    please_select: "Select...",
    master_list: "Master List",
    target_rank: "Target Rank",
    search_items: "Search items...",
    confirm_create_account: "Confirm Create Account",
    display_name: "Display Name",
    member_no: "Member No.",
    initial_password: "Initial Password",
    role: "Role",
    save_changes: "Save Changes",
    reset_password_bulk: "Bulk Password Reset",
    select_all: "Select All",
    deselect_all: "Deselect All",
    send_reset_emails: "Send Reset Emails",
    print_qr: "Print QR Codes",
    view_qr_code: "View QR Code",
    close: "Close",
    confirm_deletion: "Confirm Deletion",
    import_all: "Import All (Overwrite)",
    import_new_only: "Import New Only",
    cancel_import: "Cancel Import",
    delete_borrow_record: "Delete Record",
    enable_user: "Enable User",
    disable_user: "Disable User",
    send_reset_email: "Send Reset Email",
    reset_password_prompt: "Are you sure you want to send a password reset request to this user? The user will receive a system email with a reset link.",
    reset_password_success: "Verification successful! Please set your preferred login password for account security.",
    password_login_label: "Login Password (min. 6 chars)",
    agree_and_send: "Agree & Send",
    set_new_password: "Set New Password",
    verification_success: "Verification successful! Please set your preferred login password for account security.",
    confirm_set: "Confirm Set",
    reset_password_request_success: "Password Reset Request Successful",
    reset_password_email_sent: "Please check your email, including Junk and SPAM folders.",
    auth_failed: "Authentication failed, please check your input.",
    user_not_found: "User not found.",
    wrong_password: "Wrong password.",
    invalid_credential: "Email or password incorrect.",
    invalid_email: "Invalid email format.",
    too_many_requests: "Too many requests, please try again later.",
    operation_not_allowed: "This login method is not enabled in Firebase Console, contact admin.",
    ok: "OK",
    verification_failed: "Verification Failed",
    borrow_success: "Borrowing Successful",
    return_success: "Return Successful",
    exchange_success: "Exchange Successful",
    extend_success: "Extension Successful",
    extension_success_msg: "Equipment extension successful: {name}",
    default_uniform_imported: "Default uniform list imported",
    password_mismatch: "New password and confirmation do not match",
    password_updated: "Password updated successfully!",
    record_deleted: "Record successfully deleted",
    bulk_import_complete: "Bulk import complete!",
    migrating_ids: "Migrating equipment IDs...",
    csv_parse_failed: "Failed to parse CSV file.",
    borrow_failed: "Borrowing failed, please try again later",
    return_failed: "Return failed, please try again later",
    select_exchange_items_error: "Please select items to exchange",
    exchange_success_msg: "Equipment exchange successful!",
    exchange_failed: "Exchange failed, please try again later",
    cannot_change_own_role: "Cannot change your own role",
    cannot_disable_self: "Cannot disable yourself",
    select_at_least_one_user: "Please select at least one user",
    equipment_deleted: "Equipment successfully deleted",
    admin_only_migration: "Only admins can perform migration",
    all_equipment_hex_id: "All equipment already using 6-digit Hex IDs",
    csv_parse_error: "CSV parse error",
    fill_member_profile: "Please fill in member profile",
    uniform_item_added: "Uniform item added",
    uniform_item_updated: "Uniform item updated",
    uniform_item_deleted: "Uniform item deleted",
    borrow_success_item: "Successfully borrowed: {name}",
    return_success_item: "Successfully returned: {name}",
    delete_uniform_confirm: "Are you sure you want to delete this uniform item?",
    fill_returner_info_error: "Please fill in the rank and member number of the returner first",
    borrower_info: "Borrower Information",
    status_disabled: "Disabled",
    status_normal: "Normal",
    already_reversed: "This record is already reversed.",
    reversal_cannot_be_reversed: "Reversal records cannot be reversed.",
    email_sent_success: "Email sent successfully",
    default_definition_not_found: "Default definition not found",
    restore_default: "Restore Default",
    delete: "Delete",
    send_password_reset_success: "Password reset email sent successfully to {email}",
    send_failed: "Send failed: {error}",
    confirm_bulk_password_reset: "Are you sure you want to send password reset emails to {count} selected users?",
    sending_bulk_password_reset: "Sending bulk password reset emails...",
    bulk_send_complete: "Send complete: Success {success}, Failed {error}",
    bulk_send_success_alert: "Emails sent successfully!\n(Success: {success}, Failed: {error})",
    bulk_send_failed: "Bulk send failed: {error}",
    fill_myself: "Borrow by Myself",
    duty_matter_placeholder: "e.g., Training / Support",
    nav_scan: "Scan",
    delete_equipment_confirm: "Are you sure you want to delete this equipment? This cannot be undone.",
    duplicate_id_notice: "Duplicate IDs found! Choose how to proceed:",
    delete_record_confirm: "Are you sure you want to delete this record? This cannot be undone.",
    admin_system: "Auth & Management",
    admin_console: "Admin Console",
    login_title: "Equipment Tracking System",
    login_subtitle: "Please log in to your account.",
    email: "Email Address",
    password: "Password",
    login: "Login",
    forgot_password: "Forgot Password?",
    email_label: "Email Address",
    password_label: "Password",
    login_secure: "Secure Login",
    send_reset_email_action: "Send Reset Email",
    first_time_use: "First time? Setup account here",
    back_to_login: "Back to Login",
    forgot_password_label: "Forgot Password",
    verified_identity: "Verified Identity",
    exchange_confirm: "Confirm Exchange",
    records_list: "History Records",
    uniform_items: "Uniform Items",
    uniform_voucher: "Uniform Voucher",
    audit_log_title: "Audit Logs",
    confirm_create_equipment: "Confirm Add Equipment",
    confirm_update_equipment: "Confirm Edit Equipment",
    logout: "Logout",
    admin_status_notice: "* Manual status changes do not generate records",
    add: "Add",
    equipment_count: "Items",
    import_confirm: "Found {count1} items to update and {count2} to add. Proceed?",
    import_success: "Import completed!",
    import_error: "Error during import.",
    import_invalid: "No valid data in CSV",
    import_failed: "Failed to parse CSV.",
    import_starting: "Starting bulk user import, please wait...",
    import_result: "Import completed! Success: {success}, Failed: {error}",
    delete_confirm: "Are you sure you want to delete this item?",
    confirm_exchange_action: "Confirm Exchange",
    fill_receiver_info: "Please fill in full receiver details",
    role_updated: "Successfully changed {name}'s role to {role}",
    admin: "Admin",
    standard_user: "Regular User",
    unknown: "Unknown",
    items_count: "{count} Items",
    cancel: "Cancel",
    exchange_warning: "Exchange Warning",
    return_date_label: "Return Date",
    scan_instruction: "Please align the QR code in the center of the camera",
    equipment_id: "Equipment ID",
    equipment_code_placeholder: "e.g. AED-01",
    equipment_name_placeholder: "e.g. AED Defibrillator",
    category_placeholder: "e.g. Medical Equipment",
    original_borrower: "Original Borrower",
    original_borrower_info: "Original Borrower Information",
    fill_myself_borrower: "Borrower (Self)",
    load_items: "Load Items",
    select_exchange_items: "Select Items to Exchange",
    receiver_party: "Receiver",
    receiver_info: "Receiver Information",
    fill_myself_receiver: "Receiver (Self)",
    new_borrower_info: "New Borrower Information",
    verification_to_extend: "Identity Verification",
    extend_details: "Extension Details",
    no_records_found: "No records found",
    no_items: "No items",
    extend_details_subtitle: "New Duty Details",
    new_duty_date_label: "New Duty Date",
    new_duty_matter_label: "New Duty Matter",
    renewable_list: "Renewable Items List",
    waiting_scan: "Waiting to scan...",
    scan_qr_details: "Scan a QR code to see details",
    extend_duty_placeholder: "e.g. Continued Training / Extra Support",
    no_items_found_member: "No items found for this member",
    enter_credentials_load: "Enter credentials to load items",
    extend_action: "Extend",
    uniform_management: "Uniform Management",
    init_items: "Init Items",
    members_list: "Members",
    history: "History",
    member_basic_info: "Member Profile",
    select_from_list: "Select from list",
    action_type: "Action Type",
    issue_label: "ISSUE",
    exchange_label: "EXCHANGE",
    return_label: "RETURN",
    reversal_label: "REVERSAL",
    restock_label: "RESTOCK",
    backorder_label: "BACKORDER",
    full_name_placeholder: "Full Name",
    member_no_placeholder: "Member No.",
    division_label: "Division / Section",
    gender_label: "Gender",
    return_section: "Return Section",
    reissue_section: "Re-issue Section",
    setup_success: "First-time setup successful! You are now logged in.",
    registration_failed: "Registration failed.",
    reset_password_success_login: "Password reset successful! Please login with your new password.",
    reset_password_failed: "Password reset failed. The link may have expired.",
    update_failed: "Update failed.",
    unknown_error: "Unknown Error",
    verifying_error: "An error occurred during verification. Please try again later.",
    data_mismatch: "Data mismatch, please re-enter.",
    loading_module: "Loading Module...",
    reversal_correction: "REVERSAL / CORRECTION",
    adjust_items_below: "Adjust items below then submit",
    reversal_type: "REVERSAL",
    general_remarks_upper: "GENERAL REMARKS",
    confirm_submit_reversal: "Confirm Submit",
    digital_signature_preview: "DIGITAL SIGNATURE",
    sign_before_pdf: "Sign below before generating the official PDF",
    clear_sig: "Clear",
    confirm_sig: "Confirm",
    re_sign: "Edit",
    generate_pdf_voucher: "Generate PDF",
    reset_password_label: "Reset Password",
    enter_new_password: "Please enter your new password.",
    new_password_min: "New Password (min 6 digits)",
    loading_system: "Initializing System...",
    add_uniform_title: "Add Uniform Item",
    edit_uniform_title: "Edit Item",
    uniform_remarks_label: "Remarks",
    exchange_warning_label: "Exchange Warning",
    uniform_remarks_placeholder: "e.g. Issuing once only",
    exchange_warning_placeholder: "e.g. Old item must be returned",
    system_audit_subtitle: "System Operation Audit Trail",
    operator_label: "Operator",
    target_label: "Target",
    details_label: "Details",
    no_logs_found: "No logs found",
    all_member_uniform_history: "Member's Related Uniform Borrow & Return History",
    current_holding_summary: "Current Uniform Holdings & Loans Summary",
    header_date: "Date",
    header_type: "Type",
    header_member: "Member",
    header_items: "Items",
    header_quantity: "Quantity",
    header_pending: "PENDING",
    header_loaned: "LOANED",
    header_remarks: "Remarks",
    selected_transaction_title: "Selected Transaction Items",
    active_status: "ACTIVE",
    net_holding_qty: "Net Holdings",
    total_records_count: "Total Records",
    no_other_records: "No other records",
    all_records_summary: "History of All Records",
    preview_print_voucher: "Print Transaction Voucher",
    print_single_voucher: "Print Transaction Voucher",
    print_single_voucher_short: "Voucher",
    print_member_history: "Print Member Full History",
    print_member_history_short: "Full History",
    member_history_voucher_title: "Member Uniform Statement & History",
    single_record_voucher_title: "Uniform Transaction Voucher",
    returned_items_title: "Returned Items",
    reissued_items_title: "Re-issued Items",
    exchanged_items_title: "Exchanged Items",
    other_exchanged_items_title: "Other Exchanged Items",
    verifier_signature_label: "Verifying Officer Signature",
    member_confirm_signature_label: "Member Confirmation Signature",
    sign_and_voucher: "Sign & Voucher",
    generate_and_download_pdf: "Generate & Download Official PDF",
    recipient_email_label: "Recipient Email",
  },
};

const LoadingFallback = () => (
  <div className="flex flex-col items-center justify-center p-20 space-y-4 animate-in fade-in duration-500">
    <div className="w-12 h-12 border-4 border-m3-primary border-t-transparent rounded-full animate-spin shadow-sm" />
    <p className="text-m3-on-surface-variant font-bold tracking-tight animate-pulse">
      正在載入模組 Loading Module...
    </p>
  </div>
);

function AppContent() {
  const [lang, setLang] = useState<"zh" | "en">("zh");
  const t = (key: string, variables?: Record<string, string | number>) => {
    let text = (translations[lang] as any)[key] || (translations.zh as any)[key] || key;
    if (variables && typeof text === "string") {
      Object.entries(variables).forEach(([name, value]) => {
        text = text.split(`{${name}}`).join(String(value));
      });
    }
    return text;
  };

  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [equipment, setEquipment] = useState<Equipment[]>([]);
  const [records, setRecords] = useState<BorrowRecord[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<
    | "inventory"
    | "borrow"
    | "return"
    | "history"
    | "qr-scan"
    | "extend"
    | "admin"
    | "exchange"
    | "uniforms"
    | "uniform-history"
    | "audit-log"
    | "feedback"
  >("borrow");

  const INITIAL_UNIFORM_ITEMS = [
    {
      id: "1",
      name: "鴨咀帽 Baseball Cap",
      category: "Member",
      unit: "pc",
      stock: 100,
      allowedRanks: ["Member", "Officer"],
      sortOrder: 10,
    },
    {
      id: "2",
      name: "貝雷帽 Beret",
      category: "Member",
      unit: "pc",
      stock: 100,
      allowedRanks: ["Member", "Officer"],
      hasSize: true,
      sizeOptions: BERET_SIZES,
      sortOrder: 20,
    },
    {
      id: "3",
      name: "金屬帽徽(隊員) Cap Badge (Member)",
      category: "Member",
      unit: "pc",
      stock: 100,
      allowedRanks: ["Member"],
      sortOrder: 30,
    },
    {
      id: "3b",
      name: "金屬帽徽(長官) Cap Badge (Officer)",
      category: "Officer",
      unit: "pc",
      stock: 100,
      allowedRanks: ["Officer", "President"],
      sortOrder: 40,
    },
    {
      id: "4",
      name: "風褸 Windbreaker",
      category: "Member",
      unit: "pc",
      stock: 100,
      allowedRanks: ["Member", "Officer"],
      hasSize: true,
      sizeOptions: CLOTHING_SIZES,
      sortOrder: 50,
    },
    {
      id: "5",
      name: "黑呔 Black Tie",
      category: "Member",
      unit: "pc",
      stock: 100,
      allowedRanks: ["Member", "Officer"],
      sortOrder: 60,
    },
    {
      id: "6",
      name: "黑色快速扣腰帶 Utility Belt (Black)",
      category: "Member",
      unit: "pc",
      stock: 100,
      allowedRanks: ["Member", "Officer"],
      hasSize: true,
      sizeOptions: CLOTHING_SIZES,
      sortOrder: 70,
    },
    {
      id: "7",
      name: "黑色金屬扣腰帶 Metal Belt (Black)",
      category: "Member",
      unit: "pc",
      stock: 100,
      allowedRanks: ["Member", "Officer"],
      sortOrder: 80,
    },
    {
      id: "8",
      name: "軍裝短靴(黑) 511 Boots",
      category: "Member",
      unit: "pair",
      stock: 100,
      allowedRanks: ["Member"],
      hasSize: true,
      sizeOptions: SHOE_SIZES,
      sortOrder: 90,
    },
    {
      id: "9",
      name: "白色短袖裇衫 White Shirt (Short)",
      category: "Member",
      unit: "pcs",
      stock: 100,
      allowedRanks: ["Member"],
      hasSize: true,
      sizeOptions: CLOTHING_SIZES,
      sortOrder: 100,
    },
    {
      id: "10",
      name: "白色長袖裇衫 White Shirt (Long)",
      category: "Member",
      unit: "pc",
      stock: 100,
      allowedRanks: ["Member"],
      hasSize: true,
      sizeOptions: CLOTHING_SIZES,
      sortOrder: 110,
    },
    {
      id: "11",
      name: "黑色長褲 Black Trousers",
      category: "Member",
      unit: "pairs",
      stock: 100,
      allowedRanks: ["Member"],
      hasSize: true,
      sizeOptions: CLOTHING_SIZES,
      sortOrder: 120,
    },
    {
      id: "12",
      name: "外套 (黑色) Jacket (Black)",
      category: "Member",
      unit: "pc",
      stock: 100,
      allowedRanks: ["Member"],
      hasSize: true,
      sizeOptions: CLOTHING_SIZES,
      sortOrder: 130,
    },
    {
      id: "13",
      name: "黑色腰袋型藥囊 Haversack (Black)",
      category: "Member",
      unit: "pc",
      stock: 100,
      allowedRanks: ["Member", "Officer"],
      sortOrder: 140,
    },
    {
      id: "14",
      name: "個人基本藥物 First Aid Equipment",
      category: "Member",
      unit: "set",
      stock: 100,
      allowedRanks: ["Member", "Officer"],
      sortOrder: 150,
    },
    {
      id: "15",
      name: "黑色水壺袋 Water Bottle Bag (Black)",
      category: "Member",
      unit: "pc",
      stock: 100,
      allowedRanks: ["Member", "Officer"],
      sortOrder: 160,
    },
    {
      id: "16",
      name: "頭盔 Helmet",
      category: "Member",
      unit: "pc",
      stock: 100,
      allowedRanks: ["Member", "Officer"],
      sortOrder: 170,
    },
    {
      id: "17",
      name: "綠色T裇 Green T-shirt",
      category: "Member",
      unit: "pc",
      stock: 100,
      allowedRanks: ["Member", "Officer", "President"],
      remarks: "只發一次, 退隊時不用退回",
      hasSize: true,
      sizeOptions: CLOTHING_SIZES,
      sortOrder: 180,
    },
    {
      id: "O6",
      name: "長官官階 Officer Star",
      category: "Officer",
      unit: "pcs",
      stock: 200,
      allowedRanks: ["Officer", "President"],
      sortOrder: 190,
    },
    {
      id: "O7",
      name: "長官官階 (1畫) Rank Bar",
      category: "Officer",
      unit: "pcs",
      stock: 200,
      allowedRanks: ["Officer"],
      sortOrder: 200,
    },
    {
      id: "O8",
      name: "皇冠 Crown",
      category: "Officer",
      unit: "pcs",
      stock: 200,
      allowedRanks: ["Officer", "President"],
      remarks: "Supt/CP only",
      sortOrder: 210,
    },
    {
      id: "O9",
      name: "布官階肩章 Ranking Marking",
      category: "Officer",
      unit: "pcs",
      stock: 200,
      allowedRanks: ["Officer"],
      exchangeWarning: "領取時, 須退回舊肩章",
      sortOrder: 220,
    },
    {
      id: "O10",
      name: "領章 Collar Badge",
      category: "Officer",
      unit: "pcs",
      stock: 200,
      allowedRanks: ["Officer"],
      sortOrder: 230,
    },
    {
      id: "O11",
      name: "肩章 Shoulder Flash",
      category: "Officer",
      unit: "pcs",
      stock: 200,
      allowedRanks: ["Officer", "President"],
      sortOrder: 240,
    },
    {
      id: "O12",
      name: "笛繩 Lanyard (Black)",
      category: "Officer",
      unit: "pc",
      stock: 100,
      allowedRanks: ["Officer", "President"],
      sortOrder: 250,
    },
    {
      id: "O13",
      name: "金屬鈕(大) Button (Metal) (L)",
      category: "Officer",
      unit: "pcs",
      stock: 500,
      allowedRanks: ["Officer", "President"],
      sortOrder: 260,
    },
    {
      id: "O14",
      name: "金屬鈕(中) Button (Metal) (M)",
      category: "Officer",
      unit: "pcs",
      stock: 500,
      allowedRanks: ["Officer", "President"],
      sortOrder: 270,
    },
    {
      id: "O15",
      name: "金屬鈕(細) Button (Metal) (S)",
      category: "Officer",
      unit: "pcs",
      stock: 500,
      allowedRanks: ["Officer", "President"],
      sortOrder: 280,
    },
    {
      id: "P3",
      name: "長官官階 (1畫) President Rank Bar",
      category: "President",
      unit: "pcs",
      stock: 200,
      allowedRanks: ["President"],
      sortOrder: 290,
    },
    {
      id: "P5",
      name: "會長領章(白色布質) (夏季) President Collar Badge (Summer)",
      category: "President",
      unit: "pcs",
      stock: 200,
      allowedRanks: ["President"],
      sortOrder: 300,
    },
    {
      id: "P6",
      name: "會長領章(白色布質) (冬季) President Collar Badge (Winter)",
      category: "President",
      unit: "pcs",
      stock: 200,
      allowedRanks: ["President"],
      sortOrder: 310,
    },
  ];

  const getUniformRankGroup = (rank: string): string => {
    const r = (rank || "").toUpperCase().trim();
    if (["DP", "DSVP", "DVP"].includes(r)) return "President";
    if (["M", "CPL", "SGT"].includes(r)) return "Member";

    // Handle fallback if empty rank or 'Member' spelled out
    if (!r) return "Member";
    if (
      [
        "Member",
        "SENIOR Member",
        "LANCE CORPORAL",
        "CORPORAL",
        "SERGEANT",
        "STAFF SERGEANT",
      ].includes(r)
    )
      return "Member";

    // Anything else is Officer
    return "Officer";
  };

  const seedInventory = async () => {
    try {
      const batch = writeBatch(db);
      INITIAL_UNIFORM_ITEMS.forEach((item, index) => {
        const docRef = doc(collection(db, "uniform_inventory"), item.id);
        batch.set(docRef, {
          ...item,
          sortOrder: index,
          lastUpdated: serverTimestamp(),
        });
      });
      await batch.commit();
      setQuickActionResult({ type: "success", message: t("default_uniform_imported") });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, "uniform_inventory");
    }
  };

  const getCategoryByRank = (rank: string): UniformCategory => {
    const group = getUniformRankGroup(rank);
    if (group === "President") return "President";
    if (group === "Officer") return "Officer";
    return "Member";
  };
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterCategory, setFilterCategory] = useState("All");
  const [filterStatus, setFilterStatus] = useState<EquipmentStatus | "All">(
    "All",
  );

  // Uniforms State
  const [uniformItems, setUniformItems] = useState<UniformItem[]>([]);
  const [uniformRecords, setUniformRecords] = useState<UniformRecord[]>([]);
  const [showAddUniformModal, setShowAddUniformModal] = useState(false);
  const [showMemberSelectModal, setShowMemberSelectModal] = useState(false);
  const [uniformTransactionType, setUniformTransactionType] = useState<
    "issue" | "exchange" | "return" | "backorder" | "restock" | "reversal"
  >("issue");
  const [showUniformVoucherModal, setShowUniformVoucherModal] = useState(false);
  const [reversalOfRecordId, setReversalOfRecordId] = useState<string | null>(
    null,
  );
  const [selectedUniformRecord, setSelectedUniformRecord] =
    useState<UniformRecord | null>(null);
  const [showSignatureModal, setShowSignatureModal] = useState(false);
  const [gasUrl, setGasUrl] = useState(() => localStorage.getItem("VITE_GAS_URL_TEMP") || import.meta.env.VITE_GAS_URL || "");
  const [isSubmittingPdf, setIsSubmittingPdf] = useState(false);
  const [picSignatureData, setPicSignatureData] = useState<string | null>(null);
  const [memberSignatureData, setMemberSignatureData] = useState<string | null>(null);
  const [recipientEmailInput, setRecipientEmailInput] = useState<string>("");

  useEffect(() => {
    if (selectedUniformRecord) {
      const targetUser = users.find(
        (u) =>
          (selectedUniformRecord.userId && u.uid === selectedUniformRecord.userId) ||
          (selectedUniformRecord.userMemberNo && u.memberNumber === selectedUniformRecord.userMemberNo) ||
          (selectedUniformRecord.userName && u.displayName?.trim().toLowerCase() === selectedUniformRecord.userName.trim().toLowerCase()),
      );
      setRecipientEmailInput(targetUser?.email || user?.email || userProfile?.email || "");
    }
  }, [selectedUniformRecord, users, user, userProfile]);
  const picSigPad = useRef<SignatureCanvas>(null);
  const memberSigPad = useRef<SignatureCanvas>(null);
  const [uniformVoucherState, setUniformVoucherState] = useState({
    rank: "",
    name: "",
    memberNo: "",
    division: "Causeway Bay Division",
    gender: "Male(男)",
    items: {} as Record<
      string,
      {
        quantity: number;
        pending?: number;
        loaned?: number;
        remarks?: string;
        size?: string;
        isOOS?: boolean;
      }
    >,
    generalRemarks: "",
  });
  const [newUniformItem, setNewUniformItem] = useState({
    name: "",
    category: "Member" as UniformCategory,
    stock: 0,
    unit: "pc",
    hasSize: false,
    sizeOptions: [] as string[],
  });
  const [editingUniformItem, setEditingUniformItem] =
    useState<UniformItem | null>(null);
  const [uniformHistorySearch, setUniformHistorySearch] = useState("");
  const [userSearchTerm, setUserSearchTerm] = useState("");
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showAddUserModal, setShowAddUserModal] = useState(false);
  const [showBulkPasswordModal, setShowBulkPasswordModal] = useState(false);
  const [selectedBulkUserIds, setSelectedBulkUserIds] = useState<string[]>([]);
  const [showEditUserModal, setShowEditUserModal] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [qrData, setQrData] = useState<{ name: string; code: string }[]>([]);
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [newEquipment, setNewEquipment] = useState({
    name: "",
    category: "",
    equipmentCode: "",
    purchaseDate: "",
    accessories: [] as Accessory[],
  });
  const [accessoryInput, setAccessoryInput] = useState({
    name: "",
    expiryDate: "",
  });
  const [editingEquipment, setEditingEquipment] = useState<Equipment | null>(
    null,
  );
  const [editAccessoryInput, setEditAccessoryInput] = useState({
    name: "",
    expiryDate: "",
  });
  const [newUserProfile, setNewUserProfile] = useState({
    displayName: "",
    email: "",
    password: "",
    role: "user" as "admin" | "user",
    rank: "",
    memberNumber: "",
  });
  const [isImporting, setIsImporting] = useState(false);
  const [isImportingUsers, setIsImportingUsers] = useState(false);
  const [quickActionResult, setQuickActionResult] = useState<{
    type: "success" | "error" | "info";
    message: string;
  } | null>(null);
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [isResettingPassword, setIsResettingPassword] = useState(false);
  const [resetPasswordCode, setResetPasswordCode] = useState<string | null>(
    null,
  );
  const [newPassword, setNewPassword] = useState("");
  const [isConfirmingReset, setIsConfirmingReset] = useState(false);
  const [showAmendPasswordModal, setShowAmendPasswordModal] = useState(false);
  const [amendPasswordUser, setAmendPasswordUser] =
    useState<UserProfile | null>(null);
  const [isAmendingPassword, setIsAmendingPassword] = useState(false);
  const [isFirstTimeUse, setIsFirstTimeUse] = useState(false);
  const [firstTimeRank, setFirstTimeRank] = useState("");
  const [firstTimeMemberNumber, setFirstTimeMemberNumber] = useState("");
  const [firstTimeEmail, setFirstTimeEmail] = useState("");
  const [isVerifyingFirstTime, setIsVerifyingFirstTime] = useState(false);
  const [showFirstTimePasswordModal, setShowFirstTimePasswordModal] =
    useState(false);
  const [showErrorModal, setShowErrorModal] = useState(false);
  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [successModalTitle, setSuccessModalTitle] = useState("");
  const [successModalMessage, setSuccessModalMessage] = useState("");
  const [errorModalMessage, setErrorModalMessage] = useState("");
  const [firstTimePassword, setFirstTimePassword] = useState("");
  const [isRegisteringFirstTime, setIsRegisteringFirstTime] = useState(false);
  const [verifiedUserDocId, setVerifiedUserDocId] = useState<string | null>(
    null,
  );
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [profileNewPassword, setProfileNewPassword] = useState("");
  const [profileConfirmPassword, setProfileConfirmPassword] = useState("");
  const [isUpdatingProfile, setIsUpdatingProfile] = useState(false);

  // Telegram Notification Utility
  const sendTelegramNotification = async (message: string) => {
    // PRESET: Replace with your actual Bot Token and Chat ID in environment variables
    const rawBotToken = import.meta.env.VITE_TELEGRAM_BOT_TOKEN || "";
    const rawChatId = import.meta.env.VITE_TELEGRAM_CHAT_ID || "";

    // Advanced Robust Client-Side Sanitization
    let cleanBotToken = rawBotToken.trim();
    if ((cleanBotToken.startsWith('"') && cleanBotToken.endsWith('"')) || (cleanBotToken.startsWith("'") && cleanBotToken.endsWith("'"))) {
      cleanBotToken = cleanBotToken.slice(1, -1).trim();
    }
    if (cleanBotToken.includes("api.telegram.org/bot")) {
      const parts = cleanBotToken.split("api.telegram.org/bot");
      if (parts.length > 1) {
        cleanBotToken = parts[1].split("/")[0].trim();
      }
    } else if (cleanBotToken.includes("/bot")) {
      const parts = cleanBotToken.split("/bot");
      if (parts.length > 1) {
        cleanBotToken = parts[1].split("/")[0].trim();
      }
    }
    if (cleanBotToken.toLowerCase().startsWith("bot")) {
      cleanBotToken = cleanBotToken.slice(3).trim();
    }

    let cleanChatId = rawChatId.trim();
    if ((cleanChatId.startsWith('"') && cleanChatId.endsWith('"')) || (cleanChatId.startsWith("'") && cleanChatId.endsWith("'"))) {
      cleanChatId = cleanChatId.slice(1, -1).trim();
    }

    // 加這一行 debug
    console.log("Testing Telegram Config:", {
      hasToken: !!cleanBotToken,
      chatId: cleanChatId,
    });

    if (!cleanBotToken || !cleanChatId) {
      console.warn("Telegram configuration missing. Notification not sent.");
      return false;
    }

    try {
      const res = await fetch(`https://api.telegram.org/bot${cleanBotToken}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: cleanChatId,
          text: message,
          parse_mode: "HTML",
        }),
      });
      if (!res.ok) {
        console.error("Failed to send Telegram notification:", await res.text());
        return false;
      }
      return true;
    } catch (error) {
      console.error("Failed to send Telegram notification:", error);
      return false;
    }
  };

  interface EquipmentEmailNotificationPayload {
    actionType: "borrow" | "return" | "extend" | "exchange";
    recipientEmail: string;
    extraCcEmails?: string[];
    actorName: string;
    actorRank?: string;
    actorMemberNumber?: string;
    previousHolder?: string;
    items: Array<{ id: string; name: string; equipmentCode?: string }>;
    dutyDate?: string;
    dutyMatter?: string;
    returnDate?: string;
    resultingStatus?: string;
  }

  const pickValidEmail = (...candidates: Array<string | null | undefined>): string => {
    for (const raw of candidates) {
      const cleaned = (raw || "").trim().replace(/^["']+|["']+$/g, "").trim();
      if (
        cleaned.length >= 5 &&
        cleaned.length <= 254 &&
        /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(cleaned)
      ) {
        return cleaned;
      }
    }
    return "";
  };

  const sendEquipmentResultEmail = async (
    payload: EquipmentEmailNotificationPayload,
    baseSuccessMessage: string,
  ) => {
    const cleanRecipient = pickValidEmail(payload.recipientEmail);
    if (!cleanRecipient) {
      setQuickActionResult({
        type: "success",
        message:
          lang === "zh"
            ? `${baseSuccessMessage}（未找到有效的申請人電郵，未發送電郵通知）`
            : `${baseSuccessMessage} (No valid member email found; email skipped)`,
      });
      return;
    }

    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) return;

      const cleanExtraCc = (payload.extraCcEmails || [])
        .map((e) => pickValidEmail(e))
        .filter((e) => e && e.toLowerCase() !== cleanRecipient.toLowerCase());

      const res = await fetch("/api/equipment/notify-email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          ...payload,
          recipientEmail: cleanRecipient,
          extraCcEmails: cleanExtraCc,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok && data.sent) {
        setQuickActionResult({
          type: "success",
          message:
            lang === "zh"
              ? `${baseSuccessMessage}（結果電郵已發送至 ${cleanRecipient}）`
              : `${baseSuccessMessage} (Result email sent to ${cleanRecipient})`,
        });
      } else if (data && data.configured === false) {
        setQuickActionResult({
          type: "success",
          message:
            lang === "zh"
              ? `${baseSuccessMessage}（系統尚未設定 RESEND_API_KEY，未發送結果電郵）`
              : `${baseSuccessMessage} (RESEND_API_KEY not configured on server)`,
        });
      } else {
        const detail = data?.error ? `：${data.error}` : "";
        console.warn("Equipment result email failed:", data);
        setQuickActionResult({
          type: "success",
          message:
            lang === "zh"
              ? `${baseSuccessMessage}（電郵發送未完成${detail}）`
              : `${baseSuccessMessage} (Email delivery failed${data?.error ? `: ${data.error}` : ""})`,
        });
      }
    } catch (err) {
      console.error("Failed to call equipment notify-email endpoint:", err);
    }
  };

  const [isSendingTelegramBorrowed, setIsSendingTelegramBorrowed] = useState(false);

  // Helper to accurately get all currently borrowed items (reconciling equipment and active borrow records)
  // Ensures that items that underwent exchange or extension are always included with accurate receiver/duty details
  const getCurrentlyBorrowedItems = () => {
    const borrowedMap = new Map<string, any>();

    // 1. Equipment items with status === "borrowed"
    equipment
      .filter((e) => e.status === "borrowed")
      .forEach((item) => {
        borrowedMap.set(item.id, {
          id: item.id,
          name: item.name,
          equipmentCode: item.equipmentCode || item.id,
          currentBorrowerName: item.currentBorrowerName || "",
          currentBorrowerRank: item.currentBorrowerRank || "",
          currentBorrowerMemberNumber: item.currentBorrowerMemberNumber || "",
          currentBorrowerDutyDate: item.currentBorrowerDutyDate || "",
          currentBorrowerDutyMatter: item.currentBorrowerDutyMatter || "",
        });
      });

    // 2. Active records in case an item was exchanged or active record exists
    records
      .filter((r) => r.status === "borrowed")
      .forEach((rec) => {
        const existing = borrowedMap.get(rec.equipmentId);
        const equip = equipment.find((e) => e.id === rec.equipmentId);
        if (!existing) {
          borrowedMap.set(rec.equipmentId, {
            id: rec.equipmentId,
            name: rec.equipmentName || equip?.name || "未知裝備",
            equipmentCode: equip?.equipmentCode || rec.equipmentId,
            currentBorrowerName: rec.borrowerName || "",
            currentBorrowerRank: rec.rank || "",
            currentBorrowerMemberNumber: rec.memberNumber || "",
            currentBorrowerDutyDate: rec.dutyDate || "",
            currentBorrowerDutyMatter: rec.dutyMatter || "",
          });
        } else {
          // If record has exchange details or active receiver info, update
          if (rec.isExchange || !existing.currentBorrowerName || existing.currentBorrowerName === "未知借用人") {
            if (rec.borrowerName) existing.currentBorrowerName = rec.borrowerName;
            if (rec.rank) existing.currentBorrowerRank = rec.rank;
            if (rec.memberNumber) existing.currentBorrowerMemberNumber = rec.memberNumber;
            if (rec.dutyDate) existing.currentBorrowerDutyDate = rec.dutyDate;
            if (rec.dutyMatter) existing.currentBorrowerDutyMatter = rec.dutyMatter;
          }
        }
      });

    return Array.from(borrowedMap.values());
  };

  const handleExportBorrowedListToTelegram = async () => {
    setIsSendingTelegramBorrowed(true);
    try {
      const borrowedItems = getCurrentlyBorrowedItems();

      if (borrowedItems.length === 0) {
        setQuickActionResult({
          type: "info",
          message: t("no_borrowed_items") || "目前沒有已借出的裝備",
        });
        setIsSendingTelegramBorrowed(false);
        return;
      }

      const timeStr = formatDateTime(new Date());

      let telegramMsg =
        `<b>📋 ${t("nav_cwb")} - ${t("borrowed_items_list")} (即時匯出)</b>\n\n` +
        `<b>目前借出裝備數量:</b> ${borrowedItems.length} 件\n` +
        `<b>匯出時間:</b> ${timeStr}\n\n`;

      borrowedItems.forEach((item, index) => {
        const rank = item.currentBorrowerRank ? `[${item.currentBorrowerRank.toUpperCase()}] ` : "";
        const memberNo = item.currentBorrowerMemberNumber ? `(${item.currentBorrowerMemberNumber})` : "";
        const borrower = `${rank}${item.currentBorrowerName || t("unknown")} ${memberNo}`.trim();

        telegramMsg += `<b>${index + 1}. ${item.name}</b> [${item.equipmentCode || item.id}]\n`;
        telegramMsg += `   👤 <b>${t("borrower")}:</b> ${borrower}\n`;
        if (item.currentBorrowerDutyDate) {
          telegramMsg += `   📅 <b>${t("duty_date")}:</b> ${item.currentBorrowerDutyDate}\n`;
        }
        if (item.currentBorrowerDutyMatter) {
          telegramMsg += `   📝 <b>${t("duty_matter")}:</b> ${item.currentBorrowerDutyMatter}\n`;
        }
        telegramMsg += `\n`;
      });

      const success = await sendTelegramNotification(telegramMsg);
      if (success) {
        setQuickActionResult({
          type: "success",
          message: `已成功匯出 ${borrowedItems.length} 項現時已借出裝備清單至 Telegram！`,
        });
        logAuditAction(
          "匯出借出裝備到Telegram",
          "ALL_BORROWED",
          "已借出裝備清單",
          `管理員即時匯出共 ${borrowedItems.length} 項借出裝備資料至 Telegram 群組 (包含交換與現有借用裝備)`,
        );
      } else {
        setQuickActionResult({
          type: "error",
          message: "發送 Telegram 訊息失敗，請確認 Bot Token 與 Chat ID 設定。",
        });
      }
    } catch (error) {
      console.error("Export borrowed list to Telegram error:", error);
      setQuickActionResult({
        type: "error",
        message: "匯出至 Telegram 時發生錯誤，請稍後再試。",
      });
    } finally {
      setIsSendingTelegramBorrowed(false);
    }
  };
  const [submissionHistory, setSubmissionHistory] = useState<number[]>([]);
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);
  const [isLocked, setIsLocked] = useState(false);
  const [lockMessage, setLockMessage] = useState("");
  const [showDeleteUserConfirm, setShowDeleteUserConfirm] = useState(false);
  const [userToDelete, setUserToDelete] = useState<UserProfile | null>(null);

  const generateHexID = () => {
    const chars = "0123456789ABCDEF";
    let result = "";
    for (let i = 0; i < 6; i++) {
      result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return result;
  };

  const getUniqueHexID = () => {
    let id = generateHexID();
    // Check against current equipment IDs to minimize collisions
    while (equipment.some((e) => e.id === id)) {
      id = generateHexID();
    }
    return id;
  };

  const checkRateLimit = () => {
    const now = Date.now();
    const sixtySecondsAgo = now - 60000;
    const recentSubmissions = submissionHistory.filter(
      (ts) => ts > sixtySecondsAgo,
    );

    if (recentSubmissions.length >= 3) {
      setIsLocked(true);
      setLockMessage("Too many requests. Please try again later.");
      // Auto unlock after 60 seconds
      setTimeout(() => {
        setIsLocked(false);
        setLockMessage("");
      }, 60000);
      return false;
    }

    setSubmissionHistory([...recentSubmissions, now]);
    return true;
  };

  const calculateDaysUntilReturn = (dutyDate: string | undefined) => {
    if (!dutyDate) return null;
    try {
      const duty = parseISO(dutyDate);
      const returnDeadline = addDays(duty, 7);
      const today = startOfDay(new Date());
      const deadline = startOfDay(returnDeadline);
      return differenceInDays(deadline, today);
    } catch (e) {
      return null;
    }
  };

  const handleProfileUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (profileNewPassword !== profileConfirmPassword) {
      setQuickActionResult({ type: "error", message: t("password_mismatch") });
      return;
    }

    setIsUpdatingProfile(true);
    try {
      // 1. Re-authenticate
      await reauthenticate(currentPassword);

      // 2. Change password
      await changePassword(profileNewPassword);

      setQuickActionResult({ type: "success", message: t("password_updated") });
      setShowProfileModal(false);
      setCurrentPassword("");
      setProfileNewPassword("");
      setProfileConfirmPassword("");
    } catch (error: any) {
      console.error("Profile update error:", error);
      let message = t("update_failed");
      if (
        error.code === "auth/wrong-password" ||
        error.code === "auth/invalid-credential"
      ) {
        message = t("invalid_credential");
      } else if (error.code === "auth/weak-password") {
        message = t("password_too_weak");
      } else {
        message = `${t("error")}: ${error.message || t("unknown_error")}`;
      }
      setQuickActionResult({ type: "error", message });
    } finally {
      setIsUpdatingProfile(false);
    }
  };

  const handleFirstTimeVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsVerifyingFirstTime(true);
    try {
      const q = query(
        collection(db, "users"),
        where("email", "==", firstTimeEmail),
        where("rank", "==", firstTimeRank),
        where("memberNumber", "==", firstTimeMemberNumber),
        limit(1),
      );
      const querySnapshot = await getDocs(q);

      if (!querySnapshot.empty) {
        const userDoc = querySnapshot.docs[0];
        setVerifiedUserDocId(userDoc.id);
        setShowFirstTimePasswordModal(true);
        setIsFirstTimeUse(false);
      } else {
        setErrorModalMessage(t("data_mismatch"));
        setShowErrorModal(true);
        setQuickActionResult({
          type: "error",
          message: t("data_mismatch"),
        });
      }
    } catch (error) {
      console.error("First time verify error:", error);
      setQuickActionResult({
        type: "error",
        message: t("verifying_error"),
      });
    } finally {
      setIsVerifyingFirstTime(false);
    }
  };

  const handleFirstTimeRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifiedUserDocId || !firstTimePassword) return;
    setIsRegisteringFirstTime(true);
    try {
      // 1. Register the user in Auth
      await registerWithEmail(firstTimeEmail, firstTimePassword);
      // onAuthStateChanged will handle the Firestore migration
      setQuickActionResult({
        type: "success",
        message: t("setup_success"),
      });
    } catch (error: any) {
      console.error("First time register error:", error);
      let message = t("registration_failed");
      if (error.code === "auth/email-already-in-use")
        message = t("email_already_in_use");
      if (error.code === "auth/weak-password")
        message = t("password_too_weak");
      setQuickActionResult({ type: "error", message });
    } finally {
      setIsRegisteringFirstTime(false);
      setShowFirstTimePasswordModal(false);
      setFirstTimePassword("");
    }
  };

  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const mode = urlParams.get("mode");
    const oobCode = urlParams.get("oobCode");

    if (mode === "resetPassword" && oobCode) {
      setResetPasswordCode(oobCode);
      // Clear URL params without refreshing
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, []);

  const [showDeleteRecordConfirm, setShowDeleteRecordConfirm] = useState(false);
  const [recordToDelete, setRecordToDelete] = useState<BorrowRecord | null>(
    null,
  );

  const handleDeleteRecord = (record: BorrowRecord) => {
    if (userProfile?.role !== "admin") return;
    setRecordToDelete(record);
    setShowDeleteRecordConfirm(true);
  };

  const confirmDeleteRecord = async () => {
    if (!recordToDelete || userProfile?.role !== "admin") return;
    try {
      await deleteDoc(doc(db, "records", recordToDelete.id));
      setQuickActionResult({ type: "success", message: t("record_deleted") });
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.DELETE,
        `records/${recordToDelete.id}`,
      );
    } finally {
      setShowDeleteRecordConfirm(false);
      setRecordToDelete(null);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetPasswordCode || !newPassword) return;
    setIsConfirmingReset(true);
    try {
      await confirmReset(resetPasswordCode, newPassword);
      setQuickActionResult({
        type: "success",
        message: t("reset_password_success_login"),
      });
      setResetPasswordCode(null);
      setNewPassword("");
    } catch (error: any) {
      console.error("Reset error:", error);
      setQuickActionResult({
        type: "error",
        message: t("reset_password_failed"),
      });
    } finally {
      setIsConfirmingReset(false);
    }
  };

  useEffect(() => {
    if (quickActionResult) {
      const timer = setTimeout(() => {
        setQuickActionResult(null);
      }, 15000);
      return () => clearTimeout(timer);
    }
  }, [quickActionResult]);
  const [scannedItem, setScannedItem] = useState<Equipment | null>(null);
  const [selectedItemForAction, setSelectedItemForAction] =
    useState<Equipment | null>(null);
  const [extendContext, setExtendContext] = useState({
    rank: "",
    memberNumber: "",
    newDutyDate: new Date().toISOString().split("T")[0],
    newDutyMatter: "",
  });
  const [borrowContext, setBorrowContext] = useState({
    rank: "",
    memberNumber: "",
    dutyDate: new Date().toISOString().split("T")[0],
    dutyMatter: "",
  });
  const [returnContext, setReturnContext] = useState({
    rank: "",
    memberNumber: "",
    returnDate: new Date().toISOString().split("T")[0],
  });

  const [exchangeContext, setExchangeContext] = useState({
    originalRank: "",
    originalMemberNumber: "",
    receiverRank: "",
    receiverMemberNumber: "",
    dutyDate: new Date().toISOString().split("T")[0],
    dutyMatter: "",
  });
  const [exchangeOriginalBorrowerItems, setExchangeOriginalBorrowerItems] =
    useState<Equipment[]>([]);
  const [selectedExchangeItems, setSelectedExchangeItems] = useState<string[]>(
    [],
  );

  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [equipmentToDelete, setEquipmentToDelete] = useState<Equipment | null>(
    null,
  );
  const [pendingImport, setPendingImport] = useState<{
    toAdd: any[];
    toUpdate: any[];
  } | null>(null);
  const [showImportConfirm, setShowImportConfirm] = useState(false);

  useEffect(() => {
    let scanner: Html5QrcodeScanner | null = null;
    let isMounted = true;
    let styleInterval: ReturnType<typeof setInterval> | null = null;

    if (activeTab === "qr-scan") {
      let attempts = 0;
      let initTimer: any = null;

      const tryInitScanner = () => {
        if (!isMounted) return;
        const qrElement = document.getElementById("qr-reader");
        if (!qrElement) {
          if (attempts < 10) {
            attempts++;
            initTimer = setTimeout(tryInitScanner, 150);
          } else {
            console.log("QR reader element not found after multiple attempts");
          }
          return;
        }

        try {
          scanner = new Html5QrcodeScanner(
            "qr-reader",
            { fps: 10, qrbox: { width: 250, height: 250 } },
            /* verbose= */ false,
          );

          scanner.render(
            (decodedText) => {
              // Handle the scanned code - match ID (Hex code) or legacy equipment code or CWB- prefix
              let searchId = decodedText;
              if (decodedText.startsWith("CWB-")) {
                searchId = decodedText.substring(4);
              }

              const item = equipment.find(
                (e) =>
                  e.id === searchId ||
                  e.equipmentCode === decodedText ||
                  e.equipmentCode === searchId,
              );
              if (item) {
                setScannedItem(item);
                setQuickActionResult(null);
              } else {
                setQuickActionResult({
                  type: "error",
                  message: `找不到 ID 為 ${decodedText} 的裝備`,
                });
                setScannedItem(null);
              }
            },
            (error) => {
              // console.warn(error);
            },
          );

          // Ensure dynamically injected html5-qrcode controls get bright white text and high contrast
          styleInterval = setInterval(() => {
            if (!isMounted) {
              if (styleInterval) clearInterval(styleInterval);
              return;
            }
            const reader = document.getElementById("qr-reader");
            if (!reader) return;
            const selects = reader.querySelectorAll("select");
            selects.forEach((sel) => {
              sel.style.color = "#ffffff";
              sel.style.backgroundColor = "#1e293b";
              sel.style.borderColor = "#3b82f6";
              sel.style.borderWidth = "2px";
              sel.style.borderRadius = "12px";
              sel.style.padding = "8px 14px";
              sel.style.fontWeight = "bold";
              const opts = sel.querySelectorAll("option");
              opts.forEach((opt) => {
                opt.style.color = "#ffffff";
                opt.style.backgroundColor = "#0f172a";
                opt.style.fontWeight = "600";
              });
            });
            const spans = reader.querySelectorAll("span, label, div, p");
            spans.forEach((s) => {
              if (s.id !== "qr-reader" && !(s as HTMLElement).classList.contains("bg-black")) {
                (s as HTMLElement).style.color = "#ffffff";
              }
            });
            const buttons = reader.querySelectorAll("button");
            buttons.forEach((b) => {
              (b as HTMLElement).style.color = "#ffffff";
              (b as HTMLElement).style.fontWeight = "bold";
              (b as HTMLElement).style.borderRadius = "9999px";
              (b as HTMLElement).style.padding = "8px 20px";
            });
          }, 300);
        } catch (err) {
          console.warn("Failed to initialize qr scanner", err);
        }
      };

      initTimer = setTimeout(tryInitScanner, 100);

      return () => {
        isMounted = false;
        if (initTimer) clearTimeout(initTimer);
        if (styleInterval) clearInterval(styleInterval);
        if (scanner) {
          scanner.clear().catch((error) => {
            console.warn("Failed to clear scanner", error);
          });
        }
      };
    } else {
      setScannedItem(null);
    }
    if (!loading && user && userProfile && userProfile.role !== "admin") {
      const adminTabs = [
        "inventory",
        "admin",
        "uniforms",
        "uniform-history",
        "history",
        "audit-log",
      ];
      if (adminTabs.includes(activeTab)) {
        setActiveTab("borrow");
      }
    }
  }, [activeTab, user, userProfile, loading]);

  const handleBatchImport = async () => {
    if (isImporting) return;
    setIsImporting(true);

    const items = [
      {
        name: "AED (01) - HS1",
        category: "AED",
        equipmentCode: "AED (01) - HS1",
      },
      {
        name: "AED (02) - LP1000",
        category: "AED",
        equipmentCode: "AED (02) - LP1000",
      },
      {
        name: "AED (03) - HS1",
        category: "AED",
        equipmentCode: "AED (03) - HS1",
      },
      {
        name: "AED (04) - HS1",
        category: "AED",
        equipmentCode: "AED (04) - HS1",
      },
      {
        name: "AED (05) - HS1",
        category: "AED",
        equipmentCode: "AED (05) - HS1",
      },
      { name: "藥袋 - 01", category: "醫療袋", equipmentCode: "藥袋 - 01" },
      { name: "藥袋 - 02", category: "醫療袋", equipmentCode: "藥袋 - 02" },
      { name: "藥袋 - 03", category: "醫療袋", equipmentCode: "藥袋 - 03" },
      { name: "藥袋 - 04", category: "醫療袋", equipmentCode: "藥袋 - 04" },
      { name: "藥袋 - 05", category: "醫療袋", equipmentCode: "藥袋 - 05" },
      { name: "藥袋 - 06", category: "醫療袋", equipmentCode: "藥袋 - 06" },
      { name: "藥袋 - 07", category: "醫療袋", equipmentCode: "藥袋 - 07" },
      { name: "藥袋 - 08", category: "醫療袋", equipmentCode: "藥袋 - 08" },
      {
        name: "Resucitation kit - 02",
        category: "醫療器材",
        equipmentCode: "Resucitation kit - 02",
      },
      {
        name: "Tramua Kit - 02",
        category: "醫療器材",
        equipmentCode: "Tramua Kit - 02",
      },
      {
        name: "Tramua Kit - 03",
        category: "醫療器材",
        equipmentCode: "Tramua Kit - 03",
      },
      {
        name: "Tramua Kit - 04",
        category: "醫療器材",
        equipmentCode: "Tramua Kit - 04",
      },
      {
        name: "O2 system - 01",
        category: "醫療器材",
        equipmentCode: "O2 system - 01",
      },
      {
        name: "Walkie - 01",
        category: "通訊設備",
        equipmentCode: "Walkie - 01",
      },
      {
        name: "Walkie - 02",
        category: "通訊設備",
        equipmentCode: "Walkie - 02",
      },
      {
        name: "Walkie - 03",
        category: "通訊設備",
        equipmentCode: "Walkie - 03",
      },
      {
        name: "Walkie - 04",
        category: "通訊設備",
        equipmentCode: "Walkie - 04",
      },
      {
        name: "Walkie - 05",
        category: "通訊設備",
        equipmentCode: "Walkie - 05",
      },
      {
        name: "Walkie - 06",
        category: "通訊設備",
        equipmentCode: "Walkie - 06",
      },
      {
        name: "Walkie - 07",
        category: "通訊設備",
        equipmentCode: "Walkie - 07",
      },
      {
        name: "Walkie - 08",
        category: "通訊設備",
        equipmentCode: "Walkie - 08",
      },
      {
        name: "Walkie - 09",
        category: "通訊設備",
        equipmentCode: "Walkie - 09",
      },
      {
        name: "Walkie - 10",
        category: "通訊設備",
        equipmentCode: "Walkie - 10",
      },
      {
        name: "Walkie - 11",
        category: "通訊設備",
        equipmentCode: "Walkie - 11",
      },
      {
        name: "Walkie - 12",
        category: "通訊設備",
        equipmentCode: "Walkie - 12",
      },
      {
        name: "Walkie - 13",
        category: "通訊設備",
        equipmentCode: "Walkie - 13",
      },
      {
        name: "Walkie - 14",
        category: "通訊設備",
        equipmentCode: "Walkie - 14",
      },
      {
        name: "Walkie - 15",
        category: "通訊設備",
        equipmentCode: "Walkie - 15",
      },
      {
        name: "Walkie - 16",
        category: "通訊設備",
        equipmentCode: "Walkie - 16",
      },
      {
        name: "Walkie - 17",
        category: "通訊設備",
        equipmentCode: "Walkie - 17",
      },
      {
        name: "Walkie - 18",
        category: "通訊設備",
        equipmentCode: "Walkie - 18",
      },
    ];

    try {
      for (const item of items) {
        // Check if item already exists to avoid duplicates
        const exists = equipment.some((e) => e.name === item.name);
        if (!exists) {
          const hexId = getUniqueHexID();
          await setDoc(doc(db, "equipment", hexId), {
            ...item,
            status: "available",
            lastUpdated: serverTimestamp(),
          });
        }
      }
      setQuickActionResult({ type: "success", message: t("bulk_import_complete") });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, "equipment");
    } finally {
      setIsImporting(false);
    }
  };

  const handleBatchQrCodes = () => {
    const allQr = equipment.map((item) => ({ name: item.name, code: item.id }));
    setQrData(allQr);
    setShowQrModal(true);
  };

  const handleMigrateEquipmentIDs = async () => {
    if (!userProfile || userProfile.role !== "admin") {
      setQuickActionResult({
        type: "error",
        message: t("admin_only_migration"),
      });
      return;
    }

    setIsLocked(true);
    setQuickActionResult({ type: "info", message: t("migrating_ids") });

    try {
      const hexIdRegex = /^[0-9A-F]{6}$/;
      const itemsToMigrate = equipment.filter(
        (item) => !hexIdRegex.test(item.id),
      );

      if (itemsToMigrate.length === 0) {
        setQuickActionResult({
          type: "success",
          message: t("all_equipment_hex_id"),
        });
        setIsLocked(false);
        return;
      }

      let migratedCount = 0;
      for (const item of itemsToMigrate) {
        const newHexId = getUniqueHexID();
        const oldId = item.id;

        // 1. Create new doc with Hex ID
        const equipmentData = { ...item };
        // Remove the old id from data if it exists in the object itself (though Firestore uses doc ID)
        delete (equipmentData as any).id;

        await setDoc(doc(db, "equipment", newHexId), {
          ...equipmentData,
          lastUpdated: serverTimestamp(),
        });

        // 2. Update records referencing old ID
        const recordsQuery = query(
          collection(db, "records"),
          where("equipmentId", "==", oldId),
        );
        const recordsSnapshot = await getDocs(recordsQuery);

        if (!recordsSnapshot.empty) {
          const recordBatch = writeBatch(db);
          recordsSnapshot.docs.forEach((recordDoc) => {
            recordBatch.update(recordDoc.ref, { equipmentId: newHexId });
          });
          await recordBatch.commit();
        }

        // 3. Delete old doc
        await deleteDoc(doc(db, "equipment", oldId));

        migratedCount++;
      }

      setQuickActionResult({
        type: "success",
        message: `成功遷移 ${migratedCount} 件裝備 ID`,
      });
    } catch (error) {
      console.error("Migration error:", error);
      setQuickActionResult({
        type: "error",
        message: "遷移失敗，請檢查權限及網絡",
      });
    } finally {
      setIsLocked(false);
    }
  };

  const handleImportCSV = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setIsImporting(true);
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: async (results) => {
        try {
          const toAdd: any[] = [];
          const toUpdate: any[] = [];

          for (const row of results.data as any[]) {
            const name = row["名稱"];
            const category = row["類別"];
            const equipmentCode = row["裝備編號"];
            const purchaseDate = row["購入日期"];

            if (!name || !equipmentCode) continue;

            const existingItem = equipment.find(
              (e) => e.equipmentCode === equipmentCode,
            );

            if (existingItem) {
              toUpdate.push({
                id: existingItem.id,
                name,
                category: category || existingItem.category,
                equipmentCode,
                purchaseDate: purchaseDate || existingItem.purchaseDate,
              });
            } else {
              toAdd.push({
                name,
                category: category || "其他",
                equipmentCode,
                purchaseDate: purchaseDate || null,
              });
            }
          }

          if (toUpdate.length > 0) {
            setPendingImport({ toAdd, toUpdate });
            setShowImportConfirm(true);
          } else if (toAdd.length > 0) {
            await executeImport(toAdd, []);
          } else {
            setQuickActionResult({
              type: "error",
              message: "CSV 檔案中沒有有效的裝備資料",
            });
          }
        } catch (error) {
          handleFirestoreError(error, OperationType.CREATE, "equipment");
          setQuickActionResult({
            type: "error",
            message: "解析 CSV 檔案失敗。",
          });
        } finally {
          setIsImporting(false);
          if (event.target) event.target.value = "";
        }
      },
      error: (error) => {
        console.error("CSV Parsing Error:", error);
        setQuickActionResult({ type: "error", message: t("csv_parse_failed") });
        setIsImporting(false);
      },
    });
  };

  const executeImport = async (toAdd: any[], toUpdate: any[]) => {
    setIsImporting(true);
    try {
      let importedCount = 0;
      let updatedCount = 0;

      for (const item of toAdd) {
        const hexId = getUniqueHexID();
        await setDoc(doc(db, "equipment", hexId), {
          ...item,
          status: "available",
          lastUpdated: serverTimestamp(),
        });
        importedCount++;
      }

      for (const item of toUpdate) {
        const { id, ...data } = item;
        await updateDoc(doc(db, "equipment", id), {
          ...data,
          lastUpdated: serverTimestamp(),
        });
        updatedCount++;
      }

      setQuickActionResult({
        type: "success",
        message: `匯入完成！\n新增: ${importedCount} 件\n更新: ${updatedCount} 件`,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, "equipment");
    } finally {
      setIsImporting(false);
      setShowImportConfirm(false);
      setPendingImport(null);
    }
  };

  const handlePrintQr = () => {
    const printWindow = window.open("", "_blank");
    if (!printWindow) return;

    const qrElements = document.querySelectorAll(".qr-to-print");
    let qrHtml = "";

    // We need to wait for all SVGs to be processed
    const processQr = async () => {
      for (let i = 0; i < qrElements.length; i++) {
        const el = qrElements[i];
        const svg = el.querySelector("svg");
        if (svg) {
          const svgData = new XMLSerializer().serializeToString(svg);
          const canvas = document.createElement("canvas");
          const ctx = canvas.getContext("2d");
          const img = new Image();

          await new Promise((resolve) => {
            img.onload = () => {
              canvas.width = img.width * 2; // Higher resolution
              canvas.height = img.height * 2;
              ctx?.scale(2, 2);
              ctx?.drawImage(img, 0, 0);
              const pngData = canvas.toDataURL("image/png");
              qrHtml += `
                <div style="display: inline-block; margin: 15px; text-align: center; border: 2px solid #141414; padding: 15px; font-family: 'Courier New', Courier, monospace; width: 180px; background: white;">
                  <img src="${pngData}" width="150" height="150" style="display: block; margin: 0 auto;" />
                  <div style="margin-top: 10px; font-weight: 900; text-transform: uppercase; font-size: 14px; border-top: 2px solid #141414; padding-top: 8px;">${qrData[i].name}</div>
                  <div style="font-size: 10px; color: #666; margin-top: 4px;">${qrData[i].code}</div>
                </div>
              `;
              resolve(null);
            };
            img.src =
              "data:image/svg+xml;base64," +
              btoa(unescape(encodeURIComponent(svgData)));
          });
        }
      }

      printWindow.document.write(`
        <html>
          <head>
            <title>Equipment QR Codes</title>
            <style>
              body { margin: 0; padding: 20px; background: #f0f0f0; }
              @media print {
                body { background: white; padding: 0; }
                .no-print { display: none; }
              }
              .container { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; }
            </style>
          </head>
          <body>
            <div class="no-print" style="text-align: center; margin-bottom: 20px;">
              <button onclick="window.print()" style="padding: 10px 20px; font-weight: bold; cursor: pointer;">列印 QR Codes</button>
            </div>
            <div class="container">
              ${qrHtml}
            </div>
            <script>
              window.onload = () => {
                // Optional: auto trigger print
                // window.print();
              };
            </script>
          </body>
        </html>
      `);
      printWindow.document.close();
    };

    processQr();
  };

  // Security guard for tabs
  useEffect(() => {
    if (userProfile && userProfile.role !== "admin") {
      if (activeTab === "inventory" || activeTab === "admin") {
        setActiveTab("borrow");
      }
    }
  }, [activeTab, userProfile]);

  // Session timeout handler (30 minutes)
  useEffect(() => {
    if (!user) {
      localStorage.removeItem("login_timestamp");
      return;
    }

    const sessionDuration = 30 * 60 * 1000; // 30 minutes
    const loginTime = localStorage.getItem("login_timestamp");
    let startTime = loginTime ? parseInt(loginTime) : Date.now();

    if (!loginTime) {
      localStorage.setItem("login_timestamp", startTime.toString());
    }

    const checkTimeout = () => {
      const now = Date.now();
      const timePassed = now - startTime;

      if (timePassed >= sessionDuration) {
        logout();
        localStorage.removeItem("login_timestamp");
        setQuickActionResult({
          type: "error",
          message: "登入階段已過期（30分），請重新登入。",
        });
        return true;
      }
      return false;
    };

    if (checkTimeout()) return;

    const remainingTime = sessionDuration - (Date.now() - startTime);
    const timeoutId = setTimeout(() => {
      checkTimeout();
    }, remainingTime);

    return () => clearTimeout(timeoutId);
  }, [user]);

  // Auth listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (currentUser) {
        try {
          const userDoc = await getDoc(doc(db, "users", currentUser.uid));
          let profile: UserProfile | null = null;

          if (userDoc.exists()) {
            profile = userDoc.data() as UserProfile;
          } else {
            // Check if there's a pre-registered user with this email
            const preRegQuery = query(
              collection(db, "users"),
              where("email", "==", currentUser.email || ""),
            );
            const preRegSnapshot = await getDocs(preRegQuery);

            if (!preRegSnapshot.empty) {
              const preRegDoc = preRegSnapshot.docs[0];
              const preRegData = preRegDoc.data();
              const newProfile: UserProfile = {
                uid: currentUser.uid,
                displayName:
                  currentUser.displayName ||
                  preRegData.displayName ||
                  "Anonymous",
                email: currentUser.email || "",
                role: preRegData.role || "user",
                rank: (preRegData.rank || "").toUpperCase(),
                memberNumber: preRegData.memberNumber || "",
                createdAt: serverTimestamp(),
                disabled: preRegData.disabled || false,
              };
              await setDoc(doc(db, "users", currentUser.uid), newProfile);

              // Only delete if the ID was different (e.g. email or random UID)
              if (preRegDoc.id !== currentUser.uid) {
                await deleteDoc(preRegDoc.ref);
              }
              profile = newProfile;
            } else {
              const newProfile: UserProfile = {
                uid: currentUser.uid,
                displayName: currentUser.displayName || "Anonymous",
                email: currentUser.email || "",
                role:
                  currentUser.email === "yklam121159@gmail.com"
                    ? "admin"
                    : "user",
                rank: "",
                memberNumber: "",
                createdAt: serverTimestamp(),
                disabled: false,
              };
              await setDoc(doc(db, "users", currentUser.uid), newProfile);
              profile = newProfile;
            }
          }

          if (profile?.disabled) {
            await logout();
            setAuthError("您的帳號已被停用，請聯絡管理員。");
            setUser(null);
            setUserProfile(null);
          } else {
            setUser(currentUser);
            setUserProfile(profile);
            setAuthError(null);
          }
        } catch (error) {
          handleFirestoreError(
            error,
            OperationType.GET,
            `users/${currentUser.uid}`,
          );
          setUser(currentUser);
        }
      } else {
        setUser(null);
        setUserProfile(null);
      }
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  // Data listeners
  useEffect(() => {
    if (!user) return;

    const eqQuery = query(collection(db, "equipment"), orderBy("name"));
    const unsubscribeEq = onSnapshot(
      eqQuery,
      (snapshot) => {
        setEquipment(
          snapshot.docs.map(
            (doc) => ({ id: doc.id, ...doc.data() }) as Equipment,
          ),
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, "equipment");
      },
    );

    let unsubscribeRec = () => {};
    const recQuery =
      userProfile?.role === "admin"
        ? query(collection(db, "records"), orderBy("borrowDate", "desc"))
        : query(collection(db, "records"), where("status", "==", "borrowed"));

    unsubscribeRec = onSnapshot(
      recQuery,
      (snapshot) => {
        setRecords(
          snapshot.docs.map((doc) => {
            const data = doc.data();
            return {
              id: doc.id,
              ...data,
              borrowDate:
                data.borrowDate instanceof Timestamp
                  ? data.borrowDate.toDate().toISOString()
                  : data.borrowDate,
              returnDate:
                data.returnDate instanceof Timestamp
                  ? data.returnDate.toDate().toISOString()
                  : data.returnDate,
            } as BorrowRecord;
          }),
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, "records");
      },
    );

    let unsubscribeUsers = () => {};
    if (userProfile) {
      const usersQuery = query(collection(db, "users"), orderBy("displayName"));
      unsubscribeUsers = onSnapshot(
        usersQuery,
        (snapshot) => {
          setUsers(
            snapshot.docs.map(
              (doc) => ({ uid: doc.id, ...doc.data() }) as UserProfile,
            ),
          );
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, "users");
        },
      );
    }

    // Uniform listeners
    const uniformInventoryQuery = query(
      collection(db, "uniform_inventory"),
      orderBy("sortOrder"),
    );
    const unsubscribeUniformInventory = onSnapshot(
      uniformInventoryQuery,
      (snapshot) => {
        setUniformItems(
          snapshot.docs.map(
            (doc) => ({ id: doc.id, ...doc.data() }) as UniformItem,
          ),
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, "uniform_inventory");
      },
    );

    const uniformRecordsQuery = query(
      collection(db, "uniform_records"),
      orderBy("timestamp", "desc"),
    );
    const unsubscribeUniformRecords = onSnapshot(
      uniformRecordsQuery,
      (snapshot) => {
        setUniformRecords(
          snapshot.docs.map((doc) => {
            const data = doc.data();
            return {
              id: doc.id,
              ...data,
              timestamp:
                data.timestamp instanceof Timestamp
                  ? data.timestamp.toDate().toISOString()
                  : data.timestamp,
            } as UniformRecord;
          }),
        );
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, "uniform_records");
      },
    );

    let unsubscribeAudit = () => {};
    if (userProfile?.role === "admin") {
      const auditQuery = query(
        collection(db, "audit_logs"),
        orderBy("timestamp", "desc"),
        limit(100),
      );
      unsubscribeAudit = onSnapshot(
        auditQuery,
        (snapshot) => {
          setAuditLogs(
            snapshot.docs.map((doc) => {
              const data = doc.data();
              return {
                id: doc.id,
                ...data,
                timestamp:
                  data.timestamp instanceof Timestamp
                    ? data.timestamp.toDate().toISOString()
                    : data.timestamp,
              } as AuditLog;
            }),
          );
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, "audit_logs");
        },
      );
    }

    return () => {
      unsubscribeEq();
      unsubscribeRec();
      unsubscribeUsers();
      unsubscribeUniformInventory();
      unsubscribeUniformRecords();
      unsubscribeAudit();
    };
  }, [user, userProfile?.role]);

  // Auto-maintenance check for expired accessories
  useEffect(() => {
    // Only admins or the app logic should trigger database updates to avoid conflicts
    // But since it's client-side, we let the admin trigger it when data is loaded
    if (userProfile?.role !== "admin" || !equipment.length) return;

    const today = startOfDay(new Date());

    // Find equipment that needs maintenance (has expired accessory) but isn't marked yet
    const toMaintenance = equipment.filter((item) => {
      // If already in maintenance, no need to update
      if (item.status === "maintenance") return false;

      // IMPORTANT: Only auto-update if status is 'available' to avoid breaking borrow/return flow
      if (item.status !== "available") return false;

      return checkMaintenanceNeeded(item.accessories);
    });

    if (toMaintenance.length > 0) {
      const updateStatuses = async () => {
        for (const item of toMaintenance) {
          try {
            await updateDoc(doc(db, "equipment", item.id), {
              status: "maintenance" as EquipmentStatus,
              lastUpdated: new Date().toISOString(),
            });
          } catch (error) {
            console.error(
              `Failed to auto-update maintenance status for ${item.id}:`,
              error,
            );
          }
        }
      };

      updateStatuses();
    }
  }, [equipment, userProfile?.role]);

  const validateUserCombination = (
    rank: string,
    memberNumber: string,
  ): boolean => {
    if (!rank || !memberNumber) return false;

    // If users list is not yet loaded, we might want to wait or allow it
    // But for safety, if we have users, we must validate.
    if (users.length === 0) {
      // If no users are loaded, we can't validate.
      // This might happen during the first few seconds of app load.
      return true;
    }

    // Check if the combination exists in the users list
    const userExists = users.some(
      (u) => u.rank === rank && u.memberNumber === memberNumber,
    );

    if (!userExists) {
      setQuickActionResult({
        type: "error",
        message:
          "驗證失敗：找不到符合此階級及隊員編號的使用者。請輸入正確的資料。",
      });
      return false;
    }
    return true;
  };

  const logAuditAction = async (
    action: string,
    targetId: string,
    targetName: string,
    details: string = "",
  ) => {
    if (!user || !userProfile) return;
    try {
      await addDoc(collection(db, "audit_logs"), {
        timestamp: serverTimestamp(),
        userId: user.uid,
        userName: `${(userProfile.rank || "").toUpperCase()} ${userProfile.displayName}`,
        action,
        targetId,
        targetName,
        details,
      });
    } catch (error) {
      console.error("Failed to log audit action:", error);
    }
  };

  const handleBorrow = async (item: Equipment): Promise<boolean> => {
    if (!user || !userProfile) return false;

    if (!checkRateLimit()) return false;

    if (
      !borrowContext.rank ||
      !borrowContext.memberNumber ||
      !borrowContext.dutyMatter
    ) {
      setQuickActionResult({
        type: "error",
        message: t("fill_borrow_info_error"),
      });
      setActiveTab("borrow");
      return false;
    }

    if (
      !validateUserCombination(borrowContext.rank, borrowContext.memberNumber)
    ) {
      return false;
    }

    try {
      // Find borrower's name and email from users list
      const cleanBorrowRank = borrowContext.rank.trim().toUpperCase();
      const cleanBorrowMemberNo = borrowContext.memberNumber.trim();
      const borrowerUser = users.find(
        (u) =>
          (u.rank || "").trim().toUpperCase() === cleanBorrowRank &&
          (u.memberNumber || "").trim() === cleanBorrowMemberNo,
      );
      const borrowerName = borrowerUser?.displayName || "Unknown User";
      const borrowerId = borrowerUser?.uid || user.uid; // Fallback to current user if not found, but validateUserCombination should prevent this
      const borrowerEmail = pickValidEmail(
        borrowerUser?.email,
        user.email,
        userProfile.email,
      );
      const capturedDutyDate = borrowContext.dutyDate;
      const capturedDutyMatter = borrowContext.dutyMatter;

      // Create record
      await addDoc(collection(db, "records"), {
        equipmentId: item.id,
        equipmentName: item.name,
        borrowerId: borrowerId,
        borrowerName: borrowerName,
        borrowDate: serverTimestamp(),
        status: "borrowed",
        rank: cleanBorrowRank,
        memberNumber: cleanBorrowMemberNo,
        dutyDate: capturedDutyDate,
        dutyMatter: capturedDutyMatter,
      });

      // Update equipment status
      await updateDoc(doc(db, "equipment", item.id), {
        status: "borrowed",
        currentBorrowerId: borrowerId,
        currentBorrowerName: borrowerName,
        currentBorrowerRank: cleanBorrowRank,
        currentBorrowerMemberNumber: cleanBorrowMemberNo,
        currentBorrowerDutyDate: capturedDutyDate,
        currentBorrowerDutyMatter: capturedDutyMatter,
        lastUpdated: serverTimestamp(),
      });

      // Send Telegram Notification
      const telegramMsg =
        `<b>📦 ${t("nav_cwb")} - ${t("borrow_process")}</b>\n\n` +
        `<b>${t("applicant")}:</b> ${borrowerName} - ${cleanBorrowRank} ${cleanBorrowMemberNo}\n` +
        `<b>${t("equipment")}:</b> ${item.name}\n` +
        `<b>${t("duty_date")}:</b> ${capturedDutyDate || "N/A"}\n` +
        `<b>${t("duty_matter")}:</b> ${capturedDutyMatter || "N/A"}`;
      sendTelegramNotification(telegramMsg);

      // Audit Log
      logAuditAction(
        t("borrow_equipment_action"),
        item.id,
        item.name,
        `${t("borrower")}: ${borrowerName} (${cleanBorrowRank} ${cleanBorrowMemberNo})`,
      );

      if (scannedItem?.id === item.id) {
        setScannedItem(null);
      }
      setBorrowContext({
        rank: "",
        memberNumber: "",
        dutyDate: format(new Date(), "yyyy-MM-dd"),
        dutyMatter: "",
      });
      const borrowSuccessMsg = t("borrow_success_item", { name: item.name });
      setQuickActionResult({
        type: "success",
        message: borrowSuccessMsg,
      });

      void sendEquipmentResultEmail(
        {
          actionType: "borrow",
          recipientEmail: borrowerEmail,
          actorName: borrowerName,
          actorRank: cleanBorrowRank,
          actorMemberNumber: cleanBorrowMemberNo,
          items: [
            {
              id: item.id,
              name: item.name,
              equipmentCode: item.equipmentCode || item.id,
            },
          ],
          dutyDate: capturedDutyDate,
          dutyMatter: capturedDutyMatter,
          resultingStatus: "borrowed",
        },
        borrowSuccessMsg,
      );
      return true;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `equipment/${item.id}`);
      setQuickActionResult({ type: "error", message: t("borrow_failed") });
      return false;
    }
  };

  const handleReturn = async (item: Equipment): Promise<boolean> => {
    if (!user) return false;

    if (!checkRateLimit()) return false;

    if (!returnContext.rank || !returnContext.memberNumber) {
      setQuickActionResult({
        type: "error",
        message: t("fill_returner_info_error"),
      });
      return false;
    }

    if (
      !validateUserCombination(returnContext.rank, returnContext.memberNumber)
    ) {
      return false;
    }

    try {
      const batch = writeBatch(db);

      // Use provided return date or current time
      const rDate = returnContext.returnDate
        ? Timestamp.fromDate(
            new Date(
              returnContext.returnDate +
                "T" +
                new Date().toTimeString().split(" ")[0],
            ),
          )
        : serverTimestamp();

      // Find the active record for this equipment
      const activeRecord = records.find(
        (r) => r.equipmentId === item.id && r.status === "borrowed",
      );
      if (activeRecord) {
        batch.update(doc(db, "records", activeRecord.id), {
          returnDate: rDate,
          status: "returned",
        });
      }

      // Update equipment status
      const needsMaintenance = checkMaintenanceNeeded(item.accessories);
      batch.update(doc(db, "equipment", item.id), {
        status: needsMaintenance ? "maintenance" : "available",
        currentBorrowerId: null,
        currentBorrowerName: null,
        currentBorrowerRank: null,
        currentBorrowerMemberNumber: null,
        currentBorrowerDutyDate: null,
        currentBorrowerDutyMatter: null,
        lastUpdated: serverTimestamp(),
      });

      await batch.commit();

      // Audit Log
      logAuditAction(
        t("return_equipment_action"),
        item.id,
        item.name,
        `${t("returner")}: ${returnContext.rank.toUpperCase()} ${returnContext.memberNumber}`,
      );

      // Send Telegram Notification
      // 確保所有變數都有正確引用自 item 或當前 context
      const telegramMsg =
        `<b>📦 ${t("nav_cwb")} - ${t("return_process")}</b>\n\n` +
        `<b>${t("returner")}:</b> ${item.currentBorrowerName || t("unknown")} - ${(item.currentBorrowerRank || "").toUpperCase()} ${item.currentBorrowerMemberNumber || ""}\n` +
        `<b>${t("equipment")}:</b> ${item.name}\n` +
        `<b>${t("return_date_label")}:</b> ${formatDateTime(new Date())}\n`;

      sendTelegramNotification(telegramMsg);

      // Resolve returner & original borrower emails before clearing state
      const cleanReturnRank = returnContext.rank.trim().toUpperCase();
      const cleanReturnMemberNo = returnContext.memberNumber.trim();
      const capturedReturnDate =
        returnContext.returnDate || new Date().toISOString().split("T")[0];
      const returnerUser = users.find(
        (u) =>
          (u.rank || "").trim().toUpperCase() === cleanReturnRank &&
          (u.memberNumber || "").trim() === cleanReturnMemberNo,
      );
      const originalBorrowerUser = users.find(
        (u) =>
          (item.currentBorrowerId && u.uid === item.currentBorrowerId) ||
          ((u.rank || "").trim().toUpperCase() ===
            (item.currentBorrowerRank || "").trim().toUpperCase() &&
            (u.memberNumber || "").trim() ===
              (item.currentBorrowerMemberNumber || "").trim()),
      );
      const primaryReturnEmail = pickValidEmail(
        returnerUser?.email,
        originalBorrowerUser?.email,
        user.email,
        userProfile?.email,
      );
      const validOrigReturnEmail = pickValidEmail(originalBorrowerUser?.email);
      const extraReturnCc =
        validOrigReturnEmail &&
        validOrigReturnEmail.toLowerCase() !== primaryReturnEmail.toLowerCase()
          ? [validOrigReturnEmail]
          : [];
      const returnerName =
        returnerUser?.displayName ||
        item.currentBorrowerName ||
        `${cleanReturnRank} ${cleanReturnMemberNo}`;

      if (scannedItem?.id === item.id) {
        setScannedItem(null);
      }
      setSelectedItemForAction(null); // Clear selected item after return
      setReturnContext({
        rank: "",
        memberNumber: "",
        returnDate: new Date().toISOString().split("T")[0],
      });
      const returnSuccessMsg = t("return_success_item", { name: item.name });
      setQuickActionResult({
        type: "success",
        message: returnSuccessMsg,
      });

      void sendEquipmentResultEmail(
        {
          actionType: "return",
          recipientEmail: primaryReturnEmail,
          extraCcEmails: extraReturnCc,
          actorName: returnerName,
          actorRank: cleanReturnRank,
          actorMemberNumber: cleanReturnMemberNo,
          items: [
            {
              id: item.id,
              name: item.name,
              equipmentCode: item.equipmentCode || item.id,
            },
          ],
          returnDate: capturedReturnDate,
          resultingStatus: needsMaintenance ? "maintenance" : "available",
        },
        returnSuccessMsg,
      );
      return true;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `equipment/${item.id}`);
      setQuickActionResult({ type: "error", message: t("return_failed") });
      return false;
    }
  };

  const handleExtend = async (record: BorrowRecord) => {
    if (!checkRateLimit()) return;

    if (!extendContext.rank || !extendContext.memberNumber) {
      setQuickActionResult({
        type: "error",
        message: "請先填寫申請人的階級及隊員編號",
      });
      return;
    }

    if (
      !validateUserCombination(extendContext.rank, extendContext.memberNumber)
    ) {
      return;
    }

    if (!extendContext.newDutyDate || !extendContext.newDutyMatter) {
      setQuickActionResult({
        type: "error",
        message: "請填寫新的值勤日期及事項以進行延長",
      });
      return;
    }

    try {
      // Find current user profile names
      const cleanExtendRank = extendContext.rank.trim().toUpperCase();
      const cleanExtendMemberNo = extendContext.memberNumber.trim();
      const extensionUser = users.find(
        (u) =>
          (u.rank || "").trim().toUpperCase() === cleanExtendRank &&
          (u.memberNumber || "").trim() === cleanExtendMemberNo,
      );
      const originalExtendUser = users.find((u) => u.uid === record.borrowerId);
      const extensionName = extensionUser?.displayName || record.borrowerName;
      const extensionId = extensionUser?.uid || record.borrowerId;
      const extensionEmail = pickValidEmail(
        extensionUser?.email,
        originalExtendUser?.email,
        user?.email,
        userProfile?.email,
      );
      const capturedNewDutyDate = extendContext.newDutyDate;
      const capturedNewDutyMatter = extendContext.newDutyMatter;

      const batch = writeBatch(db);

      // 1. Mark the current record as 'extended' (this completes the current audit segment)
      batch.update(doc(db, "records", record.id), {
        status: "extended",
        returnDate: serverTimestamp(),
        lastUpdated: serverTimestamp(),
      });

      // 2. Create a NEW record for the extended period
      const newRecordRef = doc(collection(db, "records"));
      batch.set(newRecordRef, {
        equipmentId: record.equipmentId,
        equipmentName: record.equipmentName,
        borrowerId: extensionId,
        borrowerName: extensionName,
        borrowDate: serverTimestamp(), // The start of the extension period
        status: "borrowed",
        rank: cleanExtendRank,
        memberNumber: cleanExtendMemberNo,
        dutyDate: capturedNewDutyDate,
        dutyMatter: capturedNewDutyMatter,
        isExtension: true,
        originalRecordId: record.id,
      });

      // 3. Update the equipment (to keep current view in sync with the new record)
      batch.update(doc(db, "equipment", record.equipmentId), {
        status: "borrowed",
        currentBorrowerId: extensionId,
        currentBorrowerName: extensionName,
        currentBorrowerDutyDate: capturedNewDutyDate,
        currentBorrowerDutyMatter: capturedNewDutyMatter,
        currentBorrowerRank: cleanExtendRank,
        currentBorrowerMemberNumber: cleanExtendMemberNo,
        lastUpdated: serverTimestamp(),
      });

      await batch.commit();

      // Send Telegram Notification for extension
      const telegramMsg =
        `<b>📦 ${t("nav_cwb")} - ${t("extension_process")}</b>\n\n` +
        `<b>${t("applicant")}:</b> ${extensionName} - ${cleanExtendRank} ${cleanExtendMemberNo}\n` +
        `<b>${t("equipment")}:</b> ${record.equipmentName}\n` +
        `<b>${t("new_duty_date")}:</b> ${capturedNewDutyDate || "N/A"}\n` +
        `<b>${t("new_duty_matter")}:</b> ${capturedNewDutyMatter || "N/A"}`;
      sendTelegramNotification(telegramMsg);

      setExtendContext({
        rank: "",
        memberNumber: "",
        newDutyDate: new Date().toISOString().split("T")[0],
        newDutyMatter: "",
      });
      const extendSuccessMsg = t("extension_success_msg", {
        name: record.equipmentName,
      });
      setQuickActionResult({
        type: "success",
        message: extendSuccessMsg,
      });

      const extendedEquip = equipment.find((e) => e.id === record.equipmentId);
      void sendEquipmentResultEmail(
        {
          actionType: "extend",
          recipientEmail: extensionEmail,
          actorName: extensionName,
          actorRank: cleanExtendRank,
          actorMemberNumber: cleanExtendMemberNo,
          items: [
            {
              id: record.equipmentId,
              name: record.equipmentName,
              equipmentCode: extendedEquip?.equipmentCode || record.equipmentId,
            },
          ],
          dutyDate: capturedNewDutyDate,
          dutyMatter: capturedNewDutyMatter,
          resultingStatus: "borrowed",
        },
        extendSuccessMsg,
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `records/${record.id}`);
    }
  };

  const searchExchangeItems = () => {
    const { originalRank, originalMemberNumber } = exchangeContext;
    if (!originalRank || !originalMemberNumber) {
      setQuickActionResult({
        type: "error",
        message: t("enter_original_borrower_info"),
      });
      return;
    }

    const cleanOrigRank = originalRank.trim().toUpperCase();
    const cleanOrigMemberNo = originalMemberNumber.trim();

    const items = equipment.filter(
      (item) =>
        (item.currentBorrowerRank || "").trim().toUpperCase() === cleanOrigRank &&
        (item.currentBorrowerMemberNumber || "").trim() === cleanOrigMemberNo &&
        item.status === "borrowed",
    );

    setExchangeOriginalBorrowerItems(items);
    setSelectedExchangeItems(items.map((i) => i.id)); // Default select all

    if (items.length === 0) {
      setQuickActionResult({
        type: "error",
        message: t("no_items_borrowed_found"),
      });
    } else {
      // Auto-inherit original borrower's duty date and matter so future duty dates are preserved
      const firstItemWithDuty = items.find((i) => i.currentBorrowerDutyDate) || items[0];
      setExchangeContext((prev) => ({
        ...prev,
        dutyDate: firstItemWithDuty.currentBorrowerDutyDate || prev.dutyDate,
        dutyMatter: firstItemWithDuty.currentBorrowerDutyMatter || prev.dutyMatter,
      }));
    }
  };

  const handleExchange = async () => {
    if (!checkRateLimit()) return;

    if (selectedExchangeItems.length === 0) {
      setQuickActionResult({ type: "error", message: t("select_exchange_items_error") });
      return;
    }

    const { receiverRank, receiverMemberNumber, dutyDate, dutyMatter } =
      exchangeContext;
    if (!receiverRank || !receiverMemberNumber) {
      setQuickActionResult({
        type: "error",
        message: t("fill_receiver_info"),
      });
      return;
    }

    const cleanReceiverRank = (receiverRank || "").trim().toUpperCase();
    const cleanReceiverMemberNumber = (receiverMemberNumber || "").trim();

    if (!validateUserCombination(cleanReceiverRank, cleanReceiverMemberNumber)) {
      return;
    }

    try {
      const batch = writeBatch(db);
      const now = serverTimestamp();

      // Find receiver user info with flexible matching (case-insensitive & trimmed)
      const receiverUser = users.find(
        (u) =>
          (u.rank || "").trim().toUpperCase() === cleanReceiverRank &&
          (u.memberNumber || "").trim() === cleanReceiverMemberNumber,
      );
      const receiverId = receiverUser?.uid || user?.uid || "unknown";
      const receiverName =
        (receiverUser?.displayName || "").trim() || `${cleanReceiverRank} ${cleanReceiverMemberNumber}`;

      for (const itemId of selectedExchangeItems) {
        const item = equipment.find((e) => e.id === itemId);
        if (!item) continue;

        // Preserve original duty date and duty matter if not entered/modified
        const finalDutyDate =
          (dutyDate || "").trim() ||
          item.currentBorrowerDutyDate ||
          format(new Date(), "yyyy-MM-dd");
        const finalDutyMatter =
          (dutyMatter || "").trim() ||
          item.currentBorrowerDutyMatter ||
          "";

        // 1. Mark ALL active borrow records for this equipment as returned
        const activeRecords = records.filter(
          (r) => r.equipmentId === item.id && r.status === "borrowed",
        );
        for (const activeRec of activeRecords) {
          batch.update(doc(db, "records", activeRec.id), {
            returnDate: now,
            status: "returned",
            lastUpdated: now,
          });
        }

        // 2. Borrow the item to the receiver (new record)
        const newRecordRef = doc(collection(db, "records"));
        batch.set(newRecordRef, {
          equipmentId: item.id,
          equipmentName: item.name,
          borrowerId: receiverId,
          borrowerName: receiverName,
          borrowDate: now,
          status: "borrowed",
          rank: cleanReceiverRank,
          memberNumber: cleanReceiverMemberNumber,
          dutyDate: finalDutyDate,
          dutyMatter: finalDutyMatter,
          isExtension: false,
          isExchange: true,
          originalRecordId: activeRecords[0]?.id || null,
          lastUpdated: now,
        });

        // 3. Update equipment status with receiver info
        batch.update(doc(db, "equipment", item.id), {
          status: "borrowed",
          currentBorrowerId: receiverId,
          currentBorrowerName: receiverName,
          currentBorrowerRank: cleanReceiverRank,
          currentBorrowerMemberNumber: cleanReceiverMemberNumber,
          currentBorrowerDutyDate: finalDutyDate,
          currentBorrowerDutyMatter: finalDutyMatter,
          lastUpdated: now,
        });
      }

      await batch.commit();

      // Audit Log for exchange
      for (const itemId of selectedExchangeItems) {
        const item = equipment.find((e) => e.id === itemId);
        if (item) {
          logAuditAction(
            t("exchange_process") || "裝備交換",
            item.id,
            item.name,
            `${t("original_borrower") || "原借用人"}: ${(exchangeContext.originalRank || "").trim().toUpperCase()} ${(exchangeContext.originalMemberNumber || "").trim()} -> ${t("new_receiver") || "新接收人"}: ${receiverName} (${cleanReceiverRank} ${cleanReceiverMemberNumber})`,
          );
        }
      }

      // Send Telegram Notification for exchange
      const cleanOrigRank = (exchangeContext.originalRank || "").trim().toUpperCase();
      const cleanOrigMemberNo = (exchangeContext.originalMemberNumber || "").trim();
      const originalBorrowerUser = users.find(
        (u) =>
          (u.rank || "").trim().toUpperCase() === cleanOrigRank &&
          (u.memberNumber || "").trim() === cleanOrigMemberNo,
      );
      const exchangedItemsPayload = selectedExchangeItems
        .map((id) => {
          const eq = equipment.find((e) => e.id === id);
          if (!eq) return null;
          return {
            id: eq.id,
            name: eq.name,
            equipmentCode: eq.equipmentCode || eq.id,
          };
        })
        .filter((x): x is { id: string; name: string; equipmentCode: string } => x !== null);

      const firstExchangedEquip = equipment.find((e) => e.id === selectedExchangeItems[0]);
      const resolvedExchangeDutyDate =
        (dutyDate || "").trim() ||
        firstExchangedEquip?.currentBorrowerDutyDate ||
        format(new Date(), "yyyy-MM-dd");
      const resolvedExchangeDutyMatter =
        (dutyMatter || "").trim() ||
        firstExchangedEquip?.currentBorrowerDutyMatter ||
        "";

      const itemsList = selectedExchangeItems
        .map((id) => `- ${equipment.find((e) => e.id === id)?.name || t("unknown")}`)
        .join("\n");
      const telegramMsg =
        `<b>📦 ${t("nav_cwb")} - ${t("exchange_process")}</b>\n\n` +
        `<b>${t("original_borrower")}:</b> ${cleanOrigRank} ${cleanOrigMemberNo}\n` +
        `<b>${t("new_receiver")}:</b> ${receiverName} - ${cleanReceiverRank} ${cleanReceiverMemberNumber}\n` +
        `<b>${t("equipment")}:</b>\n${itemsList}\n\n` +
        `<b>${t("duty_date")}:</b> ${resolvedExchangeDutyDate || "N/A"}\n` +
        `<b>${t("duty_matter")}:</b> ${resolvedExchangeDutyMatter || "N/A"}`;
      sendTelegramNotification(telegramMsg);

      const receiverEmail = pickValidEmail(
        receiverUser?.email,
        user?.email,
        userProfile?.email,
      );
      const validOrigExchangeEmail = pickValidEmail(originalBorrowerUser?.email);
      const extraExchangeCc =
        validOrigExchangeEmail &&
        validOrigExchangeEmail.toLowerCase() !== receiverEmail.toLowerCase()
          ? [validOrigExchangeEmail]
          : [];
      const previousHolderDisplay = `${
        originalBorrowerUser?.displayName ? `${originalBorrowerUser.displayName} - ` : ""
      }${cleanOrigRank} ${cleanOrigMemberNo}`.trim();

      setExchangeContext({
        originalRank: "",
        originalMemberNumber: "",
        receiverRank: "",
        receiverMemberNumber: "",
        dutyDate: new Date().toISOString().split("T")[0],
        dutyMatter: "",
      });
      setExchangeOriginalBorrowerItems([]);
      setSelectedExchangeItems([]);
      const exchangeSuccessMsg = t("exchange_success_msg");
      setQuickActionResult({ type: "success", message: exchangeSuccessMsg });

      if (exchangedItemsPayload.length > 0) {
        void sendEquipmentResultEmail(
          {
            actionType: "exchange",
            recipientEmail: receiverEmail,
            extraCcEmails: extraExchangeCc,
            actorName: receiverName,
            actorRank: cleanReceiverRank,
            actorMemberNumber: cleanReceiverMemberNumber,
            previousHolder: previousHolderDisplay,
            items: exchangedItemsPayload,
            dutyDate: resolvedExchangeDutyDate,
            dutyMatter: resolvedExchangeDutyMatter,
            resultingStatus: "borrowed",
          },
          exchangeSuccessMsg,
        );
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, "batch-exchange");
      setQuickActionResult({ type: "error", message: t("exchange_failed") });
    }
  };

  const toggleUserRole = async (targetUser: UserProfile) => {
    if (userProfile?.role !== "admin") return;
    if (targetUser.uid === user?.uid) {
      setQuickActionResult({ type: "error", message: t("cannot_change_own_role") });
      return;
    }

    const newRole = targetUser.role === "admin" ? "user" : "admin";
    try {
      await updateDoc(doc(db, "users", targetUser.uid), { role: newRole });
      setQuickActionResult({
        type: "success",
        message: t("role_updated", { 
          name: targetUser.displayName, 
          role: newRole === "admin" ? t("admin") : t("standard_user") 
        }),
      });
    } catch (error: any) {
      // Handle potential migration (ID changed from email to UID)
      if (
        error.code === "not-found" ||
        error.message?.includes("No document to update")
      ) {
        const q = query(
          collection(db, "users"),
          where("email", "==", targetUser.email),
        );
        const querySnapshot = await getDocs(q);
        if (!querySnapshot.empty) {
          const actualDoc = querySnapshot.docs[0];
          await updateDoc(doc(db, "users", actualDoc.id), { role: newRole });
          setQuickActionResult({
            type: "success",
            message: `已成功將 ${targetUser.displayName} 的權限更改為 ${newRole === "admin" ? "管理員" : "普通用戶"}`,
          });
          return;
        }
      }
      handleFirestoreError(
        error,
        OperationType.WRITE,
        `users/${targetUser.uid}`,
      );
    }
  };

  const handleToggleUserStatus = (targetUser: UserProfile) => {
    if (userProfile?.role !== "admin") return;
    if (targetUser.uid === user?.uid) {
      setQuickActionResult({ type: "error", message: t("cannot_disable_self") });
      return;
    }
    setUserToDelete(targetUser);
    setShowDeleteUserConfirm(true);
  };

  const confirmToggleUserStatus = async () => {
    if (!userToDelete || userProfile?.role !== "admin") return;
    const targetUser = userToDelete;

    try {
      // Find the actual UID if it was migrated or if there are duplicates
      const q = query(
        collection(db, "users"),
        where("email", "==", targetUser.email),
      );
      const querySnapshot = await getDocs(q);

      let actualUid = targetUser.uid;
      if (!querySnapshot.empty) {
        // Prefer the document ID that is NOT an email if possible, or just use the first one found
        const migratedDoc = querySnapshot.docs.find(
          (d) => d.id !== targetUser.email,
        );
        actualUid = migratedDoc ? migratedDoc.id : querySnapshot.docs[0].id;
      }

      if (!actualUid) {
        throw new Error("無法確定使用者的 UID");
      }

      const idToken = await user?.getIdToken();
      const action = targetUser.disabled ? "enable" : "disable";
      const response = await fetch(`/api/admin/users/${actualUid}/${action}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
      });

      if (!response.ok) {
        let errorMessage = `Failed to ${action} user from Auth`;
        try {
          const errData = await response.json();
          errorMessage = errData.error || errorMessage;
        } catch (e) {
          // If response is not JSON, use status text or a generic message
          errorMessage = `Server error (${response.status}): ${response.statusText || "Forbidden"}`;
        }

        // If user not found in Auth, they might be pre-registered only, so we continue to update Firestore
        if (response.status !== 404 && response.status !== 400) {
          throw new Error(errorMessage);
        }
      }

      // Update all documents associated with this email in Firestore
      const updatePromises = querySnapshot.docs.map((d) =>
        updateDoc(doc(db, "users", d.id), {
          disabled: !targetUser.disabled,
        }),
      );
      // Also try to update the one with targetUser.uid if it wasn't in the query results
      if (!querySnapshot.docs.some((d) => d.id === targetUser.uid)) {
        updatePromises.push(
          updateDoc(doc(db, "users", targetUser.uid), {
            disabled: !targetUser.disabled,
          }),
        );
      }
      await Promise.all(updatePromises);

      setQuickActionResult({
        type: "success",
        message: t("user_status_updated_success", { status: targetUser.disabled ? t("enabled") : t("disabled") }),
      });
    } catch (error: any) {
      console.error(
        `Error ${targetUser.disabled ? "enabling" : "disabling"} user:`,
        error,
      );
      setQuickActionResult({
        type: "error",
        message: t("user_status_update_failed", { status: targetUser.disabled ? t("enabled") : t("disabled"), error: error.message }),
      });
    } finally {
      setShowDeleteUserConfirm(false);
      setUserToDelete(null);
    }
  };

  const handleAmendUserPassword = (targetUser: UserProfile) => {
    setAmendPasswordUser(targetUser);
    setShowAmendPasswordModal(true);
  };

  const confirmAmendUserPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amendPasswordUser) return;

    setIsAmendingPassword(true);
    try {
      await resetPassword(amendPasswordUser.email);
      setQuickActionResult({
        type: "success",
        message: t("send_password_reset_success", { email: amendPasswordUser.email }),
      });
      setShowAmendPasswordModal(false);
      setAmendPasswordUser(null);
    } catch (error: any) {
      console.error("Error sending reset email:", error);
      setQuickActionResult({
        type: "error",
        message: t("send_failed", { error: error.message }),
      });
    } finally {
      setIsAmendingPassword(false);
    }
  };

  const confirmBulkPasswordUpdate = async () => {
    if (userProfile?.role !== "admin") return;

    if (selectedBulkUserIds.length === 0) {
      setQuickActionResult({ type: "error", message: t("select_at_least_one_user") });
      return;
    }

    if (
      !window.confirm(
        t("confirm_bulk_password_reset", { count: selectedBulkUserIds.length }),
      )
    )
      return;

    setIsLocked(true);
    setQuickActionResult({
      type: "info",
      message: t("sending_bulk_password_reset"),
    });

    try {
      const selectedUsers = users.filter((u) =>
        selectedBulkUserIds.includes(u.uid),
      );
      let successCount = 0;
      let failCount = 0;

      for (const u of selectedUsers) {
        try {
          await resetPassword(u.email);
          successCount++;
        } catch (err) {
          console.error(`Failed to send reset email to ${u.email}:`, err);
          failCount++;
        }
      }

      setQuickActionResult({
        type: "success",
        message: t("bulk_send_complete", { success: successCount, error: failCount }),
      });
      window.alert(
        t("bulk_send_success_alert", { success: successCount, error: failCount }),
      );
      setShowBulkPasswordModal(false);
    } catch (error: any) {
      console.error("Bulk reset email error:", error);
      setQuickActionResult({
        type: "error",
        message: t("bulk_send_failed", { error: error.message }),
      });
    } finally {
      setIsLocked(false);
    }
  };

  const deleteEquipment = async (id: string) => {
    if (userProfile?.role !== "admin") return;
    const item = equipment.find((e) => e.id === id);
    if (item) {
      setEquipmentToDelete(item);
      setShowDeleteConfirm(true);
    }
  };

  const confirmDeleteEquipment = async () => {
    if (!equipmentToDelete) return;
    try {
      await deleteDoc(doc(db, "equipment", equipmentToDelete.id));
      setQuickActionResult({ type: "success", message: t("equipment_deleted") });

      // Audit Log
      logAuditAction(
        t("delete_equipment_action"),
        equipmentToDelete.id,
        equipmentToDelete.name,
      );
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.DELETE,
        `equipment/${equipmentToDelete.id}`,
      );
    } finally {
      setShowDeleteConfirm(false);
      setEquipmentToDelete(null);
    }
  };

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (userProfile?.role !== "admin") return;
    if (
      !newUserProfile.email ||
      !newUserProfile.displayName ||
      !newUserProfile.password
    ) {
      setQuickActionResult({
        type: "error",
        message: "請填寫所有必要欄位（包括密碼）",
      });
      return;
    }

    try {
      // 1. Create the Auth user using secondary app
      const newUser = await adminCreateUser(
        newUserProfile.email,
        newUserProfile.password,
        newUserProfile.displayName,
      );

      // 2. Create the Firestore document
      await setDoc(doc(db, "users", newUser.uid), {
        uid: newUser.uid,
        displayName: newUserProfile.displayName,
        email: newUserProfile.email,
        role: newUserProfile.role,
        rank: newUserProfile.rank.toUpperCase(),
        memberNumber: newUserProfile.memberNumber || "",
        createdAt: serverTimestamp(),
        disabled: false,
      });

      setShowAddUserModal(false);
      setNewUserProfile({
        displayName: "",
        email: "",
        password: "",
        role: "user",
        rank: "",
        memberNumber: "",
      });
      setQuickActionResult({
        type: "success",
        message: t("user_created_success"),
      });
    } catch (error: any) {
      console.error("Error creating user:", error);
      let message = t("user_created_failed");
      if (error.code === "auth/email-already-in-use")
        message = t("email_already_in_use");
      if (error.code === "auth/weak-password")
        message = t("password_too_weak");
      setQuickActionResult({ type: "error", message });
    }
  };

  const handleUpdateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser || userProfile?.role !== "admin") return;

    try {
      await updateDoc(doc(db, "users", editingUser.uid), {
        displayName: editingUser.displayName,
        role: editingUser.role,
        rank: editingUser.rank || "",
        memberNumber: editingUser.memberNumber || "",
      });
      setShowEditUserModal(false);
      setEditingUser(null);
    } catch (error: any) {
      // Handle potential migration (ID changed from email to UID)
      if (
        error.code === "not-found" ||
        error.message?.includes("No document to update")
      ) {
        const q = query(
          collection(db, "users"),
          where("email", "==", editingUser.email),
        );
        const querySnapshot = await getDocs(q);
        if (!querySnapshot.empty) {
          const actualDoc = querySnapshot.docs[0];
          await updateDoc(doc(db, "users", actualDoc.id), {
            displayName: editingUser.displayName,
            role: editingUser.role,
            rank: editingUser.rank || "",
            memberNumber: editingUser.memberNumber || "",
          });
          setShowEditUserModal(false);
          setEditingUser(null);
          return;
        }
      }
      handleFirestoreError(
        error,
        OperationType.WRITE,
        `users/${editingUser.uid}`,
      );
    }
  };

  const handleExportUniformHistoryPDF = () => {
    const printWindow = window.open("", "_blank");
    if (!printWindow) return;

    const filteredRecords = uniformRecords.filter(
      (record) =>
        !uniformHistorySearch ||
        record.userName
          ?.toLowerCase()
          .includes(uniformHistorySearch.toLowerCase()) ||
        record.userMemberNo
          ?.toLowerCase()
          .includes(uniformHistorySearch.toLowerCase()),
    );

    const recordsHtml = filteredRecords
      .map(
        (record) => `
      <tr style="border-bottom: 1px solid #eee;">
        <td style="padding: 10px; font-size: 11px;">${formatDateTime(record.timestamp)}</td>
        <td style="padding: 10px; font-size: 11px;">
          <span style="font-weight: bold; color: ${
            record.transactionType === "issue" ||
            record.transactionType === "reversal"
              ? "#10b981"
              : record.transactionType === "exchange"
                ? "#3b82f6"
                : record.transactionType === "return"
                  ? "#ef4444"
                  : "#f59e0b"
          }">
            ${
              record.transactionType === "issue"
                ? t("issue_label")
                : record.transactionType === "exchange"
                  ? t("exchange_label")
                  : record.transactionType === "return"
                    ? t("return_label")
                    : record.transactionType === "reversal"
                      ? t("reversal_label")
                      : record.transactionType === "restock"
                        ? t("restock_label")
                        : t("backorder_label")
            }
          </span>
        </td>
        <td style="padding: 10px; font-size: 11px;">
          <div style="font-weight: bold;">${record.userName}</div>
          <div style="font-size: 9px; color: #666;">${record.userRank} | ${record.userMemberNo}</div>
        </td>
        <td style="padding: 10px; font-size: 11px;">
          ${record.items
            .map(
              (item) => `
            <div style="${
              item.exchangeType === "return"
                ? "color: #ef4444;"
                : item.exchangeType === "issue"
                  ? "color: #3b82f6;"
                  : ""
            }">
              ${
                record.transactionType === "exchange"
                  ? item.exchangeType === "return"
                    ? `<b>[${t("return_tag_short")}]</b> `
                    : `<b>[${t("issue_tag_short")}]</b> `
                  : ""
              }
              ${item.itemName} x${item.quantity} 
              ${item.size ? `(${item.size})` : ""} 
            </div>
          `,
            )
            .join("")}
        </td>
        <td style="padding: 10px; font-size: 11px; font-weight: bold; color: #f59e0b;">
          ${record.items
            .map(
              (item) => `
            <div style="${
              record.transactionType === "exchange"
                ? item.exchangeType === "return"
                  ? "color: #ef4444;"
                  : "color: #3b82f6;"
                : ""
            }">
              ${item.secondaryQuantity ? `x${item.secondaryQuantity}` : "-"}
            </div>
          `,
            )
            .join("")}
        </td>
        <td style="padding: 10px; font-size: 11px; font-weight: bold; color: #6366f1;">
          ${record.items
            .map(
              (item) => `
            <div style="${
              record.transactionType === "exchange"
                ? item.exchangeType === "return"
                  ? "color: #ef4444;"
                  : "color: #3b82f6;"
                : ""
            }">
              ${item.loanedQuantity ? `x${item.loanedQuantity}` : "-"}
            </div>
          `,
            )
            .join("")}
        </td>
        <td style="padding: 10px; font-size: 10px; color: #666;">${record.remarks || "-"}</td>
      </tr>
    `,
      )
      .join("");

    printWindow.document.write(`
      <html>
        <head>
          <title>Uniform History Report - ${format(new Date(), "yyyy-MM-dd")}</title>
          <style>
            body { font-family: sans-serif; padding: 40px; color: #141414; }
            .header { text-align: center; border-bottom: 3px solid #141414; padding-bottom: 20px; margin-bottom: 30px; }
            .header h1 { margin: 0; font-size: 24px; text-transform: uppercase; letter-spacing: 2px; }
            .header p { margin: 5px 0 0; font-size: 12px; font-weight: bold; opacity: 0.6; }
            table { width: 100%; border-collapse: collapse; margin-top: 20px; }
            th { text-align: left; background: #f9f9f9; padding: 12px 10px; font-size: 10px; text-transform: uppercase; letter-spacing: 1px; border-bottom: 2px solid #141414; }
            .footer { margin-top: 50px; border-top: 1px solid #eee; padding-top: 10px; font-size: 9px; color: #999; text-align: right; }
            @media print {
              .no-print { display: none; }
              body { padding: 0; }
            }
          </style>
        </head>
        <body>
          <div class="no-print" style="position: fixed; top: 20px; right: 20px;">
            <button onclick="window.print()" style="padding: 10px 20px; background: #141414; color: white; border: none; font-weight: bold; cursor: pointer; border-radius: 5px;">
              ${t("print_or_pdf")}
            </button>
          </div>
          <div class="header">
            <h1>${t("st_john_title")}</h1>
            <p>${t("uniform_history_report_title_long")}</p>
            <div style="font-size: 10px; margin-top: 10px;">${t("report_generated")}${formatDateTime(new Date())}</div>
          </div>
          <table>
            <thead>
              <tr>
                <th>${t("header_date")}</th>
                <th>${t("header_type")}</th>
                <th>${t("header_member")}</th>
                <th>${t("header_items")}</th>
                <th>${t("header_pending")}</th>
                <th>${t("header_loaned")}</th>
                <th>${t("header_remarks")}</th>
              </tr>
            </thead>
            <tbody>
              ${recordsHtml}
            </tbody>
          </table>
          <div class="footer">
            © ${new Date().getFullYear()} St. John Ambulance Brigade - Causeway Bay Division. Printed for official use only.
          </div>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  const handleReverseUniformRecord = (record: UniformRecord) => {
    if (record.isReversed) {
      alert(t("already_reversed"));
      return;
    }
    if (record.transactionType === "reversal") {
      alert(t("reversal_cannot_be_reversed"));
      return;
    }

    // Pre-fill the voucher state with negated items
    const negatedItems: Record<
      string,
      {
        quantity: number;
        pending?: number;
        loaned?: number;
        remarks?: string;
        size?: string;
      }
    > = {};

    record.items.forEach((item) => {
      negatedItems[item.itemId] = {
        quantity: -item.quantity,
        pending: item.secondaryQuantity ? -item.secondaryQuantity : 0,
        loaned: item.loanedQuantity ? -item.loanedQuantity : 0,
        remarks: `[${t("reversal_of", { id: record.id })}]`,
        size: item.size,
      };
    });

    setUniformVoucherState({
      rank: (record.userRank || "").toUpperCase(),
      name: record.userName || "",
      memberNo: record.userMemberNo || "",
      division: record.userDivision || "Causeway Bay Division",
      gender: record.userGender || "Male(男)",
      items: negatedItems,
      generalRemarks:
        `[${t("reversal_status")}] ${t("reversal_against", { id: record.id })} ` + (record.remarks || ""),
    });

    setUniformTransactionType("reversal");
    setReversalOfRecordId(record.id || null);
    setShowUniformVoucherModal(true);
  };

  const getUserRelatedUniformRecords = async (
    record: UniformRecord,
  ): Promise<UniformRecord[]> => {
    let allRecords: UniformRecord[] = uniformRecords;

    if (!allRecords || allRecords.length === 0) {
      try {
        const snap = await getDocs(
          query(collection(db, "uniform_records"), orderBy("timestamp", "desc")),
        );
        allRecords = snap.docs.map((doc) => {
          const data = doc.data();
          return {
            id: doc.id,
            ...data,
            timestamp:
              data.timestamp instanceof Timestamp
                ? data.timestamp.toDate().toISOString()
                : data.timestamp,
          } as UniformRecord;
        });
      } catch (e) {
        console.warn("Error fetching uniform_records from Firestore:", e);
      }
    }

    const targetMemberNo = (record?.userMemberNo || "").trim().toLowerCase();
    const targetUserId = (record?.userId || "").trim();
    const targetUserName = (record?.userName || "").trim().toLowerCase();

    const matched = (allRecords || []).filter((r) => {
      const rMemberNo = (r?.userMemberNo || "").trim().toLowerCase();
      const rUserId = (r?.userId || "").trim();
      const rUserName = (r?.userName || "").trim().toLowerCase();

      if (targetMemberNo && rMemberNo && targetMemberNo === rMemberNo) return true;
      if (
        targetUserId &&
        rUserId &&
        targetUserId !== "guest-provided" &&
        targetUserId !== "guest" &&
        targetUserId === rUserId
      )
        return true;
      if (targetUserName && rUserName && targetUserName === rUserName) return true;
      return false;
    });

    if (record && !matched.some((r) => r.id === record.id)) {
      matched.unshift(record);
    }

    matched.sort((a, b) => {
      const tA = a.timestamp ? new Date(a.timestamp).getTime() : 0;
      const tB = b.timestamp ? new Date(b.timestamp).getTime() : 0;
      return tB - tA;
    });

    return matched;
  };

  const handleExportSingleRecordPDF = async (
    record: UniformRecord,
    picSig?: string,
    memberSig?: string,
  ) => {
    printSingleRecordVoucher(record, picSig, memberSig, t, (msg) => {
      setQuickActionResult({ type: "error", message: msg });
    });
  };

  const handleExportMemberHistoryPDF = async (
    record: UniformRecord,
    picSig?: string,
    memberSig?: string,
  ) => {
    const userRecords = await getUserRelatedUniformRecords(record);
    printMemberHistoryVoucher(record, userRecords, picSig, memberSig, t, (msg) => {
      setQuickActionResult({ type: "error", message: msg });
    });
  };

  const generateRecordPDF = async (
    record: UniformRecord,
    picSig?: string,
    memberSig?: string,
  ): Promise<{
    base64: string;
    pdf: any;
    blob: Blob;
    fileName: string;
  }> => {
    return createSingleRecordPDF(record, picSig, memberSig, t);
  };

  const generateRecordPDFBase64 = async (
    record: UniformRecord,
    picSig?: string,
    memberSig?: string,
  ): Promise<string> => {
    const result = await generateRecordPDF(record, picSig, memberSig);
    return result.base64;
  };

  const handleSubmitSignaturesToGAS = async () => {
    if (!selectedUniformRecord) return;
    setIsSubmittingPdf(true);

    try {
      // 1. Generate the official PDF voucher
      const { base64, pdf, blob, fileName } = await generateRecordPDF(
        selectedUniformRecord,
        picSignatureData || undefined,
        memberSignatureData || undefined,
      );

      // 2. Automatically trigger download in user's browser (guarantees the user receives the PDF file immediately)
      try {
        const downloadUrl = URL.createObjectURL(blob);
        const downloadLink = document.createElement("a");
        downloadLink.href = downloadUrl;
        downloadLink.download = fileName;
        document.body.appendChild(downloadLink);
        downloadLink.click();
        setTimeout(() => {
          document.body.removeChild(downloadLink);
          URL.revokeObjectURL(downloadUrl);
        }, 3000);
      } catch (dlErr) {
        console.warn("Direct link download failed, fallback to pdf.save:", dlErr);
        pdf.save(fileName);
      }

      // 3. Send to Google Apps Script (GAS) if Webhook URL is configured
      const GAS_WEBHOOK_URL = gasUrl.trim();
      let gasStatusMsg = "";

      if (GAS_WEBHOOK_URL) {
        const targetEmail = recipientEmailInput.trim() || user?.email || userProfile?.email || "";
        const payload = {
          memberName: selectedUniformRecord.userName || "",
          userMemberNo: selectedUniformRecord.userMemberNo || "",
          userRank: selectedUniformRecord.userRank || "",
          userDivision: selectedUniformRecord.userDivision || "",
          recordId: selectedUniformRecord.id || "",
          email: targetEmail,
          recipientEmail: targetEmail,
          userEmail: targetEmail,
          memberEmail: targetEmail,
          operatorEmail: user?.email || userProfile?.email || "",
          fileName: fileName,
          timestamp: new Date().toISOString(),
          pdfBase64: base64,
        };

        try {
          const response = await fetch(GAS_WEBHOOK_URL, {
            method: "POST",
            headers: {
              "Content-Type": "text/plain;charset=utf-8",
            },
            body: JSON.stringify(payload),
          });

          const responseText = await response.text();
          let result: any = null;
          try {
            result = JSON.parse(responseText);
          } catch {}

          if (result && result.status === "error") {
            gasStatusMsg = `（GAS 雲端備份回報: ${result.message || "未能成功備份"}）`;
          } else {
            gasStatusMsg = "，並已成功同步至 GAS 雲端系統！";
          }
        } catch (fetchErr: any) {
          console.warn("Standard fetch to GAS failed (possibly CORS), attempting no-cors fallback:", fetchErr);
          try {
            await fetch(GAS_WEBHOOK_URL, {
              method: "POST",
              mode: "no-cors",
              headers: {
                "Content-Type": "text/plain;charset=utf-8",
              },
              body: JSON.stringify(payload),
            });
            gasStatusMsg = "，並已向 GAS 雲端系統送出備份請求！";
          } catch (noCorsErr) {
            console.error("GAS failed completely:", noCorsErr);
            gasStatusMsg = "（註：GAS 雲端連線失敗，但本機已成功下載 PDF）";
          }
        }
      } else {
        gasStatusMsg = "（未設定 GAS 網址，已直接為您下載 PDF 檔案）";
      }

      setQuickActionResult({
        type: "success",
        message: `簽署完成！正式制服憑證【${fileName}】已成功產生並下載至您的電腦/裝置${gasStatusMsg}`,
      });

      setShowSignatureModal(false);
      setPicSignatureData(null);
      setMemberSignatureData(null);
    } catch (error: any) {
      console.error("Error generating or submitting PDF:", error);
      setQuickActionResult({
        type: "error",
        message: `產生憑證失敗: ${error.message || "發生未知錯誤"}`,
      });
    } finally {
      setIsSubmittingPdf(false);
    }
  };

  const handleExportUniformHistoryExcel = () => {
    const filteredRecords = uniformRecords.filter(
      (record) =>
        !uniformHistorySearch ||
        record.userName
          ?.toLowerCase()
          .includes(uniformHistorySearch.toLowerCase()) ||
        record.userMemberNo
          ?.toLowerCase()
          .includes(uniformHistorySearch.toLowerCase()),
    );

    const data = filteredRecords.flatMap((record) =>
      record.items.map((item) => ({
        [`${t("records_list")} ID`]: record.id,
        [t("date_label")]: formatDateTime(record.timestamp),
        [t("type_label")]:
          record.transactionType === "issue"
            ? t("issue_label")
            : record.transactionType === "exchange"
              ? t("exchange_label")
              : record.transactionType === "return"
                ? t("return_label")
                : record.transactionType === "reversal"
                  ? t("reversal_label")
                  : record.transactionType === "backorder"
                    ? t("backorder_label")
                    : t("restock_label"),
        [t("name")]: record.userName,
        [`${t("member_no_label")}`]: record.userMemberNo,
        [t("rank_label")]: (record.userRank || "").toUpperCase(),
        [t("gender_label")]: record.userGender || "-",
        [t("division_label")]: record.userDivision || "-",
        [t("nav_inventory")]: item.itemName,
        [`${t("nav_inventory")}ID`]: item.itemId,
        [t("quantity")]: item.quantity,
        [t("pending_label")]: item.secondaryQuantity || 0,
        [t("loaned_label")]: item.loanedQuantity || 0,
        [t("size")]: item.size || "-",
        [`${t("nav_inventory")}${t("remarks_label")}`]: item.remarks || "-",
        [`${t("general_remarks_title")}`]: record.remarks || "-",
        [t("status")]: record.isReversed ? t("reversed_status_excel") : t("effective_status"),
        [`${t("nav_users")} ID`]: record.userId,
      })),
    );

    const worksheet = XLSX.utils.json_to_sheet(data);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Uniform History");

    // Auto-size columns (rough approximation)
    const maxWidths = data.reduce((acc, row) => {
      Object.keys(row).forEach((key, i) => {
        const val = String(row[key as keyof typeof row]);
        acc[i] = Math.max(acc[i] || 0, val.length, key.length);
      });
      return acc;
    }, [] as number[]);
    worksheet["!cols"] = maxWidths.map((w) => ({ w: w + 2 })) as any;

    XLSX.writeFile(
      workbook,
      `${t("export_uniform_filename")}_${format(new Date(), "yyyyMMdd_HHmm")}.xlsx`,
    );
  };

  const downloadUserTemplate = () => {
    const headers = ["名稱", "電子郵件", "權限角色", "階級", "隊員編號"];
    const example = ["張三", "zhangsan@example.com", "user", "SGT", "12345"];
    const csvContent = [headers.join(","), example.join(",")].join("\n");

    const blob = new Blob([`\ufeff${csvContent}`], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", "user_import_template.csv");
    link.style.visibility = "hidden";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleBatchImportUsers = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file || userProfile?.role !== "admin") return;

    setIsImportingUsers(true);
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: async (results) => {
        let successCount = 0;
        let errorCount = 0;

        try {
          for (const row of results.data as any[]) {
            const displayName = row["名稱"] || row["displayName"];
            const email = row["電子郵件"] || row["email"];
            const role = row["權限角色"] || row["role"];
            const rank = row["階級"] || row["rank"];
            const memberNumber = row["隊員編號"] || row["memberNumber"];

            if (!email || !displayName) {
              errorCount++;
              continue;
            }

            try {
              // Check if user already exists (by email query to handle both pre-reg and migrated users)
              const q = query(
                collection(db, "users"),
                where("email", "==", email),
              );
              const querySnapshot = await getDocs(q);

              if (querySnapshot.empty) {
                const newUserRef = doc(collection(db, "users"));
                const newUid = newUserRef.id;
                await setDoc(newUserRef, {
                  uid: newUid,
                  displayName,
                  email,
                  role: (role?.toLowerCase() === "admin" ? "admin" : "user") as
                    | "admin"
                    | "user",
                  rank: rank || "",
                  memberNumber: memberNumber || "",
                  createdAt: serverTimestamp(),
                  disabled: false,
                });
                successCount++;
              } else {
                // Already exists, skip
                errorCount++;
              }
            } catch (err) {
              console.error(`Error importing ${email}:`, err);
              errorCount++;
            }
          }

          setQuickActionResult({
            type: "success",
            message: t("import_result_v2", { success: successCount, error: errorCount }),
          });
        } catch (error) {
          console.error("Import error:", error);
          setQuickActionResult({
            type: "error",
            message: t("import_processing_error"),
          });
        } finally {
          setIsImportingUsers(false);
          // Clear input
          e.target.value = "";
        }
      },
      error: (error) => {
        console.error("CSV parsing error:", error);
        setQuickActionResult({ type: "error", message: t("csv_parse_error") });
        setIsImportingUsers(false);
      },
    });
  };

  const applyUniformDefaults = (
    rank: string,
    gender: string,
    items: Record<string, any>,
  ) => {
    const next = { ...items };
    const r = (rank || "").toUpperCase().trim();

    // Map rank to the ones in state
    const normalizedRank = r;
    const category = getCategoryByRank(rank);

    // If exchange mode, we usually apply defaults to the issue side
    // If not exchange, prefix is empty
    const prefixes =
      uniformTransactionType === "exchange" ? ["issue_"] : [""];

    const createItemState = (existing: any, quantity: number) => ({
      pending: 0,
      loaned: 0,
      remarks: "",
      size: "",
      isOOS: false,
      ...(existing || {}),
      quantity,
    });

    prefixes.forEach((pref) => {
      // Defaults for Officer Star (O6)
      const o6Key = `${pref}O6`;
      if (normalizedRank === "PAO") {
        next[o6Key] = createItemState(next[o6Key], 2);
      } else if (normalizedRank === "AO" || normalizedRank === "AO(N)") {
        next[o6Key] = createItemState(next[o6Key], 4);
      } else if (normalizedRank === "SAO" || normalizedRank === "SAO(N)") {
        next[o6Key] = createItemState(next[o6Key], 4);
      } else if (
        normalizedRank === "ASUPT" ||
        normalizedRank === "ASUPT(M)" ||
        normalizedRank === "ASUPT(N)"
      ) {
        next[o6Key] = createItemState(next[o6Key], 2);
      } else {
        delete next[o6Key];
      }

      // Defaults for Rank Bar (O7)
      const o7Key = `${pref}O7`;
      if (normalizedRank === "SAO" || normalizedRank === "SAO(N)") {
        next[o7Key] = createItemState(next[o7Key], 1);
      } else {
        delete next[o7Key];
      }

      // Defaults for Buttons (O13, O15)
      const o13Key = `${pref}O13`;
      const o15Key = `${pref}O15`;

      if (category === "Officer" || category === "President") {
        const isMale = (gender || "").includes("Male");
        const isFemale = (gender || "").includes("Female");

        if (isMale) {
          next[o13Key] = createItemState(next[o13Key], 4);
          next[o15Key] = createItemState(next[o15Key], 8);
        } else if (isFemale) {
          next[o13Key] = createItemState(next[o13Key], 3);
          next[o15Key] = createItemState(next[o15Key], 6);
        } else {
          delete next[o13Key];
          delete next[o15Key];
        }
      } else {
        delete next[o13Key];
        delete next[o15Key];
      }
    });

    return next;
  };

  const handleRankChange = (rank: string) => {
    const updatedItems = applyUniformDefaults(
      rank,
      uniformVoucherState.gender,
      uniformVoucherState.items,
    );
    setUniformVoucherState({
      ...uniformVoucherState,
      rank,
      items: updatedItems,
    });
  };

  const handleGenderChange = (gender: string) => {
    const updatedItems = applyUniformDefaults(
      uniformVoucherState.rank,
      gender,
      uniformVoucherState.items,
    );
    setUniformVoucherState({
      ...uniformVoucherState,
      gender,
      items: updatedItems,
    });
  };
  const submitUniformVoucher = async () => {
    if (userProfile?.role !== "admin") return;

    const { rank, name, memberNo, division, gender, items, generalRemarks } =
      uniformVoucherState;
    if (!rank || !name || !memberNo) {
      setQuickActionResult({ type: "error", message: t("fill_member_profile") });
      return;
    }

    const itemEntries = Object.entries(items).filter(
      ([_, data]) =>
        (data as any).quantity !== 0 ||
        ((data as any).pending || 0) !== 0 ||
        ((data as any).loaned || 0) !== 0,
    );
    if (itemEntries.length === 0) {
      setQuickActionResult({
        type: "error",
        message: t("at_least_one_item"),
      });
      return;
    }

    // Validation for Exchange: Remarks mandatory if quantity >= 1
    // Updated: This restriction does not apply to the backorder (pending) column.
    if (uniformTransactionType === "exchange") {
      const missingRemarks = itemEntries.some(
        ([_, data]: [string, any]) =>
          data.quantity >= 1 && (!data.remarks || data.remarks.trim() === ""),
      );
      if (missingRemarks) {
        setQuickActionResult({
          type: "error",
          message: t("exchange_remarks_required"),
        });
        return;
      }

      // Check for negative return quantities and positive issue quantities
      for (const [compositeId, data] of itemEntries as [string, any][]) {
        const parts = compositeId.split("_");
        const exType = parts[1] as "return" | "issue" | undefined;
        if (exType === "return" && data.quantity > 0) {
          setQuickActionResult({
            type: "error",
            message: t("return_qty_negative"),
          });
          return;
        }
        if (exType === "issue" && data.quantity < 0) {
          setQuickActionResult({
            type: "error",
            message: t("issue_qty_positive"),
          });
          return;
        }
      }
    }

    const targetUser =
      users.find((u) => u.rank === rank && u.memberNumber === memberNo) ||
      users.find((u) => u.displayName === name);

    try {
      const batch = writeBatch(db);

      const recordItems: UniformRecordItem[] = itemEntries.map(
        ([compositeId, data]: [string, any]) => {
          const parts = compositeId.split("_");
          const id = parts[0];
          const exType = parts[1] as "return" | "issue" | undefined;
          return {
            itemId: id,
            itemName: uniformItems.find((i) => i.id === id)?.name || "Unknown",
            quantity: data.quantity || 0,
            secondaryQuantity: data.pending || 0,
            loanedQuantity: data.loaned || 0,
            remarks: data.remarks || "",
            size: data.size || "N/A",
            ...(exType ? { exchangeType: exType } : {}),
          };
        },
      );

      const recordRef = doc(collection(db, "uniform_records"));
      batch.set(recordRef, {
        userId: targetUser?.uid || "guest-provided",
        userName: name,
        userRank: rank.toUpperCase(),
        userMemberNo: memberNo,
        userGender: gender,
        userDivision: division,
        transactionType: uniformTransactionType,
        items: recordItems,
        remarks: generalRemarks,
        timestamp: serverTimestamp(),
        ...(uniformTransactionType === "reversal" && reversalOfRecordId
          ? { reversedRecordId: reversalOfRecordId }
          : {}),
      });

      // If it's a reversal, mark the original as reversed
      if (uniformTransactionType === "reversal" && reversalOfRecordId) {
        const originalRef = doc(db, "uniform_records", reversalOfRecordId);
        batch.update(originalRef, {
          isReversed: true,
          reversalRecordId: recordRef.id,
        });
      }

      // Stock adjustments
      for (const [compositeId, data] of itemEntries as [string, any][]) {
        const parts = compositeId.split("_");
        const id = parts[0];
        const exType = parts[1];
        const invItem = uniformItems.find((i) => i.id === id);
        if (invItem) {
          let stockChange = 0;
          if (
            uniformTransactionType === "issue" ||
            uniformTransactionType === "backorder" ||
            uniformTransactionType === "reversal"
          ) {
            stockChange = -data.quantity;
          } else if (
            uniformTransactionType === "return" ||
            uniformTransactionType === "restock"
          ) {
            stockChange = data.quantity;
          } else if (uniformTransactionType === "exchange") {
            // For exchange:
            // if return part is negative (e.g. -1), stockChange should be +1
            // if issue part is positive (e.g. 1), stockChange should be -1
            stockChange = -data.quantity;
          }

          if (stockChange !== 0) {
            batch.update(doc(db, "uniform_inventory", id), {
              stock: (invItem.stock || 0) + stockChange,
              lastUpdated: serverTimestamp(),
            });
          }
        }
      }

      await batch.commit();

      const transactionLabel = {
        issue: t("issue_label"),
        exchange: t("exchange_label"),
        return: t("return_label"),
        backorder: t("backorder_label"),
        restock: t("restock_label"),
        reversal: t("reversal_label"),
      }[uniformTransactionType];

      // Audit Log
      logAuditAction(
        `${t("uniform_management")}: ${transactionLabel}`,
        recordRef.id,
        name,
        `${t("items_label_tg")} ${recordItems.map((i) => i.itemName + " x" + i.quantity).join(", ")}`,
      );

      const itemsList = recordItems
        .map((i) => {
          let line = `- ${i.itemName} x${i.quantity}`;
          if (i.size && i.size !== "N/A" && i.size.trim() !== "") {
            line += ` (${t("size")}: ${i.size})`;
          }
          if (i.remarks && i.remarks.trim()) {
            line += `\n  <i>(${t("remark_short")}: ${i.remarks})</i>`;
          }
          return line;
        })
        .join("\n");

      let telegramMsg =
        `<b>${t("uniform_notification_title")}</b>\n\n` +
        `<b>${t("type_label_tg")}</b> ${transactionLabel}\n` +
        `<b>${t("member_label_tg")}</b> ${name} (${rank} ${memberNo})\n` +
        `<b>${t("items_label_tg")}</b>\n${itemsList}\n\n`;

      if (generalRemarks && generalRemarks.trim()) {
        telegramMsg += `<b>${t("general_remarks_label_tg")}</b> ${generalRemarks}\n\n`;
      }

      telegramMsg += `<b>${t("date_label_tg")}</b> ${formatDateTime(new Date())}`;
      sendTelegramNotification(telegramMsg);

      setSuccessModalTitle(t("submit_success"));
      setSuccessModalMessage(t("record_written_success"));
      setShowSuccessModal(true);

      setUniformHistorySearch("");
      setUniformVoucherState({
        rank: "",
        name: "",
        memberNo: "",
        division: "Causeway Bay Division",
        gender: "Male(男)",
        items: {},
        generalRemarks: "",
      });
    } catch (error: any) {
      console.error(error);
      let message = t("submit_failed_retry");
      try {
        if (error.message.includes("{")) {
          const parsed = JSON.parse(error.message);
          message = parsed.error || error.message;
        } else {
          message = error.message;
        }
      } catch (e) {
        message = error.message;
      }
      setQuickActionResult({ type: "error", message });
    }
  };

  const addUniformItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (userProfile?.role !== "admin") return;
    try {
      await addDoc(collection(db, "uniform_inventory"), {
        ...newUniformItem,
        lastUpdated: serverTimestamp(),
      });
      setShowAddUniformModal(false);
      setNewUniformItem({
        name: "",
        category: "Member",
        stock: 0,
        unit: "pc",
        hasSize: false,
        sizeOptions: [],
      });
      setQuickActionResult({ type: "success", message: t("uniform_item_added") });
    } catch (error: any) {
      console.error(error);
      let message = "新增項目失敗，請重試。";
      try {
        if (error.message.includes("{")) {
          const parsed = JSON.parse(error.message);
          message = parsed.error || error.message;
        } else {
          message = error.message;
        }
      } catch (e) {
        message = error.message;
      }
      setQuickActionResult({ type: "error", message });
    }
  };

  const updateUniformItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUniformItem || userProfile?.role !== "admin") return;
    try {
      await updateDoc(doc(db, "uniform_inventory", editingUniformItem.id), {
        name: editingUniformItem.name,
        category: editingUniformItem.category,
        stock: editingUniformItem.stock,
        unit: editingUniformItem.unit,
        hasSize: editingUniformItem.hasSize || false,
        sizeOptions: editingUniformItem.sizeOptions || [],
        remarks: editingUniformItem.remarks || "",
        exchangeWarning: editingUniformItem.exchangeWarning || "",
        lastUpdated: serverTimestamp(),
      });
      setEditingUniformItem(null);
      setQuickActionResult({ type: "success", message: t("uniform_item_updated") });
    } catch (error: any) {
      console.error(error);
      let message = "更新項目失敗，請重試。";
      try {
        if (error.message.includes("{")) {
          const parsed = JSON.parse(error.message);
          message = parsed.error || error.message;
        } else {
          message = error.message;
        }
      } catch (e) {
        message = error.message;
      }
      setQuickActionResult({ type: "error", message });
    }
  };

  const deleteUniformItem = async (id: string) => {
    if (userProfile?.role !== "admin") return;
    if (!confirm(t("delete_uniform_confirm"))) return;
    try {
      await deleteDoc(doc(db, "uniform_inventory", id));
      setQuickActionResult({ type: "success", message: t("uniform_item_deleted") });
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.DELETE,
        `uniform_inventory/${id}`,
      );
    }
  };

  const addAccessory = () => {
    if (!accessoryInput.name.trim() || !accessoryInput.expiryDate) return;
    setNewEquipment({
      ...newEquipment,
      accessories: [
        ...newEquipment.accessories,
        {
          name: accessoryInput.name.trim(),
          expiryDate: accessoryInput.expiryDate,
        },
      ],
    });
    setAccessoryInput({ name: "", expiryDate: "" });
  };

  const removeAccessory = (index: number) => {
    setNewEquipment({
      ...newEquipment,
      accessories: newEquipment.accessories.filter((_, i) => i !== index),
    });
  };

  const addEditAccessory = () => {
    if (
      !editingEquipment ||
      !editAccessoryInput.name.trim() ||
      !editAccessoryInput.expiryDate
    )
      return;
    setEditingEquipment({
      ...editingEquipment,
      accessories: [
        ...(editingEquipment.accessories || []),
        {
          name: editAccessoryInput.name.trim(),
          expiryDate: editAccessoryInput.expiryDate,
        },
      ],
    });
    setEditAccessoryInput({ name: "", expiryDate: "" });
  };

  const removeEditAccessory = (index: number) => {
    if (!editingEquipment) return;
    setEditingEquipment({
      ...editingEquipment,
      accessories: (editingEquipment.accessories || []).filter(
        (_, i) => i !== index,
      ),
    });
  };

  const handleAddEquipment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !newEquipment.name ||
      !newEquipment.category ||
      !newEquipment.equipmentCode
    )
      return;

    try {
      const hexId = getUniqueHexID();
      const needsMaintenance = checkMaintenanceNeeded(newEquipment.accessories);
      await setDoc(doc(db, "equipment", hexId), {
        name: newEquipment.name,
        category: newEquipment.category,
        equipmentCode: newEquipment.equipmentCode,
        purchaseDate: newEquipment.purchaseDate || null,
        accessories:
          newEquipment.accessories.length > 0 ? newEquipment.accessories : null,
        status: needsMaintenance ? "maintenance" : "available",
        lastUpdated: serverTimestamp(),
      });
      setNewEquipment({
        name: "",
        category: "",
        equipmentCode: "",
        purchaseDate: "",
        accessories: [],
      });
      setAccessoryInput({ name: "", expiryDate: "" });
      setShowAddModal(false);

      // Auto-generate QR code for the new equipment
      setQrData([{ name: newEquipment.name, code: hexId }]);
      setShowQrModal(true);

      // Audit Log
      logAuditAction(t("add_equipment_action"), hexId, newEquipment.name);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, "equipment");
    }
  };

  const handleUpdateEquipment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !editingEquipment ||
      !editingEquipment.name ||
      !editingEquipment.category ||
      !editingEquipment.equipmentCode
    )
      return;

    try {
      const updateData: any = {
        name: editingEquipment.name,
        category: editingEquipment.category,
        equipmentCode: editingEquipment.equipmentCode,
        purchaseDate: editingEquipment.purchaseDate || null,
        accessories:
          editingEquipment.accessories &&
          editingEquipment.accessories.length > 0
            ? editingEquipment.accessories
            : null,
        status:
          editingEquipment.status !== "borrowed" &&
          checkMaintenanceNeeded(editingEquipment.accessories)
            ? "maintenance"
            : editingEquipment.status,
        lastUpdated: serverTimestamp(),
      };

      // If manually set to available, clear borrower info
      if (editingEquipment.status === "available") {
        updateData.currentBorrowerId = null;
        updateData.currentBorrowerName = null;
        updateData.currentBorrowerRank = null;
        updateData.currentBorrowerMemberNumber = null;
      }

      await updateDoc(doc(db, "equipment", editingEquipment.id), updateData);
      setShowEditModal(false);
      setEditingEquipment(null);
      setEditAccessoryInput({ name: "", expiryDate: "" });

      // Audit Log
      logAuditAction(
        t("update_equipment_action"),
        editingEquipment.id,
        editingEquipment.name,
      );
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.WRITE,
        `equipment/${editingEquipment.id}`,
      );
    }
  };

  const filteredEquipment = equipment.filter((item) => {
    const matchesSearch =
      item.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.category.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCategory =
      filterCategory === "All" || item.category === filterCategory;
    const matchesStatus =
      filterStatus === "All" || item.status === filterStatus;
    return matchesSearch && matchesCategory && matchesStatus;
  });

  const categories = [
    "All",
    ...Array.from(new Set(equipment.map((item) => item.category))),
  ];

  const allModals = (
    <>
      {/* Profile Settings Modal */}
      {showProfileModal && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-[110] flex items-end md:items-center justify-center md:p-4 animate-in fade-in duration-300">
          <div className="m3-modal w-full md:max-w-md shadow-2xl border border-m3-outline/10 rounded-t-[32px] rounded-b-none md:rounded-[28px] animate-in slide-in-from-bottom-full md:slide-in-from-bottom-0 duration-300">
            <div className="flex items-center gap-4 mb-8 text-m3-primary">
              <div className="bg-m3-primary text-m3-on-primary p-3 rounded-2xl shadow-md">
                <Lock size={30} />
              </div>
              <div>
                <h2 className="text-2xl font-bold tracking-tight">{t("change_password")}</h2>
                <p className="text-[10px] font-bold uppercase tracking-widest mt-1 opacity-60">
                  Change Password
                </p>
              </div>
            </div>

            <form onSubmit={handleProfileUpdate} className="space-y-6">
              <div className="space-y-4">
                <div className="space-y-2">
                  <label className="block text-[10px] font-bold text-m3-on-surface-variant uppercase tracking-widest ml-1">
                    {t("current_password")}
                  </label>
                  <div className="relative group">
                    <input
                      type="password"
                      required
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all focus:ring-1 focus:ring-m3-primary/30"
                      placeholder="••••••••"
                    />
                    <div className="absolute right-4 top-1/2 -translate-y-1/2 text-m3-on-surface-variant/30 group-focus-within:text-m3-primary transition-colors">
                      <Lock size={18} />
                    </div>
                  </div>
                </div>

                <div className="h-px bg-m3-outline/5 my-2" />

                <div className="space-y-2">
                  <label className="block text-[10px] font-bold text-m3-on-surface-variant uppercase tracking-widest ml-1">
                    {t("new_password")} {t("password_min_length")}
                  </label>
                  <div className="relative group">
                    <input
                      type="password"
                      required
                      value={profileNewPassword}
                      onChange={(e) => setProfileNewPassword(e.target.value)}
                      className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all focus:ring-1 focus:ring-m3-primary/30"
                      placeholder="••••••••"
                    />
                    <div className="absolute right-4 top-1/2 -translate-y-1/2 text-m3-on-surface-variant/30 group-focus-within:text-m3-primary transition-colors">
                      <Key size={18} />
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="block text-[10px] font-bold text-m3-on-surface-variant uppercase tracking-widest ml-1">
                    {t("confirm_new_password")}
                  </label>
                  <div className="relative group">
                    <input
                      type="password"
                      required
                      value={profileConfirmPassword}
                      onChange={(e) =>
                        setProfileConfirmPassword(e.target.value)
                      }
                      className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all focus:ring-1 focus:ring-m3-primary/30"
                      placeholder="••••••••"
                    />
                    <div className="absolute right-4 top-1/2 -translate-y-1/2 text-m3-on-surface-variant/30 group-focus-within:text-m3-primary transition-colors">
                      <CheckCircle size={18} />
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex gap-4 pt-4 sticky bottom-0 bg-m3-surface-container md:bg-transparent -mx-6 px-6 pb-6 md:pb-0 md:mx-0 md:px-0 md:relative">
                <button
                  type="submit"
                  disabled={isUpdatingProfile}
                  className="flex-1 m3-button-primary py-4 font-bold uppercase tracking-widest text-xs shadow-lg active:scale-95 transition-all border-none"
                >
                  {isUpdatingProfile ? t("processing") : `${t("update")} Update`}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowProfileModal(false);
                    setCurrentPassword("");
                    setProfileNewPassword("");
                    setProfileConfirmPassword("");
                  }}
                  className="flex-1 m3-button-tonal py-4 font-bold uppercase tracking-widest text-xs active:scale-95 transition-all border-none"
                >
                  {t("cancel")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Success Modal */}
      {showSuccessModal && (
        <div className="fixed inset-0 bg-[#141414]/80 backdrop-blur-sm z-[110] flex items-center justify-center p-4">
          <div className="bg-white border-4 border-[#141414] p-8 max-w-md w-full shadow-[16px_16px_0px_0px_rgba(20,20,20,1)]">
            <div className="flex items-center gap-4 mb-6 text-green-600">
              <div className="bg-green-100 p-3 rounded-full">
                <CheckCircle size={32} />
              </div>
              <div>
                <h2 className="text-2xl font-black uppercase tracking-tight">
                  {successModalTitle}
                </h2>
                <p className="text-xs font-mono uppercase opacity-60">
                  Success Request
                </p>
              </div>
            </div>

            <p className="text-lg font-bold mb-8 text-center">
              {successModalMessage}
            </p>

            <button
              onClick={() => setShowSuccessModal(false)}
              className="w-full bg-[#141414] text-white p-4 font-black uppercase tracking-widest hover:bg-[#333] transition-all"
            >
              {t("ok")}
            </button>
          </div>
        </div>
      )}

      {/* Error Modal */}
      {showErrorModal && (
        <div className="fixed inset-0 bg-[#141414]/80 backdrop-blur-sm z-[110] flex items-center justify-center p-4">
          <div className="bg-white border-4 border-[#141414] p-8 max-w-md w-full shadow-[16px_16px_0px_0px_rgba(20,20,20,1)]">
            <div className="flex items-center gap-4 mb-6 text-red-600">
              <div className="bg-red-100 p-3 rounded-full">
                <AlertCircle size={32} />
              </div>
              <div>
                <h2 className="text-2xl font-black uppercase tracking-tight">
                  {t("verification_failed")}
                </h2>
                <p className="text-xs font-mono uppercase opacity-60">
                  Verification Failed
                </p>
              </div>
            </div>

            <p className="text-lg font-bold mb-8 text-center">
              {errorModalMessage}
            </p>

            <button
              onClick={() => setShowErrorModal(false)}
              className="w-full bg-[#141414] text-white p-4 font-black uppercase tracking-widest hover:bg-[#333] transition-all"
            >
              {t("retry")}
            </button>
          </div>
        </div>
      )}

      {/* Add Uniform Modal */}
      {showAddUniformModal && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-[110] flex items-end md:items-center justify-center md:p-4 animate-in fade-in duration-300">
          <div className="m3-modal w-full md:max-w-md shadow-2xl border border-m3-outline/10 rounded-t-[32px] rounded-b-none md:rounded-[28px] animate-in slide-in-from-bottom-full md:slide-in-from-bottom-0 duration-300">
            <div className="flex justify-between items-center mb-8">
              <h2 className="text-lg md:text-2xl font-black uppercase tracking-tight">
                {t("add_uniform_title")}
              </h2>
              <button onClick={() => setShowAddUniformModal(false)}>
                <X size={24} />
              </button>
            </div>
            <form onSubmit={addUniformItem} className="space-y-6">
              <div>
                <label className="block text-sm uppercase tracking-widest font-mono mb-2 font-bold">
                  {t("description")}
                </label>
                <input
                  type="text"
                  required
                  value={newUniformItem.name || ""}
                  onChange={(e) =>
                    setNewUniformItem({
                      ...newUniformItem,
                      name: e.target.value,
                    })
                  }
                  className="w-full border-2 border-[#141414] p-3 focus:outline-none focus:bg-gray-50 font-bold"
                  placeholder={t("uniform_remarks_placeholder")}
                />
              </div>
              <div className="flex items-center gap-2 mb-4">
                <input
                  type="checkbox"
                  checked={newUniformItem.hasSize}
                  onChange={(e) =>
                    setNewUniformItem({
                      ...newUniformItem,
                      hasSize: e.target.checked,
                    })
                  }
                />
                <label className="text-xs font-bold font-mono">
                  {t("has_sizes")}
                </label>
              </div>
              {newUniformItem.hasSize && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-[10px] uppercase tracking-widest font-mono mb-2 font-bold text-blue-600">
                      {t("size_preset")}
                    </label>
                    <div className="flex flex-wrap gap-2 mb-2">
                      <button
                        type="button"
                        onClick={() =>
                          setNewUniformItem({
                            ...newUniformItem,
                            sizeOptions: CLOTHING_SIZES,
                          })
                        }
                        className="px-2 py-1 bg-blue-50 text-blue-700 text-[10px] rounded font-bold hover:bg-blue-100 transition-colors"
                      >
                        Clothing Sizes
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setNewUniformItem({
                            ...newUniformItem,
                            sizeOptions: SHOE_SIZES,
                          })
                        }
                        className="px-2 py-1 bg-green-50 text-green-700 text-[10px] rounded font-bold hover:bg-green-100 transition-colors"
                      >
                        Shoe Sizes
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setNewUniformItem({
                            ...newUniformItem,
                            sizeOptions: BERET_SIZES,
                          })
                        }
                        className="px-2 py-1 bg-amber-50 text-amber-700 text-[10px] rounded font-bold hover:bg-amber-100 transition-colors"
                      >
                        Beret Sizes
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase tracking-widest font-mono mb-2 font-bold">
                      {t("size_options_label")}
                    </label>
                    <input
                      type="text"
                      value={newUniformItem.sizeOptions.join(", ")}
                      onChange={(e) =>
                        setNewUniformItem({
                          ...newUniformItem,
                          sizeOptions: e.target.value
                            .split(",")
                            .map((s) => s.trim())
                            .filter((s) => s !== ""),
                        })
                      }
                      className="w-full border-2 border-[#141414] p-3 focus:outline-none focus:bg-gray-50 font-bold"
                      placeholder="S, M, L, XL"
                    />
                  </div>
                </div>
              )}
              <div>
                <label className="block text-sm uppercase tracking-widest font-mono mb-2 font-bold">
                  {t("category")}
                </label>
                <select
                  value={newUniformItem.category || "Member"}
                  onChange={(e) =>
                    setNewUniformItem({
                      ...newUniformItem,
                      category: e.target.value as UniformCategory,
                    })
                  }
                  className="w-full border-2 border-[#141414] p-3 focus:outline-none focus:bg-gray-50 font-bold bg-white"
                >
                  <option value="Member">MEMBER ({t("member")})</option>
                  <option value="Officer">OFFICER ({t("officer")})</option>
                  <option value="President">President ({t("president")})</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] uppercase tracking-widest font-mono mb-2 font-bold">
                    {t("stock_label")}
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    required
                    value={newUniformItem.stock !== undefined && !isNaN(newUniformItem.stock) ? newUniformItem.stock : 0}
                    onChange={(e) =>
                      setNewUniformItem({
                        ...newUniformItem,
                        stock: parseInt(e.target.value) || 0,
                      })
                    }
                    className="w-full border-2 border-[#141414] p-3 focus:outline-none focus:bg-gray-50 font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] uppercase tracking-widest font-mono mb-2 font-bold">
                    {t("unit")}
                  </label>
                  <input
                    type="text"
                    required
                    value={newUniformItem.unit || ""}
                    onChange={(e) =>
                      setNewUniformItem({
                        ...newUniformItem,
                        unit: e.target.value,
                      })
                    }
                    className="w-full border-2 border-[#141414] p-3 focus:outline-none focus:bg-gray-50 font-bold"
                    placeholder="pc / pair / pcs"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="w-full bg-[#141414] text-white p-4 font-black uppercase tracking-widest hover:bg-[#333]"
              >
                {t("confirm_create")}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Edit Uniform Modal */}
      {editingUniformItem && (
        <div className="fixed inset-0 bg-[#141414]/80 backdrop-blur-sm z-[110] flex items-center justify-center p-4">
          <div className="bg-white border-4 border-[#141414] p-8 max-w-md w-full shadow-[16px_16px_0px_0px_rgba(20,20,20,1)]">
            <div className="flex justify-between items-center mb-8">
              <h2 className="text-lg md:text-2xl font-black uppercase tracking-tight">
                {t("edit_uniform_title")}
              </h2>
              <button onClick={() => setEditingUniformItem(null)}>
                <X size={24} />
              </button>
            </div>
            <form onSubmit={updateUniformItem} className="space-y-6">
              <div>
                <label className="block text-sm uppercase tracking-widest font-mono mb-2 font-bold">
                  {t("description")}
                </label>
                <input
                  type="text"
                  required
                  value={editingUniformItem.name || ""}
                  onChange={(e) =>
                    setEditingUniformItem({
                      ...editingUniformItem,
                      name: e.target.value,
                    })
                  }
                  className="w-full border-2 border-[#141414] p-3 focus:outline-none focus:bg-gray-50 font-bold"
                />
              </div>
              <div>
                <label className="block text-sm uppercase tracking-widest font-mono mb-2 font-bold">
                  {t("category")}
                </label>
                <select
                  value={editingUniformItem.category || "Member"}
                  onChange={(e) =>
                    setEditingUniformItem({
                      ...editingUniformItem,
                      category: e.target.value as UniformCategory,
                    })
                  }
                  className="w-full border-2 border-[#141414] p-3 focus:outline-none focus:bg-gray-50 font-bold bg-white"
                >
                  <option value="Member">Member ({t("member")})</option>
                  <option value="Officer">Officer ({t("officer")})</option>
                  <option value="President">President ({t("president")})</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] uppercase tracking-widest font-mono mb-2 font-bold">
                    {t("stock_label")}
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    required
                    value={editingUniformItem.stock !== undefined ? editingUniformItem.stock : 0}
                    onChange={(e) =>
                      setEditingUniformItem({
                        ...editingUniformItem,
                        stock: parseInt(e.target.value) || 0,
                      })
                    }
                    className="w-full border-2 border-[#141414] p-3 focus:outline-none focus:bg-gray-50 font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] uppercase tracking-widest font-mono mb-2 font-bold">
                    {t("unit")}
                  </label>
                  <input
                    type="text"
                    required
                    value={editingUniformItem.unit || ""}
                    onChange={(e) =>
                      setEditingUniformItem({
                        ...editingUniformItem,
                        unit: e.target.value,
                      })
                    }
                    className="w-full border-2 border-[#141414] p-3 focus:outline-none focus:bg-gray-50 font-bold"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="editHasSize"
                  checked={editingUniformItem.hasSize}
                  onChange={(e) =>
                    setEditingUniformItem({
                      ...editingUniformItem,
                      hasSize: e.target.checked,
                    })
                  }
                />
                <label
                  htmlFor="editHasSize"
                  className="text-xs font-bold font-mono"
                >
                  {t("has_sizes")}
                </label>
              </div>

              {editingUniformItem.hasSize && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-[10px] uppercase tracking-widest font-mono mb-2 font-bold text-blue-600">
                      {t("size_preset")}
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setEditingUniformItem({
                            ...editingUniformItem,
                            sizeOptions: CLOTHING_SIZES,
                          })
                        }
                        className="px-2 py-1 bg-blue-50 text-blue-700 text-[10px] rounded font-bold hover:bg-blue-100 transition-colors"
                      >
                        Clothing Sizes
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setEditingUniformItem({
                            ...editingUniformItem,
                            sizeOptions: SHOE_SIZES,
                          })
                        }
                        className="px-2 py-1 bg-green-50 text-green-700 text-[10px] rounded font-bold hover:bg-green-100 transition-colors"
                      >
                        Shoe Sizes
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setEditingUniformItem({
                            ...editingUniformItem,
                            sizeOptions: BERET_SIZES,
                          })
                        }
                        className="px-2 py-1 bg-amber-50 text-amber-700 text-[10px] rounded font-bold hover:bg-amber-100 transition-colors"
                      >
                        Beret Sizes
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase tracking-widest font-mono mb-2 font-bold">
                      {t("size_options_label")}
                    </label>
                    <input
                      type="text"
                      value={(editingUniformItem.sizeOptions || []).join(", ")}
                      onChange={(e) =>
                        setEditingUniformItem({
                          ...editingUniformItem,
                          sizeOptions: e.target.value
                            .split(",")
                            .map((s) => s.trim())
                            .filter((s) => s !== ""),
                        })
                      }
                      className="w-full border-2 border-[#141414] p-3 focus:outline-none focus:bg-gray-50 font-bold"
                      placeholder="S, M, L, XL"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-sm uppercase tracking-widest font-mono mb-2 font-bold">
                  {t("uniform_remarks_label")}
                </label>
                <input
                  type="text"
                  value={editingUniformItem.remarks || ""}
                  onChange={(e) =>
                    setEditingUniformItem({
                      ...editingUniformItem,
                      remarks: e.target.value,
                    })
                  }
                  className="w-full border-2 border-[#141414] p-3 focus:outline-none focus:bg-gray-50 font-bold"
                  placeholder={t("uniform_remarks_placeholder")}
                />
              </div>

              <div>
                <label className="block text-sm uppercase tracking-widest font-mono mb-2 font-bold text-amber-600">
                  {t("exchange_warning_label")}
                </label>
                <input
                  type="text"
                  value={editingUniformItem.exchangeWarning || ""}
                  onChange={(e) =>
                    setEditingUniformItem({
                      ...editingUniformItem,
                      exchangeWarning: e.target.value,
                    })
                  }
                  className="w-full border-2 border-[#141414] p-3 focus:outline-none focus:bg-gray-50 font-bold"
                  placeholder={t("exchange_warning_placeholder")}
                />
              </div>

              <div className="flex gap-4">
                <button
                  type="submit"
                  className="flex-1 bg-[#141414] text-white p-4 font-black uppercase tracking-widest hover:bg-[#333]"
                >
                  {t("update")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const defaultItem: any = INITIAL_UNIFORM_ITEMS.find(
                      (i) => i.id === (editingUniformItem as any).id,
                    );
                    if (defaultItem) {
                      setEditingUniformItem({
                        ...editingUniformItem,
                        name: defaultItem.name,
                        category: defaultItem.category,
                        unit: defaultItem.unit,
                        allowedRanks: defaultItem.allowedRanks,
                        hasSize: defaultItem.hasSize || false,
                        sizeOptions: defaultItem.sizeOptions || [],
                        remarks: defaultItem.remarks || "",
                        exchangeWarning: defaultItem.exchangeWarning || "",
                      });
                    } else {
                      alert(t("default_definition_not_found"));
                    }
                  }}
                  className="flex-1 border-2 border-[#141414] p-4 font-black uppercase tracking-widest hover:bg-gray-50 transition-all flex items-center justify-center gap-2"
                >
                  <RefreshCw size={14} />
                  {t("restore_default")}
                </button>
                <button
                  type="button"
                  onClick={() => deleteUniformItem(editingUniformItem.id)}
                  className="flex-1 border-2 border-red-600 text-red-600 p-4 font-black uppercase tracking-widest hover:bg-red-50"
                >
                  {t("delete")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showUniformVoucherModal && (
        <div className="fixed inset-0 bg-[#141414]/90 backdrop-blur-md z-[150] flex items-center justify-center p-4">
          <div className="bg-white rounded-[40px] w-full max-w-6xl max-h-[90vh] overflow-hidden shadow-[0px_40px_100px_rgba(0,0,0,0.4)] border border-white/20 flex flex-col animate-in zoom-in-95 duration-300">
            {/* Modal Header */}
            <div className="p-8 border-b border-gray-100 flex justify-between items-center bg-gray-50/50">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-amber-500 text-white rounded-2xl flex items-center justify-center shadow-lg">
                  <RotateCcw size={24} />
                </div>
                <div>
                  <h2 className="text-lg md:text-2xl font-black tracking-tight">
                    {t("reversal_correction")}
                  </h2>
                  <p className="text-xs font-mono font-bold opacity-40 uppercase tracking-widest">
                    {t("adjust_items_below")}
                  </p>
                </div>
              </div>
              <button
                onClick={() => {
                  setShowUniformVoucherModal(false);
                  setReversalOfRecordId(null);
                }}
                className="w-12 h-12 rounded-2xl bg-white border border-gray-100 flex items-center justify-center hover:bg-red-50 hover:text-red-500 transition-all shadow-sm"
              >
                <X size={24} />
              </button>
            </div>

            {/* Modal Content - Scrollable */}
            <div className="flex-1 overflow-y-auto p-8 custom-scrollbar">
              <div className="space-y-8">
                {/* Basic Info */}
                <div className="bg-gray-50 rounded-[32px] p-8 border border-gray-100">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    <div>
                      <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest mb-2">
                        {t("rank_label")}
                      </label>
                      <input
                        type="text"
                        readOnly
                        value={uniformVoucherState.rank || ""}
                        className="w-full bg-white/50 border border-transparent rounded-xl px-4 py-3 font-bold opacity-70"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest mb-2">
                        {t("name_label")}
                      </label>
                      <input
                        type="text"
                        readOnly
                        value={uniformVoucherState.name || ""}
                        className="w-full bg-white/50 border border-transparent rounded-xl px-4 py-3 font-bold opacity-70"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest mb-2">
                        {t("member_no_label")}
                      </label>
                      <input
                        type="text"
                        readOnly
                        value={uniformVoucherState.memberNo || ""}
                        className="w-full bg-white/50 border border-transparent rounded-xl px-4 py-3 font-bold opacity-70"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-black text-gray-400 uppercase tracking-widest mb-2">
                        {t("type_label")}
                      </label>
                      <div className="bg-amber-100 text-amber-700 px-4 py-3 rounded-xl font-black text-center text-xs uppercase tracking-widest border border-amber-200">
                        {t("reversal_type")}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Items List */}
                <div className="border border-gray-100 rounded-[32px] overflow-hidden shadow-sm">
                  <table className="w-full text-left">
                    <thead>
                      <tr className="bg-gray-50 text-[10px] font-black text-gray-400 uppercase tracking-widest">
                        <th className="px-8 py-4">{t("item_header")}</th>
                        <th className="px-8 py-4 text-center">{t("quantity")}</th>
                        <th className="px-8 py-4 text-center">{t("pending")}</th>
                        <th className="px-8 py-4">{t("header_remarks")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                      {uniformItems
                        .filter(
                          (item) =>
                            uniformVoucherState.items[item.id] &&
                            (Math.abs(
                              uniformVoucherState.items[item.id].quantity,
                            ) > 0 ||
                              Math.abs(
                                uniformVoucherState.items[item.id].pending || 0,
                              ) > 0),
                        )
                        .map((item, idx) => {
                          const rawState = (uniformVoucherState.items[item.id] || {}) as any;
                          const state = {
                            quantity: rawState.quantity ?? 0,
                            pending: rawState.pending ?? 0,
                            loaned: rawState.loaned ?? 0,
                            remarks: rawState.remarks ?? "",
                            size: rawState.size ?? "",
                          };
                          const updateItemState = (
                            updates: Partial<typeof state>,
                          ) => {
                            setUniformVoucherState({
                              ...uniformVoucherState,
                              items: {
                                ...uniformVoucherState.items,
                                [item.id]: { ...state, ...updates },
                              },
                            });
                          };

                          return (
                            <tr
                              key={item.id || `rev-item-${idx}`}
                              className="hover:bg-blue-50/30 transition-colors"
                            >
                              <td className="px-8 py-6">
                                <div className="font-black text-gray-900">
                                  {item.name}
                                </div>
                                <div className="text-xs font-mono text-gray-400">
                                  {item.id}{" "}
                                  {state.size ? `| SIZE: ${state.size}` : ""}
                                </div>
                              </td>
                              <td className="px-8 py-6">
                                <div className="flex items-center justify-center gap-4 bg-white border border-gray-100 rounded-xl p-1 w-32 mx-auto">
                                  <button
                                    onClick={() =>
                                      updateItemState({
                                        quantity: state.quantity - 1,
                                      })
                                    }
                                    className="p-1.5 hover:bg-gray-100 rounded-lg"
                                  >
                                    <Minus size={14} />
                                  </button>
                                  <span
                                    className={cn(
                                      "font-mono font-black text-lg w-10 text-center",
                                      state.quantity < 0
                                        ? "text-red-500"
                                        : "text-green-600",
                                    )}
                                  >
                                    {state.quantity}
                                  </span>
                                  <button
                                    onClick={() =>
                                      updateItemState({
                                        quantity: state.quantity + 1,
                                      })
                                    }
                                    className="p-1.5 hover:bg-gray-100 rounded-lg"
                                  >
                                    <Plus size={14} />
                                  </button>
                                </div>
                              </td>
                              <td className="px-8 py-6 text-center">
                                <input
                                  type="number"
                                  inputMode="numeric"
                                  pattern="[0-9]*"
                                  value={state.pending ?? 0}
                                  onChange={(e) =>
                                    updateItemState({
                                      pending: parseInt(e.target.value) || 0,
                                    })
                                  }
                                  className="w-20 mx-auto block bg-white border border-gray-100 rounded-xl px-2 py-2 text-center font-mono font-bold"
                                />
                              </td>
                              <td className="px-8 py-6">
                                <input
                                  type="text"
                                  value={state.remarks || ""}
                                  onChange={(e) =>
                                    updateItemState({ remarks: e.target.value })
                                  }
                                  className="w-full bg-white border border-gray-100 rounded-xl px-4 py-2 text-sm font-bold"
                                  placeholder={`${t("remark_short")}...`}
                                />
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>

                {/* General Remarks */}
                <div>
                  <label className="block text-xs font-black text-gray-400 uppercase tracking-widest mb-2 px-6">
                    {t("general_remarks_upper")}
                  </label>
                  <textarea
                    value={uniformVoucherState.generalRemarks || ""}
                    onChange={(e) =>
                      setUniformVoucherState({
                        ...uniformVoucherState,
                        generalRemarks: e.target.value,
                      })
                    }
                    className="w-full bg-gray-50 border border-gray-100 rounded-[24px] p-6 font-bold focus:bg-white focus:border-amber-500 transition-all outline-none"
                    rows={3}
                  />
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-4 md:p-8 border-t border-gray-100 bg-white md:bg-gray-50/50 flex flex-col sm:flex-row justify-end gap-3 md:gap-4 shadow-[0px_-10px_30px_rgba(0,0,0,0.02)] fixed bottom-0 left-0 w-full z-40 md:relative md:z-auto">
              <button
                onClick={() => setShowUniformVoucherModal(false)}
                className="px-8 py-4 rounded-2xl font-black uppercase tracking-widest text-gray-400 hover:text-gray-600 transition-all"
              >
                {t("cancel")}
              </button>
              <button
                onClick={async () => {
                  await submitUniformVoucher();
                  setShowUniformVoucherModal(false);
                  setReversalOfRecordId(null);
                }}
                className="px-12 py-4 rounded-2xl font-black uppercase tracking-widest text-white bg-amber-500 shadow-lg shadow-amber-500/20 hover:scale-[1.02] transition-all active:scale-[0.98]"
              >
                {t("confirm_submit_reversal")}
              </button>
            </div>
          </div>
        </div>
      )}

      {showSignatureModal && selectedUniformRecord && (
        <div className="fixed inset-0 bg-[#141414]/90 backdrop-blur-md z-[200] flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-[40px] w-full max-w-4xl shadow-[0px_40px_100px_rgba(0,0,0,0.4)] border border-white/20 flex flex-col p-8 my-auto">
            <div className="flex justify-between items-center mb-8">
              <div>
                <h2 className="text-2xl font-black tracking-tight text-m3-on-surface">
                  {t("digital_signature_preview")}
                </h2>
                <p className="text-xs font-mono font-bold opacity-40 uppercase tracking-widest text-m3-on-surface-variant">
                  {t("sign_before_pdf")}
                </p>
              </div>
              <button
                onClick={() => setShowSignatureModal(false)}
                className="w-12 h-12 rounded-2xl bg-m3-surface-container flex items-center justify-center hover:bg-m3-error/10 hover:text-m3-error transition-all font-bold"
              >
                <X size={24} />
              </button>
            </div>

            <div className="space-y-12 mb-8">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                {/* PIC Signature */}
                <div className="space-y-4">
                  <label className="block text-[10px] font-black text-m3-on-surface-variant uppercase tracking-widest text-center">
                    {t("pic_signature_label")}
                  </label>
                  <div className="border-2 border-dashed border-m3-outline/20 rounded-3xl p-4 bg-m3-surface-container flex flex-col items-center">
                    {picSignatureData ? (
                      <img
                        src={picSignatureData}
                        className="max-h-[150px] object-contain"
                        alt="PIC Signature"
                      />
                    ) : (
                      <SignatureCanvas
                        ref={picSigPad}
                        penColor="#141414"
                        canvasProps={{
                          width: 350,
                          height: 150,
                          className: "sigCanvas w-full cursor-crosshair",
                        }}
                      />
                    )}
                    <div className="flex gap-2 mt-4">
                      {!picSignatureData ? (
                        <>
                          <button
                            onClick={() => picSigPad.current?.clear()}
                            className="px-4 py-2 text-xs font-black uppercase tracking-widest bg-m3-surface border border-m3-outline/20 rounded-xl hover:bg-m3-surface-container transition-all"
                          >
                            {t("clear_sig")}
                          </button>
                          <button
                            onClick={() => {
                              if (picSigPad.current?.isEmpty()) return;
                              setPicSignatureData(
                                picSigPad.current
                                  ?.getCanvas()
                                  .toDataURL("image/png") || null,
                              );
                            }}
                            className="px-4 py-2 text-xs font-black uppercase tracking-widest bg-m3-primary text-m3-on-primary rounded-xl hover:opacity-80 transition-all shadow-sm"
                          >
                            {t("confirm_sig")}
                          </button>
                        </>
                      ) : (
                        <button
                          onClick={() => setPicSignatureData(null)}
                          className="px-4 py-2 text-xs font-black uppercase tracking-widest bg-m3-surface-container-high text-m3-on-surface-variant rounded-xl hover:bg-m3-surface-container-highest transition-all"
                        >
                          {t("re_sign")}
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Member Signature */}
                <div className="space-y-4">
                  <label className="block text-[10px] font-black text-m3-on-surface-variant uppercase tracking-widest text-center">
                    {t("member_signature_label")}
                  </label>
                  <div className="border-2 border-dashed border-m3-outline/20 rounded-3xl p-4 bg-m3-surface-container flex flex-col items-center">
                    {memberSignatureData ? (
                      <img
                        src={memberSignatureData}
                        className="max-h-[150px] object-contain"
                        alt="Member Signature"
                      />
                    ) : (
                      <SignatureCanvas
                        ref={memberSigPad}
                        penColor="#141414"
                        canvasProps={{
                          width: 350,
                          height: 150,
                          className: "sigCanvas w-full cursor-crosshair",
                        }}
                      />
                    )}
                    <div className="flex gap-2 mt-4">
                      {!memberSignatureData ? (
                        <>
                          <button
                            onClick={() => memberSigPad.current?.clear()}
                            className="px-4 py-2 text-xs font-black uppercase tracking-widest bg-m3-surface border border-m3-outline/20 rounded-xl hover:bg-m3-surface-container transition-all"
                          >
                            {t("clear_sig")}
                          </button>
                          <button
                            onClick={() => {
                              if (memberSigPad.current?.isEmpty()) return;
                              setMemberSignatureData(
                                memberSigPad.current
                                  ?.getCanvas()
                                  .toDataURL("image/png") || null,
                              );
                            }}
                            className="px-4 py-2 text-xs font-black uppercase tracking-widest bg-m3-primary text-m3-on-primary rounded-xl hover:opacity-80 transition-all shadow-sm"
                          >
                            {t("confirm_sig")}
                          </button>
                        </>
                      ) : (
                        <button
                          onClick={() => setMemberSignatureData(null)}
                          className="px-4 py-2 text-xs font-black uppercase tracking-widest bg-m3-surface-container-high text-m3-on-surface-variant rounded-xl hover:bg-m3-surface-container-highest transition-all"
                        >
                          {t("re_sign")}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* GAS Webhook URL Configuration */}
              <div className="bg-m3-surface-container/60 rounded-[24px] p-6 border border-m3-outline/10 space-y-2 mt-4 text-left">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider flex items-center gap-1.5">
                    {userProfile?.role !== "admin" && <Lock size={12} className="text-m3-on-surface-variant/60" />}
                    Google Apps Script Webhook 網址 (GAS URL)
                  </label>
                  <span className="text-[10px] font-mono text-m3-primary font-bold bg-m3-primary/10 px-2.5 py-1 rounded-lg">
                    {userProfile?.role !== "admin" ? "🔒 僅限管理員修改 READ-ONLY" : (gasUrl ? "✓ 已設定 CONFIGURED" : "⚠ 待輸入 REQUIRED")}
                  </span>
                </div>
                <p className="text-xs text-m3-on-surface-variant leading-relaxed opacity-75">
                  {userProfile?.role !== "admin" 
                    ? "系統備份至 Google 試算表與發送電子郵件所需之連結。若需修改此設定，請聯絡系統管理員。"
                    : "若本欄位為空，系統將無法完成線上備份與簽字傳送。請輸入 Google Apps Script 執行 Webhook 網址（此數值將暫存在瀏覽器緩存，不需重複輸入）："
                  }
                </p>
                <input
                  type="text"
                  value={gasUrl}
                  disabled={userProfile?.role !== "admin"}
                  onChange={(e) => {
                    const val = e.target.value;
                    setGasUrl(val);
                    localStorage.setItem("VITE_GAS_URL_TEMP", val);
                  }}
                  placeholder={userProfile?.role !== "admin" ? "尚未配置 Webhook (No Webhook Configured)" : "請貼上格式例如：https://script.google.com/macros/s/.../exec 網址"}
                  className={cn(
                    "w-full border rounded-xl px-4 py-3 text-xs font-mono transition-all shadow-sm outline-none",
                    userProfile?.role !== "admin"
                      ? "bg-m3-surface-container-low border-m3-outline/10 text-m3-on-surface-variant/50 cursor-not-allowed select-none"
                      : "bg-white border-m3-outline/20 text-[#141414] focus:border-m3-primary focus:ring-1 focus:ring-m3-primary"
                  )}
                />

                <div className="pt-2">
                  <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider mb-1">
                    {t("recipient_email_label")}
                  </label>
                  <input
                    type="email"
                    value={recipientEmailInput}
                    onChange={(e) => setRecipientEmailInput(e.target.value)}
                    placeholder="隊員或長官電子郵件 (例如: member@example.com)"
                    className="w-full bg-white border border-m3-outline/20 rounded-xl px-4 py-3 text-xs font-mono text-[#141414] focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all shadow-sm"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row justify-end gap-3 border-t border-m3-outline/10 pt-8">
              <button
                type="button"
                onClick={() => setShowSignatureModal(false)}
                className="px-6 py-4 rounded-2xl font-black uppercase tracking-widest text-m3-on-surface-variant hover:text-m3-on-surface transition-all"
              >
                {t("cancel")}
              </button>
              <button
                type="button"
                onClick={() => {
                  handleExportSingleRecordPDF(
                    selectedUniformRecord,
                    picSignatureData || undefined,
                    memberSignatureData || undefined,
                  );
                }}
                className="px-5 py-4 rounded-2xl font-black uppercase tracking-wider bg-blue-50 text-blue-800 hover:bg-blue-100 transition-all flex items-center justify-center gap-2 border border-blue-200 shadow-sm"
              >
                <Printer size={18} />
                <span>{t("print_single_voucher")}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  handleExportMemberHistoryPDF(
                    selectedUniformRecord,
                    picSignatureData || undefined,
                    memberSignatureData || undefined,
                  );
                }}
                className="px-5 py-4 rounded-2xl font-black uppercase tracking-wider bg-amber-50 text-amber-900 hover:bg-amber-100 transition-all flex items-center justify-center gap-2 border border-amber-200 shadow-sm"
              >
                <History size={18} />
                <span>{t("print_member_history")}</span>
              </button>
              <button
                type="button"
                onClick={handleSubmitSignaturesToGAS}
                disabled={isSubmittingPdf || (!picSignatureData && !memberSignatureData)}
                className={cn(
                  "px-8 py-4 rounded-2xl font-black uppercase tracking-widest text-white transition-all shadow-lg flex items-center justify-center gap-2",
                  (isSubmittingPdf || (!picSignatureData && !memberSignatureData))
                    ? "bg-m3-outline/20 text-m3-on-surface/30 cursor-not-allowed"
                    : "m3-button-primary shadow-m3-primary/20",
                )}
              >
                {isSubmittingPdf ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                    <span>{t("processing")}...</span>
                  </>
                ) : (
                  <>
                    <FileDown size={18} />
                    <span>{t("generate_and_download_pdf")}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );

  if (loading) {
    return (
      <div className="min-h-screen bg-[#E4E3E0] flex items-center justify-center font-mono">
        <div className="animate-pulse flex flex-col items-center">
          <div className="w-12 h-12 border-4 border-[#141414] border-t-transparent rounded-full animate-spin mb-4"></div>
          <p className="text-[#141414] uppercase tracking-widest text-xs">
            {t("loading_system")}
          </p>
        </div>
      </div>
    );
  }

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    try {
      if (isResettingPassword) {
        await resetPassword(loginEmail);
        setSuccessModalTitle(t("reset_password_request_success"));
        setSuccessModalMessage(t("reset_password_email_sent"));
        setShowSuccessModal(true);
        setIsResettingPassword(false);
      } else {
        await loginWithEmail(loginEmail, loginPassword);
      }
    } catch (error: any) {
      console.error("Auth error:", error);
      let message = t("auth_failed");
      if (error.code === "auth/user-not-found") message = t("user_not_found");
      if (error.code === "auth/wrong-password") message = t("wrong_password");
      if (error.code === "auth/invalid-credential")
        message = t("invalid_credential");
      if (error.code === "auth/invalid-email") message = t("invalid_email");
      if (error.code === "auth/too-many-requests")
        message = t("too_many_requests");
      if (error.code === "auth/operation-not-allowed")
        message = t("operation_not_allowed");
      setAuthError(message);
    }
  };

  if (resetPasswordCode) {
    return (
      <div className="min-h-screen bg-m3-surface flex flex-col items-center justify-center p-6 font-sans">
        <div className="max-w-md w-full m3-modal shadow-2xl border border-m3-outline/10">
          <div className="flex items-center gap-4 mb-8">
            <div className="bg-m3-primary text-m3-on-primary p-3 rounded-2xl shadow-sm">
              <Key className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-m3-on-surface">
                {t("reset_password_label")}
              </h1>
              <p className="text-[10px] text-m3-on-surface-variant font-black uppercase tracking-widest mt-1">
                Reset Password
              </p>
            </div>
          </div>
          <p className="text-m3-on-surface-variant mb-8 text-sm leading-relaxed opacity-80">
            {t("enter_new_password")}
          </p>

          <form onSubmit={handleConfirmReset} className="space-y-6 mb-8">
            <div className="space-y-2">
              <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                {t("new_password_min")}
              </label>
              <input
                type="password"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl px-4 py-3.5 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all"
                placeholder="••••••••"
              />
            </div>

            <button
              type="submit"
              disabled={isConfirmingReset}
              className="w-full m3-button-primary shadow-lg py-4 flex items-center justify-center gap-3 active:scale-[0.98] transition-all"
            >
              <Check size={18} />
              {isConfirmingReset ? t("processing") : t("confirm_reset")}
            </button>
          </form>

          <button
            onClick={() => setResetPasswordCode(null)}
            className="w-full text-xs font-mono uppercase tracking-widest opacity-60 hover:opacity-100 hover:underline transition-opacity text-m3-on-surface-variant"
          >
            {t("back_to_login")}
          </button>
        </div>
        {allModals}
      </div>
    );
  }

  if (!user) {
    if (isFirstTimeUse) {
      return (
        <div className="min-h-screen bg-m3-surface flex flex-col items-center justify-center p-6 font-sans">
          <div className="max-w-md w-full m3-modal shadow-xl">
            <div className="flex items-center gap-4 mb-6">
              <div className="bg-m3-primary text-m3-on-primary p-3 rounded-2xl shadow-sm">
                <UserPlus size={28} />
              </div>
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-m3-on-surface">
                  首次使用驗證
                </h1>
                <p className="text-xs text-m3-on-surface-variant font-medium uppercase tracking-wider">
                  Verification Phase
                </p>
              </div>
            </div>
            <p className="text-m3-on-surface-variant mb-8 text-sm leading-relaxed">
              請輸入您的資料以驗證身份並設置密碼。只有預先登記的隊員可以進行驗證。
            </p>

            <form onSubmit={handleFirstTimeVerify} className="space-y-6 mb-6">
              <div className="space-y-2">
                <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                  階級 Rank
                </label>
                <select
                  required
                  value={firstTimeRank}
                  onChange={(e) => setFirstTimeRank(e.target.value)}
                  className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-3.5 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all appearance-none"
                >
                  <option value="">{t("select_rank")}</option>
                  {RANKS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-2">
                <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                  {t("member_number")}
                </label>
                <input
                  type="text"
                  required
                  value={firstTimeMemberNumber}
                  onChange={(e) => setFirstTimeMemberNumber(e.target.value)}
                  className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-3.5 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all"
                  placeholder=""
                />
              </div>
              <div className="space-y-2">
                <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                  電子郵件 Email
                </label>
                <input
                  type="email"
                  required
                  value={firstTimeEmail}
                  onChange={(e) => setFirstTimeEmail(e.target.value)}
                  className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-3.5 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all"
                  placeholder="example@gmail.com"
                />
              </div>

              <button
                type="submit"
                disabled={isVerifyingFirstTime}
                className="w-full m3-button-primary shadow-lg hover:shadow-xl py-4 flex items-center justify-center gap-3 active:scale-[0.98]"
              >
                <CheckCircle2 size={20} />
                {isVerifyingFirstTime
                  ? t("processing")
                  : t("verify_identity")}
              </button>
            </form>

            {quickActionResult && quickActionResult.type === "error" && (
              <div className="mb-6 p-4 bg-red-50 border-2 border-red-600 text-red-700 font-bold text-sm flex items-center gap-2 animate-in fade-in duration-300">
                <AlertCircle size={18} />
                {quickActionResult.message}
              </div>
            )}

            <button
              onClick={() => setIsFirstTimeUse(false)}
              className="w-full text-xs font-mono uppercase tracking-widest opacity-60 hover:underline"
            >
              {t("back_to_login")}
            </button>
          </div>
          {allModals}
        </div>
      );
    }

    return (
      <div className="min-h-screen bg-m3-surface flex flex-col items-center justify-center p-6 font-sans">
        <div className="max-w-md w-full m3-modal shadow-xl border border-m3-outline/5">
          <div className="flex items-center gap-4 mb-8">
            <div className="bg-m3-primary text-m3-on-primary p-3 rounded-2xl shadow-sm">
              <Package size={28} />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-m3-on-surface">
                {t("system_title")}
              </h1>
              <p className="text-xs text-m3-on-surface-variant font-black uppercase tracking-[0.2em]">
                {t("inventory_management")}
              </p>
            </div>
          </div>

          <p className="text-m3-on-surface-variant mb-8 text-sm leading-relaxed opacity-80">
            裝備借用及歸還管理系統。請登入您的帳號以繼續操作電子化紀錄平台。
          </p>

          <form onSubmit={handleEmailAuth} className="space-y-6 mb-8">
            <div className="space-y-2">
              <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                {t("email_label")}
              </label>
              <input
                type="email"
                required
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl px-4 py-3.5 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all"
                placeholder="example@gmail.com"
              />
            </div>
            {!isResettingPassword && (
              <div className="space-y-2">
                <div className="flex justify-between items-center px-1">
                  <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider">
                    {t("password_label")}
                  </label>
                </div>
                <input
                  type="password"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl px-4 py-3.5 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all"
                  placeholder="••••••••"
                />
              </div>
            )}

            {authError && (
              <div className="mb-2 p-4 bg-red-50 border border-red-200 text-red-700 font-bold text-xs flex items-center gap-2 rounded-2xl animate-in fade-in duration-300">
                <AlertCircle size={16} />
                {authError}
              </div>
            )}

            <button
              type="submit"
              className="w-full m3-button-primary shadow-lg hover:shadow-xl py-4 flex items-center justify-center gap-3 transition-all hover:-translate-y-0.5 active:scale-[0.98]"
            >
              <LogIn size={20} />
              <span
                className="font-bold tracking-wide uppercase text-sm"
                style={{}}
              >
                {isResettingPassword ? t("send_reset_email_action") : t("login_secure")}
              </span>
            </button>
          </form>

          <div className="space-y-4">
            <button
              onClick={() => {
                setIsFirstTimeUse(true);
                setAuthError(null);
              }}
              className="w-full bg-m3-primary-container text-m3-on-primary-container py-3.5 px-6 rounded-2xl flex items-center justify-center gap-3 hover:bg-m3-primary-container/80 transition-all font-bold uppercase tracking-wider text-xs shadow-sm"
              style={{ fontSize: "13.75px" }}
            >
              <UserPlus size={16} />
              {t("first_time_use")}
            </button>

            <div className="flex items-center justify-between px-2">
              <span className="text-[10px] font-bold text-m3-on-surface-variant/40 uppercase tracking-widest">
                Authorized Personnel Only
              </span>
              <button
                onClick={() => {
                  setIsResettingPassword(!isResettingPassword);
                  setAuthError(null);
                }}
                className="text-xs font-bold text-m3-primary uppercase tracking-widest hover:underline"
                style={{ fontSize: "10px" }}
              >
                {isResettingPassword
                  ? t("back_to_login")
                  : t("forgot_password_label")}
              </button>
            </div>
          </div>
        </div>
        {allModals}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-m3-surface text-m3-on-surface font-sans">
      {/* Sidebar Overlay */}
      {isSidebarOpen && (
        <div
          className="fixed inset-0 bg-black/40 backdrop-blur-[2px] z-40 transition-opacity animate-in fade-in duration-300"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          "fixed top-0 left-0 h-full w-72 bg-m3-surface-container border-r border-m3-outline/10 z-50 transition-transform duration-300 ease-in-out transform",
          isSidebarOpen ? "translate-x-0 shadow-2xl" : "-translate-x-full",
        )}
      >
        <div className="h-full flex flex-col">
          <div className="p-6 border-b border-m3-outline/10 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-3">
              <div className="bg-m3-primary p-2 rounded-xl text-m3-on-primary shadow-sm">
                <Package className="w-5 h-5" />
              </div>
              <h2 className="font-bold text-xl tracking-tight text-m3-on-surface">
                {t("menu")}
              </h2>
            </div>
            <button
              onClick={() => setIsSidebarOpen(false)}
              className="p-2 hover:bg-m3-surface-variant/20 rounded-full transition-colors text-m3-on-surface-variant"
            >
              <X size={24} />
            </button>
          </div>

          <nav className="flex-grow p-4 space-y-6 overflow-y-auto m3-scrollbar">
            {/* Operations Group */}
            <div className="space-y-1">
              <p className="px-4 text-xs font-bold text-m3-on-surface-variant/40 uppercase tracking-[0.2em] mb-2">
                {t("nav_ops")}
              </p>
              <button
                onClick={() => {
                  setActiveTab("borrow");
                  setIsSidebarOpen(false);
                }}
                className={cn(
                  "w-full px-4 py-3 rounded-2xl text-sm font-medium flex items-center gap-4 transition-all",
                  activeTab === "borrow"
                    ? "bg-m3-primary text-m3-on-primary shadow-md"
                    : "text-m3-on-surface-variant hover:bg-m3-surface-variant/20",
                )}
              >
                <ArrowLeftRight size={20} />
                {t("nav_borrow")}
              </button>
              <button
                onClick={() => {
                  setActiveTab("return");
                  setIsSidebarOpen(false);
                }}
                className={cn(
                  "w-full px-4 py-3 rounded-2xl text-sm font-medium flex items-center gap-4 transition-all",
                  activeTab === "return"
                    ? "bg-m3-primary text-m3-on-primary shadow-md"
                    : "text-m3-on-surface-variant hover:bg-m3-surface-variant/20",
                )}
              >
                <RotateCcw size={20} />
                {t("nav_return")}
              </button>
              <button
                onClick={() => {
                  setActiveTab("exchange");
                  setIsSidebarOpen(false);
                }}
                className={cn(
                  "w-full px-4 py-3 rounded-2xl text-sm font-medium flex items-center gap-4 transition-all",
                  activeTab === "exchange"
                    ? "bg-m3-primary text-m3-on-primary shadow-md"
                    : "text-m3-on-surface-variant hover:bg-m3-surface-variant/20",
                )}
              >
                <ArrowRightLeft size={20} />
                {t("nav_exchange")}
              </button>
              <button
                onClick={() => {
                  setActiveTab("extend");
                  setIsSidebarOpen(false);
                }}
                className={cn(
                  "w-full px-4 py-3 rounded-2xl text-sm font-medium flex items-center gap-4 transition-all",
                  activeTab === "extend"
                    ? "bg-m3-primary text-m3-on-primary shadow-md"
                    : "text-m3-on-surface-variant hover:bg-m3-surface-variant/20",
                )}
              >
                <RefreshCw size={20} />
                {t("nav_extend")}
              </button>
              <button
                onClick={() => {
                  setActiveTab("qr-scan");
                  setIsSidebarOpen(false);
                }}
                className={cn(
                  "w-full px-4 py-3 rounded-2xl text-sm font-medium flex items-center gap-4 transition-all",
                  activeTab === "qr-scan"
                    ? "bg-m3-primary text-m3-on-primary shadow-md"
                    : "text-m3-on-surface-variant hover:bg-m3-surface-variant/20",
                )}
              >
                <QrCode size={20} />
                {t("nav_qr")}
              </button>
              <button
                onClick={() => {
                  setActiveTab("feedback");
                  setIsSidebarOpen(false);
                }}
                className={cn(
                  "w-full px-4 py-3 rounded-2xl text-sm font-medium flex items-center gap-4 transition-all",
                  activeTab === "feedback"
                    ? "bg-m3-primary text-m3-on-primary shadow-md"
                    : "text-m3-on-surface-variant hover:bg-m3-surface-variant/20",
                )}
              >
                <MessageSquare size={20} />
                {t("nav_feedback")}
              </button>
            </div>

            {/* Admin Group */}
            {userProfile?.role === "admin" && (
              <div className="space-y-1">
                <p
                  className="px-4 font-bold text-m3-on-surface-variant/40 uppercase tracking-[0.2em] mb-2"
                  style={{ fontSize: "13.5px" }}
                >
                  {t("nav_mgmt")}
                </p>
                <button
                  onClick={() => {
                    setActiveTab("inventory");
                    setIsSidebarOpen(false);
                  }}
                  className={cn(
                    "w-full px-4 py-3 rounded-2xl text-sm font-medium flex items-center gap-4 transition-all",
                    activeTab === "inventory"
                      ? "bg-m3-primary text-m3-on-primary shadow-md"
                      : "text-m3-on-surface-variant hover:bg-m3-surface-variant/20",
                  )}
                >
                  <LayoutDashboard size={20} />
                  {t("nav_inventory")}
                </button>
                <button
                  onClick={() => {
                    setActiveTab("uniforms");
                    setIsSidebarOpen(false);
                  }}
                  className={cn(
                    "w-full px-4 py-3 rounded-2xl text-sm font-medium flex items-center gap-4 transition-all",
                    activeTab === "uniforms"
                      ? "bg-m3-primary text-m3-on-primary shadow-md"
                      : "text-m3-on-surface-variant hover:bg-m3-surface-variant/20",
                  )}
                >
                  <Shirt size={20} />
                  {t("nav_uniforms")}
                </button>
                <button
                  onClick={() => {
                    setActiveTab("history");
                    setIsSidebarOpen(false);
                  }}
                  className={cn(
                    "w-full px-4 py-3 rounded-2xl text-sm font-medium flex items-center gap-4 transition-all",
                    activeTab === "history"
                      ? "bg-m3-primary text-m3-on-primary shadow-md"
                      : "text-m3-on-surface-variant hover:bg-m3-surface-variant/20",
                  )}
                >
                  <ClipboardList size={20} />
                  {t("nav_records")}
                </button>
                <button
                  onClick={() => {
                    setActiveTab("uniform-history");
                    setIsSidebarOpen(false);
                  }}
                  className={cn(
                    "w-full px-4 py-3 rounded-2xl text-sm font-medium flex items-center gap-4 transition-all",
                    activeTab === "uniform-history"
                      ? "bg-m3-primary text-m3-on-primary shadow-md"
                      : "text-m3-on-surface-variant hover:bg-m3-surface-variant/20",
                  )}
                >
                  <History size={20} />
                  {t("nav_uniform_records")}
                </button>
                <button
                  onClick={() => {
                    setActiveTab("audit-log");
                    setIsSidebarOpen(false);
                  }}
                  className={cn(
                    "w-full px-4 py-3 rounded-2xl text-sm font-medium flex items-center gap-4 transition-all",
                    activeTab === "audit-log"
                      ? "bg-m3-primary text-m3-on-primary shadow-md"
                      : "text-m3-on-surface-variant hover:bg-m3-surface-variant/20",
                  )}
                >
                  <ShieldCheck size={20} />
                  {t("nav_audit")}
                </button>
                <button
                  onClick={() => {
                    setActiveTab("admin");
                    setIsSidebarOpen(false);
                  }}
                  className={cn(
                    "w-full px-4 py-3 rounded-2xl text-sm font-medium flex items-center gap-4 transition-all",
                    activeTab === "admin"
                      ? "bg-m3-primary text-m3-on-primary shadow-md"
                      : "text-m3-on-surface-variant hover:bg-m3-surface-variant/20",
                  )}
                >
                  <Settings size={20} />
                  {t("nav_users")}
                </button>
              </div>
            )}
          </nav>

          <div className="p-6 border-t border-m3-outline/10 bg-m3-surface-container shrink-0">
            <div className="flex items-center gap-3 mb-6 px-2">
              <div className="w-10 h-10 bg-m3-primary-container text-m3-on-primary-container flex items-center justify-center rounded-full shadow-sm font-bold text-xs">
                {user.displayName?.charAt(0) || "U"}
              </div>
              <div className="overflow-hidden">
                <p className="text-sm font-bold text-m3-on-surface truncate">
                  {user.displayName}
                </p>
                <p className="text-xs text-m3-on-surface-variant uppercase font-bold tracking-wider">
                  {userProfile?.role}
                </p>
              </div>
            </div>
            <button
              onClick={logout}
              className="w-full bg-red-100 text-red-700 py-3 rounded-2xl text-sm font-bold flex items-center justify-center gap-3 hover:bg-red-200 transition-all active:scale-[0.98]"
            >
              <LogOut size={18} />
              {t("nav_logout")}
            </button>
          </div>
        </div>
      </aside>

      {/* Header */}
      <header className="bg-m3-surface-container sticky top-0 z-30 border-b border-m3-outline/10 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button
              onClick={() => setIsSidebarOpen(true)}
              className="p-2 hover:bg-m3-surface-variant/20 rounded-full transition-colors text-m3-on-surface"
              title="Open Menu"
            >
              <Menu size={24} />
            </button>
            <div className="bg-m3-primary p-2 rounded-xl text-m3-on-primary shadow-sm hidden sm:block">
              <Package className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-bold text-lg leading-none text-m3-on-surface">
                {t("system_title")}
              </h1>
              <p className="text-xs uppercase font-bold tracking-widest text-m3-on-surface-variant mt-1.5">
                {t("system_subtitle")}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-6">
            {/* Language Toggle */}
            <div className="flex bg-m3-surface-variant/20 rounded-full p-1 border border-m3-outline/5 transition-all shadow-inner">
              <button
                onClick={() => setLang("zh")}
                className={cn(
                  "px-3 py-1 rounded-full text-[10px] font-bold transition-all uppercase tracking-tighter",
                  lang === "zh"
                    ? "bg-m3-primary text-m3-on-primary shadow-sm scale-105"
                    : "text-m3-on-surface-variant hover:text-m3-on-surface",
                )}
              >
                中
              </button>
              <button
                onClick={() => setLang("en")}
                className={cn(
                  "px-3 py-1 rounded-full text-[10px] font-bold transition-all uppercase tracking-tighter",
                  lang === "en"
                    ? "bg-m3-primary text-m3-on-primary shadow-sm scale-105"
                    : "text-m3-on-surface-variant hover:text-m3-on-surface",
                )}
              >
                EN
              </button>
            </div>

            <div className="flex items-center gap-2">
              <span className="bg-m3-primary-container text-m3-on-primary-container px-3 py-1.5 text-xs uppercase font-bold tracking-widest rounded-full shadow-sm border border-m3-primary/10">
                {t("home")} /{" "}
                {activeTab === "inventory"
                  ? t("nav_inventory")
                  : activeTab === "borrow"
                    ? t("nav_borrow")
                    : activeTab === "return"
                      ? t("nav_return")
                      : activeTab === "exchange"
                        ? t("nav_exchange")
                        : activeTab === "qr-scan"
                          ? t("nav_qr")
                          : activeTab === "extend"
                            ? t("nav_extend")
                            : activeTab === "feedback"
                              ? t("nav_feedback")
                              : activeTab === "history"
                                ? t("nav_records")
                                : activeTab === "audit-log"
                                  ? t("nav_audit")
                                  : activeTab === "uniforms"
                                    ? t("nav_uniforms")
                                    : activeTab === "uniform-history"
                                      ? t("nav_uniform_records")
                                      : activeTab === "admin"
                                        ? t("nav_users")
                                        : t("home")}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <div className="relative">
                <button
                  onClick={() =>
                    setActiveMenuId(
                      activeMenuId === "header-profile"
                        ? null
                        : "header-profile",
                    )
                  }
                  className="flex items-center gap-3 p-1.5 pr-3 hover:bg-m3-surface-variant/20 rounded-full transition-all group"
                >
                  <div className="w-8 h-8 bg-m3-primary text-m3-on-primary flex items-center justify-center rounded-full shadow-sm font-bold text-xs transition-transform group-active:scale-95">
                    {user.displayName?.charAt(0) || "U"}
                  </div>
                  <div className="hidden md:block text-left">
                    <p className="text-xs font-bold text-m3-on-surface leading-none">
                      {user.displayName}
                    </p>
                    <p className="text-[9px] text-m3-on-surface-variant uppercase font-bold tracking-tighter mt-1 opacity-60">
                      {userProfile?.role}
                    </p>
                  </div>
                  <ChevronDown
                    size={14}
                    className={cn(
                      "text-m3-on-surface-variant transition-transform duration-300",
                      activeMenuId === "header-profile" && "rotate-180",
                    )}
                  />
                </button>

                {activeMenuId === "header-profile" && (
                  <>
                    <div
                      className="fixed inset-0 z-10"
                      onClick={() => setActiveMenuId(null)}
                    />
                    <div className="absolute right-0 mt-3 w-56 rounded-[28px] bg-m3-surface-container shadow-2xl z-20 border border-m3-outline/10 p-2 animate-in fade-in zoom-in-95 duration-200">
                      <div className="p-4 border-b border-m3-outline/5 mb-2">
                        <p className="text-sm font-bold text-m3-on-surface">
                          {user.displayName}
                        </p>
                        <p className="text-xs text-m3-on-surface-variant truncate">
                          {user.email}
                        </p>
                      </div>
                      <button
                        onClick={() => {
                          setShowProfileModal(true);
                          setActiveMenuId(null);
                        }}
                        className="flex items-center gap-3 px-4 py-3 text-sm font-bold text-m3-on-surface w-full text-left hover:bg-m3-surface-variant/30 rounded-2xl transition-colors"
                      >
                        <Lock size={18} className="text-m3-primary" />
                        {t("change_password")}
                      </button>
                      <div className="h-px bg-m3-outline/10 my-1 mx-2" />
                      <button
                        onClick={() => {
                          logout();
                          setActiveMenuId(null);
                        }}
                        className="flex items-center gap-3 px-4 py-3 text-sm font-bold text-red-600 w-full text-left hover:bg-red-100 rounded-2xl transition-colors"
                      >
                        <LogOut size={18} />
                        {t("nav_logout")}
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 pb-24 md:pb-8">
        {isLocked && (
          <div className="mb-6 p-4 bg-red-600 text-white font-black uppercase tracking-widest flex items-center gap-3 animate-in slide-in-from-top-4 duration-300 shadow-[4px_4px_0px_0px_rgba(20,20,20,1)]">
            <AlertCircle size={24} />
            {lockMessage}
          </div>
        )}
        {activeTab === "inventory" && (
          <div className="space-y-8">
            {/* Controls */}
            <div className="flex flex-col lg:flex-row gap-6 justify-between items-start lg:items-center bg-m3-surface-container rounded-[32px] p-6 shadow-sm border border-m3-outline/10">
              <div className="flex flex-col sm:flex-row gap-4 w-full lg:w-auto">
                <div className="relative group flex-grow sm:flex-grow-0">
                  <Search
                    className="absolute left-4 top-1/2 -translate-y-1/2 text-m3-on-surface-variant group-focus-within:text-m3-primary transition-colors"
                    size={18}
                  />
                  <input
                    type="text"
                    placeholder={t("search_placeholder")}
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-12 pr-4 py-3 bg-m3-surface border border-m3-outline/20 rounded-2xl focus:outline-none focus:border-m3-primary focus:ring-1 focus:ring-m3-primary w-full sm:w-80 font-medium transition-all"
                  />
                </div>
                <div className="flex gap-4">
                  <div className="relative group flex-1 sm:flex-none">
                    <Filter
                      className="absolute left-4 top-1/2 -translate-y-1/2 text-m3-on-surface-variant group-focus-within:text-m3-primary transition-colors"
                      size={18}
                    />
                    <select
                      value={filterCategory}
                      onChange={(e) => setFilterCategory(e.target.value)}
                      className="pl-12 pr-10 py-3 bg-m3-surface border border-m3-outline/20 rounded-2xl focus:outline-none focus:border-m3-primary transition-all appearance-none font-bold cursor-pointer min-w-[140px]"
                    >
                      {categories.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="relative group flex-1 sm:flex-none">
                    <Filter
                      className="absolute left-4 top-1/2 -translate-y-1/2 text-m3-on-surface-variant group-focus-within:text-m3-primary transition-colors"
                      size={18}
                    />
                    <select
                      value={filterStatus}
                      onChange={(e) => setFilterStatus(e.target.value as any)}
                      className="pl-12 pr-10 py-3 bg-m3-surface border border-m3-outline/20 rounded-2xl focus:outline-none focus:border-m3-primary transition-all appearance-none font-bold cursor-pointer min-w-[140px]"
                    >
                      <option value="All">{t("all_status")}</option>
                      <option value="available">{t("available")}</option>
                      <option value="borrowed">{t("borrowed")}</option>
                      <option value="maintenance">{t("maintenance")}</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>

            {/* Inventory Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredEquipment.map((item) => (
                <div key={item.id} className="m3-card m3-card-elevated group">
                  <div className="p-6">
                    <div className="flex justify-between items-start mb-6">
                      <span className="text-[10px] font-bold uppercase tracking-widest bg-m3-surface-variant/30 text-m3-on-surface-variant px-3 py-1.5 rounded-lg border border-m3-outline/10 shadow-sm">
                        {item.category}
                      </span>
                      <StatusBadge status={item.status} t={t} />
                    </div>

                    <h3 className="text-xl font-bold text-m3-on-surface mb-2 group-hover:text-m3-primary transition-colors line-clamp-1">
                      {item.name}
                    </h3>

                    <div className="grid grid-cols-2 gap-4 mb-6 text-xs font-bold text-m3-on-surface-variant/70">
                      <div className="bg-m3-surface rounded-xl p-3 border border-m3-outline/5">
                        <p className="uppercase tracking-widest text-[9px] mb-1 opacity-60">
                          {t("equipment_code")}
                        </p>
                        <p className="text-m3-on-surface">
                          {item.equipmentCode}
                        </p>
                      </div>
                      <div className="bg-m3-surface rounded-xl p-3 border border-m3-outline/5 text-right">
                        <p className="uppercase tracking-widest text-[9px] text-m3-primary/70 mb-1">
                          HEX ID (QR)
                        </p>
                        <p className="text-m3-primary">{item.id}</p>
                      </div>
                      {item.purchaseDate && (
                        <div className="col-span-2 bg-m3-surface rounded-xl p-3 border border-m3-outline/5">
                          <p className="uppercase tracking-widest text-[9px] mb-1 opacity-60">
                            {t("purchase_date")}
                          </p>
                          <p className="text-m3-on-surface">
                            {item.purchaseDate}
                          </p>
                        </div>
                      )}
                    </div>

                    {item.accessories && item.accessories.length > 0 && (
                      <div className="mb-6 p-4 bg-m3-primary-container/20 rounded-2xl border border-m3-primary/10">
                        <p className="text-xs font-bold text-m3-primary uppercase tracking-widest mb-3 flex items-center gap-2">
                          <Settings size={14} /> {t("accessories")}
                        </p>
                        <div className="space-y-2">
                          {item.accessories.map((acc, idx) => (
                            <div
                              key={idx}
                              className="flex justify-between items-center text-xs"
                            >
                              <span className="font-bold text-m3-on-surface">
                                {acc.name}
                              </span>
                              <span
                                className={cn(
                                  "px-2 py-0.5 rounded-full font-bold text-xs shadow-sm",
                                  acc.expiryDate &&
                                    differenceInDays(
                                      parseISO(acc.expiryDate),
                                      new Date(),
                                    ) < 30
                                    ? "bg-m3-error-container text-m3-on-error-container"
                                    : "bg-m3-secondary-container text-m3-on-secondary-container",
                                )}
                              >
                                {acc.expiryDate || t("no_expiry")}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {item.status === "borrowed" && (
                      <div className="p-4 bg-m3-secondary-container/20 border border-m3-secondary-container/10 rounded-2xl mb-4">
                        <p className="text-xs font-bold text-m3-on-secondary-container uppercase tracking-widest mb-3 opacity-70">
                          {t("borrower_info")}
                        </p>
                        <div className="space-y-3">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 bg-m3-secondary-container text-m3-on-secondary-container flex items-center justify-center rounded-full shadow-sm text-xs font-bold ring-2 ring-m3-secondary-container/30">
                              {item.currentBorrowerRank?.charAt(0) || "U"}
                            </div>
                            <div className="overflow-hidden">
                              <p className="text-sm font-bold text-m3-on-surface truncate">
                                {item.currentBorrowerName}
                              </p>
                              <p className="text-sm text-m3-on-surface-variant font-medium">
                                {(
                                  item.currentBorrowerRank || ""
                                ).toUpperCase() || "-"}{" "}
                                | {item.currentBorrowerMemberNumber || "-"}
                              </p>
                            </div>
                          </div>
                          <div className="space-y-1 pt-2 border-t border-m3-secondary-container/20">
                            <div className="flex justify-between items-center text-[10px]">
                              <span className="text-m3-on-surface-variant font-medium uppercase tracking-wider">
                                {t("duty_matter")}
                              </span>
                              <span className="font-bold text-amber-600">
                                {item.currentBorrowerDutyMatter || "-"}
                              </span>
                            </div>
                            <div className="flex justify-between items-center text-[10px]">
                              <span className="text-m3-on-surface-variant font-medium uppercase tracking-wider">
                                {t("duty_date")}
                              </span>
                              <span className="font-bold text-amber-600">
                                {item.currentBorrowerDutyDate || "-"}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                    {userProfile?.role === "admin" && (
                      <div className="absolute top-4 right-4 z-10">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveMenuId(
                              activeMenuId === item.id ? null : item.id,
                            );
                          }}
                          className="p-2 hover:bg-m3-surface-variant/30 rounded-full transition-all text-m3-on-surface-variant"
                        >
                          <MoreVertical size={20} />
                        </button>

                        {activeMenuId === item.id && (
                          <>
                            <div
                              className="fixed inset-0 z-10"
                              onClick={() => setActiveMenuId(null)}
                            />
                            <div className="absolute right-0 mt-2 w-48 rounded-[24px] bg-m3-surface-container shadow-2xl z-20 border border-m3-outline/10 p-2 animate-in fade-in zoom-in-95 duration-200">
                              <button
                                onClick={() => {
                                  setEditingEquipment(item);
                                  setShowEditModal(true);
                                  setActiveMenuId(null);
                                }}
                                className="flex items-center gap-3 px-4 py-3 text-sm font-bold text-m3-on-surface w-full text-left hover:bg-m3-surface-variant/30 rounded-2xl transition-colors"
                              >
                                <Edit size={18} className="text-blue-500" />
                                {t("edit_equipment")}
                              </button>
                              <button
                                onClick={() => {
                                  setQrData([
                                    { name: item.name, code: item.id },
                                  ]);
                                  setShowQrModal(true);
                                  setActiveMenuId(null);
                                }}
                                className="flex items-center gap-3 px-4 py-3 text-sm font-bold text-m3-on-surface w-full text-left hover:bg-m3-surface-variant/30 rounded-2xl transition-colors"
                              >
                                <QrCode size={18} className="text-m3-primary" />
                                {t("view_qr_code")}
                              </button>
                              <div className="h-px bg-m3-outline/10 my-1 mx-2" />
                              <button
                                onClick={() => {
                                  setEquipmentToDelete(item);
                                  setShowDeleteConfirm(true);
                                  setActiveMenuId(null);
                                }}
                                className="flex items-center gap-3 px-4 py-3 text-sm font-bold text-red-600 w-full text-left hover:bg-m3-surface-variant/30 rounded-2xl transition-colors"
                              >
                                <Trash2 size={18} />
                                {t("delete_equipment")}
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === "borrow" && (
          <div className="space-y-8">
            {/* Duty Information Context */}
            <DutyInfoForm
              borrowContext={borrowContext}
              setBorrowContext={setBorrowContext}
              userProfile={userProfile}
              t={t}
            />

            {selectedItemForAction &&
              selectedItemForAction.status === "available" && (
                <div
                  id="selected-item-area"
                  className="bg-m3-surface-container rounded-[32px] p-8 shadow-sm border border-m3-outline/10 animate-in zoom-in-95 duration-300 mb-6 relative overflow-hidden"
                >
                  <div className="absolute top-0 right-0 w-32 h-32 bg-m3-primary/5 rounded-full -mr-16 -mt-16 blur-2xl" />
                  <div className="flex items-center justify-between mb-8 relative z-10">
                    <div className="flex items-center gap-4">
                      <div className="w-12 h-12 bg-m3-primary text-m3-on-primary flex items-center justify-center rounded-2xl shadow-md">
                        <Package size={24} />
                      </div>
                      <div>
                        <h2 className="text-2xl font-bold tracking-tight text-m3-on-surface uppercase">
                          {selectedItemForAction.name}
                        </h2>
                        <p className="text-xs text-m3-on-surface-variant font-medium uppercase tracking-widest">
                          {selectedItemForAction.equipmentCode} | {t("ready_to_borrow")}
                        </p>
                      </div>
                    </div>
                    <button
                      onClick={() => setSelectedItemForAction(null)}
                      className="p-2 text-m3-on-surface-variant hover:bg-m3-error-container hover:text-m3-on-error-container rounded-full transition-all"
                    >
                      <X size={28} />
                    </button>
                  </div>

                  <div className="p-6 bg-m3-primary-container/20 rounded-2xl border border-m3-primary/20 text-m3-on-surface mb-8 relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
                    <div>
                      <p className="text-[10px] text-m3-primary font-bold uppercase tracking-widest mb-2 opacity-70">
                        {t("borrower_approval")}
                      </p>
                      <div className="text-lg font-bold flex items-center gap-2">
                        <span className="text-m3-primary">
                          {borrowContext.rank}
                        </span>
                        <span className="text-m3-on-surface">
                          {borrowContext.memberNumber}
                        </span>
                      </div>
                    </div>
                    <div className="h-10 w-px bg-m3-primary/10 hidden md:block" />
                    <div>
                      <p className="text-[10px] text-m3-primary font-bold uppercase tracking-widest mb-2 opacity-70">
                        {t("date_and_matter")}
                      </p>
                      <div className="text-sm font-bold flex flex-col">
                        <span>{borrowContext.dutyDate || "-"}</span>
                        <span className="text-m3-on-surface-variant">
                          {borrowContext.dutyMatter || "-"}
                        </span>
                      </div>
                    </div>
                    <div className="h-10 w-px bg-m3-primary/10 hidden md:block" />
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-green-100 text-green-700 flex items-center justify-center rounded-full">
                        <Check size={20} />
                      </div>
                      <p className="text-xs font-bold text-green-700 uppercase tracking-widest">
                        {t("verified")}
                      </p>
                    </div>
                  </div>

                  <div className="flex justify-end relative z-10">
                    <button
                      onClick={async () => {
                        const success = await handleBorrow(
                          selectedItemForAction,
                        );
                        if (success) setSelectedItemForAction(null);
                      }}
                      disabled={isLocked}
                      className="m3-button-primary px-6 md:px-10 py-4 font-bold text-base md:text-lg flex items-center gap-2 md:gap-3 disabled:opacity-30 disabled:cursor-not-allowed group shadow-lg w-full md:w-auto justify-center"
                    >
                      {t("confirm_borrow")}
                      <ArrowRight className="group-hover:translate-x-1 transition-transform" />
                    </button>
                  </div>
                </div>
              )}

            {quickActionResult && (
              <div
                className={`p-4 border-2 font-bold flex items-center gap-3 animate-in fade-in slide-in-from-top-2 duration-300 ${
                  quickActionResult.type === "success"
                    ? "bg-green-50 border-green-600 text-green-700"
                    : "bg-red-50 border-red-600 text-red-700"
                }`}
              >
                {quickActionResult.type === "success" ? (
                  <CheckCircle2 size={20} />
                ) : (
                  <AlertCircle size={20} />
                )}
                {quickActionResult.message}
              </div>
            )}

            <div className="space-y-6">
              {/* Available Items (Quick List) */}
              <div className="space-y-6">
                <div className="flex items-center justify-between border-b border-m3-outline/10 pb-4">
                  <h3 className="text-xl font-bold text-m3-on-surface tracking-tight">
                    {t("available_list")}
                  </h3>
                  <span className="bg-green-100 text-green-700 text-[10px] px-3 py-1 font-bold rounded-full shadow-sm border border-green-200 uppercase tracking-wider">
                    {equipment.filter((e) => e.status === "available").length}{" "}
                    {t("available")}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {equipment
                    .filter((e) => e.status === "available")
                    .map((item) => (
                      <div
                        key={item.id}
                        className="bg-m3-surface-container-low rounded-[24px] p-5 flex items-center justify-between group transition-all shadow-sm border border-m3-outline/5 hover:border-m3-primary/20"
                      >
                        <div className="overflow-hidden mr-4">
                          <p className="text-[10px] font-bold text-m3-on-surface-variant uppercase tracking-widest mb-0.5 opacity-60 truncate">
                            {item.equipmentCode}
                          </p>
                          <p className="font-bold text-m3-on-surface truncate">
                            {item.name}
                          </p>
                        </div>
                        <button
                          onClick={() => setSelectedItemForAction(item)}
                          className="m3-button-primary py-2 px-4 text-sm font-bold uppercase tracking-widest shadow-sm shrink-0"
                        >
                          {t("select")}
                        </button>
                      </div>
                    ))}
                  {equipment.filter((e) => e.status === "available").length ===
                    0 && (
                    <div className="col-span-full py-16 text-center border border-dashed border-m3-outline/30 rounded-[32px] text-m3-on-surface-variant font-medium text-sm">
                      <Package className="mx-auto mb-3 opacity-20" size={48} />
                      {t("no_items_available")}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === "return" && (
          <div className="space-y-8">
            <div className="bg-m3-surface-container rounded-[32px] p-8 shadow-sm border border-m3-outline/10 relative overflow-hidden">
              <div className="absolute top-0 right-0 w-32 h-32 bg-m3-primary/5 rounded-full -mr-16 -mt-16 blur-2xl" />
              <div className="flex items-center justify-between mb-8 relative z-10">
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 bg-m3-primary text-m3-on-primary flex items-center justify-center rounded-2xl shadow-md">
                    <ArrowLeftRight size={24} />
                  </div>
                  <div>
                    <h2 className="text-2xl font-bold tracking-tight text-m3-on-surface">
                      {t("nav_return")}
                    </h2>
                    <p className="text-xs text-m3-on-surface-variant font-medium uppercase tracking-widest">
                      {t("return_process")}
                    </p>
                  </div>
                </div>
                <div className="flex gap-3">
                  <button
                    onClick={() => {
                      setReturnContext({
                        rank: "",
                        memberNumber: "",
                        returnDate: new Date().toISOString().split("T")[0],
                      });
                    }}
                    className="m3-button-tonal py-2.5 px-5 text-xs font-bold flex items-center gap-2 group"
                  >
                    <RotateCcw
                      size={14}
                      className="group-hover:rotate-180 transition-transform duration-500"
                    />
                    {t("reset")}
                  </button>
                  <button
                    onClick={() => {
                      if (userProfile) {
                        setReturnContext({
                          ...returnContext,
                          rank: (userProfile.rank || "").toUpperCase(),
                          memberNumber: userProfile.memberNumber || "",
                        });
                      }
                    }}
                    className="m3-button-primary py-2.5 px-5 text-xs font-bold flex items-center gap-2"
                  >
                    <UserIcon size={14} />
                    {t("self_return")}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 relative z-10">
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-[11px] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    <Shield size={14} /> {t("rank")}
                  </label>
                  <select
                    value={returnContext.rank || ""}
                    onChange={(e) =>
                      setReturnContext({
                        ...returnContext,
                        rank: e.target.value,
                      })
                    }
                    className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-4 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all appearance-none shadow-sm"
                  >
                    <option value="">{t("select_rank")}</option>
                    {RANKS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-[11px] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    <Hash size={14} /> {t("member_number")}
                  </label>
                  <input
                    type="text"
                    value={returnContext.memberNumber || ""}
                    onChange={(e) =>
                      setReturnContext({
                        ...returnContext,
                        memberNumber: e.target.value,
                      })
                    }
                    className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-4 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all shadow-sm"
                  />
                </div>
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-[11px] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    <Calendar size={14} /> {t("return_date")}
                  </label>
                  <input
                    type="date"
                    value={returnContext.returnDate || ""}
                    onChange={(e) =>
                      setReturnContext({
                        ...returnContext,
                        returnDate: e.target.value,
                      })
                    }
                    className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-4 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all shadow-sm"
                  />
                </div>
              </div>
            </div>

            {selectedItemForAction &&
              selectedItemForAction.status === "borrowed" && (
                <div
                  id="selected-item-area"
                  className="bg-m3-surface-container rounded-[32px] p-8 shadow-sm border border-m3-outline/10 animate-in zoom-in-95 duration-300 mb-6 relative overflow-hidden"
                >
                  <div className="absolute top-0 right-0 w-32 h-32 bg-amber-500/5 rounded-full -mr-16 -mt-16 blur-2xl" />
                  <div className="flex items-center justify-between mb-8 relative z-10">
                    <div className="flex items-center gap-4">
                      <div className="w-12 h-12 bg-amber-500 text-white flex items-center justify-center rounded-2xl shadow-md">
                        <Package size={24} />
                      </div>
                      <div>
                        <h2 className="text-2xl font-bold tracking-tight text-m3-on-surface uppercase">
                          {selectedItemForAction.name}
                        </h2>
                        <p className="text-xs text-m3-on-surface-variant font-medium uppercase tracking-widest">
                          {selectedItemForAction.equipmentCode} | {t("ready_to_return")}
                        </p>
                      </div>
                    </div>
                    <button
                      onClick={() => setSelectedItemForAction(null)}
                      className="p-2 text-m3-on-surface-variant hover:bg-m3-error-container hover:text-m3-on-error-container rounded-full transition-all"
                    >
                      <X size={28} />
                    </button>
                  </div>
                  <div className="p-6 bg-m3-secondary-container/20 rounded-2xl border border-m3-secondary-container/20 text-m3-on-surface mb-8 relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
                    <div>
                      <p className="text-[10px] text-m3-on-secondary-container font-bold uppercase tracking-widest mb-2 opacity-70">
                        {t("borrowing_record")}
                      </p>
                      <div className="text-lg font-bold flex items-center gap-2">
                        <span className="text-m3-on-surface">
                          {selectedItemForAction.currentBorrowerName}
                        </span>
                        <span className="text-m3-on-surface-variant text-sm font-medium">
                          (
                          {(
                            selectedItemForAction.currentBorrowerRank || ""
                          ).toUpperCase()}{" "}
                          {selectedItemForAction.currentBorrowerMemberNumber})
                        </span>
                      </div>
                    </div>
                    <div className="h-10 w-px bg-m3-secondary-container/10 hidden md:block" />
                    {(selectedItemForAction.currentBorrowerDutyDate ||
                      selectedItemForAction.currentBorrowerDutyMatter) && (
                      <div className="flex flex-col">
                        <p className="text-[10px] text-m3-on-secondary-container font-bold uppercase tracking-widest mb-2 opacity-70">
                          {t("date_and_matter")}
                        </p>
                        <div className="text-sm font-bold flex flex-col">
                          {selectedItemForAction.currentBorrowerDutyDate && (
                            <span>
                              {selectedItemForAction.currentBorrowerDutyDate}
                            </span>
                          )}
                          {selectedItemForAction.currentBorrowerDutyMatter && (
                            <span className="text-m3-on-surface-variant">
                              {selectedItemForAction.currentBorrowerDutyMatter}
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                    <div className="h-10 w-px bg-m3-secondary-container/10 hidden md:block" />
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-amber-100 text-amber-700 flex items-center justify-center rounded-full">
                        <ArrowLeftRight size={20} />
                      </div>
                      <p className="text-xs font-bold text-amber-700 uppercase tracking-widest">
                        {t("return_check")}
                      </p>
                    </div>
                  </div>

                  <div className="flex justify-end relative z-10">
                    <button
                      onClick={() => handleReturn(selectedItemForAction)}
                      disabled={isLocked}
                      className="bg-amber-500 text-white px-10 py-4 rounded-2xl font-bold text-lg flex items-center gap-3 disabled:opacity-30 disabled:cursor-not-allowed group shadow-lg hover:bg-amber-600 transition-all w-full md:w-auto justify-center"
                    >
                      {t("confirm_return")}
                      <ArrowLeftRight className="group-hover:rotate-180 transition-transform duration-500" />
                    </button>
                  </div>
                </div>
              )}

            {quickActionResult && (
              <div
                className={`p-4 border-2 font-bold flex items-center gap-3 animate-in fade-in slide-in-from-top-2 duration-300 ${
                  quickActionResult.type === "success"
                    ? "bg-green-50 border-green-600 text-green-700"
                    : "bg-red-50 border-red-600 text-red-700"
                }`}
              >
                {quickActionResult.type === "success" ? (
                  <CheckCircle2 size={20} />
                ) : (
                  <AlertCircle size={20} />
                )}
                {quickActionResult.message}
              </div>
            )}

            <div className="space-y-6">
              <div className="flex items-center justify-between border-b border-m3-outline/10 pb-4">
                <h3 className="text-xl font-bold text-m3-on-surface tracking-tight">
                  {t("borrowed_items_list")}
                </h3>
                <span className="bg-m3-secondary-container text-m3-on-secondary-container text-[10px] px-3 py-1 font-bold rounded-full shadow-sm">
                  {
                    equipment.filter(
                      (e) =>
                        e.status === "borrowed" &&
                        (!returnContext.rank ||
                          e.currentBorrowerRank === returnContext.rank) &&
                        (!returnContext.memberNumber ||
                          e.currentBorrowerMemberNumber ===
                            returnContext.memberNumber),
                    ).length
                  }{" "}
                  ITEMS
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {equipment
                  .filter(
                    (e) =>
                      e.status === "borrowed" &&
                      returnContext.rank &&
                      e.currentBorrowerRank === returnContext.rank &&
                      returnContext.memberNumber &&
                      e.currentBorrowerMemberNumber ===
                        returnContext.memberNumber,
                  )
                  .map((item) => (
                    <div
                      key={item.id}
                      className="bg-m3-surface-container-low rounded-[24px] p-6 group transition-all shadow-sm border border-m3-outline/5"
                    >
                      <div className="flex justify-between items-start mb-4">
                        <span className="text-[10px] font-bold text-m3-on-surface-variant bg-m3-surface-variant/30 px-2.5 py-1 rounded-lg border border-m3-outline/10 uppercase tracking-wider">
                          {item.equipmentCode}
                        </span>
                        <Package size={18} className="text-m3-primary/30" />
                      </div>
                      <h4 className="font-bold text-m3-on-surface mb-1 truncate">
                        {item.name}
                      </h4>
                      <p className="text-[10px] text-m3-on-surface-variant font-medium mb-4">
                        {item.currentBorrowerName} (
                        {(item.currentBorrowerRank || "").toUpperCase()}{" "}
                        {item.currentBorrowerMemberNumber})
                      </p>

                      {(item.currentBorrowerDutyDate ||
                        item.currentBorrowerDutyMatter) && (
                        <div className="mb-4 space-y-1.5 pt-3 border-t border-m3-outline/5">
                          {item.currentBorrowerDutyDate && (
                            <div className="flex items-center gap-2 text-[10px] font-bold text-m3-on-surface-variant">
                              <Calendar size={12} className="opacity-50" />
                              <span>{item.currentBorrowerDutyDate}</span>
                            </div>
                          )}
                          {item.currentBorrowerDutyMatter && (
                            <div className="flex items-center gap-2 text-[10px] font-bold text-amber-600">
                              <FileText size={12} className="opacity-50" />
                              <span className="truncate">
                                {item.currentBorrowerDutyMatter}
                              </span>
                            </div>
                          )}
                        </div>
                      )}

                      <button
                        onClick={() => handleReturn(item)}
                        className="m3-button-tonal w-full py-2.5 text-sm font-bold uppercase tracking-wider flex items-center justify-center gap-2"
                      >
                        <ArrowLeftRight size={14} />
                        歸還裝備 Return
                      </button>
                    </div>
                  ))}
                {(!returnContext.rank || !returnContext.memberNumber) && (
                  <div className="col-span-full py-12 text-center border-2 border-dashed border-gray-300 text-gray-400 font-mono text-sm uppercase">
                    請輸入階級及隊員編號以查詢借用中的裝備
                  </div>
                )}
                {returnContext.rank &&
                  returnContext.memberNumber &&
                  equipment.filter(
                    (e) =>
                      e.status === "borrowed" &&
                      e.currentBorrowerRank === returnContext.rank &&
                      e.currentBorrowerMemberNumber ===
                        returnContext.memberNumber,
                  ).length === 0 && (
                    <div className="col-span-full py-12 text-center border-2 border-dashed border-gray-300 text-gray-400 font-mono text-sm uppercase">
                      該隊員目前沒有借用中的裝備
                    </div>
                  )}
              </div>
            </div>
          </div>
        )}

        {activeTab === "qr-scan" && (
          <div className="space-y-8">
            <DutyInfoForm
              borrowContext={borrowContext}
              setBorrowContext={setBorrowContext}
              userProfile={userProfile}
              t={t}
            />

            <div className="bg-m3-surface-container rounded-[32px] p-8 shadow-sm border border-m3-outline/10 relative overflow-hidden">
              <div className="absolute top-0 right-0 w-32 h-32 bg-m3-primary/5 rounded-full -mr-16 -mt-16 blur-2xl" />
              <div className="flex items-center gap-4 mb-8 relative z-10">
                <div className="w-12 h-12 bg-m3-primary text-m3-on-primary flex items-center justify-center rounded-2xl shadow-md">
                  <Camera size={24} />
                </div>
                <div>
                  <h2 className="text-2xl font-bold tracking-tight text-m3-on-surface">
                    {t("nav_qr")}
                  </h2>
                  <p className="text-xs text-m3-on-surface-variant font-medium uppercase tracking-widest">
                    {t("scan_qr_code")}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-8 relative z-10">
                <div className="space-y-4">
                  <div
                    id="qr-reader"
                    className="bg-black text-white overflow-hidden rounded-[24px] border-4 border-m3-outline/10 shadow-lg aspect-video md:aspect-square flex items-center justify-center"
                  >
                    {/* QR reader will be initialized here */}
                  </div>
                  <p className="text-xs font-bold text-m3-on-surface-variant text-center uppercase tracking-widest bg-m3-surface-variant/20 py-2 rounded-xl">
                    {t("scan_instruction")}
                  </p>
                </div>

                <div className="space-y-6">
                  {scannedItem ? (
                    <div className="bg-m3-surface-container-low rounded-[32px] p-8 space-y-6 animate-in zoom-in-95 duration-500 relative overflow-hidden flex flex-col h-full shadow-sm border border-m3-outline/10">
                      <div className="absolute top-0 right-0 w-24 h-24 bg-m3-primary/5 rounded-full -mr-12 -mt-12 blur-xl" />
                      <div className="flex justify-between items-start relative z-10">
                        <div className="space-y-1">
                          <p className="text-[10px] font-bold text-m3-on-surface-variant bg-m3-surface-variant/30 px-2.5 py-1 rounded-lg border border-m3-outline/10 uppercase tracking-widest mb-2 inline-block">
                            {scannedItem.equipmentCode}
                          </p>
                          <h3 className="text-2xl font-bold text-m3-on-surface tracking-tight uppercase leading-tight">
                            {scannedItem.name}
                          </h3>
                          <div className="flex items-center gap-3 mt-3">
                            <span className="text-[10px] font-bold bg-m3-secondary-container text-m3-on-secondary-container px-2 py-1 rounded-full shadow-sm">
                              {t("equipment_id")}: {scannedItem.id}
                            </span>
                            <p className="text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider">
                              {scannedItem.category}
                            </p>
                          </div>
                        </div>
                        <div
                          className={cn(
                            "px-4 py-2 rounded-2xl text-[11px] font-bold uppercase tracking-widest shadow-sm",
                            scannedItem.status === "available"
                              ? "bg-green-100 text-green-700"
                              : "bg-amber-100 text-amber-700",
                          )}
                        >
                          {scannedItem.status === "available"
                            ? t("available")
                            : t("borrowed")}
                        </div>
                      </div>

                      {scannedItem.accessories &&
                        scannedItem.accessories.length > 0 && (
                          <div className="p-4 bg-m3-secondary-container/10 border border-m3-secondary-container/20 rounded-2xl relative z-10">
                            <p className="text-[10px] font-bold text-m3-on-secondary-container uppercase tracking-widest mb-4 flex items-center gap-2 opacity-70">
                              <Settings size={14} /> {t("accessories_and_expiry")}
                            </p>
                            <div className="space-y-2">
                              {scannedItem.accessories.map((acc, idx) => (
                                <div
                                  key={idx}
                                  className="flex justify-between items-center text-xs font-bold border-b border-m3-outline/5 pb-2 last:border-0 last:pb-0"
                                >
                                  <span className="text-m3-on-surface">
                                    {acc.name}
                                  </span>
                                  <span
                                    className={cn(
                                      "px-2 py-0.5 rounded-lg font-bold text-[10px]",
                                      acc.expiryDate &&
                                        differenceInDays(
                                          parseISO(acc.expiryDate),
                                          new Date(),
                                        ) < 30
                                        ? "bg-m3-error-container text-m3-on-error-container"
                                        : "bg-m3-primary-container text-m3-on-primary-container",
                                    )}
                                  >
                                    {acc.expiryDate || t("no_expiry")}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                      <div className="mt-auto pt-4 relative z-10">
                        {scannedItem.status === "available" ? (
                            <button
                              onClick={() => handleBorrow(scannedItem)}
                              className="m3-button-primary w-full py-4 font-bold uppercase tracking-widest shadow-lg flex items-center justify-center gap-3 group"
                            >
                              {t("select_to_borrow")}
                              <ArrowRight className="group-hover:translate-x-1 transition-transform" />
                            </button>
                        ) : (
                          <div className="space-y-4">
                            <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl text-amber-800 text-sm font-bold flex flex-col gap-2">
                              <div className="flex items-center gap-2">
                                <UserIcon size={16} />
                                <span>
                                  {t("borrowed_by", { name: scannedItem.currentBorrowerName })} (
                                  {(
                                    scannedItem.currentBorrowerRank || ""
                                  ).toUpperCase()}{" "}
                                  {scannedItem.currentBorrowerMemberNumber})
                                </span>
                              </div>
                              {(scannedItem.currentBorrowerDutyDate ||
                                scannedItem.currentBorrowerDutyMatter) && (
                                <div className="text-[10px] opacity-70 border-t border-amber-200/50 pt-2 flex flex-col gap-1">
                                  {scannedItem.currentBorrowerDutyDate && (
                                    <div className="flex items-center gap-1">
                                      <Calendar size={10} /> {t("duty_date_label")}:{" "}
                                      {scannedItem.currentBorrowerDutyDate}
                                    </div>
                                  )}
                                  {scannedItem.currentBorrowerDutyMatter && (
                                    <div className="flex items-center gap-1">
                                      <FileText size={10} /> {t("duty_matter_label")}:{" "}
                                      {scannedItem.currentBorrowerDutyMatter}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                            {(scannedItem.currentBorrowerId === user?.uid ||
                              userProfile?.role === "admin") && (
                              <button
                                onClick={() => {
                                  setSelectedItemForAction(scannedItem);
                                  setActiveTab("return");
                                  // Scroll to the selected item area
                                  setTimeout(() => {
                                    const el =
                                      document.getElementById(
                                        "selected-item-area",
                                      );
                                    if (el)
                                      el.scrollIntoView({ behavior: "smooth" });
                                  }, 100);
                                }}
                                className="m3-button-tonal w-full py-4 font-bold uppercase tracking-widest shadow-md flex items-center justify-center gap-3 group border-none"
                              >
                                {t("return_voucher_label")}
                                <ArrowLeftRight className="group-hover:rotate-180 transition-transform duration-500" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="h-full flex flex-col items-center justify-center border-2 border-dashed border-m3-outline/20 rounded-[32px] p-12 text-center bg-m3-surface/30">
                      <div className="w-20 h-20 bg-m3-surface-container-high rounded-full flex items-center justify-center mb-6 shadow-inner">
                        <QrCode
                          size={40}
                          className="text-m3-on-surface-variant opacity-40"
                        />
                      </div>
                      <div>
                        <p className="font-bold text-m3-on-surface-variant uppercase tracking-widest text-lg mb-2">
                          {t("waiting_scan")}
                        </p>
                        <p className="text-xs text-m3-on-surface-variant font-medium uppercase tracking-[0.2em] opacity-60">
                          {t("scan_qr_details")}
                        </p>
                      </div>
                    </div>
                  )}

                  {quickActionResult && (
                    <div
                      className={cn(
                        "p-5 rounded-2xl font-bold text-sm animate-in fade-in slide-in-from-top-4 duration-500 shadow-md border",
                        quickActionResult.type === "success"
                          ? "bg-green-50 border-green-200 text-green-700"
                          : "bg-m3-error-container border-m3-error/20 text-m3-on-error-container",
                      )}
                    >
                      {quickActionResult.message}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === "extend" && (
          <div className="space-y-8">
            {/* Identity Verification */}
            <div className="bg-m3-surface-container rounded-[32px] p-8 shadow-sm border border-m3-outline/10 relative overflow-hidden">
              <div className="absolute top-0 right-0 w-32 h-32 bg-m3-primary/5 rounded-full -mr-16 -mt-16 blur-2xl" />
              <div className="flex items-center justify-between mb-8 relative z-10">
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 bg-m3-primary text-m3-on-primary flex items-center justify-center rounded-2xl shadow-md">
                    <UserIcon size={24} />
                  </div>
                  <div>
                    <h2 className="text-2xl font-bold tracking-tight text-m3-on-surface">
                      {t("verification_to_extend")}
                    </h2>
                    <p className="text-xs text-m3-on-surface-variant font-medium uppercase tracking-widest">
                      {t("verify_identity_to_extend")}
                    </p>
                  </div>
                </div>
                <div className="flex gap-3">
                  <button
                    onClick={() => {
                      setExtendContext({
                        rank: "",
                        memberNumber: "",
                        newDutyDate: new Date().toISOString().split("T")[0],
                        newDutyMatter: "",
                      });
                    }}
                    className="m3-button-tonal py-2.5 px-5 text-xs font-bold flex items-center gap-2 group"
                  >
                    <RotateCcw
                      size={14}
                      className="group-hover:rotate-180 transition-transform duration-500"
                    />
                    {t("reset")}
                  </button>
                  <button
                    onClick={() => {
                      if (userProfile) {
                        setExtendContext({
                          ...extendContext,
                          rank: (userProfile.rank || "").toUpperCase(),
                          memberNumber: userProfile.memberNumber || "",
                        });
                      }
                    }}
                    className="m3-button-primary py-2.5 px-5 text-xs font-bold flex items-center gap-2"
                  >
                    <UserIcon size={14} />
                    {t("fill_myself")}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 relative z-10">
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-[11px] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    <Shield size={14} /> {t("rank")}
                  </label>
                  <select
                    value={extendContext.rank || ""}
                    onChange={(e) =>
                      setExtendContext({
                        ...extendContext,
                        rank: e.target.value,
                      })
                    }
                    className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-4 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all appearance-none shadow-sm"
                  >
                    <option value="">{t("select_rank")}</option>
                    {RANKS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-[11px] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    <Hash size={14} /> {t("member_no")}
                  </label>
                  <input
                    type="text"
                    value={extendContext.memberNumber || ""}
                    onChange={(e) =>
                      setExtendContext({
                        ...extendContext,
                        memberNumber: e.target.value,
                      })
                    }
                    className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-4 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all shadow-sm"
                  />
                </div>
              </div>
            </div>

            {/* Extension Details */}
            <div className="bg-m3-surface-container rounded-[32px] p-8 shadow-sm border border-m3-outline/10 relative overflow-hidden">
              <div className="absolute top-0 right-0 w-32 h-32 bg-amber-500/5 rounded-full -mr-16 -mt-16 blur-2xl" />
              <div className="flex items-center gap-4 mb-8 relative z-10">
                <div className="w-12 h-12 bg-amber-500 text-white flex items-center justify-center rounded-2xl shadow-md">
                  <Clock size={24} />
                </div>
                <div>
                    <h2 className="text-2xl font-bold tracking-tight text-m3-on-surface">
                      {t("extend_details")}
                    </h2>
                    <p className="text-xs text-m3-on-surface-variant font-medium uppercase tracking-widest">
                      {t("extend_details_subtitle")}
                    </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 relative z-10">
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-[11px] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    <Calendar size={14} /> {t("new_duty_date_label")}
                  </label>
                  <input
                    type="date"
                    value={extendContext.newDutyDate || ""}
                    onChange={(e) =>
                      setExtendContext({
                        ...extendContext,
                        newDutyDate: e.target.value,
                      })
                    }
                    className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-4 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all shadow-sm"
                  />
                </div>
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-[11px] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    <FileText size={14} /> {t("new_duty_matter_label")}
                  </label>
                  <input
                    type="text"
                    value={extendContext.newDutyMatter || ""}
                    onChange={(e) =>
                      setExtendContext({
                        ...extendContext,
                        newDutyMatter: e.target.value,
                      })
                    }
                    placeholder={t("extend_duty_placeholder")}
                    className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-4 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all shadow-sm"
                  />
                </div>
              </div>
            </div>

            {/* Borrowed Items for Extension */}
            <div className="space-y-6">
              <div className="flex items-center justify-between border-b border-m3-outline/10 pb-4">
                  <h3 className="text-xl font-bold text-m3-on-surface tracking-tight">
                  {t("renewable_list")}
                </h3>
                <span className="bg-m3-secondary-container text-m3-on-secondary-container text-[10px] px-3 py-1 font-bold rounded-full shadow-sm uppercase tracking-wider">
                  {t("items_count", {
                    count: records.filter(
                      (r) =>
                        r.status === "borrowed" &&
                        r.rank === extendContext.rank &&
                        r.memberNumber === extendContext.memberNumber,
                    ).length,
                  })}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {records
                  .filter(
                    (r) =>
                      r.status === "borrowed" &&
                      r.rank === extendContext.rank &&
                      r.memberNumber === extendContext.memberNumber,
                  )
                  .map((record) => (
                    <div
                      key={record.id}
                      className="bg-m3-surface-container-low rounded-[32px] p-6 group transition-all flex flex-col justify-between shadow-sm hover:shadow-md border border-m3-outline/5 relative overflow-hidden"
                    >
                      <div className="absolute top-0 right-0 w-16 h-16 bg-m3-primary/5 rounded-full -mr-8 -mt-8 blur-xl opacity-0 group-hover:opacity-100 transition-opacity" />
                      <div className="relative z-10">
                        <div className="flex justify-between items-start mb-4">
                          <span className="text-[10px] font-bold text-m3-on-surface-variant bg-m3-surface-variant/30 px-2.5 py-1 rounded-lg border border-m3-outline/10 uppercase tracking-widest">
                            {equipment.find((e) => e.id === record.equipmentId)
                              ?.equipmentCode || t("unknown")}
                          </span>
                          <Package
                            size={18}
                            className="text-m3-primary opacity-20"
                          />
                        </div>
                        <h4 className="text-lg font-bold text-m3-on-surface mb-3 truncate">
                          {record.equipmentName}
                        </h4>
                        <div className="space-y-2 p-3 bg-m3-surface/50 rounded-xl border border-m3-outline/5 text-xs font-bold text-m3-on-surface-variant">
                          <p className="flex items-center gap-2">
                            <Calendar size={12} className="opacity-40" />{" "}
                            {record.dutyDate}
                          </p>
                          <p className="flex items-center gap-2">
                            <FileText size={12} className="opacity-40" />{" "}
                            {record.dutyMatter}
                          </p>
                        </div>
                      </div>
                      <button
                        onClick={() => handleExtend(record)}
                        disabled={isLocked}
                        className="m3-button-primary w-full py-3 mt-6 font-bold uppercase tracking-widest shadow-md flex items-center justify-center gap-2 disabled:opacity-30 disabled:cursor-not-allowed group transition-all"
                      >
                        {t("extend_action")}
                        <Clock
                          size={16}
                          className="group-hover:rotate-12 transition-transform"
                        />
                      </button>
                    </div>
                  ))}

                {extendContext.rank &&
                  extendContext.memberNumber &&
                  records.filter(
                    (r) =>
                      r.status === "borrowed" &&
                      r.rank === extendContext.rank &&
                      r.memberNumber === extendContext.memberNumber,
                  ).length === 0 && (
                    <div className="col-span-full py-16 text-center border border-dashed border-m3-outline/30 rounded-[32px] text-m3-on-surface-variant font-medium text-sm">
                      <Search className="mx-auto mb-3 opacity-20" size={48} />
                      {t("no_items_found_member")}
                    </div>
                  )}

                {(!extendContext.rank || !extendContext.memberNumber) && (
                  <div className="col-span-full py-16 text-center border border-dashed border-m3-outline/30 rounded-[32px] text-m3-on-surface-variant font-medium text-sm">
                    <UserIcon className="mx-auto mb-3 opacity-20" size={48} />
                    {t("enter_credentials_load")}
                  </div>
                )}
              </div>
            </div>

            {quickActionResult && (
              <div
                className={cn(
                  "p-5 rounded-2xl font-bold text-sm animate-in fade-in slide-in-from-bottom-4 duration-500 shadow-md border",
                  quickActionResult.type === "success"
                    ? "bg-green-50 border-green-200 text-green-700"
                    : "bg-m3-error-container border-m3-error/20 text-m3-on-error-container",
                )}
              >
                {quickActionResult.message}
              </div>
            )}
          </div>
        )}

        {activeTab === "exchange" && (
          <div className="space-y-8">
            {/* Step 1: Original Borrower */}
            <div className="bg-m3-surface-container rounded-[32px] p-8 shadow-sm border border-m3-outline/10 relative overflow-hidden">
              <div className="absolute top-0 right-0 w-32 h-32 bg-m3-primary/5 rounded-full -mr-16 -mt-16 blur-2xl" />
              <div className="flex items-center justify-between mb-8 relative z-10">
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 bg-m3-primary text-m3-on-primary flex items-center justify-center rounded-2xl shadow-md">
                    <UserIcon size={24} />
                  </div>
                  <div>
                    <h2 className="text-2xl font-bold tracking-tight text-m3-on-surface">
                      {t("original_borrower")}
                    </h2>
                    <p className="text-xs text-m3-on-surface-variant font-medium uppercase tracking-widest">
                      {t("original_borrower_info")}
                    </p>
                  </div>
                </div>
                <div className="flex gap-3">
                  <button
                    onClick={() => {
                      setExchangeContext({
                        ...exchangeContext,
                        originalRank: "",
                        originalMemberNumber: "",
                      });
                    }}
                    className="m3-button-tonal py-2.5 px-5 text-xs font-bold flex items-center gap-2 group"
                  >
                    <RotateCcw
                      size={14}
                      className="group-hover:rotate-180 transition-transform duration-500"
                    />
                    {t("reset")}
                  </button>
                  <button
                    onClick={() => {
                      if (userProfile) {
                        setExchangeContext({
                          ...exchangeContext,
                          originalRank: (userProfile.rank || "").toUpperCase(),
                          originalMemberNumber: userProfile.memberNumber || "",
                        });
                      }
                    }}
                    className="m3-button-primary py-2.5 px-5 text-xs font-bold flex items-center gap-2"
                  >
                    <UserIcon size={14} />
                    {t("fill_myself_borrower")}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 items-end relative z-10">
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-[11px] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    <Shield size={14} /> {t("rank")}
                  </label>
                  <select
                    value={exchangeContext.originalRank || ""}
                    onChange={(e) =>
                      setExchangeContext({
                        ...exchangeContext,
                        originalRank: e.target.value,
                      })
                    }
                    className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-4 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all appearance-none shadow-sm"
                  >
                    <option value="">{t("select_rank")}</option>
                    {RANKS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-2">
                  <label className="flex items-center gap-2 text-[11px] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    <Hash size={14} /> {t("member_no")}
                  </label>
                  <input
                    type="text"
                    value={exchangeContext.originalMemberNumber || ""}
                    onChange={(e) =>
                      setExchangeContext({
                        ...exchangeContext,
                        originalMemberNumber: e.target.value,
                      })
                    }
                    className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-4 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all shadow-sm"
                  />
                </div>
                <button
                  onClick={searchExchangeItems}
                  className="m3-button-primary py-4 px-6 font-bold uppercase tracking-widest text-xs flex items-center justify-center gap-2"
                >
                  <Search size={16} />
                  {t("load_items")}
                </button>
              </div>

              {exchangeOriginalBorrowerItems.length > 0 && (
                <div className="mt-10 pt-8 border-t border-m3-outline/10 relative z-10">
                  <h3 className="text-sm font-bold text-m3-on-surface uppercase tracking-widest mb-6 flex items-center gap-3">
                    <Package size={18} className="text-m3-primary" />{" "}
                    {t("select_exchange_items")}
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {exchangeOriginalBorrowerItems.map((item) => (
                      <div
                        key={item.id}
                        onClick={() => {
                          if (selectedExchangeItems.includes(item.id)) {
                            setSelectedExchangeItems(
                              selectedExchangeItems.filter(
                                (id) => id !== item.id,
                              ),
                            );
                          } else {
                            setSelectedExchangeItems([
                              ...selectedExchangeItems,
                              item.id,
                            ]);
                          }
                        }}
                        className={cn(
                          "rounded-[24px] p-5 cursor-pointer transition-all flex items-center justify-between group relative overflow-hidden",
                          selectedExchangeItems.includes(item.id)
                            ? "bg-m3-primary text-m3-on-primary ring-4 ring-m3-primary/20 shadow-lg"
                            : "bg-m3-surface-container border border-m3-outline/10 hover:border-m3-primary shadow-sm",
                        )}
                      >
                        <div className="overflow-hidden mr-4">
                          <p
                            className={cn(
                              "text-[10px] font-bold uppercase tracking-widest mb-1 opacity-60 truncate",
                              selectedExchangeItems.includes(item.id)
                                ? "text-m3-on-primary"
                                : "text-m3-on-surface-variant",
                            )}
                          >
                            {item.equipmentCode}
                          </p>
                          <p className="font-bold uppercase truncate">
                            {item.name}
                          </p>
                          {(item.currentBorrowerDutyDate ||
                            item.currentBorrowerDutyMatter) && (
                            <div
                              className={cn(
                                "mt-2 text-[9px] font-bold uppercase opacity-70",
                                selectedExchangeItems.includes(item.id)
                                  ? "text-m3-on-primary"
                                  : "text-m3-on-surface-variant",
                              )}
                            >
                              {item.currentBorrowerDutyDate && (
                                <span className="flex items-center gap-1">
                                  <Calendar size={8} />{" "}
                                  {item.currentBorrowerDutyDate}
                                </span>
                              )}
                              {item.currentBorrowerDutyMatter && (
                                <span className="flex items-center gap-1 mt-0.5">
                                  <FileText size={8} />{" "}
                                  {item.currentBorrowerDutyMatter}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                        {selectedExchangeItems.includes(item.id) && (
                          <div className="w-8 h-8 bg-m3-on-primary text-m3-primary rounded-full flex items-center justify-center shadow-md">
                            <Check size={18} />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Step 2: Receiver */}
            {exchangeOriginalBorrowerItems.length > 0 && (
              <div className="bg-m3-surface-container rounded-[32px] p-8 shadow-sm border border-m3-outline/10 relative overflow-hidden">
                <div className="absolute top-0 right-0 w-32 h-32 bg-amber-500/5 rounded-full -mr-16 -mt-16 blur-2xl" />
                <div className="flex items-center justify-between mb-8 relative z-10">
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 bg-amber-500 text-white flex items-center justify-center rounded-2xl shadow-md">
                      <ArrowRightLeft size={24} />
                    </div>
                    <div>
                    <h2 className="text-2xl font-bold tracking-tight text-m3-on-surface">
                      {t("receiver_party")}
                    </h2>
                    <p className="text-xs text-m3-on-surface-variant font-medium uppercase tracking-widest">
                      {t("receiver_info")}
                    </p>
                    </div>
                  </div>
                  <div className="flex gap-3">
                    <button
                      onClick={() => {
                        setExchangeContext({
                          ...exchangeContext,
                          receiverRank: "",
                          receiverMemberNumber: "",
                        });
                      }}
                      className="m3-button-tonal py-2.5 px-5 text-xs font-bold flex items-center gap-2 group"
                    >
                      <RotateCcw
                        size={14}
                        className="group-hover:rotate-180 transition-transform duration-500"
                      />
                      {t("reset")}
                    </button>
                    <button
                      onClick={() => {
                        if (userProfile) {
                          setExchangeContext({
                            ...exchangeContext,
                            receiverRank: (
                              userProfile.rank || ""
                            ).toUpperCase(),
                            receiverMemberNumber:
                              userProfile.memberNumber || "",
                          });
                        }
                      }}
                      className="m3-button-primary py-2.5 px-5 text-xs font-bold flex items-center gap-2"
                    >
                      <UserIcon size={14} />
                      {t("fill_myself_receiver")}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 mb-10 relative z-10">
                  <div className="space-y-2">
                    <label className="flex items-center gap-2 text-[11px] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                      <Shield size={14} /> {t("rank")}
                    </label>
                    <select
                      value={exchangeContext.receiverRank || ""}
                      onChange={(e) =>
                        setExchangeContext({
                          ...exchangeContext,
                          receiverRank: e.target.value,
                        })
                      }
                      className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-4 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all appearance-none shadow-sm"
                    >
                      <option value="">{t("select_rank")}</option>
                      {RANKS.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-2">
                    <label className="flex items-center gap-2 text-[11px] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                      <Hash size={14} /> {t("member_no")}
                    </label>
                    <input
                      type="text"
                      value={exchangeContext.receiverMemberNumber || ""}
                      onChange={(e) =>
                        setExchangeContext({
                          ...exchangeContext,
                          receiverMemberNumber: e.target.value,
                        })
                      }
                      className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-4 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all shadow-sm"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="flex items-center gap-2 text-[11px] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                      <Calendar size={14} /> {t("duty_date")}
                    </label>
                    <input
                      type="date"
                      value={exchangeContext.dutyDate || ""}
                      onChange={(e) =>
                        setExchangeContext({
                          ...exchangeContext,
                          dutyDate: e.target.value,
                        })
                      }
                      className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-4 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all shadow-sm"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="flex items-center gap-2 text-[11px] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                      <FileText size={14} /> {t("duty_matter")}
                    </label>
                    <input
                      type="text"
                      value={exchangeContext.dutyMatter || ""}
                      onChange={(e) =>
                        setExchangeContext({
                          ...exchangeContext,
                          dutyMatter: e.target.value,
                        })
                      }
                      placeholder={t("duty_placeholder")}
                      className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-4 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all shadow-sm"
                    />
                  </div>
                </div>

                <div className="flex justify-end relative z-10">
                  <button
                    onClick={handleExchange}
                    disabled={isLocked || selectedExchangeItems.length === 0}
                    className="m3-button-primary px-10 py-5 font-bold text-lg flex items-center gap-3 disabled:opacity-30 disabled:cursor-not-allowed group shadow-lg w-full md:w-auto justify-center bg-amber-500 hover:bg-amber-600 border-none"
                  >
                    {t("confirm_exchange_action")}
                    <ArrowRightLeft className="group-hover:rotate-180 transition-transform duration-500" />
                  </button>
                </div>
              </div>
            )}

            {quickActionResult && (
              <div
                className={cn(
                  "p-4 border-2 font-bold text-sm animate-in fade-in duration-300",
                  quickActionResult.type === "success"
                    ? "bg-green-50 border-green-600 text-green-700"
                    : "bg-red-50 border-red-600 text-red-700",
                )}
              >
                {quickActionResult.message}
              </div>
            )}
          </div>
        )}

        {activeTab === "feedback" && (
          <FeedbackForm user={user} userProfile={userProfile} t={t} />
        )}

        {activeTab === "admin" && userProfile?.role === "admin" && (
          <AdminPanel 
            user={user}
            userProfile={userProfile}
            users={users}
            equipment={equipment}
            activeMenuId={activeMenuId}
            isImporting={isImporting}
            isLocked={isLocked}
            t={t}
            setActiveTab={setActiveTab}
            logout={logout}
            setActiveMenuId={setActiveMenuId}
            setShowAddUserModal={setShowAddUserModal}
            setSelectedBulkUserIds={setSelectedBulkUserIds}
            setShowBulkPasswordModal={setShowBulkPasswordModal}
            setEditingUser={setEditingUser}
            setShowEditUserModal={setShowEditUserModal}
            handleAmendUserPassword={handleAmendUserPassword}
            handleToggleUserStatus={handleToggleUserStatus}
            toggleUserRole={toggleUserRole}
            handleMigrateEquipmentIDs={handleMigrateEquipmentIDs}
            handleBatchQrCodes={handleBatchQrCodes}
            setQrData={setQrData}
            setShowQrModal={setShowQrModal}
            setEditingEquipment={setEditingEquipment}
            setShowEditModal={setShowEditModal}
            setShowAddModal={setShowAddModal}
            deleteEquipment={deleteEquipment}
            setIsImporting={setIsImporting}
            formatDateTime={formatDateTime}
            handleImportCSV={handleImportCSV}
          />
        )}

        {activeTab === "history" && userProfile?.role === "admin" && (
          <div className="bg-m3-surface-container rounded-[32px] shadow-sm border border-m3-outline/10">
            <div className="md:hidden space-y-4 p-4">
              {records.map((record) => (
                <div
                  key={record.id}
                  className="bg-m3-surface border border-m3-outline/10 rounded-[24px] p-5 shadow-sm"
                >
                  <div className="flex justify-between items-start mb-4">
                    <div className="font-bold text-lg text-m3-on-surface">
                      {record.equipmentName}
                    </div>
                    <span
                      className={cn(
                        "px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider",
                        record.status === "borrowed"
                          ? "bg-amber-100 text-amber-700"
                          : "bg-green-100 text-green-700",
                      )}
                    >
                      {record.status === "borrowed" ? t("borrowing_status_label") : t("returned_status_label")}
                    </span>
                  </div>
                  <div className="space-y-3">
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-m3-on-surface-variant opacity-60 font-bold uppercase tracking-widest">
                        Borrower
                      </span>
                      <span className="font-bold text-m3-on-surface">
                        {record.borrowerName} ({record.memberNumber})
                      </span>
                    </div>
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-m3-on-surface-variant opacity-60 font-bold uppercase tracking-widest">
                        Rank
                      </span>
                      <span className="bg-m3-secondary-container text-m3-on-secondary-container px-2 py-0.5 rounded text-[9px] font-black uppercase">
                        {record.rank}
                      </span>
                    </div>
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-m3-on-surface-variant opacity-60 font-bold uppercase tracking-widest">
                        Duty
                      </span>
                      <span className="font-bold text-m3-on-surface">
                        {record.dutyMatter || "-"}
                      </span>
                    </div>
                    <div className="pt-3 border-t border-m3-outline/5 flex justify-between items-center text-[10px]">
                      <span className="text-m3-on-surface-variant/40 font-bold uppercase tracking-widest">
                        Date / Time
                      </span>
                      <span className="font-mono font-bold text-m3-on-surface-variant">
                        {formatDateTime(record.borrowDate)}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
              {records.length === 0 && (
                <div className="py-20 text-center">
                  <History
                    size={48}
                    className="mx-auto text-m3-on-surface-variant/10 mb-4"
                  />
                  <p className="text-m3-on-surface-variant/40 font-bold tracking-tight">
                    {t("no_records_found")}
                  </p>
                </div>
              )}
            </div>

            <div className="hidden md:block overflow-x-auto relative rounded-t-[32px]">
              <div className="absolute top-0 right-0 w-32 h-32 bg-m3-primary/5 rounded-full -mr-16 -mt-16 blur-2xl pointer-events-none" />
              <table className="w-full text-left border-collapse relative z-10">
                <thead>
                  <tr className="bg-m3-surface-container-highest/50 text-m3-on-surface-variant font-bold text-xs uppercase tracking-[0.15em]">
                    <th className="px-6 py-5">{t("item_header")}</th>
                    <th className="px-6 py-5">{t("borrower_header")}</th>
                    <th className="px-6 py-5">{t("rank_header")}</th>
                    <th className="px-6 py-5">{t("duty_header")}</th>
                    <th className="px-6 py-5">{t("date_header")}</th>
                    <th className="px-6 py-5 text-right w-32">{t("status_header")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-m3-outline/10 text-m3-on-surface">
                  {records.map((record) => (
                    <tr
                      key={record.id}
                      className="hover:bg-m3-surface-variant/5 transition-colors group"
                    >
                      <td className="px-6 py-4">
                        <div className="font-bold text-m3-on-surface">
                          {record.equipmentName}
                        </div>
                      </td>
                      <td className="px-6 py-4 font-medium">
                        {record.borrowerName} ({record.memberNumber})
                      </td>
                      <td className="px-6 py-4">
                        <span className="bg-m3-secondary-container text-m3-on-secondary-container px-2 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider">
                          {record.rank}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-sm">
                        {record.dutyMatter || "-"}
                      </td>
                      <td className="px-6 py-4 text-sm">
                        {formatDateTime(record.borrowDate)}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <span
                          className={cn(
                            "px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider",
                            record.status === "borrowed"
                              ? "bg-amber-100 text-amber-700"
                              : "bg-green-100 text-green-700",
                          )}
                        >
                          {record.status === "borrowed" ? t("borrowing_status_label") : t("returned_status_label")}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {records.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-6 py-20 text-center">
                        <History
                          size={48}
                          className="mx-auto text-m3-on-surface-variant/10 mb-4"
                        />
                        <p className="text-m3-on-surface-variant/40 font-bold tracking-tight">
                          {t("no_records_found")}
                        </p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Uniform Management Tab */}
        {activeTab === "uniforms" && userProfile?.role === "admin" && (
          <div className="max-w-6xl mx-auto space-y-8 animate-in fade-in duration-500 pb-20">
            {quickActionResult && (
              <div
                className={cn(
                  "p-6 rounded-3xl border-2 flex items-center gap-4 animate-in fade-in slide-in-from-top-4 duration-300",
                  quickActionResult.type === "success"
                    ? "bg-green-50 border-green-200 text-green-700"
                    : "bg-red-50 border-red-200 text-red-700",
                )}
              >
                {quickActionResult.type === "success" ? (
                  <CheckCircle2 size={24} />
                ) : (
                  <AlertCircle size={24} />
                )}
                <p className="font-bold">{quickActionResult.message}</p>
              </div>
            )}
            {/* Voucher Header Area */}
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
              <div className="flex items-center gap-4">
                <div className="bg-m3-primary p-4 rounded-2xl shadow-lg">
                  <Shirt size={32} className="text-m3-on-primary" />
                </div>
                <div>
                  <p className="text-2xl font-bold text-m3-on-surface tracking-tight uppercase">
                    {t("uniform_management")}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-3">
                {uniformItems.length === 0 && (
                  <button
                    onClick={seedInventory}
                    className="m3-button-primary bg-amber-500 hover:bg-amber-600 border-none px-6 py-3 flex items-center gap-2"
                  >
                    <List size={18} />
                    <span>{t("init_items")}</span>
                  </button>
                )}
                <button
                  onClick={() => setShowMemberSelectModal(true)}
                  className="m3-button-tonal px-6 py-3 flex items-center gap-2"
                >
                  <Users size={18} />
                  <span>{t("members_list")}</span>
                </button>
                <button
                  onClick={() => setActiveTab("uniform-history")}
                  className="m3-button-tonal px-6 py-3 flex items-center gap-2"
                >
                  <History size={18} />
                  <span>{t("history")}</span>
                </button>
              </div>
            </div>

            {/* Member Basic info section */}
            <div className="bg-m3-surface-container rounded-[32px] p-8 shadow-sm border border-m3-outline/10 relative overflow-hidden">
              <div className="absolute top-0 right-0 w-32 h-32 bg-m3-primary/5 rounded-full -mr-16 -mt-16 blur-2xl" />
              <div className="flex items-center justify-between mb-8 relative z-10">
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 bg-m3-primary container text-m3-on-primary-container bg-m3-primary-container rounded-2xl flex items-center justify-center shadow-sm">
                    <UserIcon size={24} />
                  </div>
                  <h2 className="text-xl font-bold text-m3-on-surface">
                    {t("member_basic_info")}
                  </h2>
                </div>
                <button
                  onClick={() => setShowMemberSelectModal(true)}
                  className="text-xs font-bold text-m3-primary hover:underline flex items-center gap-1"
                >
                  {t("select_from_list")}
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-8 relative z-10">
                {/* Action Type */}
                <div className="space-y-3">
                  <label className="text-[11px] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1 flex items-center gap-2">
                    <Package size={14} /> {t("action_type")}
                  </label>
                  <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-3 lg:grid-cols-5 gap-2 p-1.5 bg-m3-surface-container-high rounded-2xl border border-m3-outline/5 shadow-inner">
                    {(
                      [
                        "issue",
                        "exchange",
                        "return",
                        "restock",
                        "reversal",
                      ] as const
                    ).map((type) => (
                      <button
                        key={type}
                        onClick={() => setUniformTransactionType(type)}
                        className={cn(
                          "py-2.5 px-2 text-[9px] font-bold rounded-xl transition-all uppercase tracking-wider text-center flex flex-col items-center justify-center gap-1",
                          uniformTransactionType === type
                            ? "bg-m3-primary text-m3-on-primary shadow-md"
                            : "text-m3-on-surface-variant hover:bg-m3-surface-container-highest",
                        )}
                      >
                        {type === "issue"
                          ? t("issue_label")
                          : type === "exchange"
                            ? t("exchange_label")
                            : type === "return"
                              ? t("return_label")
                              : type === "restock"
                                ? t("restock_label")
                                : t("reversal_label")}
                        <span className="text-[7px] opacity-70 scale-90">
                          {type.toUpperCase()}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Rank */}
                <div className="space-y-3">
                  <label className="text-[11px] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1 flex items-center gap-2">
                    <Shield size={14} /> {t("rank")}
                  </label>
                  <select
                    value={uniformVoucherState.rank || ""}
                    onChange={(e) => handleRankChange(e.target.value)}
                    className="w-full bg-m3-surface border border-m3-outline/20 focus:border-m3-primary focus:ring-1 focus:ring-m3-primary rounded-2xl px-6 py-4 font-bold transition-all outline-none shadow-sm appearance-none"
                  >
                    <option value="">{t("select_rank")}</option>
                    {RANKS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Name */}
                <div className="space-y-3">
                  <label className="text-[11px] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1 flex items-center gap-2">
                    <UserIcon size={14} /> {t("name")}
                  </label>
                  <input
                    type="text"
                    placeholder={t("full_name_placeholder")}
                    value={uniformVoucherState.name || ""}
                    onChange={(e) =>
                      setUniformVoucherState({
                        ...uniformVoucherState,
                        name: e.target.value,
                      })
                    }
                    className="w-full bg-m3-surface border border-m3-outline/20 focus:border-m3-primary focus:ring-1 focus:ring-m3-primary rounded-2xl px-6 py-4 font-bold transition-all outline-none shadow-sm"
                  />
                </div>

                {/* No */}
                <div className="space-y-3">
                  <label className="text-[11px] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1 flex items-center gap-2">
                    <Hash size={14} /> {t("member_no")}
                  </label>
                  <input
                    type="text"
                    placeholder={t("member_no_placeholder")}
                    value={uniformVoucherState.memberNo || ""}
                    onChange={(e) =>
                      setUniformVoucherState({
                        ...uniformVoucherState,
                        memberNo: e.target.value,
                      })
                    }
                    className="w-full bg-m3-surface border border-m3-outline/20 focus:border-m3-primary focus:ring-1 focus:ring-m3-primary rounded-2xl px-6 py-4 font-bold transition-all outline-none shadow-sm"
                  />
                </div>

                {/* Division */}
                <div className="space-y-3">
                  <label className="text-[11px] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    {t("division_label")}
                  </label>
                  <select
                    value={uniformVoucherState.division || "Causeway Bay Division"}
                    onChange={(e) =>
                      setUniformVoucherState({
                        ...uniformVoucherState,
                        division: e.target.value,
                      })
                    }
                    className="w-full bg-m3-surface border border-m3-outline/20 focus:border-m3-primary focus:ring-1 focus:ring-m3-primary rounded-2xl px-6 py-4 font-bold transition-all outline-none shadow-sm appearance-none"
                  >
                    <option value="Causeway Bay Division">
                      Causeway Bay Division
                    </option>
                    <option value="Other Division">Other Division</option>
                  </select>
                </div>

                {/* Gender */}
                <div className="space-y-3">
                  <label className="text-[11px] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    {t("gender_label")}
                  </label>
                  <select
                    value={uniformVoucherState.gender || "Male"}
                    onChange={(e) => handleGenderChange(e.target.value)}
                    className="w-full bg-m3-surface border border-m3-outline/20 focus:border-m3-primary focus:ring-1 focus:ring-m3-primary rounded-2xl px-6 py-4 font-bold transition-all outline-none shadow-sm appearance-none"
                  >
                    <option value="Male">{t("male")}</option>
                    <option value="Female">{t("female")}</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Master List Section */}
            {(uniformTransactionType === "exchange"
              ? [
                  {
                    title: t("return_section"),
                    prefix: "return_",
                    icon: <History size={20} />,
                  },
                  {
                    title: t("reissue_section"),
                    prefix: "issue_",
                    icon: <Shirt size={20} />,
                  },
                ]
              : [
                  {
                    title: t("master_list"),
                    prefix: "",
                    icon: <List size={20} />,
                  },
                ]
            ).map((tableConfig, configIdx, arr) => (
              <div
                key={tableConfig.prefix || "master"}
                className="bg-m3-surface-container rounded-[32px] border border-m3-outline/10 shadow-sm mb-6"
              >
                <div className="p-8 border-b border-m3-outline/5 bg-m3-surface-container-low relative rounded-t-[32px]">
                  <div className="absolute top-0 right-0 w-32 h-32 bg-m3-primary/5 rounded-full -mr-16 -mt-16 blur-2xl" />
                  <h2 className="text-xl font-bold flex items-center gap-3 relative z-10 text-m3-on-surface">
                    <div className="w-10 h-10 bg-amber-100 text-amber-700 rounded-xl flex items-center justify-center shadow-sm">
                      {tableConfig.icon}
                    </div>
                    {tableConfig.title}
                    <span className="text-xs font-bold bg-amber-50 text-amber-600 px-3 py-1 rounded-full border border-amber-200">
                      {t("target_rank")}: {getUniformRankGroup(uniformVoucherState.rank)}
                    </span>
                  </h2>
                  <div className="relative w-full md:w-80 z-10 mt-4">
                    <Search
                      className="absolute left-4 top-1/2 -translate-y-1/2 text-m3-on-surface-variant/50"
                      size={16}
                    />
                    <input
                      type="text"
                      placeholder={t("search_items")}
                      value={uniformHistorySearch || ""}
                      onChange={(e) => setUniformHistorySearch(e.target.value)}
                      className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl pl-10 pr-4 py-2.5 text-sm focus:outline-none focus:border-m3-primary transition-all shadow-sm"
                    />
                  </div>
                </div>

                <div className="md:hidden space-y-4 p-4 border-b border-m3-outline/10">
                  {uniformItems
                    .filter((item) => {
                      if (
                        uniformHistorySearch &&
                        !item.name
                          .toLowerCase()
                          .includes(uniformHistorySearch.toLowerCase()) &&
                        !item.id
                          .toLowerCase()
                          .includes(uniformHistorySearch.toLowerCase())
                      ) {
                        return false;
                      }
                      if (!uniformVoucherState.rank) return true;
                      const category = getCategoryByRank(uniformVoucherState.rank);
                      let allowedIds: string[] = [];
                      if (category === "Officer") {
                        allowedIds = ["1", "3b", "4", "6", "7", "O6", "O7", "O8", "O9", "O10", "O11", "O12", "O13", "O14", "O15", "13", "14", "15", "16", "17"];
                      } else if (category === "President") {
                        allowedIds = ["O6", "O7", "P3", "O8", "P5", "P6", "O11", "O12", "O13", "O14", "O15", "3b", "17"];
                      } else {
                        allowedIds = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15", "16", "17"];
                      }
                      return allowedIds.includes(item.id);
                    })
                    .map((item, idx) => {
                      const stateKey = tableConfig.prefix
                        ? `${item.id}_${tableConfig.prefix.replace("_", "")}`
                        : item.id;
                      const rawState = uniformVoucherState.items[stateKey];
                      const state = {
                        quantity: rawState?.quantity ?? 0,
                        loaned: rawState?.loaned ?? 0,
                        pending: rawState?.pending ?? 0,
                        remarks: rawState?.remarks ?? "",
                        isOOS: rawState?.isOOS ?? false,
                        size: rawState?.size ?? (item.sizeOptions?.[0] || ""),
                      };

                      const updateItemState = (newData: Partial<any>) => {
                        setUniformVoucherState({
                          ...uniformVoucherState,
                          items: {
                            ...uniformVoucherState.items,
                            [stateKey]: { ...state, ...newData },
                          },
                        });
                      };

                      return (
                        <div
                          key={`${tableConfig.prefix || "m"}-${item.id || idx}`}
                          className="bg-m3-surface border border-m3-outline/10 rounded-[24px] p-5 shadow-sm"
                        >
                          <div className="flex justify-between items-start mb-4">
                            <div>
                              <div className="font-bold text-m3-on-surface">
                                {item.name}
                              </div>
                              <div className="text-[10px] font-mono text-m3-on-surface-variant/60 uppercase tracking-widest mt-1">
                                #{item.id} | {item.unit}
                              </div>
                            </div>
                            {item.sizeOptions && (
                              <select
                                value={state.size || ""}
                                onChange={(e) => updateItemState({ size: e.target.value })}
                                className="bg-m3-surface-container-highest px-3 py-1.5 rounded-xl text-xs font-bold border-none outline-none"
                              >
                                {item.sizeOptions.map((s) => (
                                  <option key={s} value={s}>{s}</option>
                                ))}
                              </select>
                            )}
                          </div>

                          <div className="grid grid-cols-2 gap-4 mb-4">
                            <div className="bg-m3-surface-container-low p-3 rounded-2xl text-center">
                              <p className="text-[9px] font-bold text-m3-on-surface-variant/40 uppercase tracking-widest mb-2">Quantity</p>
                              <div className="flex items-center justify-center gap-3">
                                <button
                                  onClick={() => updateItemState({ quantity: state.quantity - 1 })}
                                  className="p-1.5 hover:bg-m3-surface-variant/30 rounded-lg text-m3-on-surface-variant"
                                >
                                  <Minus size={14} />
                                </button>
                                <span className={cn("font-mono font-bold text-lg", state.quantity < 0 ? "text-red-500" : state.quantity > 0 ? "text-m3-primary" : "text-m3-on-surface-variant")}>
                                  {state.quantity}
                                </span>
                                <button
                                  onClick={() => updateItemState({ quantity: state.quantity + 1 })}
                                  className="p-1.5 hover:bg-m3-surface-variant/30 rounded-lg text-m3-on-surface-variant"
                                >
                                  <Plus size={14} />
                                </button>
                              </div>
                            </div>
                            <div className="bg-m3-surface-container-low p-3 rounded-2xl text-center">
                              <p className="text-[9px] font-bold text-m3-on-surface-variant/40 uppercase tracking-widest mb-2">OS</p>
                              <input
                                type="checkbox"
                                checked={!!state.isOOS}
                                onChange={(e) => updateItemState({ isOOS: e.target.checked, pending: e.target.checked ? -state.quantity : state.pending })}
                                className="w-5 h-5 rounded-lg border-2 border-m3-outline text-m3-primary focus:ring-m3-primary"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-4 mb-4">
                            <div className="space-y-1">
                              <p className="text-[9px] font-bold text-m3-on-surface-variant/40 uppercase tracking-widest ml-1">Pending</p>
                              <input
                                type="number"
                                inputMode="numeric"
                                pattern="[0-9]*"
                                value={state.pending ?? 0}
                                onChange={(e) => updateItemState({ pending: parseInt(e.target.value) || 0 })}
                                className="w-full bg-m3-surface border border-m3-outline/20 rounded-xl px-3 py-2 text-center font-mono font-bold text-sm"
                              />
                            </div>
                            <div className="space-y-1">
                              <p className="text-[9px] font-bold text-m3-on-surface-variant/40 uppercase tracking-widest ml-1">Loaned</p>
                              <input
                                type="number"
                                inputMode="numeric"
                                pattern="[0-9]*"
                                value={state.loaned ?? 0}
                                onChange={(e) => updateItemState({ loaned: parseInt(e.target.value) || 0 })}
                                className="w-full bg-m3-surface border border-m3-outline/20 rounded-xl px-3 py-2 text-center font-mono font-bold text-sm"
                              />
                            </div>
                          </div>

                          <input
                            type="text"
                            placeholder="Remarks..."
                            value={state.remarks || ""}
                            onChange={(e) => updateItemState({ remarks: e.target.value })}
                            className="w-full bg-m3-surface border border-m3-outline/20 rounded-xl px-4 py-3 text-xs font-medium"
                          />
                        </div>
                      );
                    })}
                </div>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-m3-surface-container-highest/30 text-[10px] font-bold uppercase tracking-wider text-m3-on-surface-variant shadow-sm">
                        <th className="px-8 py-5">#</th>
                        <th className="px-8 py-5">{t("description")}</th>
                        <th className="px-8 py-5 text-center">{t("unit")}</th>
                        <th className="px-8 py-5 text-center">{t("quantity")}</th>
                        {(uniformTransactionType === "issue" ||
                          (uniformTransactionType === "exchange" &&
                            tableConfig.prefix === "issue_")) && (
                          <th className="px-8 py-5 text-center">{t("out_of_stock")}</th>
                        )}
                        {!(
                          (uniformTransactionType === "exchange" &&
                            tableConfig.prefix === "return_") ||
                          uniformTransactionType === "return"
                        ) && (
                          <th className="px-8 py-5 text-center">
                            {t("pending")}
                          </th>
                        )}
                        {!(
                          (uniformTransactionType === "exchange" &&
                            tableConfig.prefix === "return_") ||
                          uniformTransactionType === "return"
                        ) && (
                          <th className="px-8 py-5 text-center">{t("loaned")}</th>
                        )}
                        <th className="px-8 py-5">{t("item_remarks")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-m3-outline/5">
                      {uniformItems
                        .filter((item) => {
                          // Search filter
                          if (
                            uniformHistorySearch &&
                            !item.name
                              .toLowerCase()
                              .includes(uniformHistorySearch.toLowerCase()) &&
                            !item.id
                              .toLowerCase()
                              .includes(uniformHistorySearch.toLowerCase())
                          ) {
                            return false;
                          }

                          if (!uniformVoucherState.rank) return true;
                          const category = getCategoryByRank(uniformVoucherState.rank);
                          let allowedIds: string[] = [];
                          if (category === "Officer") {
                            allowedIds = [
                              "1",
                              "3b",
                              "4",
                              "6",
                              "7",
                              "O6",
                              "O7",
                              "O8",
                              "O9",
                              "O10",
                              "O11",
                              "O12",
                              "O13",
                              "O14",
                              "O15",
                              "13",
                              "14",
                              "15",
                              "16",
                              "17",
                            ];
                          } else if (category === "President") {
                            allowedIds = [
                              "O6",
                              "O7",
                              "P3",
                              "O8",
                              "P5",
                              "P6",
                              "O11",
                              "O12",
                              "O13",
                              "O14",
                              "O15",
                              "3b",
                              "17",
                            ];
                          } else {
                            allowedIds = [
                              "1",
                              "2",
                              "3",
                              "4",
                              "5",
                              "6",
                              "7",
                              "8",
                              "9",
                              "10",
                              "11",
                              "12",
                              "13",
                              "14",
                              "15",
                              "16",
                              "17",
                            ];
                          }
                          return allowedIds.includes(item.id);
                        })
                        .sort(
                          (a, b) => (a.sortOrder || 999) - (b.sortOrder || 999),
                        )
                        .map((item, idx) => {
                          const stateKey = tableConfig.prefix
                            ? `${item.id}_${tableConfig.prefix.replace("_", "")}`
                            : item.id;
                          const rawState = uniformVoucherState.items[stateKey];
                          const state = {
                            quantity: rawState?.quantity ?? 0,
                            pending: rawState?.pending ?? 0,
                            loaned: rawState?.loaned ?? 0,
                            remarks: rawState?.remarks ?? "",
                            size: rawState?.size ?? (item.sizeOptions?.[0] || ""),
                            isOOS: rawState?.isOOS ?? false,
                          };

                          const updateItemState = (
                            updates: Partial<typeof state>,
                          ) => {
                            setUniformVoucherState({
                              ...uniformVoucherState,
                              items: {
                                ...uniformVoucherState.items,
                                [stateKey]: { ...state, ...updates },
                              },
                            });
                          };

                          return (
                            <tr
                              key={`${tableConfig.prefix || "d"}-${item.id || idx}`}
                              className="hover:bg-m3-primary/5 group transition-colors"
                            >
                              <td className="px-8 py-8 text-xs font-bold text-m3-on-surface-variant opacity-50">
                                {idx + 1}
                              </td>
                              <td className="px-8 py-8">
                                <div className="flex flex-col gap-1.5">
                                  <span className="text-base font-bold text-m3-on-surface group-hover:text-m3-primary transition-colors">
                                    {item.name}
                                  </span>
                                  <span className="text-[10px] font-mono text-m3-on-surface-variant opacity-60 tracking-wider">
                                    ID: {item.id}
                                  </span>

                                  {(item.remarks || item.exchangeWarning) && (
                                    <div className="mt-1 flex flex-col gap-1">
                                      {item.remarks && (
                                        <span className="text-[11px] text-m3-on-surface-variant italic font-medium">
                                          *{item.remarks}
                                        </span>
                                      )}
                                      {item.exchangeWarning && (
                                        <span className="text-[11px] text-amber-600 font-bold bg-amber-50 px-2 py-0.5 rounded-lg w-fit border border-amber-100 flex items-center gap-1 animate-pulse">
                                          <AlertTriangle size={12} />{" "}
                                          {item.exchangeWarning}
                                        </span>
                                      )}
                                    </div>
                                  )}
                                  {item.hasSize && (
                                    <div className="mt-3 space-y-2">
                                      <p className="text-[9px] font-bold text-m3-on-surface-variant uppercase tracking-widest ml-1 opacity-70">
                                        {t("size")}
                                      </p>
                                      <select
                                        value={state.size || ""}
                                        onChange={(e) =>
                                          updateItemState({
                                            size: e.target.value,
                                          })
                                        }
                                        className="bg-m3-surface border border-m3-outline/20 rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:border-m3-primary focus:ring-1 focus:ring-m3-primary w-full max-w-[140px] shadow-sm appearance-none"
                                      >
                                        <option value="">
                                          {t("please_select")}
                                        </option>
                                        {item.sizeOptions?.map((s) => (
                                          <option key={s} value={s}>
                                            {s}
                                          </option>
                                        ))}
                                      </select>
                                    </div>
                                  )}
                                </div>
                              </td>
                              <td className="px-8 py-8 text-center text-[10px] font-bold text-m3-on-surface-variant uppercase">
                                {item.unit || "pc"}
                              </td>
                              <td className="px-8 py-8">
                                <div className="flex items-center justify-center gap-4 bg-m3-surface-container-low border border-m3-outline/10 rounded-2xl p-2 w-32 mx-auto shadow-inner">
                                  <button
                                    disabled={uniformTransactionType === "restock"}
                                    onClick={() => {
                                      if (uniformTransactionType === "restock") return;
                                      const isExchangeReturn =
                                        uniformTransactionType === "exchange" &&
                                        tableConfig.prefix === "return_";
                                      const allowNegative =
                                        uniformTransactionType === "reversal" ||
                                        uniformTransactionType === "return" ||
                                        isExchangeReturn;
                                      const newQty = allowNegative
                                        ? state.quantity - 1
                                        : Math.max(0, state.quantity - 1);
                                      const updates: Partial<typeof state> = {
                                        quantity: newQty,
                                      };
                                      if (state.isOOS) {
                                        updates.pending = -newQty;
                                      }
                                      updateItemState(updates);
                                    }}
                                    className={`flex h-8 w-8 items-center justify-center rounded-xl bg-m3-surface transition-all border border-m3-outline/5 shadow-sm active:scale-95 ${
                                      uniformTransactionType === "restock"
                                        ? "cursor-not-allowed opacity-30"
                                        : "hover:bg-m3-primary hover:text-m3-on-primary"
                                    }`}
                                  >
                                    <Minus size={14} />
                                  </button>
                                  <span
                                    className={`w-10 text-center font-mono text-lg font-bold text-m3-on-surface ${
                                      uniformTransactionType === "restock" ? "opacity-50" : ""
                                    }`}
                                  >
                                    {state.quantity}
                                  </span>
                                  <button
                                    disabled={uniformTransactionType === "restock"}
                                    onClick={() => {
                                      if (uniformTransactionType === "restock") return;
                                      const newQty = state.quantity + 1;
                                      const updates: Partial<typeof state> = {
                                        quantity: newQty,
                                      };
                                      if (state.isOOS) {
                                        updates.pending = -newQty;
                                      }
                                      updateItemState(updates);
                                    }}
                                    className={`flex h-8 w-8 items-center justify-center rounded-xl bg-m3-surface transition-all border border-m3-outline/5 shadow-sm active:scale-95 ${
                                      uniformTransactionType === "restock"
                                        ? "cursor-not-allowed opacity-30"
                                        : "hover:bg-m3-primary hover:text-m3-on-primary"
                                    }`}
                                  >
                                    <Plus size={14} />
                                  </button>
                                </div>
                              </td>
                              {(uniformTransactionType === "issue" ||
                                (uniformTransactionType === "exchange" &&
                                  tableConfig.prefix === "issue_")) && (
                                <td className="px-8 py-8 text-center">
                                  <input
                                    type="checkbox"
                                    className="w-6 h-6 m3-checkbox shadow-sm"
                                    checked={!!state.isOOS}
                                    onChange={(e) => {
                                      const isChecked = e.target.checked;
                                      updateItemState({
                                        isOOS: isChecked,
                                        pending: isChecked
                                          ? -state.quantity
                                          : state.pending,
                                        remarks: isChecked
                                          ? "缺貨"
                                          : state.remarks === "缺貨"
                                            ? ""
                                            : state.remarks,
                                      });
                                    }}
                                  />
                                </td>
                              )}
                              {!(
                               (uniformTransactionType === "exchange" &&
                                 tableConfig.prefix === "return_") ||
                               uniformTransactionType === "return"
                             ) && (
                               <td className="px-8 py-8 text-center text-m3-on-surface-variant font-medium">
                                  <input
                                    type="number"
                                    inputMode="numeric"
                                    pattern="[0-9]*"
                                    min={
                                      uniformTransactionType === "restock"
                                        ? undefined
                                        : "0"
                                    }
                                    value={state.pending ?? 0}
                                    onChange={(e) =>
                                      updateItemState({
                                        pending: parseInt(e.target.value) || 0,
                                      })
                                    }
                                    className="w-20 mx-auto block bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-4 text-center font-mono font-bold focus:outline-none focus:bg-white focus:border-m3-primary focus:ring-1 focus:ring-m3-primary transition-all shadow-sm"
                                  />
                                </td>
                              )}
                              {!(
                                (uniformTransactionType === "exchange" &&
                                  tableConfig.prefix === "return_") ||
                                uniformTransactionType === "return"
                              ) && (
                                <td className="px-8 py-8">
                                  <input
                                    type="number"
                                    inputMode="numeric"
                                    pattern="[0-9]*"
                                    min={
                                      uniformTransactionType === "restock"
                                        ? undefined
                                        : "0"
                                    }
                                    value={state.loaned ?? 0}
                                    onChange={(e) =>
                                      updateItemState({
                                        loaned: parseInt(e.target.value) || 0,
                                      })
                                    }
                                    className="w-20 mx-auto block bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-4 text-center font-mono font-bold focus:outline-none focus:bg-white focus:border-m3-primary focus:ring-1 focus:ring-m3-primary transition-all shadow-sm"
                                  />
                                </td>
                              )}
                              <td className="px-8 py-8 min-w-[200px]">
                                <input
                                  type="text"
                                  value={state.remarks || ""}
                                  placeholder="備註 Notes..."
                                  onChange={(e) =>
                                    updateItemState({ remarks: e.target.value })
                                  }
                                  className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-4 text-sm font-bold focus:outline-none focus:bg-white focus:border-m3-primary focus:ring-1 focus:ring-m3-primary transition-all shadow-sm"
                                />
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>

                {configIdx === arr.length - 1 && (
                  <div className="p-8 bg-m3-surface-container-low border-t border-m3-outline/5 flex flex-col sm:flex-row justify-between items-center gap-6 relative rounded-b-[32px]">
                    <div className="absolute top-0 right-0 w-32 h-32 bg-amber-500/5 rounded-full -mr-16 -mt-16 blur-2xl" />
                    <div className="flex items-center gap-4 text-xs font-bold text-m3-on-surface-variant uppercase tracking-widest bg-m3-surface/50 border border-m3-outline/10 px-6 py-4 rounded-xl shadow-inner relative z-10">
                      <AlertCircle size={18} className="text-amber-500" />
                      <span>
                        當退隊歸還制服時，必須出示此份「已簽收之發放裝備制服表」
                      </span>
                    </div>

                    <div className="flex gap-4 w-full sm:w-auto relative z-10">
                      <button
                        onClick={() => {
                          setUniformVoucherState({
                            rank: "",
                            name: "",
                            memberNo: "",
                            division: "Causeway Bay Division",
                            gender: "Male(男)",
                            items: {},
                            generalRemarks: "",
                          });
                        }}
                        className="flex-1 sm:flex-none m3-button-tonal px-10 py-5 rounded-2xl font-bold uppercase tracking-widest text-[#141414]"
                      >
                        重置 Reset
                      </button>
                      <button
                        onClick={submitUniformVoucher}
                        className="flex-1 sm:flex-none m3-button-primary px-12 py-5 rounded-2xl font-bold uppercase tracking-widest text-white shadow-lg transform hover:-translate-y-1 transition-all active:translate-y-0"
                      >
                        提交此申請單 Submit Requisition
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}

            {/* Member Selection UI */}
            {showMemberSelectModal && (
              <div className="fixed inset-0 bg-m3-surface-variant/80 backdrop-blur-md z-[200] flex items-center justify-center p-4">
                <div className="bg-m3-surface-container-high rounded-[40px] p-10 max-w-2xl w-full shadow-2xl border border-m3-outline/10 animate-in zoom-in duration-300">
                  <div className="flex justify-between items-center mb-8">
                    <h3 className="text-2xl font-bold tracking-tight flex items-center gap-4 text-m3-on-surface">
                      <div className="w-12 h-12 bg-m3-primary-container text-m3-on-primary-container rounded-2xl flex items-center justify-center shadow-sm">
                        <Users size={24} />
                      </div>
                      選取隊員 Member Selection
                    </h3>
                    <button
                      onClick={() => {
                        setShowMemberSelectModal(false);
                        setUserSearchTerm("");
                      }}
                      className="w-12 h-12 rounded-2xl bg-m3-surface-container-highest hover:bg-m3-error hover:text-white flex items-center justify-center hover:rotate-90 transition-all duration-300 shadow-sm"
                    >
                      <X size={24} />
                    </button>
                  </div>

                  <div className="mb-6">
                    <div className="relative">
                      <Search
                        className="absolute left-4 top-1/2 -translate-y-1/2 text-m3-on-surface-variant/50"
                        size={20}
                      />
                      <input
                        type="text"
                        placeholder="搜尋姓名、編號或階級 Search..."
                        value={userSearchTerm || ""}
                        onChange={(e) => setUserSearchTerm(e.target.value)}
                        className="w-full m3-input-field pl-12 pr-6 py-4"
                        autoFocus
                      />
                    </div>
                  </div>

                  <div className="space-y-3 max-h-[50vh] overflow-y-auto pr-4 custom-scrollbar">
                    {users
                      .filter(
                        (u) =>
                          !userSearchTerm ||
                          u.displayName
                            ?.toLowerCase()
                            .includes(userSearchTerm.toLowerCase()) ||
                          u.memberNumber
                            ?.toLowerCase()
                            .includes(userSearchTerm.toLowerCase()) ||
                          u.rank
                            ?.toLowerCase()
                            .includes(userSearchTerm.toLowerCase()),
                      )
                      .map((u, idx) => (
                        <button
                          key={u.uid || u.email || `user-picker-${idx}`}
                              onClick={() => {
                                const rankStr = (u.rank || "").trim();
                                const normalizedRank =
                                  RANKS.find(
                                    (r) =>
                                      r.toUpperCase() ===
                                      rankStr.toUpperCase(),
                                  ) || rankStr;

                                const updatedItems = applyUniformDefaults(
                                  normalizedRank,
                                  uniformVoucherState.gender,
                                  uniformVoucherState.items,
                                );
                                setUniformVoucherState({
                                  ...uniformVoucherState,
                                  rank: normalizedRank,
                                  name: u.displayName || "",
                                  memberNo: u.memberNumber || "",
                                  items: updatedItems,
                                });
                                setShowMemberSelectModal(false);
                                setUserSearchTerm("");
                              }}
                          className="w-full flex items-center justify-between p-6 rounded-3xl border border-m3-outline/10 bg-m3-surface hover:bg-m3-primary hover:text-m3-on-primary transition-all hover:scale-[1.01] text-left group shadow-sm active:scale-95"
                        >
                          <div className="flex items-center gap-5">
                            <div className="w-14 h-14 bg-m3-surface-container-highest rounded-2xl flex items-center justify-center font-bold text-m3-on-surface-variant group-hover:bg-m3-on-primary group-hover:text-m3-primary transition-all shadow-inner text-xl">
                              {u.displayName.charAt(0)}
                            </div>
                            <div>
                              <p className="font-bold text-lg leading-tight group-hover:text-m3-on-primary transition-colors">
                                {u.displayName}
                              </p>
                              <p className="text-[11px] font-bold opacity-60 uppercase tracking-widest mt-1 text-m3-on-surface-variant group-hover:text-m3-on-primary/80">
                                {u.rank} | {u.memberNumber}
                              </p>
                            </div>
                          </div>
                          <ArrowRightLeft className="text-m3-on-surface-variant/20 group-hover:text-m3-on-primary/50 transition-colors" />
                        </button>
                      ))}
                    {users.filter(
                      (u) =>
                        !userSearchTerm ||
                        u.displayName
                          ?.toLowerCase()
                          .includes(userSearchTerm.toLowerCase()) ||
                        u.memberNumber
                          ?.toLowerCase()
                          .includes(userSearchTerm.toLowerCase()) ||
                        u.rank
                          ?.toLowerCase()
                          .includes(userSearchTerm.toLowerCase()),
                    ).length === 0 && (
                      <div className="py-20 text-center bg-m3-surface-container rounded-[32px] border-2 border-dashed border-m3-outline/10">
                        <Search
                          size={48}
                          className="mx-auto text-m3-on-surface-variant/10 mb-4"
                        />
                        <p className="text-m3-on-surface-variant/40 font-bold tracking-tight">
                          {t("no_match_found")}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === "uniform-history" && userProfile?.role === "admin" && (
          <UniformHistory 
            uniformRecords={uniformRecords}
            uniformHistorySearch={uniformHistorySearch}
            setUniformHistorySearch={setUniformHistorySearch}
            quickActionResult={quickActionResult}
            formatDateTime={formatDateTime}
            setSelectedUniformRecord={setSelectedUniformRecord}
            setPicSignatureData={setPicSignatureData}
            setMemberSignatureData={setMemberSignatureData}
            setShowSignatureModal={setShowSignatureModal}
            handleReverseUniformRecord={handleReverseUniformRecord}
            handleExportSingleRecordPDF={handleExportSingleRecordPDF}
            handleExportMemberHistoryPDF={handleExportMemberHistoryPDF}
            t={t}
          />
        )}

        {/* Audit Log Tab */}
        {activeTab === "audit-log" && userProfile?.role === "admin" && (
          <div className="max-w-6xl mx-auto space-y-8 animate-in fade-in duration-500 pb-20">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-orange-50 rounded-2xl flex items-center justify-center text-orange-600">
                  <ShieldCheck size={24} />
                </div>
                <div>
                  <h1 className="text-xl md:text-3xl font-black tracking-tight">
                    {t("audit_log_title")}
                  </h1>
                  <p className="text-xs font-mono font-bold opacity-40 uppercase tracking-widest">
                    {t("system_audit_subtitle")}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 w-full md:w-auto">
                <button
                  onClick={handleExportBorrowedListToTelegram}
                  disabled={isSendingTelegramBorrowed}
                  className="w-full md:w-auto px-5 py-3 rounded-2xl bg-[#0088cc] hover:bg-[#0077b5] text-white font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                  title="即時匯出現時已借出裝備清單到 Telegram"
                >
                  {isSendingTelegramBorrowed ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : (
                    <Send size={16} />
                  )}
                  <span>匯出借出清單到 Telegram</span>
                  <span className="bg-white/20 text-white text-[10px] px-2 py-0.5 rounded-full font-mono font-bold">
                    {getCurrentlyBorrowedItems().length}
                  </span>
                </button>
              </div>
            </div>

            {quickActionResult && (
              <div
                className={cn(
                  "p-4 border-2 font-bold text-sm rounded-2xl flex items-center gap-3 animate-in fade-in duration-300",
                  quickActionResult.type === "success"
                    ? "bg-green-50 border-green-600 text-green-700"
                    : quickActionResult.type === "info"
                      ? "bg-blue-50 border-blue-600 text-blue-700"
                      : "bg-red-50 border-red-600 text-red-700",
                )}
              >
                {quickActionResult.type === "success" ? (
                  <CheckCircle2 size={18} />
                ) : (
                  <AlertCircle size={18} />
                )}
                {quickActionResult.message}
              </div>
            )}

            <div className="bg-white rounded-[32px] border border-gray-100 shadow-sm overflow-hidden">
              <div className="md:hidden space-y-4 p-4">
                {auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="bg-gray-50 border border-gray-100 rounded-[24px] p-5 shadow-sm"
                  >
                    <div className="flex justify-between items-start mb-3">
                      <div className="font-bold text-sm text-[#141414]">
                        {log.userName}
                      </div>
                      <span
                        className={cn(
                          "px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider",
                          log.action.includes("借用") ||
                            log.action.includes("Borrow")
                            ? "bg-blue-50 text-blue-600"
                            : log.action.includes("歸還") ||
                                log.action.includes("Return")
                              ? "bg-green-50 text-green-600"
                              : log.action.includes("刪除") ||
                                  log.action.includes("Delete")
                                ? "bg-red-50 text-red-600"
                                : log.action.includes("新增") ||
                                    log.action.includes("Add")
                                  ? "bg-purple-50 text-purple-600"
                                  : "bg-gray-100 text-gray-600",
                        )}
                      >
                        {log.action}
                      </span>
                    </div>
                    <div className="space-y-2">
                      <div className="flex justify-between text-[10px]">
                        <span className="text-gray-400 font-bold uppercase tracking-widest">
                          {t("target_label")}
                        </span>
                        <span className="font-bold">{log.targetName}</span>
                      </div>
                      <div className="flex justify-between text-[10px]">
                        <span className="text-gray-400 font-bold uppercase tracking-widest">
                          {t("time_label")}
                        </span>
                        <span className="font-mono text-gray-500">
                          {formatDateTime(log.timestamp)}
                        </span>
                      </div>
                      <div className="pt-2 border-t border-gray-100 mt-2 text-[10px] text-gray-500 line-clamp-2">
                        {log.details || "-"}
                      </div>
                    </div>
                  </div>
                ))}
                {auditLogs.length === 0 && (
                  <div className="py-10 text-center text-gray-400 font-bold uppercase tracking-widest text-xs">
                    {t("no_logs_found")}
                  </div>
                )}
              </div>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-100">
                      <th className="px-6 py-4 text-xs font-black uppercase tracking-widest text-gray-400">
                        {t("timestamp")}
                      </th>
                      <th className="px-6 py-4 text-xs font-black uppercase tracking-widest text-gray-400">
                        {t("operator_label")}
                      </th>
                      <th className="px-6 py-4 text-xs font-black uppercase tracking-widest text-gray-400">
                        {t("action_label")}
                      </th>
                      <th className="px-6 py-4 text-xs font-black uppercase tracking-widest text-gray-400">
                        {t("target_label")}
                      </th>
                      <th className="px-6 py-4 text-xs font-black uppercase tracking-widest text-gray-400">
                        {t("details_label")}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {auditLogs.map((log) => (
                      <tr
                        key={log.id}
                        className="hover:bg-gray-50/50 transition-colors"
                      >
                        <td className="px-6 py-4 font-mono text-xs text-gray-500 whitespace-nowrap">
                          {formatDateTime(log.timestamp)}
                        </td>
                        <td className="px-6 py-4">
                          <div className="font-bold text-sm text-[#141414]">
                            {log.userName}
                          </div>
                          <div className="text-[10px] text-gray-400 font-mono">
                            {log.userId.substring(0, 8)}...
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <span
                            className={cn(
                              "px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider whitespace-nowrap",
                              log.action.includes("借用") ||
                                log.action.includes("Borrow")
                                ? "bg-blue-50 text-blue-600"
                                : log.action.includes("歸還") ||
                                    log.action.includes("Return")
                                  ? "bg-green-50 text-green-600"
                                  : log.action.includes("刪除") ||
                                      log.action.includes("Delete")
                                    ? "bg-red-50 text-red-600"
                                    : log.action.includes("新增") ||
                                        log.action.includes("Add")
                                      ? "bg-purple-50 text-purple-600"
                                      : "bg-gray-100 text-gray-600",
                            )}
                          >
                            {log.action}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                          <div className="font-bold text-sm text-[#141414]">
                            {log.targetName}
                          </div>
                          <div className="text-[10px] text-gray-400 font-mono">
                            {log.targetId}
                          </div>
                        </td>
                        <td className="px-6 py-4 text-sm text-gray-500 max-w-xs truncate">
                          {log.details || "-"}
                        </td>
                      </tr>
                    ))}
                    {auditLogs.length === 0 && (
                      <tr>
                        <td
                          colSpan={5}
                          className="py-20 text-center text-gray-400 font-bold uppercase tracking-widest"
                        >
                          No audit logs found
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Add Equipment Modal */}
        {showAddModal && (
          <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-end md:items-center justify-center md:p-4 animate-in fade-in duration-300">
            <div className="m3-modal w-full md:max-w-md shadow-2xl border border-m3-outline/10 rounded-t-[32px] rounded-b-none md:rounded-[28px] animate-in slide-in-from-bottom-full md:slide-in-from-bottom-0 duration-300">
              <div className="flex justify-between items-center mb-8">
                <div className="flex items-center gap-3">
                  <div className="bg-m3-primary text-m3-on-primary p-2.5 rounded-xl">
                    <Package size={24} />
                  </div>
                  <h2 className="text-xl md:text-2xl font-bold tracking-tight text-m3-on-surface">
                    {t("add_equipment")}
                  </h2>
                </div>
                <button
                  onClick={() => setShowAddModal(false)}
                  className="p-2 hover:bg-m3-surface-variant/20 rounded-full transition-all text-m3-on-surface-variant"
                >
                  <Plus className="rotate-45" size={24} />
                </button>
              </div>

              <form onSubmit={handleAddEquipment} className="space-y-6">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                      {t("equipment_code")}
                    </label>
                    <input
                      type="text"
                      required
                      value={newEquipment.equipmentCode || ""}
                      onChange={(e) =>
                        setNewEquipment({
                          ...newEquipment,
                          equipmentCode: e.target.value,
                        })
                      }
                      className="w-full bg-m3-surface-container transition-all border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm"
                      placeholder={t("equipment_code_placeholder")}
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                      {t("purchase_date")}
                    </label>
                    <input
                      type="date"
                      value={newEquipment.purchaseDate || ""}
                      onChange={(e) =>
                        setNewEquipment({
                          ...newEquipment,
                          purchaseDate: e.target.value,
                        })
                      }
                      className="w-full bg-m3-surface-container transition-all border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm text-sm"
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    {t("name")}
                  </label>
                  <input
                    type="text"
                    required
                    value={newEquipment.name || ""}
                    onChange={(e) =>
                      setNewEquipment({ ...newEquipment, name: e.target.value })
                    }
                    className="w-full bg-m3-surface-container transition-all border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm"
                    placeholder={t("equipment_name_placeholder")}
                  />
                </div>
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    {t("category")}
                  </label>
                  <input
                    type="text"
                    required
                    value={newEquipment.category || ""}
                    onChange={(e) =>
                      setNewEquipment({
                        ...newEquipment,
                        category: e.target.value,
                      })
                    }
                    className="w-full bg-m3-surface-container transition-all border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm"
                    placeholder={t("category_placeholder")}
                  />
                </div>

                <div className="pt-4 sticky bottom-0 bg-m3-surface-container md:bg-transparent -mx-6 px-6 pb-6 md:pb-0 md:mx-0 md:px-0 md:relative">
                  <button
                    type="submit"
                    className="w-full m3-button-primary py-4 font-bold uppercase tracking-widest text-sm shadow-lg hover:shadow-xl transition-all"
                  >
                    {t("confirm_create_equipment")}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Edit Equipment Modal */}
        {showEditModal && editingEquipment && (
          <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-end md:items-center justify-center md:p-4 animate-in fade-in duration-300">
            <div className="m3-modal w-full md:max-w-lg shadow-2xl border border-m3-outline/10 relative overflow-visible rounded-t-[32px] rounded-b-none md:rounded-[28px] animate-in slide-in-from-bottom-full md:slide-in-from-bottom-0 duration-300 flex flex-col max-h-[90vh]">
              <button
                onClick={() => {
                  setShowEditModal(false);
                  setEditingEquipment(null);
                }}
                className="absolute top-6 right-6 p-2 hover:bg-m3-surface-variant/20 rounded-full transition-colors text-m3-on-surface-variant"
              >
                <Plus className="rotate-45" size={24} />
              </button>

              <div className="flex items-center gap-4 mb-8">
                <div className="w-12 h-12 bg-m3-primary text-m3-on-primary flex items-center justify-center rounded-2xl shadow-sm">
                  <Edit size={24} />
                </div>
                <div>
                  <h2 className="text-xl md:text-2xl font-bold tracking-tight text-m3-on-surface">
                    {t("edit_equipment")}
                  </h2>
                  <p className="text-[10px] text-m3-on-surface-variant font-bold uppercase tracking-widest mt-1">
                    Update Equipment Details
                  </p>
                </div>
              </div>

              <form onSubmit={handleUpdateEquipment} className="space-y-6">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                      {t("equipment_code")}
                    </label>
                    <input
                      type="text"
                      required
                      value={editingEquipment.equipmentCode || ""}
                      onChange={(e) =>
                        setEditingEquipment({
                          ...editingEquipment,
                          equipmentCode: e.target.value,
                        })
                      }
                      className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                      {t("purchase_date")}
                    </label>
                    <input
                      type="date"
                      value={editingEquipment.purchaseDate || ""}
                      onChange={(e) =>
                        setEditingEquipment({
                          ...editingEquipment,
                          purchaseDate: e.target.value,
                        })
                      }
                      className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all text-sm"
                    />
                  </div>
                </div>

                <div className="space-y-4">
                  <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    {t("accessories")}
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={editAccessoryInput.name || ""}
                      onChange={(e) =>
                        setEditAccessoryInput({
                          ...editAccessoryInput,
                          name: e.target.value,
                        })
                      }
                      className="flex-[2] bg-m3-surface-container border border-m3-outline/20 rounded-2xl p-3 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all text-sm"
                      placeholder={t("name")}
                    />
                    <input
                      type="date"
                      value={editAccessoryInput.expiryDate || ""}
                      onChange={(e) =>
                        setEditAccessoryInput({
                          ...editAccessoryInput,
                          expiryDate: e.target.value,
                        })
                      }
                      className="flex-[1.5] bg-m3-surface-container border border-m3-outline/20 rounded-2xl p-3 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all text-sm"
                    />
                    <button
                      type="button"
                      onClick={addEditAccessory}
                      className="m3-button-tonal bg-m3-primary/10 text-m3-primary px-4 py-3 rounded-2xl border-none shadow-sm"
                    >
                      {t("add")}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2 max-h-32 overflow-y-auto p-1">
                    {(editingEquipment.accessories || []).map((acc, index) => (
                      <span
                        key={`edit-acc-${index}-${acc.name}`}
                        className="bg-m3-surface-container-high text-m3-on-surface border border-m3-outline/10 px-3 py-1.5 rounded-full text-[10px] font-bold flex items-center gap-2 shadow-sm"
                      >
                        <span className="opacity-60">{acc.expiryDate || t("no_expiry")}</span>
                        <span>{acc.name}</span>
                        <button
                          type="button"
                          onClick={() => removeEditAccessory(index)}
                          className="text-m3-error hover:scale-110 transition-transform"
                        >
                          <Plus className="rotate-45" size={14} />
                        </button>
                      </span>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    {t("name")}
                  </label>
                  <input
                    type="text"
                    required
                    value={editingEquipment.name || ""}
                    onChange={(e) =>
                      setEditingEquipment({
                        ...editingEquipment,
                        name: e.target.value,
                      })
                    }
                    className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all"
                  />
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    {t("category")}
                  </label>
                  <input
                    type="text"
                    required
                    value={editingEquipment.category || ""}
                    onChange={(e) =>
                      setEditingEquipment({
                        ...editingEquipment,
                        category: e.target.value,
                      })
                    }
                    className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all"
                  />
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    {t("status")}
                  </label>
                  <select
                    value={editingEquipment.status || "available"}
                    onChange={(e) =>
                      setEditingEquipment({
                        ...editingEquipment,
                        status: e.target.value as any,
                      })
                    }
                    className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all appearance-none"
                  >
                    <option value="available">{t("available")}</option>
                    <option value="borrowed">{t("borrowed")}</option>
                    <option value="maintenance">{t("maintenance")}</option>
                  </select>
                  <p className="text-xs text-m3-error mt-1 font-bold uppercase tracking-tight">
                    {t("admin_status_notice")}
                  </p>
                </div>

                <div className="pt-4">
                  <button
                    type="submit"
                    className="w-full m3-button-primary py-4 font-bold uppercase tracking-widest text-sm shadow-lg hover:shadow-xl transition-all"
                  >
                    {t("confirm_update_equipment")}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Add User Modal */}
        {showAddUserModal && (
          <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-end md:items-center justify-center md:p-4 animate-in fade-in duration-300">
            <div className="m3-modal w-full md:max-w-md shadow-2xl border border-m3-outline/10 relative overflow-visible rounded-t-[32px] rounded-b-none md:rounded-[28px] animate-in slide-in-from-bottom-full md:slide-in-from-bottom-0 duration-300">
              <button
                onClick={() => setShowAddUserModal(false)}
                className="absolute top-6 right-6 p-2 hover:bg-m3-surface-variant/20 rounded-full transition-colors text-m3-on-surface-variant"
              >
                <Plus className="rotate-45" size={24} />
              </button>

              <div className="flex items-center gap-4 mb-8">
                <div className="w-12 h-12 bg-m3-primary text-m3-on-primary flex items-center justify-center rounded-2xl shadow-sm">
                  <UserIcon size={24} />
                </div>
                <div>
                  <h2 className="text-xl md:text-2xl font-bold tracking-tight text-m3-on-surface">
                    {t("add_user")}
                  </h2>
                  <p className="text-[10px] text-m3-on-surface-variant font-bold uppercase tracking-widest mt-1">
                    Pre-register New User
                  </p>
                </div>
              </div>

              <form onSubmit={handleAddUser} className="space-y-5">
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    {t("display_name")}
                  </label>
                  <input
                    type="text"
                    required
                    value={newUserProfile.displayName || ""}
                    onChange={(e) =>
                      setNewUserProfile({
                        ...newUserProfile,
                        displayName: e.target.value,
                      })
                    }
                    className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all"
                    placeholder={t("display_name")}
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                      {t("member_no")}
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={newUserProfile.memberNumber || ""}
                      onChange={(e) =>
                        setNewUserProfile({
                          ...newUserProfile,
                          memberNumber: e.target.value,
                        })
                      }
                      className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all text-sm"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                      {t("rank")}
                    </label>
                    <select
                      value={newUserProfile.rank || ""}
                      onChange={(e) =>
                        setNewUserProfile({
                          ...newUserProfile,
                          rank: e.target.value,
                        })
                      }
                      className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all appearance-none text-sm"
                    >
                      <option value="">{t("select_rank")}</option>
                      {RANKS.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    電子郵件 Email
                  </label>
                  <input
                    type="email"
                    required
                    value={newUserProfile.email || ""}
                    onChange={(e) =>
                      setNewUserProfile({
                        ...newUserProfile,
                        email: e.target.value,
                      })
                    }
                    className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all"
                    placeholder="example@gmail.com"
                  />
                </div>
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    初始密碼 Password
                  </label>
                  <input
                    type="password"
                    required
                    value={newUserProfile.password || ""}
                    onChange={(e) =>
                      setNewUserProfile({
                        ...newUserProfile,
                        password: e.target.value,
                      })
                    }
                    className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all"
                    placeholder="••••••••"
                  />
                </div>
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    權限角色 Role
                  </label>
                  <select
                    value={newUserProfile.role || "user"}
                    onChange={(e) =>
                      setNewUserProfile({
                        ...newUserProfile,
                        role: e.target.value as "admin" | "user",
                      })
                    }
                    className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all appearance-none"
                  >
                    <option value="user">User (一般使用者)</option>
                    <option value="admin">Admin (管理員)</option>
                  </select>
                </div>
                <div className="pt-4 sticky bottom-0 bg-m3-surface-container md:bg-transparent -mx-6 px-6 pb-6 md:pb-0 md:mx-0 md:px-0 md:relative">
                  <button
                    type="submit"
                    className="w-full m3-button-primary py-4 font-bold uppercase tracking-widest text-sm shadow-lg hover:shadow-xl transition-all"
                  >
                    {t("confirm_create_account")}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {showEditUserModal && editingUser && (
          <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-end md:items-center justify-center md:p-4 animate-in fade-in duration-300">
            <div className="m3-modal w-full md:max-w-md shadow-2xl border border-m3-outline/10 relative rounded-t-[32px] rounded-b-none md:rounded-[28px] animate-in slide-in-from-bottom-full md:slide-in-from-bottom-0 duration-300">
              <button
                onClick={() => {
                  setShowEditUserModal(false);
                  setEditingUser(null);
                }}
                className="absolute top-6 right-6 p-2 hover:bg-m3-surface-variant/20 rounded-full transition-colors text-m3-on-surface-variant"
              >
                <X size={24} />
              </button>

              <div className="flex items-center gap-4 mb-8">
                <div className="w-12 h-12 bg-m3-primary text-m3-on-primary flex items-center justify-center rounded-2xl shadow-sm">
                  <Edit size={24} />
                </div>
                <div>
                  <h2 className="text-2xl font-bold tracking-tight text-m3-on-surface">
                    {t("edit_user_title")}
                  </h2>
                  <p className="text-[10px] text-m3-on-surface-variant font-bold uppercase tracking-widest mt-1">
                    Edit User Profile
                  </p>
                </div>
              </div>

              <form onSubmit={handleUpdateUser} className="space-y-5">
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    {t("display_name")}
                  </label>
                  <input
                    type="text"
                    required
                    value={editingUser.displayName || ""}
                    onChange={(e) =>
                      setEditingUser({
                        ...editingUser,
                        displayName: e.target.value,
                      })
                    }
                    className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all"
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                      {t("member_no")}
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={editingUser.memberNumber || ""}
                      onChange={(e) =>
                        setEditingUser({
                          ...editingUser,
                          memberNumber: e.target.value,
                        })
                      }
                      className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all text-sm"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                      {t("rank")}
                    </label>
                    <select
                      value={editingUser.rank || ""}
                      onChange={(e) =>
                        setEditingUser({
                          ...editingUser,
                          rank: e.target.value as any,
                        })
                      }
                      className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all appearance-none text-sm"
                    >
                      <option value="">{t("select_rank")}</option>
                      {RANKS.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    {t("email_immutable")}
                  </label>
                  <input
                    type="email"
                    disabled
                    value={editingUser.email || ""}
                    className="w-full bg-m3-surface-container/50 border border-m3-outline/10 rounded-2xl p-4 text-m3-on-surface-variant font-bold opacity-60 cursor-not-allowed"
                  />
                </div>
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
                    {t("role_label")}
                  </label>
                  <select
                    value={editingUser.role || "user"}
                    onChange={(e) =>
                      setEditingUser({
                        ...editingUser,
                        role: e.target.value as "admin" | "user",
                      })
                    }
                    className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all appearance-none"
                  >
                    <option value="user">{t("standard_user")}</option>
                    <option value="admin">{t("admin")}</option>
                  </select>
                </div>
                <div className="pt-4 sticky bottom-0 bg-m3-surface-container md:bg-transparent -mx-6 px-6 pb-6 md:pb-0 md:mx-0 md:px-0 md:relative">
                  <button
                    type="submit"
                    className="w-full m3-button-primary py-4 font-bold uppercase tracking-widest text-sm shadow-lg border-none hover:shadow-xl transition-all"
                  >
                    {t("save_changes")}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Bulk Password Modal */}
        {showBulkPasswordModal && (
          <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-end md:items-center justify-center md:p-4 animate-in fade-in duration-300">
            <div className="m3-modal w-full md:max-w-4xl shadow-2xl border border-m3-outline/10 relative max-h-[90vh] flex flex-col rounded-t-[32px] rounded-b-none md:rounded-[28px] animate-in slide-in-from-bottom-full md:slide-in-from-bottom-0 duration-300">
              <button
                onClick={() => setShowBulkPasswordModal(false)}
                className="absolute top-6 right-6 p-2 hover:bg-m3-surface-variant/20 rounded-full transition-colors text-m3-on-surface-variant"
              >
                <Plus className="rotate-45" size={24} />
              </button>

              <div className="flex items-center gap-4 mb-8 shrink-0">
                <div className="w-12 h-12 bg-m3-primary text-m3-on-primary flex items-center justify-center rounded-2xl shadow-sm">
                  <FileText size={24} />
                </div>
                <div>
                  <h2 className="text-2xl font-bold tracking-tight text-m3-on-surface">
                    {t("reset_password_bulk")}
                  </h2>
                  <p className="text-[10px] text-m3-on-surface-variant font-bold uppercase tracking-widest mt-1">
                    Select users to send reset emails
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-8 overflow-hidden">
                {/* Left Column: User Selection */}
                <div className="flex flex-col overflow-hidden border border-m3-outline/20 rounded-2xl bg-m3-surface-container-low min-h-[300px]">
                  <div className="p-4 bg-m3-primary text-m3-on-primary flex justify-between items-center shrink-0">
                    <span className="text-xs font-bold uppercase tracking-widest text-m3-on-primary">
                      {t("select_users")} ({selectedBulkUserIds.length})
                    </span>
                    <div className="flex gap-4">
                      <button
                        onClick={() =>
                          setSelectedBulkUserIds(users.map((u) => u.uid))
                        }
                        className="text-[10px] font-bold uppercase hover:underline transition-all"
                      >
                        {t("select_all")}
                      </button>
                      <button
                        onClick={() => setSelectedBulkUserIds([])}
                        className="text-[10px] font-bold uppercase hover:underline transition-all"
                      >
                        {t("deselect_all")}
                      </button>
                    </div>
                  </div>
                  <div className="overflow-y-auto p-4 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 bg-m3-surface-container flex-grow scrollbar-hide">
                    {users.map((u) => (
                      <label
                        key={u.uid}
                        className="flex items-center gap-3 p-3 hover:bg-m3-primary/10 rounded-xl transition-all cursor-pointer group border border-m3-outline/10"
                      >
                        <input
                          type="checkbox"
                          checked={selectedBulkUserIds.includes(u.uid)}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedBulkUserIds([
                                ...selectedBulkUserIds,
                                u.uid,
                              ]);
                            } else {
                              setSelectedBulkUserIds(
                                selectedBulkUserIds.filter(
                                  (id) => id !== u.uid,
                                ),
                              );
                            }
                          }}
                          className="w-5 h-5 rounded-lg border-2 border-m3-primary/30 checked:bg-m3-primary transition-all"
                        />
                        <div className="flex flex-col">
                          <span className="font-bold text-sm text-m3-on-surface group-hover:text-m3-primary transition-colors">
                            {u.displayName}
                          </span>
                          <span className="text-[10px] font-bold text-m3-on-surface-variant/60 uppercase tracking-widest">
                            {u.rank} | {u.memberNumber}
                          </span>
                        </div>
                      </label>
                    ))}
                  </div>
                </div>
              </div>

              <div className="p-4 bg-m3-error-container/20 text-m3-error font-bold text-xs rounded-2xl mt-4 border border-m3-error/20 flex items-center gap-3">
                <AlertTriangle size={18} />
                <span>
                  {t("bulk_reset_warning")}
                </span>
              </div>

              <div className="flex gap-4 mt-8 shrink-0">
                <button
                  onClick={() => setShowBulkPasswordModal(false)}
                  className="flex-1 m3-button-tonal py-4 font-bold uppercase tracking-widest text-sm active:scale-95 transition-all outline-none border-none"
                >
                  {t("cancel")}
                </button>
                <button
                  onClick={confirmBulkPasswordUpdate}
                  disabled={isLocked || selectedBulkUserIds.length === 0}
                  className="flex-1 m3-button-primary py-4 font-bold uppercase tracking-widest text-sm disabled:opacity-50 active:scale-95 transition-all shadow-lg border-none"
                >
                  {t("confirm_bulk_send")} ({selectedBulkUserIds.length})
                </button>
              </div>
            </div>
          </div>
        )}

        {/* QR Code Modal */}
        {showQrModal && qrData.length > 0 && (
          <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-end md:items-center justify-center md:p-4 animate-in fade-in duration-300">
            <div className="m3-modal w-full md:max-w-2xl shadow-2xl border border-m3-outline/10 relative max-h-[90vh] overflow-y-auto scrollbar-hide rounded-t-[32px] rounded-b-none md:rounded-[28px] animate-in slide-in-from-bottom-full md:slide-in-from-bottom-0 duration-300">
              <button
                onClick={() => {
                  setShowQrModal(false);
                  setQrData([]);
                }}
                className="absolute top-6 right-6 p-2 hover:bg-m3-surface-variant/20 rounded-full transition-colors text-m3-on-surface-variant"
              >
                <Plus className="rotate-45" size={24} />
              </button>

              <div className="flex items-center gap-4 mb-8">
                <div className="w-12 h-12 bg-m3-primary text-m3-on-primary flex items-center justify-center rounded-2xl shadow-sm">
                  <QrCode size={24} />
                </div>
                <div>
                  <h2 className="text-2xl font-bold tracking-tight text-m3-on-surface">
                    {t("qr_generate_title")}
                  </h2>
                  <p className="text-[10px] text-m3-on-surface-variant font-bold uppercase tracking-widest mt-1">
                    Equipment Identification
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 mb-8">
                {qrData.map((qr, index) => (
                  <div
                    key={index}
                    className="bg-white border border-m3-outline/20 rounded-[28px] p-8 flex flex-col items-center gap-4 shadow-sm qr-to-print"
                  >
                    <div className="bg-white p-4 rounded-2xl shadow-inner border border-m3-outline/5">
                      <QRCodeSVG value={qr.code} size={150} level="H" />
                    </div>
                    <div className="text-center">
                      <p className="font-bold text-m3-on-surface uppercase tracking-tight">
                        {qr.name}
                      </p>
                      <p className="font-mono text-[10px] font-bold text-m3-primary bg-m3-primary/10 px-3 py-1 rounded-full mt-2 inline-block">
                        HEX: {qr.code}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex gap-4">
                <button
                  onClick={handlePrintQr}
                  className="flex-1 m3-button-primary py-4 font-bold uppercase tracking-widest text-sm shadow-lg hover:shadow-xl active:scale-95 transition-all outline-none border-none"
                >
                  {t("print_qr")}
                </button>
                <button
                  onClick={() => {
                    setShowQrModal(false);
                    setQrData([]);
                  }}
                  className="flex-1 m3-button-tonal py-4 font-bold uppercase tracking-widest text-sm active:scale-95 transition-all outline-none border-none"
                >
                  {t("close")}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Delete Confirmation Modal */}
        {showDeleteConfirm && equipmentToDelete && (
          <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-[100] flex items-center justify-center p-4 animate-in fade-in duration-300">
            <div className="m3-modal max-w-md w-full shadow-2xl border border-m3-outline/10">
              <div className="flex items-center gap-4 mb-6 text-m3-error">
                <div className="bg-m3-error-container text-m3-on-error-container p-3 rounded-2xl shadow-sm">
                  <Trash2 size={28} />
                </div>
                <div>
                  <h2 className="text-2xl font-bold tracking-tight">
                    {t("confirm_deletion")}
                  </h2>
                  <p className="text-[10px] font-bold uppercase tracking-widest mt-1 opacity-60">
                    Confirm Deletion
                  </p>
                </div>
              </div>

              <p className="text-m3-on-surface mb-4 font-medium">
                {t("delete_equipment_confirm")}
              </p>
              <div className="bg-m3-surface-container-high rounded-[24px] p-6 mb-8 border border-m3-outline/5">
                <p className="text-[10px] font-bold text-m3-on-surface-variant uppercase tracking-widest mb-1 opacity-50">
                  裝備名稱 Name
                </p>
                <p className="font-bold text-xl text-m3-on-surface">
                  {equipmentToDelete.name}
                </p>
                <p className="text-xs font-mono font-bold mt-2 text-m3-on-surface-variant bg-m3-surface-container p-2 rounded-lg inline-block">
                  {equipmentToDelete.equipmentCode}
                </p>
              </div>

              <div className="flex gap-4">
                <button
                  onClick={confirmDeleteEquipment}
                  className="flex-1 bg-m3-error text-m3-on-error py-4 rounded-2xl font-bold uppercase tracking-widest hover:bg-red-700 transition-all shadow-md hover:shadow-lg active:scale-95 border-none"
                >
                  {t("confirm_delete")}
                </button>
                <button
                  onClick={() => {
                    setShowDeleteConfirm(false);
                    setEquipmentToDelete(null);
                  }}
                  className="flex-1 m3-button-tonal py-4 font-bold uppercase tracking-widest border-none"
                >
                  {t("cancel")}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Import Confirmation Modal */}
        {showImportConfirm && pendingImport && (
          <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-[100] flex items-center justify-center p-4 animate-in fade-in duration-300">
            <div className="m3-modal max-w-md w-full shadow-2xl border border-m3-outline/10">
              <div className="flex items-center gap-4 mb-6 text-amber-600">
                <div className="bg-amber-100 text-amber-700 p-3 rounded-2xl shadow-sm">
                  <AlertCircle size={28} />
                </div>
                <div>
                  <h2 className="text-2xl font-bold tracking-tight">
                    {t("import_confirmation")}
                  </h2>
                  <p className="text-[10px] font-bold uppercase tracking-widest mt-1 opacity-60">
                    Import Confirmation
                  </p>
                </div>
              </div>

              <p className="text-m3-on-surface mb-4 font-medium">
                {t("duplicate_id_notice")}
              </p>
              <div className="space-y-3 mb-8">
                <div className="bg-green-50 border border-green-200 p-4 rounded-2xl flex justify-between items-center">
                  <p className="text-sm font-bold text-green-800 uppercase tracking-tight">
                    新增裝備 New Items
                  </p>
                  <span className="bg-green-600 text-white px-3 py-1 rounded-full text-xs font-bold">
                    {pendingImport.toAdd.length}
                  </span>
                </div>
                <div className="bg-amber-50 border border-amber-200 p-4 rounded-2xl">
                  <div className="flex justify-between items-center mb-1">
                    <p className="text-sm font-bold text-amber-800 uppercase tracking-tight">
                      更新裝備 Duplicate Items
                    </p>
                    <span className="bg-amber-600 text-white px-3 py-1 rounded-full text-xs font-bold">
                      {pendingImport.toUpdate.length}
                    </span>
                  </div>
                  <p className="text-[10px] text-amber-700 font-bold leading-relaxed opacity-80 uppercase tracking-widest mt-2">
                    注意：這將會覆蓋資料庫中現有的裝備內容。
                  </p>
                </div>
              </div>

              <div className="flex flex-col gap-3">
                <button
                  onClick={() =>
                    executeImport(pendingImport.toAdd, pendingImport.toUpdate)
                  }
                  className="w-full m3-button-primary bg-m3-primary text-m3-on-primary py-4 font-bold uppercase tracking-widest text-xs shadow-lg active:scale-95 transition-all border-none"
                >
                  {t("import_all")}
                </button>
                <button
                  onClick={() => executeImport(pendingImport.toAdd, [])}
                  className="w-full m3-button-tonal py-4 font-bold uppercase tracking-widest text-xs active:scale-95 transition-all border-none"
                >
                  {t("import_new_only")}
                </button>
                <button
                  onClick={() => {
                    setShowImportConfirm(false);
                    setPendingImport(null);
                  }}
                  className="w-full py-3 text-xs font-bold uppercase tracking-widest text-m3-on-surface-variant hover:text-m3-on-surface transition-colors"
                >
                  {t("cancel_import")}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Delete Record Confirmation Modal */}
        {showDeleteRecordConfirm && recordToDelete && (
          <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-[100] flex items-center justify-center p-4 animate-in fade-in duration-300">
            <div className="m3-modal max-w-md w-full shadow-2xl border border-m3-outline/10">
              <div className="flex items-center gap-4 mb-6 text-m3-error">
                <div className="bg-m3-error-container text-m3-on-error-container p-3 rounded-2xl shadow-sm">
                  <Trash2 size={28} />
                </div>
                <div>
                  <h2 className="text-2xl font-bold tracking-tight">
                    {t("delete_borrow_record")}
                  </h2>
                  <p className="text-[10px] font-bold uppercase tracking-widest mt-1 opacity-60">
                    Delete Borrowing Record
                  </p>
                </div>
              </div>

              <p className="text-m3-on-surface mb-4 font-medium">
                {t("delete_record_confirm")}
              </p>
              <div className="bg-m3-surface-container-high rounded-[24px] p-6 mb-8 border border-m3-outline/5 space-y-2">
                <p className="font-bold text-lg text-m3-on-surface">
                  {recordToDelete.equipmentName}
                </p>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-m3-on-surface-variant">
                    {recordToDelete.borrowerName}
                  </span>
                  <span className="bg-m3-surface-container px-2 py-0.5 rounded text-[10px] font-mono border border-m3-outline/5">
                    {recordToDelete.rank} {recordToDelete.memberNumber}
                  </span>
                </div>
                <p className="text-[10px] font-mono font-bold text-m3-on-surface-variant bg-m3-surface-container/50 p-2 rounded-lg inline-block">
                  {formatDateTime(recordToDelete.borrowDate)}
                </p>
              </div>

              <div className="flex gap-4">
                <button
                  onClick={confirmDeleteRecord}
                  className="flex-1 bg-m3-error text-m3-on-error py-4 rounded-2xl font-bold uppercase tracking-widest hover:bg-red-700 transition-all shadow-md hover:shadow-lg active:scale-95 border-none text-xs"
                >
                  {t("confirm_delete")}
                </button>
                <button
                  onClick={() => {
                    setShowDeleteRecordConfirm(false);
                    setRecordToDelete(null);
                  }}
                  className="flex-1 m3-button-tonal py-4 font-bold uppercase tracking-widest border-none text-xs"
                >
                  {t("cancel")}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Disable/Enable User Confirmation Modal */}
        {showDeleteUserConfirm && userToDelete && (
          <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-[100] flex items-center justify-center p-4 animate-in fade-in duration-300">
            <div className="m3-modal max-w-md w-full shadow-2xl border border-m3-outline/10">
              <div
                className={cn(
                  "flex items-center gap-4 mb-6",
                  userToDelete.disabled ? "text-green-600" : "text-m3-error",
                )}
              >
                <div
                  className={cn(
                    "p-3 rounded-2xl shadow-sm",
                    userToDelete.disabled
                      ? "bg-green-100"
                      : "bg-m3-error-container text-m3-on-error-container",
                  )}
                >
                  {userToDelete.disabled ? (
                    <Check size={28} />
                  ) : (
                    <UserX size={28} />
                  )}
                </div>
                <div>
                  <h2 className="text-2xl font-bold tracking-tight">
                    {userToDelete.disabled ? t("enable_user") : t("disable_user")}
                  </h2>
                  <p className="text-[10px] font-bold uppercase tracking-widest mt-1 opacity-60">
                    {userToDelete.disabled
                      ? "Enable User Account"
                      : "Disable User Account"}
                  </p>
                </div>
              </div>

              <p className="text-m3-on-surface mb-4 font-medium">
                {t("user_status_confirm_msg_short", { action: userToDelete.disabled ? t("enable") : t("disable") })}
              </p>
              <div className="bg-m3-surface-container-high rounded-[24px] p-6 mb-8 border border-m3-outline/5 space-y-2">
                <p className="font-bold text-xl text-m3-on-surface">
                  {userToDelete.displayName}
                </p>
                <p className="text-xs font-mono font-bold text-m3-on-surface-variant">
                  {userToDelete.email}
                </p>
                <div className="flex items-center gap-2 mt-2">
                  <span className="bg-m3-surface-container px-2 py-1 rounded text-[10px] font-bold text-m3-on-surface-variant border border-m3-outline/5 uppercase tracking-widest">
                    {userToDelete.rank} {userToDelete.memberNumber}
                  </span>
                </div>
              </div>

              <p className="text-[11px] font-bold uppercase tracking-widest mb-8 text-m3-on-surface-variant opacity-70 leading-relaxed">
                {userToDelete.disabled
                  ? t("user_enabled_desc")
                  : t("user_disabled_desc")}
              </p>

              <div className="flex gap-4">
                <button
                  onClick={confirmToggleUserStatus}
                  className={cn(
                    "flex-1 py-4 rounded-2xl font-bold uppercase tracking-widest text-xs shadow-md hover:shadow-lg active:scale-95 transition-all border-none",
                    userToDelete.disabled
                      ? "bg-green-600 text-white hover:bg-green-700"
                      : "bg-m3-error text-m3-on-error hover:bg-red-700",
                  )}
                >
                  {t("confirm_action", { action: userToDelete.disabled ? t("enable") : t("disable") })}
                </button>
                <button
                  onClick={() => {
                    setShowDeleteUserConfirm(false);
                    setUserToDelete(null);
                  }}
                  className="flex-1 m3-button-tonal py-4 font-bold uppercase tracking-widest border-none text-xs"
                >
                  {t("cancel")}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Amend Password Modal */}
        {showAmendPasswordModal && amendPasswordUser && (
          <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-[100] flex items-center justify-center p-4 animate-in fade-in duration-300">
            <div className="m3-modal max-w-md w-full shadow-2xl border border-m3-outline/10">
              <div className="flex items-center gap-4 mb-6 text-m3-primary">
                <div className="bg-m3-primary/10 text-m3-primary p-3 rounded-2xl shadow-sm">
                  <FileText size={28} />
                </div>
                <div>
                  <h2 className="text-2xl font-bold tracking-tight">
                    {t("send_reset_email")}
                  </h2>
                  <p className="text-[10px] font-bold uppercase tracking-widest mt-1 opacity-60">
                    Request Password Reset Email
                  </p>
                </div>
              </div>

              <div className="bg-m3-surface-container-high rounded-[24px] p-6 mb-8 border border-m3-outline/5 space-y-1">
                <p className="text-[9px] font-bold text-m3-on-surface-variant uppercase tracking-widest opacity-60">
                  {t("target_label")} Target
                </p>
                <p className="font-bold text-lg text-m3-on-surface">
                  {amendPasswordUser.displayName}
                </p>
                <p className="text-xs font-mono font-bold text-m3-on-surface-variant opacity-70">
                  {amendPasswordUser.email}
                </p>
              </div>

              <div className="space-y-6">
                <div className="p-4 bg-m3-primary/10 text-m3-primary font-bold text-xs rounded-2xl border border-m3-primary/20 leading-relaxed">
                  {t("reset_password_prompt")}
                </div>

                <div className="flex gap-4">
                  <button
                    onClick={confirmAmendUserPassword}
                    disabled={isAmendingPassword}
                    className="flex-1 m3-button-primary py-4 font-bold uppercase tracking-widest text-xs shadow-lg active:scale-95 transition-all border-none"
                  >
                    {isAmendingPassword ? `${t("processing")}...` : t("agree_and_send")}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAmendPasswordModal(false);
                      setAmendPasswordUser(null);
                    }}
                    className="flex-1 m3-button-tonal py-4 font-bold uppercase tracking-widest text-xs active:scale-95 transition-all border-none"
                  >
                    {t("cancel")}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* First Time Password Modal */}
        {showFirstTimePasswordModal && (
          <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-[100] flex items-center justify-center p-4 animate-in fade-in duration-300">
            <div className="m3-modal max-w-md w-full shadow-2xl border border-m3-outline/10">
              <div className="flex items-center gap-4 mb-8 text-m3-primary">
                <div className="bg-m3-primary text-m3-on-primary p-3 rounded-2xl shadow-md">
                  <Key size={30} />
                </div>
                <div>
                  <h2 className="text-2xl font-bold tracking-tight">
                    {t("set_new_password")}
                  </h2>
                  <p className="text-[10px] font-bold uppercase tracking-widest mt-1 opacity-60">
                    Set Your Password
                  </p>
                </div>
              </div>

              <div className="bg-m3-secondary-container/30 rounded-2xl p-5 mb-8 border border-m3-secondary/10 flex items-start gap-4">
                <div className="bg-white p-2 rounded-full text-m3-primary">
                  <CheckCircle2 size={18} />
                </div>
                <p className="text-sm font-medium text-m3-on-surface leading-normal">
                  {t("reset_password_success")}
                </p>
              </div>

              <form onSubmit={handleFirstTimeRegister} className="space-y-8">
                <div className="space-y-3">
                  <label className="block text-[10px] font-bold text-m3-on-surface-variant uppercase tracking-widest ml-1">
                    {t("password_login_label")}
                  </label>
                  <div className="relative group">
                    <input
                      type="password"
                      required
                      value={firstTimePassword}
                      onChange={(e) => setFirstTimePassword(e.target.value)}
                      className="w-full bg-m3-surface-container border border-m3-outline/20 rounded-2xl p-4 focus:outline-none focus:border-m3-primary font-bold shadow-sm transition-all focus:ring-1 focus:ring-m3-primary/30"
                      placeholder="••••••••"
                      autoFocus
                    />
                    <div className="absolute right-4 top-1/2 -translate-y-1/2 text-m3-on-surface-variant/30 group-focus-within:text-m3-primary transition-colors">
                      <Lock size={18} />
                    </div>
                  </div>
                </div>

                <div className="flex gap-4">
                  <button
                    type="submit"
                    disabled={isRegisteringFirstTime}
                    className="flex-1 m3-button-primary py-4 font-bold uppercase tracking-widest text-xs shadow-lg active:scale-95 transition-all border-none"
                  >
                    {isRegisteringFirstTime ? `${t("processing")}...` : t("confirm_set")}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowFirstTimePasswordModal(false);
                      setFirstTimePassword("");
                    }}
                    className="flex-1 m3-button-tonal py-4 font-bold uppercase tracking-widest text-xs active:scale-95 transition-all border-none"
                  >
                    {t("cancel")}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </main>
        {/* Bottom Navigation (Mobile Only) */}
        <nav className="fixed bottom-0 left-0 right-0 bg-m3-surface-container border-t border-m3-outline/10 z-40 md:hidden flex items-center justify-around p-2 pb-safe shadow-[0px_-4px_12px_rgba(0,0,0,0.05)]">
          <button
            onClick={() => setActiveTab("borrow")}
            className={cn(
              "flex flex-col items-center gap-1 p-2 rounded-2xl transition-all w-20",
              activeTab === "borrow" ? "text-m3-primary" : "text-m3-on-surface-variant opacity-60"
            )}
          >
            <ArrowLeftRight size={20} className={activeTab === "borrow" ? "scale-110" : ""} />
            <span className="text-[10px] font-bold uppercase tracking-widest">{t("nav_borrow")}</span>
          </button>
          <button
            onClick={() => setActiveTab("return")}
            className={cn(
              "flex flex-col items-center gap-1 p-2 rounded-2xl transition-all w-20",
              activeTab === "return" ? "text-m3-primary" : "text-m3-on-surface-variant opacity-60"
            )}
          >
            <RotateCcw size={20} className={activeTab === "return" ? "scale-110" : ""} />
            <span className="text-[10px] font-bold uppercase tracking-widest">{t("nav_return")}</span>
          </button>
          <button
            onClick={() => setActiveTab("exchange")}
            className={cn(
              "flex flex-col items-center gap-1 p-2 rounded-2xl transition-all w-20",
              activeTab === "exchange" ? "text-m3-primary" : "text-m3-on-surface-variant opacity-60"
            )}
          >
            <ArrowRightLeft size={20} className={activeTab === "exchange" ? "scale-110" : ""} />
            <span className="text-[10px] font-bold uppercase tracking-widest">{t("nav_exchange")}</span>
          </button>
          <button
            onClick={() => setActiveTab("extend")}
            className={cn(
              "flex flex-col items-center gap-1 p-2 rounded-2xl transition-all w-20",
              activeTab === "extend" ? "text-m3-primary" : "text-m3-on-surface-variant opacity-60"
            )}
          >
            <RefreshCw size={20} className={activeTab === "extend" ? "scale-110" : ""} />
            <span className="text-[10px] font-bold uppercase tracking-widest">{t("nav_extend")}</span>
          </button>
          <button
            onClick={() => setActiveTab("qr-scan")}
            className={cn(
              "flex flex-col items-center gap-1 p-2 rounded-2xl transition-all w-20",
              activeTab === "qr-scan" ? "text-m3-primary" : "text-m3-on-surface-variant opacity-60"
            )}
          >
            <QrCode size={20} className={activeTab === "qr-scan" ? "scale-110" : ""} />
            <span className="text-[10px] font-bold uppercase tracking-widest">{t("nav_scan")}</span>
          </button>
        </nav>
      {allModals}
    </div>
  );
}


function DutyInfoForm({
  borrowContext,
  setBorrowContext,
  userProfile,
  t,
}: {
  borrowContext: {
    rank: string;
    memberNumber: string;
    dutyDate: string;
    dutyMatter: string;
  };
  setBorrowContext: React.Dispatch<
    React.SetStateAction<{
      rank: string;
      memberNumber: string;
      dutyDate: string;
      dutyMatter: string;
    }>
  >;
  userProfile: UserProfile | null;
  t: (key: string, variables?: Record<string, string | number>) => string;
}) {
  const fillMyself = () => {
    if (userProfile) {
      setBorrowContext({
        ...borrowContext,
        rank: (userProfile.rank || "").toUpperCase(),
        memberNumber: userProfile.memberNumber || "",
      });
    }
  };

  const resetForm = () => {
    setBorrowContext({
      rank: "",
      memberNumber: "",
      dutyDate: new Date().toISOString().split("T")[0],
      dutyMatter: "",
    });
  };

  return (
    <div className="bg-m3-surface-container rounded-[32px] p-8 shadow-sm border border-m3-outline/10 overflow-hidden relative">
      <div className="absolute top-0 right-0 w-32 h-32 bg-m3-primary/5 rounded-full -mr-16 -mt-16 blur-2xl" />
      <div className="flex items-center justify-between mb-8 relative z-10">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 bg-m3-primary text-m3-on-primary flex items-center justify-center rounded-2xl shadow-md">
            <UserIcon size={24} />
          </div>
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-m3-on-surface">
              {t("borrower_info")}
            </h2>
            <p className="text-xs text-m3-on-surface-variant font-medium uppercase tracking-widest">
              {t("borrower_info_subtitle")}
            </p>
          </div>
        </div>
        <div className="flex gap-3">
          <button
            onClick={resetForm}
            className="m3-button-tonal py-2.5 px-5 text-xs font-bold flex items-center gap-2 group"
          >
            <RotateCcw
              size={14}
              className="group-hover:rotate-180 transition-transform duration-500"
            />
            {t("reset")}
          </button>
          <button
            onClick={fillMyself}
            className="m3-button-primary py-2.5 px-5 text-xs font-bold flex items-center gap-2"
          >
            <UserIcon size={14} />
            {t("fill_myself")}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 relative z-10">
        <div className="space-y-2">
          <label className="flex items-center gap-2 text-[11px] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
            <Shield size={14} /> {t("rank")}
          </label>
          <select
            value={borrowContext.rank || ""}
            onChange={(e) =>
              setBorrowContext({ ...borrowContext, rank: e.target.value })
            }
            className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-4 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all appearance-none shadow-sm"
          >
            <option value="">{t("select_rank")}</option>
            {RANKS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <label className="flex items-center gap-2 text-[11px] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
            <Hash size={14} /> {t("member_no")}
          </label>
          <input
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            value={borrowContext.memberNumber || ""}
            onChange={(e) =>
              setBorrowContext({
                ...borrowContext,
                memberNumber: e.target.value,
              })
            }
            className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-4 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all shadow-sm"
          />
        </div>
        <div className="space-y-2">
          <label className="flex items-center gap-2 text-[11px] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
            <Calendar size={14} /> {t("duty_date")}
          </label>
          <input
            type="date"
            value={borrowContext.dutyDate || ""}
            onChange={(e) =>
              setBorrowContext({ ...borrowContext, dutyDate: e.target.value })
            }
            className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-4 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all shadow-sm"
          />
        </div>
        <div className="space-y-2">
          <label className="flex items-center gap-2 text-[11px] font-bold text-m3-on-surface-variant uppercase tracking-wider ml-1">
            <FileText size={14} /> {t("duty_matter")}
          </label>
          <input
            type="text"
            value={borrowContext.dutyMatter || ""}
            onChange={(e) =>
              setBorrowContext({ ...borrowContext, dutyMatter: e.target.value })
            }
            placeholder={t("duty_matter_placeholder")}
            className="w-full bg-m3-surface border border-m3-outline/20 rounded-2xl px-4 py-4 font-bold focus:border-m3-primary focus:ring-1 focus:ring-m3-primary outline-none transition-all shadow-sm"
          />
        </div>
      </div>
    </div>
  );
}
