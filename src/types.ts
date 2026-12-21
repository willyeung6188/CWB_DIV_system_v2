export type EquipmentStatus = 'available' | 'borrowed' | 'maintenance';

export interface Accessory {
  name: string;
  expiryDate: string;
}

export interface Equipment {
  id: string;
  name: string;
  category: string;
  equipmentCode: string;
  purchaseDate?: string;
  accessories?: Accessory[];
  status: EquipmentStatus;
  currentBorrowerId?: string;
  currentBorrowerName?: string;
  currentBorrowerRank?: string;
  currentBorrowerMemberNumber?: string;
  currentBorrowerDutyDate?: string;
  currentBorrowerDutyMatter?: string;
  lastUpdated: string;
}

export interface BorrowRecord {
  id: string;
  equipmentId: string;
  equipmentName: string;
  borrowerId: string;
  borrowerName: string;
  borrowDate: string;
  returnDate?: string;
  status: 'borrowed' | 'returned' | 'extended';
  rank?: string;
  memberNumber?: string;
  dutyDate?: string;
  dutyMatter?: string;
  isExtension?: boolean;
  isExchange?: boolean;
  originalRecordId?: string;
}

export type UserRank = 'DP' | 'DSVP' | 'DVP' | 'ASUPT' | 'ASUPT(M)' | 'ASUPT(N)' | 'SAO(N)' | 'AO(N)' | 'SAO' | 'AO' | 'PAO' | 'SGT' | 'CPL' | 'M' | '';

export type UserRole = 'admin' | 'duty_admin' | 'user';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  role: UserRole;
  rank: UserRank;
  memberNumber: string;
  createdAt?: any; // Using any for serverTimestamp
  disabled?: boolean;
}

export interface DutyAssignedMember {
  uid: string;
  displayName: string;
  rank: string;
  memberNumber: string;
  customTime?: string; // e.g. "19:00-23:00"
}

export interface Duty {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD (start date)
  endDate?: string; // YYYY-MM-DD (optional end date; defaults to date for single-day shifts)
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  location: string;
  requiredCount: number;
  isJointDuty?: boolean;
  isCancelled?: boolean;
  assignedMembers: DutyAssignedMember[];
  assignedMemberIds: string[];
  remarks?: string;
  lastChangeSummary?: string;
  lastChangedFields?: string[];
  lastChangedAt?: any;
  createdBy?: string;
  createdByName?: string;
  createdAt?: any;
  updatedAt?: any;
}

export type DutyRequestStatus = 'pending' | 'approved' | 'rejected';

export type DutyAttendanceType = 'full' | 'late' | 'early_leave' | 'late_and_early';

export interface DutyRequest {
  id: string;
  dutyId: string;
  dutyTitle: string;
  dutyDate: string; // YYYY-MM-DD
  dutyEndDate?: string; // YYYY-MM-DD
  dutyStartTime: string; // HH:mm
  dutyEndTime: string; // HH:mm
  dutyLocation: string;
  userId: string;
  displayName: string;
  rank: string;
  memberNumber: string;
  attendanceType?: DutyAttendanceType;
  lateArrivalTime?: string; // HH:mm
  earlyLeaveTime?: string; // HH:mm
  note?: string;
  status: DutyRequestStatus;
  rejectionReason?: string;
  reviewedBy?: string;
  reviewedByName?: string;
  reviewedAt?: any;
  createdAt?: any;
  updatedAt?: any;
}

export type UniformCategory = 'President' | 'Member' | 'Officer';

export interface UniformItem {
  id: string;
  name: string;
  nameEn?: string;
  nameZh?: string;
  category: UniformCategory;
  allowedRanks?: string[];
  stock: number;
  unit: string;
  sortOrder?: number;
  hasSize?: boolean;
  sizeOptions?: string[];
  remarks?: string;
  exchangeWarning?: string;
}

export interface UniformRecordItem {
  itemId: string;
  itemName: string;
  quantity: number;
  secondaryQuantity?: number; // For pending
  loanedQuantity?: number; // For loaned
  remarks?: string;
  size?: string;
  exchangeType?: 'return' | 'issue';
}

export interface UniformRecord {
  id: string;
  userId: string;
  userName: string;
  userRank: string;
  userMemberNo: string;
  userGender?: string;
  userDivision?: string;
  transactionType: 'issue' | 'exchange' | 'return' | 'backorder' | 'restock' | 'reversal';
  items: UniformRecordItem[];
  timestamp: any;
  remarks?: string;
  isReversed?: boolean;
  reversalRecordId?: string;
  reversedRecordId?: string;
}

export interface AuditLog {
  id: string;
  timestamp: any;
  userId: string;
  userName: string;
  action: string;
  targetId: string;
  targetName: string;
  details: string;
}

export type PushDeviceType =
  | 'ios-pwa'
  | 'android-pwa'
  | 'ios-web'
  | 'android-web'
  | 'desktop-web';

export interface PushTokenRecord {
  userId: string;
  fcmToken: string;
  deviceType: PushDeviceType;
  userAgent?: string;
  updatedAt?: any;
}
