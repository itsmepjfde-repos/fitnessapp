export type MemberStatus = 'active' | 'at_risk' | 'inactive';
export type WorkoutKey = string;

export interface WorkoutCatalogItem {
  key: WorkoutKey;
  label: string;
  sortOrder: number;
  isActive: boolean;
}

export interface CoachAccount {
  id: string;
  email: string;
  coachName: string;
  roleTitle: string;
}

export interface AuthStatusResponse {
  storageMode: 'mysql' | 'preview';
  needsSetup: boolean;
}

export interface WeeklyProgressPoint {
  weekLabel: string;
  sessions: number;
  strengthIndex: number;
}

export interface MemberOutreachLog {
  id: string;
  channel: 'WhatsApp' | 'SMS';
  timestamp: string;
  message: string;
}

export interface MemberDateWorkoutEntry {
  checkInId: string;
  sessionDate: string; // YYYY-MM-DD
  checkInTime: string;
  trainerComment?: string | null;
  workoutClassName: string;
  workouts: Record<WorkoutKey, boolean>;
  workoutKeys?: WorkoutKey[];
}

export interface MemberRecord {
  id: string;
  pfId: string;
  name: string;
  initials: string;
  phone: string;
  age: number | null;
  gender: string | null;
  status: MemberStatus;
  daysSinceLastVisit: number;
  lastAttendedLabel: string;
  lastWorkoutClass: string;
  cadencePerWeek: number;
  progressSeries: WeeklyProgressPoint[];
  outreachHistory: MemberOutreachLog[];
  attendanceHistory: MemberDateWorkoutEntry[];
}

export interface CheckInEntry {
  id: string;
  memberId: string;
  sessionDate: string; // YYYY-MM-DD
  checkInTime: string;
  trainerComment?: string | null;
  ingressGate: string;
  workouts: Record<WorkoutKey, boolean>;
  workoutKeys?: WorkoutKey[];
}

export interface OutreachDispatchBanner {
  id: string;
  recipientSummary: string;
  channel: 'WhatsApp' | 'SMS';
  timestamp: string;
  messagePreview: string;
}

export interface AnalyticsHourlySeries {
  month: string;
  attendedDays: number;
  averageCheckInsByHour: number[];
}

export interface MonthlyMemberStatusCounts {
  month: string;
  active: number;
  atRisk: number;
  inactive: number;
}

export interface AnalyticsSnapshot {
  selectedMonth: string;
  availableMonths: string[];
  selectedMonthHourly: AnalyticsHourlySeries;
  sixMonthHourly: AnalyticsHourlySeries[];
  memberStatuses: MonthlyMemberStatusCounts[];
  lastRefreshedAt: string | null;
}

export const MONTH_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

export function shiftMonthLabel(monthLabel: string, deltaMonths: number): string {
  const [year, month] = monthLabel.split('-').map(Number);
  const shifted = new Date(Date.UTC(year, month - 1 + deltaMonths, 1));
  return `${shifted.getUTCFullYear()}-${String(
    shifted.getUTCMonth() + 1,
  ).padStart(2, '0')}`;
}

export function getLastCompletedMonthLabel(todayIso = getTodayIsoDate()): string {
  return shiftMonthLabel(todayIso.slice(0, 7), -1);
}

export function getRecentCompletedMonthLabels(
  count: number,
  todayIso = getTodayIsoDate(),
): string[] {
  const latest = getLastCompletedMonthLabel(todayIso);
  return Array.from({ length: count }, (_, index) =>
    shiftMonthLabel(latest, index - count + 1),
  );
}

export interface PortalRepository {
  readonly storageMode: 'mysql' | 'preview';
  getAuthStatus(): Promise<AuthStatusResponse>;
  getAnalytics(selectedMonth?: string): Promise<AnalyticsSnapshot>;
  refreshAnalytics(): Promise<AnalyticsSnapshot>;
  setupFirstCoach(input: {
    email: string;
    password: string;
    fullName?: string;
  }): Promise<CoachAccount>;
  authenticateCoach(email: string, password: string): Promise<CoachAccount | null>;
  listMembers(): Promise<MemberRecord[]>;
  getMemberHistory(memberId: string): Promise<MemberRecord | null>;
  createMember(input: {
    name: string;
    phone: string;
  }): Promise<MemberRecord>;
  logMemberProgress(
    memberId: string,
    strengthIndex: number,
    sessions: number,
    coachId: string,
  ): Promise<MemberRecord | null>;
  listWorkouts(includeInactive?: boolean): Promise<WorkoutCatalogItem[]>;
  getAttendanceByDate(sessionDate: string): Promise<CheckInEntry[]>;
  batchCheckIn(input: {
    sessionDate: string;
    memberIds: string[];
    checkInTime: string;
    coachId: string;
  }): Promise<{ addedCount: number; checkIns: CheckInEntry[] }>;
  toggleCheckInWorkout(input: {
    checkInId: string;
    workoutKey?: WorkoutKey;
    allDone?: boolean;
    workouts?: Record<string, boolean>;
    workoutKeys?: WorkoutKey[];
    checkInTime?: string;
    trainerComment?: string | null;
  }): Promise<CheckInEntry | null>;
  deleteCheckIn(checkInId: string): Promise<{ deleted: CheckInEntry } | null>;
  getOutreachMeta(): Promise<{
    template: string;
    latestDispatch: OutreachDispatchBanner | null;
  }>;
  updateOutreachTemplate(template: string): Promise<string>;
  sendOutreach(input: {
    memberIds: string[];
    channel: 'WhatsApp' | 'SMS';
    coachId: string;
  }): Promise<{ dispatch: OutreachDispatchBanner; count: number }>;
  resetDemoData?(): Promise<void>;
}

export const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
export const WORKOUT_CATALOG_MIGRATION_REQUIRED =
  'WORKOUT_CATALOG_MIGRATION_REQUIRED';

export function toDbWorkoutKey(key: WorkoutKey): string {
  return key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
}

export function fromDbWorkoutKey(key: string): WorkoutKey {
  return key.replace(/_([a-z0-9])/g, (_match, letter: string) =>
    letter.toUpperCase(),
  );
}

export function getTodayIsoDate(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export function shiftIsoDate(baseIso: string, deltaDays: number): string {
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(y, m - 1, d + deltaDays);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function formatTimeNow(): string {
  return new Date().toLocaleTimeString('en-US', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function computeStatusFromDays(days: number): MemberStatus {
  if (days <= 7) return 'active';
  if (days <= 30) return 'at_risk';
  return 'inactive';
}

export function formatLastAttendedLabel(
  sessionDate: string | null,
  timeLabel: string | null,
  daysDiff: number,
): string {
  if (!sessionDate) return 'No visits recorded';
  const timePart = timeLabel || '07:00 AM';
  if (daysDiff <= 0) return `Today · ${timePart}`;
  if (daysDiff === 1) return `Yesterday · ${timePart}`;
  return `${daysDiff} days ago · ${timePart}`;
}
