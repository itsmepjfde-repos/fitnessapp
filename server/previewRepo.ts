import { hashPassword, safeEqualSecret, verifyPassword } from './auth.ts';
import {
  AuthStatusResponse,
  AnalyticsHourlySeries,
  AnalyticsSnapshot,
  CheckInEntry,
  CoachAccount,
  MemberDateWorkoutEntry,
  MemberOutreachLog,
  MemberRecord,
  MonthlyMemberStatusCounts,
  OutreachDispatchBanner,
  PortalRepository,
  WeeklyProgressPoint,
  WorkoutCatalogItem,
  WorkoutKey,
  computeStatusFromDays,
  formatLastAttendedLabel,
  formatTimeNow,
  getLastCompletedMonthLabel,
  getRecentCompletedMonthLabels,
  getTodayIsoDate,
  shiftMonthLabel,
  shiftIsoDate,
} from './types.ts';

interface PreviewCoachRecord extends CoachAccount {
  passwordHash: string;
}

interface PreviewMemberBase {
  id: string;
  pfId: string;
  name: string;
  initials: string;
  phone: string;
  createdAt?: string;
  tier?: string;
  creditsRemaining?: number;
  morningBatch?: boolean;
  progressSeries: WeeklyProgressPoint[];
  outreachHistory: MemberOutreachLog[];
}

interface PreviewCheckIn extends CheckInEntry {
  workoutClassName: string;
  creditDeducted: boolean;
}

const DEFAULT_TEMPLATE =
  "Hey [First Name]! Coach Danny noticed you missed this week at DANNY'STHENICS. Please let me know if you have any questions or concerns. We hope to see you back in the studio soon!";

const PREVIEW_WORKOUTS: WorkoutCatalogItem[] = [
  { key: 'mobility', label: 'Mobility', sortOrder: 1, isActive: true },
  { key: 'stability', label: 'Stability', sortOrder: 2, isActive: true },
  { key: 'speedTraining', label: 'Speed training', sortOrder: 3, isActive: true },
  { key: 'intervalTraining', label: 'Interval training', sortOrder: 4, isActive: true },
  { key: 'hitTraining', label: 'Hit training', sortOrder: 5, isActive: true },
  { key: 'crossFit', label: 'Cross Fit', sortOrder: 6, isActive: true },
  { key: 'painManagement', label: 'Pain Management', sortOrder: 7, isActive: true },
  { key: 'core', label: 'Core', sortOrder: 8, isActive: true },
  { key: 'weightTraining', label: 'Weight Training', sortOrder: 9, isActive: true },
  { key: 'agility', label: 'Agility', sortOrder: 90, isActive: false },
  { key: 'flexibility', label: 'Flexibility', sortOrder: 91, isActive: false },
];

function emptyWorkouts(): Record<WorkoutKey, boolean> {
  return {
    agility: false,
    flexibility: false,
    core: false,
    weightTraining: false,
  };
}

function formatTimeLabel(time: string): string {
  const [hourValue, minute] = time.split(':').map(Number);
  const suffix = hourValue >= 12 ? 'PM' : 'AM';
  const hour12 = hourValue % 12 || 12;
  return `${String(hour12).padStart(2, '0')}:${String(minute).padStart(2, '0')} ${suffix}`;
}

function completedWorkoutKeys(entry: PreviewCheckIn): WorkoutKey[] {
  return (
    entry.workoutKeys ??
    Object.entries(entry.workouts)
      .filter(([, completed]) => completed)
      .map(([key]) => key)
  );
}

function legacyWorkoutSelection(
  keys: WorkoutKey[],
): Record<WorkoutKey, boolean> {
  const workouts = emptyWorkouts();
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(workouts, key)) {
      workouts[key] = true;
    }
  }
  return workouts;
}

function daysBetween(olderIso: string, newerIso: string): number {
  const [y1, m1, d1] = olderIso.split('-').map(Number);
  const [y2, m2, d2] = newerIso.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.max(0, Math.round((t2 - t1) / 86400000));
}

function monthsBetween(startMonth: string, endMonth: string): string[] {
  const months: string[] = [];
  for (
    let month = startMonth;
    month <= endMonth;
    month = shiftMonthLabel(month, 1)
  ) {
    months.push(month);
  }
  return months;
}

function monthEnd(month: string): string {
  const [year, monthNumber] = month.split('-').map(Number);
  return new Date(Date.UTC(year, monthNumber, 0)).toISOString().slice(0, 10);
}

function formatCoachName(email: string, fullName?: string): string {
  if (fullName && fullName.trim().length > 0) return fullName.trim();
  const localPart = email.split('@')[0] || 'Coach';
  const formatted = localPart
    .split(/[._-]+/)
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join(' ');
  return formatted.toLowerCase().startsWith('coach')
    ? formatted
    : `Coach ${formatted}`;
}

function createInitialData() {
  const today = getTodayIsoDate();
  const d = (offset: number) => shiftIsoDate(today, -offset);

  const members: PreviewMemberBase[] = [
    {
      id: '1',
      pfId: '#89201',
      name: 'Sophia Chen',
      initials: 'SC',
      tier: 'Elite Athlete',
      phone: '+1 (555) 382-9102',
      creditsRemaining: 11,
      morningBatch: false,
      progressSeries: [
        { weekLabel: 'W1', sessions: 4, strengthIndex: 78 },
        { weekLabel: 'W2', sessions: 4, strengthIndex: 82 },
        { weekLabel: 'W3', sessions: 3, strengthIndex: 84 },
        { weekLabel: 'W4', sessions: 2, strengthIndex: 83 },
        { weekLabel: 'W5', sessions: 1, strengthIndex: 80 },
        { weekLabel: 'W6', sessions: 0, strengthIndex: 77 },
      ],
      outreachHistory: [
        {
          id: 'out-1',
          channel: 'WhatsApp',
          timestamp: `${today} · 9:15 AM`,
          message:
            "We miss you at DANNY'STHENICS! Agile Shred tomorrow at 7:00 AM",
        },
      ],
    },
    {
      id: '2',
      pfId: '#89145',
      name: 'David Miller',
      initials: 'DM',
      tier: 'Unlimited Pro',
      phone: '+1 (555) 749-2311',
      creditsRemaining: 24,
      morningBatch: false,
      progressSeries: [
        { weekLabel: 'W1', sessions: 4, strengthIndex: 84 },
        { weekLabel: 'W2', sessions: 5, strengthIndex: 86 },
        { weekLabel: 'W3', sessions: 5, strengthIndex: 89 },
        { weekLabel: 'W4', sessions: 4, strengthIndex: 90 },
        { weekLabel: 'W5', sessions: 5, strengthIndex: 93 },
        { weekLabel: 'W6', sessions: 5, strengthIndex: 95 },
      ],
      outreachHistory: [],
    },
    {
      id: '3',
      pfId: '#87992',
      name: "Liam O'Connor",
      initials: 'LO',
      tier: 'Standard Club',
      phone: '+1 (555) 604-1189',
      creditsRemaining: 6,
      morningBatch: false,
      progressSeries: [
        { weekLabel: 'W1', sessions: 2, strengthIndex: 74 },
        { weekLabel: 'W2', sessions: 1, strengthIndex: 72 },
        { weekLabel: 'W3', sessions: 0, strengthIndex: 70 },
        { weekLabel: 'W4', sessions: 0, strengthIndex: 68 },
        { weekLabel: 'W5', sessions: 0, strengthIndex: 66 },
        { weekLabel: 'W6', sessions: 0, strengthIndex: 64 },
      ],
      outreachHistory: [
        {
          id: 'out-2',
          channel: 'SMS',
          timestamp: `${d(12)} · 10:40 AM`,
          message:
            "Hey Liam! Your 6 remaining credits are ready whenever you're back on the floor.",
        },
      ],
    },
    {
      id: '4',
      pfId: '#1042',
      name: 'Devon Ray',
      initials: 'DR',
      tier: 'Tier 1 Pro Athlete',
      phone: '+1 (555) 412-8840',
      creditsRemaining: 19,
      morningBatch: true,
      progressSeries: [
        { weekLabel: 'W1', sessions: 5, strengthIndex: 88 },
        { weekLabel: 'W2', sessions: 5, strengthIndex: 90 },
        { weekLabel: 'W3', sessions: 6, strengthIndex: 92 },
        { weekLabel: 'W4', sessions: 5, strengthIndex: 93 },
        { weekLabel: 'W5', sessions: 5, strengthIndex: 96 },
        { weekLabel: 'W6', sessions: 6, strengthIndex: 98 },
      ],
      outreachHistory: [],
    },
    {
      id: '5',
      pfId: '#883',
      name: 'Elena Rostova',
      initials: 'ER',
      tier: 'Olympic Lifting Sub',
      phone: '+1 (555) 298-4410',
      creditsRemaining: 16,
      morningBatch: true,
      progressSeries: [
        { weekLabel: 'W1', sessions: 4, strengthIndex: 82 },
        { weekLabel: 'W2', sessions: 4, strengthIndex: 84 },
        { weekLabel: 'W3', sessions: 5, strengthIndex: 86 },
        { weekLabel: 'W4', sessions: 4, strengthIndex: 88 },
        { weekLabel: 'W5', sessions: 5, strengthIndex: 90 },
        { weekLabel: 'W6', sessions: 5, strengthIndex: 92 },
      ],
      outreachHistory: [],
    },
    {
      id: '6',
      pfId: '#670',
      name: 'Carlos Mendoza',
      initials: 'CM',
      tier: 'Elite Track & Field',
      phone: '+1 (555) 893-1725',
      creditsRemaining: 28,
      morningBatch: true,
      progressSeries: [
        { weekLabel: 'W1', sessions: 5, strengthIndex: 90 },
        { weekLabel: 'W2', sessions: 6, strengthIndex: 91 },
        { weekLabel: 'W3', sessions: 5, strengthIndex: 93 },
        { weekLabel: 'W4', sessions: 6, strengthIndex: 94 },
        { weekLabel: 'W5', sessions: 6, strengthIndex: 96 },
        { weekLabel: 'W6', sessions: 6, strengthIndex: 97 },
      ],
      outreachHistory: [],
    },
    {
      id: '7',
      pfId: '#914',
      name: 'Tariq Khan',
      initials: 'TK',
      tier: 'Morning Regular',
      phone: '+1 (555) 531-6648',
      creditsRemaining: 14,
      morningBatch: true,
      progressSeries: [
        { weekLabel: 'W1', sessions: 3, strengthIndex: 75 },
        { weekLabel: 'W2', sessions: 4, strengthIndex: 78 },
        { weekLabel: 'W3', sessions: 4, strengthIndex: 80 },
        { weekLabel: 'W4', sessions: 4, strengthIndex: 82 },
        { weekLabel: 'W5', sessions: 4, strengthIndex: 84 },
        { weekLabel: 'W6', sessions: 4, strengthIndex: 86 },
      ],
      outreachHistory: [],
    },
    {
      id: '8',
      pfId: '#849',
      name: 'K. Henderson',
      initials: 'KH',
      tier: 'Morning Regular',
      phone: '+1 (555) 204-8391',
      creditsRemaining: 12,
      morningBatch: true,
      progressSeries: [
        { weekLabel: 'W1', sessions: 3, strengthIndex: 79 },
        { weekLabel: 'W2', sessions: 4, strengthIndex: 81 },
        { weekLabel: 'W3', sessions: 3, strengthIndex: 82 },
        { weekLabel: 'W4', sessions: 4, strengthIndex: 85 },
        { weekLabel: 'W5', sessions: 4, strengthIndex: 86 },
        { weekLabel: 'W6', sessions: 3, strengthIndex: 87 },
      ],
      outreachHistory: [],
    },
    {
      id: '9',
      pfId: '#112',
      name: 'J. Morales',
      initials: 'JM',
      tier: 'Unlimited Pro',
      phone: '+1 (555) 774-1029',
      creditsRemaining: 21,
      morningBatch: true,
      progressSeries: [
        { weekLabel: 'W1', sessions: 4, strengthIndex: 83 },
        { weekLabel: 'W2', sessions: 4, strengthIndex: 84 },
        { weekLabel: 'W3', sessions: 5, strengthIndex: 87 },
        { weekLabel: 'W4', sessions: 4, strengthIndex: 88 },
        { weekLabel: 'W5', sessions: 4, strengthIndex: 89 },
        { weekLabel: 'W6', sessions: 5, strengthIndex: 91 },
      ],
      outreachHistory: [],
    },
    {
      id: '10',
      pfId: '#902',
      name: 'A. Chen',
      initials: 'AC',
      tier: 'Elite Athlete',
      phone: '+1 (555) 689-3304',
      creditsRemaining: 18,
      morningBatch: true,
      progressSeries: [
        { weekLabel: 'W1', sessions: 4, strengthIndex: 86 },
        { weekLabel: 'W2', sessions: 4, strengthIndex: 87 },
        { weekLabel: 'W3', sessions: 4, strengthIndex: 89 },
        { weekLabel: 'W4', sessions: 5, strengthIndex: 91 },
        { weekLabel: 'W5', sessions: 4, strengthIndex: 92 },
        { weekLabel: 'W6', sessions: 4, strengthIndex: 93 },
      ],
      outreachHistory: [],
    },
    {
      id: '11',
      pfId: '#89310',
      name: 'Maya Patel',
      initials: 'MP',
      tier: 'Unlimited Pro',
      phone: '+1 (555) 912-4402',
      creditsRemaining: 9,
      morningBatch: true,
      progressSeries: [
        { weekLabel: 'W1', sessions: 3, strengthIndex: 76 },
        { weekLabel: 'W2', sessions: 4, strengthIndex: 79 },
        { weekLabel: 'W3', sessions: 3, strengthIndex: 81 },
        { weekLabel: 'W4', sessions: 2, strengthIndex: 80 },
        { weekLabel: 'W5', sessions: 1, strengthIndex: 78 },
        { weekLabel: 'W6', sessions: 0, strengthIndex: 75 },
      ],
      outreachHistory: [],
    },
    {
      id: '12',
      pfId: '#89188',
      name: 'Marcus Vance',
      initials: 'MV',
      tier: 'Standard Club',
      phone: '+1 (555) 443-9275',
      creditsRemaining: 7,
      morningBatch: false,
      progressSeries: [
        { weekLabel: 'W1', sessions: 3, strengthIndex: 80 },
        { weekLabel: 'W2', sessions: 3, strengthIndex: 82 },
        { weekLabel: 'W3', sessions: 2, strengthIndex: 82 },
        { weekLabel: 'W4', sessions: 2, strengthIndex: 81 },
        { weekLabel: 'W5', sessions: 1, strengthIndex: 79 },
        { weekLabel: 'W6', sessions: 1, strengthIndex: 78 },
      ],
      outreachHistory: [],
    },
    {
      id: '13',
      pfId: '#89402',
      name: 'Zoe Alvarez',
      initials: 'ZA',
      tier: 'Elite Athlete',
      phone: '+1 (555) 318-7741',
      creditsRemaining: 15,
      morningBatch: true,
      progressSeries: [
        { weekLabel: 'W1', sessions: 4, strengthIndex: 84 },
        { weekLabel: 'W2', sessions: 3, strengthIndex: 85 },
        { weekLabel: 'W3', sessions: 2, strengthIndex: 83 },
        { weekLabel: 'W4', sessions: 2, strengthIndex: 81 },
        { weekLabel: 'W5', sessions: 0, strengthIndex: 79 },
        { weekLabel: 'W6', sessions: 0, strengthIndex: 77 },
      ],
      outreachHistory: [],
    },
    {
      id: '14',
      pfId: '#87640',
      name: 'Noah Takahashi',
      initials: 'NT',
      tier: 'Standard Club',
      phone: '+1 (555) 650-2198',
      creditsRemaining: 4,
      morningBatch: false,
      progressSeries: [
        { weekLabel: 'W1', sessions: 1, strengthIndex: 70 },
        { weekLabel: 'W2', sessions: 0, strengthIndex: 68 },
        { weekLabel: 'W3', sessions: 0, strengthIndex: 67 },
        { weekLabel: 'W4', sessions: 0, strengthIndex: 65 },
        { weekLabel: 'W5', sessions: 0, strengthIndex: 64 },
        { weekLabel: 'W6', sessions: 0, strengthIndex: 63 },
      ],
      outreachHistory: [],
    },
    {
      id: '15',
      pfId: '#89055',
      name: 'Chloe Bennett',
      initials: 'CB',
      tier: 'Unlimited Pro',
      phone: '+1 (555) 822-5190',
      creditsRemaining: 20,
      morningBatch: true,
      progressSeries: [
        { weekLabel: 'W1', sessions: 4, strengthIndex: 81 },
        { weekLabel: 'W2', sessions: 5, strengthIndex: 84 },
        { weekLabel: 'W3', sessions: 4, strengthIndex: 85 },
        { weekLabel: 'W4', sessions: 5, strengthIndex: 88 },
        { weekLabel: 'W5', sessions: 4, strengthIndex: 89 },
        { weekLabel: 'W6', sessions: 5, strengthIndex: 91 },
      ],
      outreachHistory: [],
    },
    {
      id: '16',
      pfId: '#88119',
      name: 'Jordan Brooks',
      initials: 'JB',
      tier: 'Morning Regular',
      phone: '+1 (555) 971-6034',
      creditsRemaining: 5,
      morningBatch: false,
      progressSeries: [
        { weekLabel: 'W1', sessions: 2, strengthIndex: 72 },
        { weekLabel: 'W2', sessions: 1, strengthIndex: 71 },
        { weekLabel: 'W3', sessions: 0, strengthIndex: 69 },
        { weekLabel: 'W4', sessions: 0, strengthIndex: 68 },
        { weekLabel: 'W5', sessions: 0, strengthIndex: 67 },
        { weekLabel: 'W6', sessions: 0, strengthIndex: 65 },
      ],
      outreachHistory: [],
    },
  ];

  // Multi-date attendance check-ins with explicit workout tags per (member × date)
  const checkIns: PreviewCheckIn[] = [
    // Today
    {
      id: 'chk-1',
      memberId: '4',
      sessionDate: today,
      checkInTime: '07:02 AM',
      ingressGate: 'GATE 01 NFC',
      workoutClassName: 'Agility & Weight Training',
      creditDeducted: true,
      workouts: { agility: true, flexibility: false, core: false, weightTraining: true },
    },
    {
      id: 'chk-2',
      memberId: '5',
      sessionDate: today,
      checkInTime: '07:05 AM',
      ingressGate: 'TURNSTILE A',
      workoutClassName: 'Mobility & Plyometric Flow',
      creditDeducted: true,
      workouts: { agility: true, flexibility: true, core: false, weightTraining: false },
    },
    {
      id: 'chk-3',
      memberId: '6',
      sessionDate: today,
      checkInTime: '06:58 AM',
      ingressGate: 'TERMINAL 3',
      workoutClassName: 'Full Calisthenics Circuit',
      creditDeducted: true,
      workouts: { agility: true, flexibility: true, core: true, weightTraining: true },
    },
    {
      id: 'chk-4',
      memberId: '7',
      sessionDate: today,
      checkInTime: '07:11 AM',
      ingressGate: 'DESK FAST-CHECK',
      workoutClassName: 'Core & Rings Foundation',
      creditDeducted: true,
      workouts: { agility: false, flexibility: false, core: true, weightTraining: false },
    },
    // Yesterday
    {
      id: 'chk-5',
      memberId: '2',
      sessionDate: d(1),
      checkInTime: '06:30 PM',
      ingressGate: 'TURNSTILE A',
      workoutClassName: 'Core Power & Conditioning',
      creditDeducted: true,
      workouts: { agility: true, flexibility: false, core: true, weightTraining: true },
    },
    {
      id: 'chk-6',
      memberId: '9',
      sessionDate: d(1),
      checkInTime: '07:00 AM',
      ingressGate: 'GATE 01 NFC',
      workoutClassName: 'Explosive Sprint Conditioning',
      creditDeducted: true,
      workouts: { agility: true, flexibility: true, core: false, weightTraining: false },
    },
    {
      id: 'chk-7',
      memberId: '15',
      sessionDate: d(1),
      checkInTime: '07:30 AM',
      ingressGate: 'TURNSTILE A',
      workoutClassName: 'Agile Shred Conditioning',
      creditDeducted: true,
      workouts: { agility: true, flexibility: true, core: true, weightTraining: false },
    },
    {
      id: 'chk-8',
      memberId: '4',
      sessionDate: d(2),
      checkInTime: '07:04 AM',
      ingressGate: 'GATE 01 NFC',
      workoutClassName: 'Lower Body Power Block',
      creditDeducted: true,
      workouts: { agility: true, flexibility: true, core: true, weightTraining: true },
    },
    {
      id: 'chk-9',
      memberId: '8',
      sessionDate: d(2),
      checkInTime: '06:30 AM',
      ingressGate: 'TURNSTILE A',
      workoutClassName: 'Strict Pull-Up Progression',
      creditDeducted: true,
      workouts: { agility: false, flexibility: true, core: true, weightTraining: true },
    },
    {
      id: 'chk-10',
      memberId: '10',
      sessionDate: d(2),
      checkInTime: '07:15 AM',
      ingressGate: 'GATE 01 NFC',
      workoutClassName: 'Gymnastic Rings & Core',
      creditDeducted: true,
      workouts: { agility: true, flexibility: false, core: true, weightTraining: true },
    },
    {
      id: 'chk-11',
      memberId: '2',
      sessionDate: d(3),
      checkInTime: '06:35 PM',
      ingressGate: 'TURNSTILE A',
      workoutClassName: 'Upper Body Conditioning',
      creditDeducted: true,
      workouts: { agility: false, flexibility: true, core: true, weightTraining: true },
    },
    {
      id: 'chk-12',
      memberId: '5',
      sessionDate: d(3),
      checkInTime: '07:10 AM',
      ingressGate: 'TURNSTILE A',
      workoutClassName: 'Olympic Pull & Core',
      creditDeducted: true,
      workouts: { agility: true, flexibility: true, core: true, weightTraining: true },
    },
    {
      id: 'chk-13',
      memberId: '6',
      sessionDate: d(4),
      checkInTime: '06:55 AM',
      ingressGate: 'TERMINAL 3',
      workoutClassName: 'Track Sprint & Mobility',
      creditDeducted: true,
      workouts: { agility: true, flexibility: true, core: false, weightTraining: true },
    },
    // At-Risk (8-14 days ago)
    {
      id: 'chk-14',
      memberId: '1',
      sessionDate: d(9),
      checkInTime: '07:00 AM',
      ingressGate: 'TURNSTILE A',
      workoutClassName: 'HIIT Kettlebell Shred',
      creditDeducted: true,
      workouts: { agility: true, flexibility: false, core: true, weightTraining: true },
    },
    {
      id: 'chk-15',
      memberId: '1',
      sessionDate: d(13),
      checkInTime: '07:05 AM',
      ingressGate: 'GATE 01 NFC',
      workoutClassName: 'Calisthenics Flow',
      creditDeducted: true,
      workouts: { agility: true, flexibility: true, core: true, weightTraining: false },
    },
    {
      id: 'chk-16',
      memberId: '11',
      sessionDate: d(11),
      checkInTime: '06:00 PM',
      ingressGate: 'TURNSTILE A',
      workoutClassName: 'Calisthenics Skill Lab',
      creditDeducted: true,
      workouts: { agility: true, flexibility: true, core: false, weightTraining: false },
    },
    {
      id: 'chk-17',
      memberId: '12',
      sessionDate: d(8),
      checkInTime: '05:30 PM',
      ingressGate: 'DESK FAST-CHECK',
      workoutClassName: 'Weighted Dip & Pull Block',
      creditDeducted: true,
      workouts: { agility: false, flexibility: false, core: true, weightTraining: true },
    },
    {
      id: 'chk-18',
      memberId: '13',
      sessionDate: d(13),
      checkInTime: '07:30 AM',
      ingressGate: 'GATE 01 NFC',
      workoutClassName: 'Handstand & Shoulder Prep',
      creditDeducted: true,
      workouts: { agility: false, flexibility: true, core: true, weightTraining: false },
    },
    // Inactive (>30 days ago)
    {
      id: 'chk-19',
      memberId: '3',
      sessionDate: d(34),
      checkInTime: '08:00 AM',
      ingressGate: 'TERMINAL 3',
      workoutClassName: 'Heavy Barbell Strength',
      creditDeducted: true,
      workouts: { agility: false, flexibility: false, core: true, weightTraining: true },
    },
    {
      id: 'chk-20',
      memberId: '14',
      sessionDate: d(41),
      checkInTime: '06:00 PM',
      ingressGate: 'TURNSTILE A',
      workoutClassName: 'Kettlebell Metcon',
      creditDeducted: true,
      workouts: { agility: true, flexibility: false, core: false, weightTraining: true },
    },
    {
      id: 'chk-21',
      memberId: '16',
      sessionDate: d(37),
      checkInTime: '07:00 AM',
      ingressGate: 'DESK FAST-CHECK',
      workoutClassName: 'Strength & Mobility Base',
      creditDeducted: true,
      workouts: { agility: false, flexibility: true, core: false, weightTraining: true },
    },
  ];

  const latestDispatch: OutreachDispatchBanner = {
    id: 'disp-seed-1',
    recipientSummary: 'Sophia Chen',
    channel: 'WhatsApp',
    timestamp: '9:15 AM',
    messagePreview:
      "We miss you at DANNY'STHENICS! Agile Shred tomorrow at 7:00 AM",
  };

  return { members, checkIns, latestDispatch };
}

export class PreviewPortalRepository implements PortalRepository {
  readonly storageMode = 'preview' as const;
  private coaches: PreviewCoachRecord[] = [];
  private members: PreviewMemberBase[];
  private checkIns: PreviewCheckIn[];
  private analyticsSnapshot: AnalyticsSnapshot | null = null;
  private analyticsHourlyByMonth = new Map<string, AnalyticsHourlySeries>();
  private outreachTemplate: string = DEFAULT_TEMPLATE;
  private latestDispatch: OutreachDispatchBanner | null;

  constructor() {
    const seed = createInitialData();
    const seededMemberDate = shiftIsoDate(getTodayIsoDate(), -180);
    this.members = seed.members.map((member) => ({
      ...member,
      createdAt: seededMemberDate,
    }));
    this.checkIns = seed.checkIns;
    this.latestDispatch = seed.latestDispatch;
  }

  async getAuthStatus(): Promise<AuthStatusResponse> {
    const envPass = process.env.COACH_ADMIN_PASSWORD?.trim();
    if (envPass) {
      return { storageMode: 'preview', needsSetup: false };
    }
    return {
      storageMode: 'preview',
      needsSetup: this.coaches.length === 0,
    };
  }

  async setupFirstCoach(input: {
    email: string;
    password: string;
    fullName?: string;
  }): Promise<CoachAccount> {
    const status = await this.getAuthStatus();
    if (!status.needsSetup) {
      throw new Error('SETUP_LOCKED');
    }
    const email = input.email.trim().toLowerCase();
    const coachName = formatCoachName(email, input.fullName);
    const passwordHash = await hashPassword(input.password);
    const created: PreviewCoachRecord = {
      id: 'coach-1',
      email,
      coachName,
      roleTitle: 'Head Conditioning Coach',
      passwordHash,
    };
    this.coaches.push(created);
    return {
      id: created.id,
      email: created.email,
      coachName: created.coachName,
      roleTitle: created.roleTitle,
    };
  }

  async authenticateCoach(
    email: string,
    password: string,
  ): Promise<CoachAccount | null> {
    const cleanEmail = email.trim().toLowerCase();
    const envPass = process.env.COACH_ADMIN_PASSWORD?.trim();
    if (envPass) {
      if (!safeEqualSecret(password, envPass)) return null;
      return {
        id: 'env-admin',
        email: cleanEmail,
        coachName: formatCoachName(cleanEmail),
        roleTitle: 'Head Conditioning Coach',
      };
    }

    const found = this.coaches.find((c) => c.email === cleanEmail);
    if (!found) return null;
    const valid = await verifyPassword(password, found.passwordHash);
    if (!valid) return null;
    return {
      id: found.id,
      email: found.email,
      coachName: found.coachName,
      roleTitle: found.roleTitle,
    };
  }

  private hydrateMember(m: PreviewMemberBase): MemberRecord {
    const today = getTodayIsoDate();
    const memberCheckins = this.checkIns
      .filter((c) => c.memberId === m.id)
      .sort((a, b) => b.sessionDate.localeCompare(a.sessionDate));

    const latest = memberCheckins[0] ?? null;
    const daysSince = latest ? daysBetween(latest.sessionDate, today) : 99;
    const cutoff28 = shiftIsoDate(today, -28);
    const visits28d = memberCheckins.filter((c) => c.sessionDate >= cutoff28).length;
    const baselineSeriesAvg =
      m.progressSeries.length > 0
        ? m.progressSeries[m.progressSeries.length - 1].sessions
        : 0;
    const cadence = Number(
      Math.max(visits28d / 4, daysSince <= 7 ? baselineSeriesAvg * 0.85 : visits28d / 4).toFixed(1),
    );

    const attendanceHistory: MemberDateWorkoutEntry[] = memberCheckins.map((c) => ({
      checkInId: c.id,
      sessionDate: c.sessionDate,
      checkInTime: c.checkInTime,
      trainerComment: c.trainerComment ?? null,
      workoutClassName: c.workoutClassName,
      workouts: legacyWorkoutSelection(completedWorkoutKeys(c)),
      workoutKeys: completedWorkoutKeys(c),
    }));

    return {
      id: m.id,
      pfId: m.pfId,
      name: m.name,
      initials: m.initials,
      phone: m.phone,
      age: null,
      gender: null,
      status: computeStatusFromDays(daysSince),
      daysSinceLastVisit: daysSince,
      lastAttendedLabel: formatLastAttendedLabel(
        latest?.sessionDate ?? null,
        latest?.checkInTime ?? null,
        daysSince,
      ),
      lastWorkoutClass: latest?.workoutClassName ?? 'Onboarding Assessment',
      cadencePerWeek: cadence,
      progressSeries: [...m.progressSeries],
      outreachHistory: [...m.outreachHistory],
      attendanceHistory,
    };
  }

  async listMembers(): Promise<MemberRecord[]> {
    return this.members.map((m) => this.hydrateMember(m));
  }

  async getAnalytics(selectedMonth?: string): Promise<AnalyticsSnapshot> {
    if (!this.analyticsSnapshot) {
      const month = selectedMonth ?? getLastCompletedMonthLabel();
      return {
        selectedMonth: month,
        availableMonths: [],
        selectedMonthHourly: {
          month,
          attendedDays: 0,
          averageCheckInsByHour: Array<number>(24).fill(0),
        },
        sixMonthHourly: getRecentCompletedMonthLabels(6).map((label) => ({
          month: label,
          attendedDays: 0,
          averageCheckInsByHour: Array<number>(24).fill(0),
        })),
        memberStatuses: [],
        lastRefreshedAt: null,
      };
    }

    const snapshot = this.analyticsSnapshot;
    const month = selectedMonth ?? snapshot.selectedMonth;

    return {
      ...snapshot,
      selectedMonth: month,
      selectedMonthHourly: this.getCachedHourlySeries(month),
      sixMonthHourly: getRecentCompletedMonthLabels(6).map(
        (label) => this.getCachedHourlySeries(label),
      ),
      memberStatuses: snapshot.memberStatuses.map((status) => ({ ...status })),
      availableMonths: [...snapshot.availableMonths],
    };
  }

  private getCachedHourlySeries(month: string): AnalyticsHourlySeries {
    const cached = this.analyticsHourlyByMonth.get(month);
    if (cached) {
      return {
        ...cached,
        averageCheckInsByHour: [...cached.averageCheckInsByHour],
      };
    }
    return {
      month,
      attendedDays: 0,
      averageCheckInsByHour: Array<number>(24).fill(0),
    };
  }

  async refreshAnalytics(): Promise<AnalyticsSnapshot> {
    const lastCompletedMonth = getLastCompletedMonthLabel();
    const recordedMonths = this.checkIns
      .map((checkIn) => checkIn.sessionDate.slice(0, 7))
      .filter((month) => month <= lastCompletedMonth)
      .sort();
    const firstMonth = recordedMonths[0] ?? lastCompletedMonth;
    const months = monthsBetween(firstMonth, lastCompletedMonth);
    const hourlyByMonth = new Map<string, number[]>();
    const attendedDatesByMonth = new Map<string, Set<string>>();

    for (const month of months) {
      hourlyByMonth.set(month, Array<number>(24).fill(0));
      attendedDatesByMonth.set(month, new Set<string>());
    }
    for (const checkIn of this.checkIns) {
      const month = checkIn.sessionDate.slice(0, 7);
      const counts = hourlyByMonth.get(month);
      const attendedDates = attendedDatesByMonth.get(month);
      if (!counts || !attendedDates) continue;

      const timeMatch = checkIn.checkInTime.match(
        /^(\d{1,2}):\d{2}\s*(AM|PM)$/i,
      );
      if (!timeMatch) continue;
      const hour12 = Number(timeMatch[1]) % 12;
      const hour =
        timeMatch[2].toUpperCase() === 'PM' ? hour12 + 12 : hour12;
      counts[hour] += 1;
      attendedDates.add(checkIn.sessionDate);
    }

    const hourlySeries = new Map<string, AnalyticsHourlySeries>();
    for (const month of months) {
      const attendedDays = attendedDatesByMonth.get(month)?.size ?? 0;
      const counts = hourlyByMonth.get(month) ?? Array<number>(24).fill(0);
      hourlySeries.set(month, {
        month,
        attendedDays,
        averageCheckInsByHour: counts.map((count) =>
          attendedDays > 0 ? count / attendedDays : 0,
        ),
      });
    }

    const memberStatuses: MonthlyMemberStatusCounts[] = months.map((month) => {
      const endDate = monthEnd(month);
      const counts: MonthlyMemberStatusCounts = {
        month,
        active: 0,
        atRisk: 0,
        inactive: 0,
      };
      for (const member of this.members) {
        if (member.createdAt && member.createdAt > endDate) continue;
        const latestVisit = this.checkIns
          .filter(
            (checkIn) =>
              checkIn.memberId === member.id &&
              checkIn.sessionDate <= endDate,
          )
          .reduce(
            (latest, checkIn) =>
              checkIn.sessionDate > latest ? checkIn.sessionDate : latest,
            '',
          );
        const status = latestVisit
          ? computeStatusFromDays(daysBetween(latestVisit, endDate))
          : 'inactive';
        if (status === 'active') counts.active += 1;
        else if (status === 'at_risk') counts.atRisk += 1;
        else counts.inactive += 1;
      }
      return counts;
    });

    const refreshTime = new Date().toISOString();
    const comparisonMonths = getRecentCompletedMonthLabels(6);
    this.analyticsHourlyByMonth = hourlySeries;
    this.analyticsSnapshot = {
      selectedMonth: lastCompletedMonth,
      availableMonths: months,
      selectedMonthHourly:
        hourlySeries.get(lastCompletedMonth) ?? {
          month: lastCompletedMonth,
          attendedDays: 0,
          averageCheckInsByHour: Array<number>(24).fill(0),
        },
      sixMonthHourly: comparisonMonths.map(
        (month) =>
          hourlySeries.get(month) ?? {
            month,
            attendedDays: 0,
            averageCheckInsByHour: Array<number>(24).fill(0),
          },
      ),
      memberStatuses,
      lastRefreshedAt: refreshTime,
    };

    return this.getAnalytics(lastCompletedMonth);
  }

  async getMemberHistory(memberId: string): Promise<MemberRecord | null> {
    const found = this.members.find((m) => m.id === memberId);
    return found ? this.hydrateMember(found) : null;
  }

  async createMember(input: {
    name: string;
    phone: string;
  }): Promise<MemberRecord> {
    const trimmed = input.name.trim();
    const parts = trimmed.split(/\s+/).filter(Boolean);
    const initials =
      parts.length >= 2
        ? `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
        : trimmed.slice(0, 2).toUpperCase();
    const num = Math.floor(89500 + Math.random() * 499);
    const created: PreviewMemberBase = {
      id: String(Date.now()),
      pfId: `#${num}`,
      name: trimmed,
      initials,
      phone: input.phone.trim(),
      createdAt: getTodayIsoDate(),
      progressSeries: [
        { weekLabel: 'W1', sessions: 2, strengthIndex: 74 },
        { weekLabel: 'W2', sessions: 3, strengthIndex: 77 },
        { weekLabel: 'W3', sessions: 3, strengthIndex: 80 },
      ],
      outreachHistory: [],
    };
    this.members.unshift(created);
    return this.hydrateMember(created);
  }

  async logMemberProgress(
    memberId: string,
    strengthIndex: number,
    sessions: number,
  ): Promise<MemberRecord | null> {
    const found = this.members.find((m) => m.id === memberId);
    if (!found) return null;
    const nextWeek = found.progressSeries.length + 1;
    found.progressSeries = [
      ...found.progressSeries.slice(-5),
      { weekLabel: `W${nextWeek}`, sessions, strengthIndex },
    ];
    return this.hydrateMember(found);
  }

  async listWorkouts(includeInactive = false): Promise<WorkoutCatalogItem[]> {
    return PREVIEW_WORKOUTS.filter(
      ({ isActive }) => includeInactive || isActive,
    ).map((workout) => ({ ...workout }));
  }

  async getAttendanceByDate(sessionDate: string): Promise<CheckInEntry[]> {
    return this.checkIns
      .filter((c) => c.sessionDate === sessionDate)
      .map((c) => ({
        id: c.id,
        memberId: c.memberId,
        sessionDate: c.sessionDate,
        checkInTime: c.checkInTime,
        trainerComment: c.trainerComment ?? null,
        ingressGate: 'Manual',
        creditDeducted: false,
        workouts: legacyWorkoutSelection(completedWorkoutKeys(c)),
        workoutKeys: completedWorkoutKeys(c),
      }));
  }

  async batchCheckIn(input: {
    sessionDate: string;
    memberIds: string[];
    checkInTime: string;
  }): Promise<{ addedCount: number; checkIns: CheckInEntry[] }> {
    const existingForDate = new Set(
      this.checkIns
        .filter((c) => c.sessionDate === input.sessionDate)
        .map((c) => c.memberId),
    );
    const [hourValue, minuteValue] = input.checkInTime.split(':').map(Number);
    const suffix = hourValue >= 12 ? 'PM' : 'AM';
    const hour12 = hourValue % 12 || 12;
    const timeNow = `${String(hour12).padStart(2, '0')}:${String(minuteValue).padStart(2, '0')} ${suffix}`;
    let addedCount = 0;

    for (const memberId of input.memberIds) {
      if (existingForDate.has(memberId)) continue;
      const member = this.members.find((m) => m.id === memberId);
      if (!member) continue;
      existingForDate.add(memberId);
      addedCount += 1;

      this.checkIns.unshift({
        id: `chk-${memberId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        memberId,
        sessionDate: input.sessionDate,
        checkInTime: timeNow,
        ingressGate: 'Manual',
        workoutClassName: 'Batch Studio Session',
        creditDeducted: false,
        workouts: emptyWorkouts(),
        workoutKeys: [],
      });
    }

    return {
      addedCount,
      checkIns: await this.getAttendanceByDate(input.sessionDate),
    };
  }

  async toggleCheckInWorkout(input: {
    checkInId: string;
    workoutKey?: WorkoutKey;
    allDone?: boolean;
    workouts?: Record<string, boolean>;
    workoutKeys?: WorkoutKey[];
    checkInTime?: string;
    trainerComment?: string | null;
  }): Promise<CheckInEntry | null> {
    const entry = this.checkIns.find((c) => c.id === input.checkInId);
    if (!entry) return null;

    if (input.checkInTime !== undefined) {
      entry.checkInTime = formatTimeLabel(input.checkInTime);
    }
    if (input.trainerComment !== undefined) {
      entry.trainerComment = input.trainerComment;
    }

    const completedKeys = new Set(completedWorkoutKeys(entry));
    if (input.workoutKeys) {
      const activeKeys = (await this.listWorkouts()).map(({ key }) => key);
      for (const key of activeKeys) completedKeys.delete(key);
      input.workoutKeys.forEach((key) => completedKeys.add(key));
    } else if (input.workouts) {
      for (const [key, selected] of Object.entries(input.workouts)) {
        if (selected) completedKeys.add(key);
        else completedKeys.delete(key);
      }
    } else if (typeof input.allDone === 'boolean') {
      if (input.allDone) {
        for (const { key } of await this.listWorkouts()) {
          completedKeys.add(key);
        }
      } else {
        completedKeys.clear();
      }
    } else if (input.workoutKey) {
      if (completedKeys.has(input.workoutKey)) {
        completedKeys.delete(input.workoutKey);
      } else {
        completedKeys.add(input.workoutKey);
      }
    }
    entry.workoutKeys = [...completedKeys];
    entry.workouts = legacyWorkoutSelection(entry.workoutKeys);

    return {
      id: entry.id,
      memberId: entry.memberId,
      sessionDate: entry.sessionDate,
      checkInTime: entry.checkInTime,
      trainerComment: entry.trainerComment ?? null,
      ingressGate: entry.ingressGate,
      workouts: { ...entry.workouts },
      workoutKeys: [...entry.workoutKeys],
    };
  }

  async deleteCheckIn(
    checkInId: string,
  ): Promise<{ deleted: CheckInEntry } | null> {
    const idx = this.checkIns.findIndex((c) => c.id === checkInId);
    if (idx === -1) return null;
    const [removed] = this.checkIns.splice(idx, 1);
    return {
      deleted: {
        id: removed.id,
        memberId: removed.memberId,
        sessionDate: removed.sessionDate,
        checkInTime: removed.checkInTime,
        trainerComment: removed.trainerComment ?? null,
        ingressGate: removed.ingressGate,
        workouts: legacyWorkoutSelection(completedWorkoutKeys(removed)),
        workoutKeys: completedWorkoutKeys(removed),
      },
    };
  }

  async getOutreachMeta(): Promise<{
    template: string;
    latestDispatch: OutreachDispatchBanner | null;
  }> {
    return {
      template: this.outreachTemplate,
      latestDispatch: this.latestDispatch,
    };
  }

  async updateOutreachTemplate(template: string): Promise<string> {
    this.outreachTemplate = template;
    return template;
  }

  async sendOutreach(input: {
    memberIds: string[];
    channel: 'WhatsApp' | 'SMS';
  }): Promise<{ dispatch: OutreachDispatchBanner; count: number }> {
    const targets = this.members.filter((m) => input.memberIds.includes(m.id));
    if (targets.length === 0) {
      throw new Error('No matching members selected for outreach.');
    }
    const timeNow = formatTimeNow();
    const today = getTodayIsoDate();
    let firstPreview = '';

    for (const member of targets) {
      const firstName = member.name.split(' ')[0];
      const msg = this.outreachTemplate.replaceAll('[First Name]', firstName);
      if (!firstPreview) firstPreview = msg;
      member.outreachHistory.unshift({
        id: `out-${member.id}-${Date.now()}`,
        channel: input.channel,
        timestamp: `${today} · ${timeNow}`,
        message: msg,
      });
    }

    const recipientSummary =
      targets.length === 1
        ? targets[0].name
        : `${targets.length} athletes (incl. ${targets[0].name})`;

    this.latestDispatch = {
      id: `disp-${Date.now()}`,
      recipientSummary,
      channel: input.channel,
      timestamp: timeNow,
      messagePreview: firstPreview,
    };

    return {
      count: targets.length,
      dispatch: this.latestDispatch,
    };
  }

  async resetDemoData(): Promise<void> {
    const fresh = createInitialData();
    const seededMemberDate = shiftIsoDate(getTodayIsoDate(), -180);
    this.members = fresh.members.map((member) => ({
      ...member,
      createdAt: seededMemberDate,
    }));
    this.checkIns = fresh.checkIns;
    this.analyticsSnapshot = null;
    this.analyticsHourlyByMonth.clear();
    this.outreachTemplate = DEFAULT_TEMPLATE;
    this.latestDispatch = fresh.latestDispatch;
  }
}
