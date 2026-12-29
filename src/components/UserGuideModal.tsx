import * as React from "react";
import {
  ArrowLeftRight,
  ArrowRight,
  ArrowRightLeft,
  BookOpen,
  Calendar,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  Eye,
  EyeOff,
  Hand,
  MailCheck,
  MessageSquare,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  UserCheck,
  X,
} from "lucide-react";
import { Language } from "../i18n/translations";
import { cn } from "../lib/utils";

export type GuideTargetTab =
  | "borrow"
  | "return"
  | "exchange"
  | "extend"
  | "qr-scan"
  | "duties"
  | "feedback";

interface UserGuideModalProps {
  isOpen: boolean;
  lang: Language;
  neverShowAgain: boolean;
  onChangeNeverShowAgain: (val: boolean) => void;
  onClose: (forceDismissForever?: boolean) => void;
  onNavigateTab: (tab: GuideTargetTab) => void;
  onToggleLang?: (lang: Language) => void;
  userDisplayName?: string;
}

type SectionId =
  | "overview"
  | "borrow"
  | "return"
  | "exchange"
  | "extend"
  | "qr-scan"
  | "duties"
  | "feedback";

interface TourSectionMeta {
  id: SectionId;
  targetTab: GuideTargetTab;
  labelZh: string;
  labelEn: string;
  stepsZh: string[];
  stepsEn: string[];
}

interface SpotlightStep {
  id: string;
  sectionId: SectionId;
  sectionStep: number;
  targetTab: GuideTargetTab;
  targetId: string;
  icon: React.ReactNode;
  titleZh: string;
  titleEn: string;
  descZh: string;
  descEn: string;
  tipZh?: string;
  tipEn?: string;
}

const SECTIONS: TourSectionMeta[] = [
  {
    id: "overview",
    targetTab: "borrow",
    labelZh: "系統概覽",
    labelEn: "Overview",
    stepsZh: ["左側選單", "語言與帳號"],
    stepsEn: ["Side Menu", "Lang & Profile"],
  },
  {
    id: "borrow",
    targetTab: "borrow",
    labelZh: "借用裝備",
    labelEn: "Borrow",
    stepsZh: ["本人帶入", "值勤日期事項", "選裝備確認"],
    stepsEn: ["Identity", "Duty Details", "Select & Confirm"],
  },
  {
    id: "return",
    targetTab: "return",
    labelZh: "歸還裝備",
    labelEn: "Return",
    stepsZh: ["歸還人資料", "歸還日期", "確認歸還"],
    stepsEn: ["Returner", "Return Date", "Confirm Return"],
  },
  {
    id: "exchange",
    targetTab: "exchange",
    labelZh: "交換裝備",
    labelEn: "Exchange",
    stepsZh: ["查原借用人", "勾選與新接收人"],
    stepsEn: ["Find Holder", "Transfer & Confirm"],
  },
  {
    id: "extend",
    targetTab: "extend",
    labelZh: "延長借用",
    labelEn: "Extend",
    stepsZh: ["驗證身份", "新日期與原因", "確認延長"],
    stepsEn: ["Verify ID", "New Date & Reason", "Extend Item"],
  },
  {
    id: "qr-scan",
    targetTab: "qr-scan",
    labelZh: "QR 掃描",
    labelEn: "QR Scan",
    stepsZh: ["啟動掃描器", "檢視並操作"],
    stepsEn: ["Start Camera", "Inspect / Act"],
  },
  {
    id: "duties",
    targetTab: "duties",
    labelZh: "值勤安排",
    labelEn: "Duty Schedule",
    stepsZh: ["統計與我的更表", "篩選與搜尋", "詳情與申請值勤"],
    stepsEn: ["Stats & Mine", "Filter & Search", "Details & Apply"],
  },
  {
    id: "feedback",
    targetTab: "feedback",
    labelZh: "問題回報",
    labelEn: "Feedback",
    stepsZh: ["問題類型", "主題與詳情", "提交回報"],
    stepsEn: ["Category", "Details", "Submit"],
  },
];

const TOUR_STEPS: SpotlightStep[] = [
  // Overview (1, 2)
  {
    id: "overview-menu",
    sectionId: "overview",
    sectionStep: 1,
    targetTab: "borrow",
    targetId: "tour-menu-btn",
    icon: <Compass size={18} />,
    titleZh: "第 1 步：打開側邊選單",
    titleEn: "Step 1: Open Navigation Menu",
    descZh:
      "點擊左上角「≡」可展開全部功能選單（亦可隨時在選單重開本《使用指南》）；手機版底部亦設有常用分頁捷徑。",
    descEn:
      "Tap '≡' at top-left to open all features (and reopen this User Guide anytime). Mobile also has a quick bottom bar.",
  },
  {
    id: "overview-header-actions",
    sectionId: "overview",
    sectionStep: 2,
    targetTab: "borrow",
    targetId: "tour-header-actions",
    icon: <Sparkles size={18} />,
    titleZh: "第 2 步：語言切換與個人帳號",
    titleEn: "Step 2: Language & Account Menu",
    descZh:
      "右上角可切換「中 / EN」雙語顯示，點擊個人頭像可更改密碼、重開指南或登出（閒置 30 分鐘會自動登出保護）。",
    descEn:
      "Switch '中 / EN' anytime or open your profile menu to change password, reopen this guide, or sign out.",
  },

  // Borrow (1, 2, 3)
  {
    id: "borrow-identity",
    sectionId: "borrow",
    sectionStep: 1,
    targetTab: "borrow",
    targetId: "tour-borrow-fill-myself",
    icon: <UserCheck size={18} />,
    titleZh: "借用第 1 步：一鍵帶入「我本人借用」",
    titleEn: "Borrow Step 1: Tap 'Borrow for Myself'",
    descZh:
      "進入借用裝備頁後，點擊此綠色按鈕即可自動帶入你的職級與隊員編號（或手動選擇其他借用人的職級與編號）。",
    descEn:
      "Tap this green button to auto-fill your Rank & Member No., or enter another borrower's details manually.",
  },
  {
    id: "borrow-duty",
    sectionId: "borrow",
    sectionStep: 2,
    targetTab: "borrow",
    targetId: "tour-duty-matter-field",
    icon: <Calendar size={18} />,
    titleZh: "借用第 2 步：填寫值勤日期與值勤事項",
    titleEn: "Borrow Step 2: Fill Duty Date & Matter",
    descZh:
      "確認「值勤日期」並於此欄填寫「值勤事項」（例如：銅鑼灣例行當值／訓練），填妥後才可確認借出裝備。",
    descEn:
      "Set the Duty Date and enter Duty Matter (required) before selecting an item to borrow.",
  },
  {
    id: "borrow-select",
    sectionId: "borrow",
    sectionStep: 3,
    targetTab: "borrow",
    targetId: "tour-borrow-list",
    icon: <MailCheck size={18} />,
    titleZh: "借用第 3 步：選取裝備並確認借用",
    titleEn: "Borrow Step 3: Select Item & Confirm",
    descZh:
      "在下方清單搜尋或點選可借用裝備並按「確認借用」；提交後系統會自動發送電郵通知。",
    descEn:
      "Search or pick an available item below and press 'Confirm Borrow'. Once submitted, the system automatically sends an email notification.",
  },

  // Return (1, 2, 3)
  {
    id: "return-identity",
    sectionId: "return",
    sectionStep: 1,
    targetTab: "return",
    targetId: "tour-return-identity-card",
    icon: <RotateCcw size={18} />,
    titleZh: "歸還第 1 步：確認歸還人身份",
    titleEn: "Return Step 1: Enter Returner Identity",
    descZh:
      "系統已切換至「歸還裝備」頁。請先按「我本人歸還」或輸入歸還人的職級及隊員編號。",
    descEn:
      "Switched to Return Equipment. Tap 'Self Return' or enter the returner's Rank & Member No.",
  },
  {
    id: "return-date",
    sectionId: "return",
    sectionStep: 2,
    targetTab: "return",
    targetId: "tour-return-date-field",
    icon: <Calendar size={18} />,
    titleZh: "歸還第 2 步：核對歸還日期",
    titleEn: "Return Step 2: Check Return Date",
    descZh:
      "確認「歸還日期」（預設為今天，如需補登較早歸還紀錄可在此修改）。",
    descEn:
      "Verify the Return Date (defaults to today; adjust here if backdating a return).",
  },
  {
    id: "return-list",
    sectionId: "return",
    sectionStep: 3,
    targetTab: "return",
    targetId: "tour-return-list",
    icon: <CheckCircle2 size={18} />,
    titleZh: "歸還第 3 步：選擇裝備確認歸還",
    titleEn: "Return Step 3: Select Item to Return",
    descZh:
      "於下方清單找出已借用裝備並按「確認歸還」即可（若裝備配件到期，系統會自動標示為「維修中」）。",
    descEn:
      "Locate the borrowed item below and confirm return (expired accessories auto-flag the item for Maintenance).",
  },

  // Exchange (1, 2)
  {
    id: "exchange-lookup",
    sectionId: "exchange",
    sectionStep: 1,
    targetTab: "exchange",
    targetId: "tour-exchange-holder-inputs",
    icon: <Search size={18} />,
    titleZh: "交換第 1 步：查詢原借用人持有裝備",
    titleEn: "Exchange Step 1: Look Up Current Holder",
    descZh:
      "在「交換裝備」輸入原借用人的職級與編號並按「讀取裝備」，載入對方現正持有的借出項目。",
    descEn:
      "Enter the original holder's Rank & Member No. and click 'Load Items' to list their borrowed gear.",
  },
  {
    id: "exchange-transfer",
    sectionId: "exchange",
    sectionStep: 2,
    targetTab: "exchange",
    targetId: "tour-exchange-card",
    icon: <ArrowRightLeft size={18} />,
    titleZh: "交換第 2 步：勾選裝備並填寫新接收人",
    titleEn: "Exchange Step 2: Tick Items & New Receiver",
    descZh:
      "勾選要交接的裝備後，於下方「新接收人」區塊填入接收人的職級、編號及值勤詳情並確認轉移。",
    descEn:
      "Tick the items to hand off, then fill in the New Receiver card below and confirm transfer.",
  },

  // Extend (1, 2, 3)
  {
    id: "extend-identity",
    sectionId: "extend",
    sectionStep: 1,
    targetTab: "extend",
    targetId: "tour-extend-identity-card",
    icon: <UserCheck size={18} />,
    titleZh: "延長第 1 步：驗證身份載入清單",
    titleEn: "Extend Step 1: Verify Identity",
    descZh:
      "在「延長借用」按「我本人借用」或輸入職級及編號，系統會自動讀取可延長的借用紀錄。",
    descEn:
      "Tap 'Borrow for Myself' or enter Rank & Member No. to load your active borrowed items.",
  },
  {
    id: "extend-details",
    sectionId: "extend",
    sectionStep: 2,
    targetTab: "extend",
    targetId: "tour-extend-details-card",
    icon: <Calendar size={18} />,
    titleZh: "延長第 2 步：設定新值勤日期與原因",
    titleEn: "Extend Step 2: Set New Date & Reason",
    descZh:
      "於此填寫延長後的新值勤日期及延期事項說明（例如：延續訓練／額外支援）。",
    descEn:
      "Select the new duty date and enter the reason for extending the loan.",
  },
  {
    id: "extend-list",
    sectionId: "extend",
    sectionStep: 3,
    targetTab: "extend",
    targetId: "tour-extend-list",
    icon: <RefreshCw size={18} />,
    titleZh: "延長第 3 步：在項目上按確認延長",
    titleEn: "Extend Step 3: Confirm Extension",
    descZh:
      "從下方「可延長借用清單」對準目標裝備按下延長，即完成更新並發送電郵通知。",
    descEn:
      "Click extend on the target item below to update the due date and send an email receipt.",
  },

  // QR Scan (1, 2)
  {
    id: "qr-camera",
    sectionId: "qr-scan",
    sectionStep: 1,
    targetTab: "qr-scan",
    targetId: "tour-qr-reader-box",
    icon: <QrCode size={18} />,
    titleZh: "掃描第 1 步：啟動相機掃描 QR 標籤",
    titleEn: "QR Step 1: Start Camera Scanner",
    descZh:
      "切換至「QR 掃描」後授權相機權限，將鏡頭對準裝備上的 QR Code 標籤即可自動辨識。",
    descEn:
      "Allow camera permissions here and point your camera at any equipment QR label.",
  },
  {
    id: "qr-result",
    sectionId: "qr-scan",
    sectionStep: 2,
    targetTab: "qr-scan",
    targetId: "tour-qr-result-panel",
    icon: <ArrowLeftRight size={18} />,
    titleZh: "掃描第 2 步：即時檢視持有人或借還",
    titleEn: "QR Step 2: View Status or Borrow / Return",
    descZh:
      "掃描成功後右側會顯示裝備配件到期日、目前借用人及一鍵借出／歸還操作按鈕。",
    descEn:
      "Once scanned, accessory expiry dates, current holder, and instant Borrow/Return buttons appear here.",
  },

  // Duties (1, 2, 3)
  {
    id: "duties-stats",
    sectionId: "duties",
    sectionStep: 1,
    targetTab: "duties",
    targetId: "tour-duty-stats",
    icon: <CalendarDays size={18} />,
    titleZh: "值勤第 1 步：檢視值勤統計與我的更表",
    titleEn: "Duty Step 1: Duty Stats & My Schedule",
    descZh:
      "上方三張統計卡一目了然顯示「將來值勤」、「我的值勤」及「未來 7 天」場次，點擊卡片即可快速切換篩選（手機底部快捷列亦可一鍵直達本頁）。",
    descEn:
      "These summary cards show Upcoming, My Duties, and Next 7 Days counts. Tap a card to filter instantly (also reachable anytime from the mobile bottom bar).",
  },
  {
    id: "duties-filters",
    sectionId: "duties",
    sectionStep: 2,
    targetTab: "duties",
    targetId: "tour-duty-filters",
    icon: <SlidersHorizontal size={18} />,
    titleZh: "值勤第 2 步：篩選更表、搜尋與時間範圍",
    titleEn: "Duty Step 2: Filter, Search & Date Range",
    descZh:
      "可切換「將來值勤」、「我的值勤」或「過往紀錄」，並輸入關鍵字搜尋地點／隊員，或以「本月／下月／自訂日期」快速定位更表。",
    descEn:
      "Switch between Upcoming, My Duties, and Past records, search by location or member, or narrow results by This Month, Next Month, or Custom Dates.",
  },
  {
    id: "duties-timeline",
    sectionId: "duties",
    sectionStep: 3,
    targetTab: "duties",
    targetId: "tour-duty-timeline",
    icon: <Hand size={18} />,
    titleZh: "值勤第 3 步：查閱更表詳情與申請參與值勤",
    titleEn: "Duty Step 3: View Details & Apply for Duty",
    descZh:
      "每張值勤卡顯示日期時間、地點、已編排隊員、缺人提示及更動通知；如未編入該更，可按「申請參與值勤」（支援全更／遲到／早退並自動檢查時間衝突），審批前亦可隨時撤回。",
    descEn:
      "Each card shows date, time, venue, assigned members, staffing status, and change alerts. Tap 'Apply for Duty' on open shifts (full, late, or early leave with conflict checks) and withdraw anytime before approval.",
  },

  // Feedback (1, 2, 3)
  {
    id: "feedback-category",
    sectionId: "feedback",
    sectionStep: 1,
    targetTab: "feedback",
    targetId: "tour-feedback-categories",
    icon: <MessageSquare size={18} />,
    titleZh: "回報第 1 步：選擇問題類型",
    titleEn: "Feedback Step 1: Pick Category",
    descZh:
      "若遇到裝備損壞或系統操作問題，請先於此選擇「系統故障」、「改善建議」或「其他問題」。",
    descEn:
      "Choose 'Bug / Error', 'Suggestion', or 'Other' when reporting gear or system issues.",
  },
  {
    id: "feedback-fields",
    sectionId: "feedback",
    sectionStep: 2,
    targetTab: "feedback",
    targetId: "tour-feedback-fields",
    icon: <Search size={18} />,
    titleZh: "回報第 2 步：填寫主題與詳細情況",
    titleEn: "Feedback Step 2: Enter Title & Details",
    descZh:
      "填寫簡短主題及下方詳細描述（建議附上裝備編號或畫面情況），方便管理員跟進。",
    descEn:
      "Provide a concise title and clear description below so administrators can investigate.",
  },
  {
    id: "feedback-submit",
    sectionId: "feedback",
    sectionStep: 3,
    targetTab: "feedback",
    targetId: "tour-feedback-submit",
    icon: <CheckCircle2 size={18} />,
    titleZh: "回報第 3 步：送出回報並完成導覽",
    titleEn: "Feedback Step 3: Submit & Finish Tour",
    descZh:
      "點擊「提交回報」即時通知管理員。你已完成全部導覽！如日後不想每次登入再彈出，可勾選下方「永不自動彈出」。",
    descEn:
      "Press Submit to alert admins. Tour complete! Check 'Never show again' below if you don't want it at next sign-in.",
  },
];

interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

const UserGuideModal: React.FC<UserGuideModalProps> = ({
  isOpen,
  lang,
  neverShowAgain,
  onChangeNeverShowAgain,
  onClose,
  onNavigateTab,
  onToggleLang,
  userDisplayName,
}) => {
  const [stepIdx, setStepIdx] = React.useState(0);
  const [targetRect, setTargetRect] = React.useState<TargetRect | null>(null);
  const [viewport, setViewport] = React.useState(() => ({
    width: typeof window !== "undefined" ? window.innerWidth : 1024,
    height: typeof window !== "undefined" ? window.innerHeight : 768,
  }));
  const sectionPillsRef = React.useRef<HTMLDivElement | null>(null);

  const current = TOUR_STEPS[stepIdx] || TOUR_STEPS[0];
  const currentSection =
    SECTIONS.find((s) => s.id === current.sectionId) || SECTIONS[0];

  React.useEffect(() => {
    if (!isOpen) return;
    setStepIdx(0);
    setTargetRect(null);
    onNavigateTab(TOUR_STEPS[0].targetTab);
  }, [isOpen, onNavigateTab]);

  // Measure target element & keep spotlight locked during scroll/resize/lazy-mount
  React.useEffect(() => {
    if (!isOpen) return;
    const step = TOUR_STEPS[stepIdx];
    if (!step) return;

    onNavigateTab(step.targetTab);
    setTargetRect(null);

    let cancelled = false;
    let pollTimer: number | undefined;
    let settleRaf: number | undefined;
    let observer: ResizeObserver | null = null;
    let observedEl: HTMLElement | null = null;
    let attempts = 0;

    const measure = () => {
      if (cancelled || !observedEl) return;
      const rect = observedEl.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const pad = 6;
      const maxW = window.innerWidth;
      const maxH = window.innerHeight;
      const left = Math.max(4, rect.left - pad);
      const top = Math.max(4, rect.top - pad);
      const right = Math.min(maxW - 4, rect.right + pad);
      const bottom = Math.min(maxH - 4, rect.bottom + pad);
      setTargetRect({
        top,
        left,
        width: Math.max(24, right - left),
        height: Math.max(24, bottom - top),
      });
    };

    const locateAndScroll = () => {
      if (cancelled) return;
      const el = document.querySelector<HTMLElement>(
        `[data-tour-id="${step.targetId}"]`,
      );
      if (el && el.getBoundingClientRect().width > 0) {
        observedEl = el;
        el.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
        measure();

        const startAt = performance.now();
        const tick = () => {
          if (cancelled) return;
          measure();
          if (performance.now() - startAt < 650) {
            settleRaf = window.requestAnimationFrame(tick);
          }
        };
        settleRaf = window.requestAnimationFrame(tick);

        if (typeof ResizeObserver !== "undefined") {
          observer = new ResizeObserver(measure);
          observer.observe(el);
        }
        return;
      }

      if (attempts < 35) {
        attempts++;
        pollTimer = window.setTimeout(locateAndScroll, 75);
      }
    };

    locateAndScroll();

    const handleViewportChange = () => {
      setViewport({ width: window.innerWidth, height: window.innerHeight });
      measure();
    };
    window.addEventListener("scroll", handleViewportChange, { passive: true, capture: true });
    window.addEventListener("resize", handleViewportChange, { passive: true });

    const activePill = sectionPillsRef.current?.querySelector<HTMLButtonElement>(
      `[data-guide-section="${step.sectionId}"]`,
    );
    activePill?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });

    return () => {
      cancelled = true;
      if (pollTimer) window.clearTimeout(pollTimer);
      if (settleRaf) window.cancelAnimationFrame(settleRaf);
      observer?.disconnect();
      window.removeEventListener("scroll", handleViewportChange, true);
      window.removeEventListener("resize", handleViewportChange);
    };
  }, [isOpen, stepIdx, onNavigateTab]);

  React.useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      } else if (e.key === "ArrowRight") {
        setStepIdx((prev) => Math.min(TOUR_STEPS.length - 1, prev + 1));
      } else if (e.key === "ArrowLeft") {
        setStepIdx((prev) => Math.max(0, prev - 1));
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isZh = lang === "zh";
  const isFirst = stepIdx === 0;
  const isLast = stepIdx === TOUR_STEPS.length - 1;
  const isMobile = viewport.width < 768;

  // Smart tour card positioning so the spotlighted target stays visible
  const getCardStyle = (): React.CSSProperties => {
    if (isMobile) {
      const targetCenterY = targetRect
        ? targetRect.top + targetRect.height / 2
        : viewport.height * 0.25;
      const dockTop = targetCenterY > viewport.height * 0.48;
      return dockTop
        ? {
            position: "fixed",
            top: "8px",
            left: "8px",
            right: "8px",
            maxHeight: "62vh",
          }
        : {
            position: "fixed",
            bottom: "0px",
            left: "0px",
            right: "0px",
            maxHeight: "66vh",
          };
    }

    const cardWidth = Math.min(430, viewport.width - 32);
    const estCardHeight = 350;
    const margin = 16;

    if (!targetRect) {
      return {
        position: "fixed",
        bottom: "24px",
        right: "24px",
        width: `${cardWidth}px`,
        maxHeight: "82vh",
      };
    }

    const clampedLeft = Math.max(
      margin,
      Math.min(targetRect.left, viewport.width - cardWidth - margin),
    );
    const spaceBelow = viewport.height - (targetRect.top + targetRect.height) - margin;
    const spaceAbove = targetRect.top - margin;

    if (spaceBelow >= estCardHeight) {
      return {
        position: "fixed",
        top: `${targetRect.top + targetRect.height + 14}px`,
        left: `${clampedLeft}px`,
        width: `${cardWidth}px`,
        maxHeight: `${Math.max(260, spaceBelow - 14)}px`,
      };
    }

    if (spaceAbove >= estCardHeight) {
      return {
        position: "fixed",
        bottom: `${viewport.height - targetRect.top + 14}px`,
        left: `${clampedLeft}px`,
        width: `${cardWidth}px`,
        maxHeight: `${Math.max(260, spaceAbove - 14)}px`,
      };
    }

    // Large target card (like available equipment list): anchor opposite top/bottom corner
    const targetTopBias = targetRect.top + targetRect.height / 2 < viewport.height / 2;
    return targetTopBias
      ? {
          position: "fixed",
          bottom: "20px",
          right: "20px",
          width: `${cardWidth}px`,
          maxHeight: "76vh",
        }
      : {
          position: "fixed",
          top: "82px",
          right: "20px",
          width: `${cardWidth}px`,
          maxHeight: "76vh",
        };
  };

  const dockTopMobile =
    isMobile &&
    targetRect &&
    targetRect.top + targetRect.height / 2 > viewport.height * 0.48;

  const sectionSteps = isZh ? currentSection.stepsZh : currentSection.stepsEn;

  return (
    <div className="fixed inset-0 z-[110] pointer-events-auto">
      {/* Clickable dim layer */}
      <div
        className={cn(
          "fixed inset-0 transition-colors duration-300",
          targetRect ? "bg-transparent" : "bg-[#0a160e]/55",
        )}
        onClick={() => onClose()}
      />

      {/* Live Spotlight Cutout Hole + Glowing Ring */}
      {targetRect && (
        <div
          aria-hidden="true"
          style={{
            position: "fixed",
            top: `${targetRect.top}px`,
            left: `${targetRect.left}px`,
            width: `${targetRect.width}px`,
            height: `${targetRect.height}px`,
            borderRadius: "20px",
            boxShadow:
              "0 0 0 9999px rgba(10, 22, 14, 0.58), 0 0 0 3px #a2f7ae, 0 0 26px rgba(162, 247, 174, 0.65)",
            transition: "all 260ms cubic-bezier(0.22, 1, 0.36, 1)",
            pointerEvents: "none",
            zIndex: 111,
          }}
        >
          <div
            style={{
              position: "absolute",
              top: targetRect.top > 36 ? "-30px" : "8px",
              left: "8px",
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#1b6d34] text-white border border-[#a2f7ae] text-xs sm:text-[0.8125rem] font-bold shadow-lg whitespace-nowrap"
          >
            <span className="w-2 h-2 rounded-full bg-[#a2f7ae] animate-ping" />
            <span>
              {isZh
                ? `${currentSection.labelZh} · 第 ${current.sectionStep} 步`
                : `${currentSection.labelEn} · Step ${current.sectionStep}`}
            </span>
          </div>
        </div>
      )}

      {/* Floating Tour Guide Card */}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="user-guide-modal-title"
        style={{ ...getCardStyle(), zIndex: 115 }}
        onClick={(e) => e.stopPropagation()}
        className={cn(
          "bg-m3-surface-container shadow-2xl border border-m3-outline/20 flex flex-col overflow-hidden transition-all duration-200",
          isMobile && !dockTopMobile
            ? "rounded-t-[28px] rounded-b-none"
            : "rounded-[24px]",
          dockTopMobile && "pt-safe",
        )}
      >
        {/* Header */}
        <div className="bg-[#1b6d34] dark:bg-[#154e26] text-white px-4 py-3.5 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
              <BookOpen size={17} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-white/20 text-white">
                  {isZh
                    ? `步驟 ${stepIdx + 1} / ${TOUR_STEPS.length}`
                    : `Step ${stepIdx + 1} / ${TOUR_STEPS.length}`}
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-0.5 rounded-full bg-emerald-950/40 text-emerald-100">
                  <Eye size={12} />
                  {isZh ? currentSection.labelZh : currentSection.labelEn}
                </span>
              </div>
              <h2
                id="user-guide-modal-title"
                className="text-[0.9375rem] sm:text-base font-bold tracking-tight mt-1 truncate"
              >
                {isZh ? "系統使用指南 Spotlight" : "Interactive User Guide"}
                {userDisplayName ? ` · ${userDisplayName}` : ""}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onToggleLang && (
              <div className="flex bg-black/20 rounded-full p-0.5 border border-white/15">
                <button
                  type="button"
                  onClick={() => onToggleLang("zh")}
                  className={cn(
                    "px-2.5 py-1 rounded-full text-xs font-bold transition-all",
                    isZh ? "keep-light bg-white text-[#1b6d34]" : "text-white/80 hover:text-white",
                  )}
                >
                  中
                </button>
                <button
                  type="button"
                  onClick={() => onToggleLang("en")}
                  className={cn(
                    "px-2.5 py-1 rounded-full text-xs font-bold transition-all",
                    !isZh ? "keep-light bg-white text-[#1b6d34]" : "text-white/80 hover:text-white",
                  )}
                >
                  EN
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={() => onClose()}
              aria-label={isZh ? "關閉使用指南" : "Close guide"}
              className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Section Chapter Strip */}
        <div
          ref={sectionPillsRef}
          className="px-3.5 py-2.5 bg-m3-surface border-b border-m3-outline/10 flex items-center gap-1.5 overflow-x-auto shrink-0"
        >
          {SECTIONS.map((sec, sIdx) => {
            const firstIdx = TOUR_STEPS.findIndex((st) => st.sectionId === sec.id);
            const isCurrentSec = sec.id === current.sectionId;
            const currentSecOrder = SECTIONS.findIndex((s) => s.id === current.sectionId);
            const isPastSec = sIdx < currentSecOrder;

            return (
              <React.Fragment key={sec.id}>
                <button
                  type="button"
                  data-guide-section={sec.id}
                  onClick={() => firstIdx >= 0 && setStepIdx(firstIdx)}
                  className={cn(
                    "px-3 py-1.5 rounded-full text-[0.8125rem] font-bold whitespace-nowrap transition-all shrink-0",
                    isCurrentSec
                      ? "bg-m3-primary text-m3-on-primary shadow-sm"
                      : isPastSec
                        ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-200/70"
                        : "bg-m3-surface-container text-m3-on-surface-variant hover:bg-m3-surface-variant/40",
                  )}
                >
                  {isZh ? sec.labelZh : sec.labelEn}
                </button>
                {sIdx < SECTIONS.length - 1 && (
                  <ArrowRight
                    size={13}
                    className="text-m3-on-surface-variant/30 shrink-0"
                  />
                )}
              </React.Fragment>
            );
          })}
        </div>

        {/* Active Step Content + Sequential 1 -> 2 -> 3 Sub-step Bar */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-3.5">
          {/* Sub-step Sequence Chain (1 -> 2 -> 3) */}
          <div className="flex flex-wrap items-center gap-2 px-3 py-2 rounded-xl bg-m3-surface border border-m3-outline/10 text-[0.8125rem] font-bold">
            {sectionSteps.map((label, i) => {
              const num = i + 1;
              const isActiveSub = num === current.sectionStep;
              const isDoneSub = num < current.sectionStep;
              const targetGlobalIdx = TOUR_STEPS.findIndex(
                (st) => st.sectionId === current.sectionId && st.sectionStep === num,
              );
              return (
                <React.Fragment key={num}>
                  <button
                    type="button"
                    onClick={() => targetGlobalIdx >= 0 && setStepIdx(targetGlobalIdx)}
                    className={cn(
                      "inline-flex items-center gap-1 px-2.5 py-1 rounded-lg transition-all",
                      isActiveSub
                        ? "bg-m3-primary text-m3-on-primary shadow-sm"
                        : isDoneSub
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-m3-surface-container text-m3-on-surface-variant opacity-85 hover:opacity-100",
                    )}
                  >
                    <span className="font-mono font-black">{num}.</span>
                    <span>{label}</span>
                  </button>
                  {i < sectionSteps.length - 1 && (
                    <ArrowRight size={13} className="text-m3-on-surface-variant/40 shrink-0" />
                  )}
                </React.Fragment>
              );
            })}
          </div>

          {/* Focused Step Card */}
          <div className="p-4 rounded-2xl bg-white border border-m3-outline/15 shadow-sm flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-m3-primary/10 text-m3-primary flex items-center justify-center shrink-0 mt-0.5">
              {current.icon}
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="font-extrabold text-[1.0625rem] sm:text-lg text-m3-on-surface leading-snug">
                {isZh ? current.titleZh : current.titleEn}
              </h3>
              <p className="text-[0.9375rem] text-m3-on-surface-variant font-medium leading-[1.65] mt-1.5">
                {isZh ? current.descZh : current.descEn}
              </p>
            </div>
          </div>
        </div>

        {/* Footer: Never-Show Option + Controls */}
        <div
          className={cn(
            "px-4 py-3.5 bg-m3-surface border-t border-m3-outline/10 space-y-3 shrink-0",
            isMobile && !dockTopMobile && "pb-safe",
          )}
        >
          <label className="flex items-center gap-2.5 cursor-pointer select-none text-[0.8125rem] leading-snug font-semibold text-m3-on-surface">
            <input
              type="checkbox"
              checked={neverShowAgain}
              onChange={(e) => onChangeNeverShowAgain(e.target.checked)}
              className="w-4 h-4 shrink-0 rounded accent-[#1b6d34] cursor-pointer"
            />
            <span>
              {isZh
                ? "永不自動彈出此使用指南（日後可於選單重開）"
                : "Never show automatically (reopen anytime from menu)"}
            </span>
          </label>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => onClose(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-sm font-bold bg-rose-50 text-rose-700 border-2 border-rose-300 hover:bg-rose-100 hover:border-rose-400 active:scale-95 transition-all shadow-sm"
            >
              <EyeOff size={15} className="shrink-0" />
              <span>{isZh ? "永不彈出並關閉" : "Never Show Again"}</span>
            </button>

            <div className="flex items-center gap-2 ml-auto">
              {!isFirst && (
                <button
                  type="button"
                  onClick={() => setStepIdx((prev) => Math.max(0, prev - 1))}
                  className="m3-button-tonal px-5 py-2.5 text-sm font-bold flex items-center gap-1"
                >
                  <ChevronLeft size={16} />
                  <span>{isZh ? "上一步" : "Back"}</span>
                </button>
              )}

              {!isLast ? (
                <button
                  type="button"
                  onClick={() =>
                    setStepIdx((prev) => Math.min(TOUR_STEPS.length - 1, prev + 1))
                  }
                  className="m3-button-primary px-5 py-2.5 text-sm font-bold flex items-center gap-1 shadow-md"
                >
                  <span>{isZh ? "下一步" : "Next"}</span>
                  <ChevronRight size={16} />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onClose()}
                  className="m3-button-primary px-5 py-2.5 text-sm font-bold flex items-center gap-1 shadow-md"
                >
                  <CheckCircle2 size={16} />
                  <span>{isZh ? "完成導覽" : "Finish"}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default UserGuideModal;
