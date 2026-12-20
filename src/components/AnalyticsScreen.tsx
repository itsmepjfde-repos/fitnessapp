import { LoaderCircle, RefreshCw } from 'lucide-react';
import {
  AnalyticsHourlySeries,
  AnalyticsSnapshot,
  MonthlyMemberStatusCounts,
} from '../types/portal';

interface AnalyticsScreenProps {
  analytics: AnalyticsSnapshot | null;
  selectedMonth: string;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  onSelectMonth: (month: string) => void;
  onRefresh: () => void;
}

const MONTH_COLORS = [
  '#4EDEA3',
  '#C3F400',
  '#60A5FA',
  '#F97316',
  '#C084FC',
  '#F87171',
];

const STATUS_SERIES = [
  { key: 'active', label: 'Active', color: '#4EDEA3' },
  { key: 'atRisk', label: 'At Risk', color: '#C3F400' },
  { key: 'inactive', label: 'Inactive', color: '#F87171' },
] as const;

function formatMonth(month: string): string {
  const [year, monthNumber] = month.split('-').map(Number);
  return new Intl.DateTimeFormat('en', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, monthNumber - 1, 1)));
}

function formatMonthShort(month: string): string {
  const [year, monthNumber] = month.split('-').map(Number);
  return new Intl.DateTimeFormat('en', {
    month: 'short',
    year: '2-digit',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, monthNumber - 1, 1)));
}

function formatRefreshTime(timestamp: string): string {
  return timestamp.replace('T', ' ').slice(0, 19);
}

function HourlyBarChart({ series }: { series: AnalyticsHourlySeries }) {
  const values = series.averageCheckInsByHour;
  const width = 760;
  const height = 270;
  const left = 46;
  const right = 12;
  const top = 18;
  const bottom = 40;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const maxValue = Math.max(1, ...values);
  const barWidth = (plotWidth / 24) * 0.62;
  const ticks = [0, maxValue / 2, maxValue];

  return (
    <div className="overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`Average check-ins by hour for ${formatMonth(series.month)}`}
        className="w-full min-w-[38rem]"
      >
        <text x="4" y="12" className="fill-[#9AA7B8] text-[10px]">
          Avg check-ins
        </text>
        {ticks.map((tick, index) => {
          const y = top + plotHeight - (tick / maxValue) * plotHeight;
          return (
            <g key={index}>
              <line
                x1={left}
                x2={width - right}
                y1={y}
                y2={y}
                stroke="rgba(255,255,255,0.10)"
                strokeDasharray={index === 0 ? undefined : '3 4'}
              />
              <text
                x={left - 7}
                y={y + 3}
                textAnchor="end"
                className="fill-[#64748B] text-[10px]"
              >
                {tick.toFixed(1)}
              </text>
            </g>
          );
        })}
        {values.map((value, hour) => {
          const x = left + (hour + 0.5) * (plotWidth / 24);
          const barHeight = (value / maxValue) * plotHeight;
          return (
            <g key={hour}>
              <title>
                {String(hour).padStart(2, '0')}:00 - {value.toFixed(2)} average check-ins
              </title>
              <rect
                x={x - barWidth / 2}
                y={top + plotHeight - barHeight}
                width={barWidth}
                height={Math.max(0, barHeight)}
                rx="2"
                fill="#4EDEA3"
                opacity={value > 0 ? 0.85 : 0.16}
              />
            </g>
          );
        })}
        {[0, 6, 12, 18, 23].map((hour) => {
          const x = left + (hour + 0.5) * (plotWidth / 24);
          return (
            <text
              key={hour}
              x={x}
              y={height - 16}
              textAnchor="middle"
              className="fill-[#9AA7B8] text-[10px]"
            >
              {String(hour).padStart(2, '0')}
            </text>
          );
        })}
        <text
          x={left + plotWidth / 2}
          y={height - 2}
          textAnchor="middle"
          className="fill-[#64748B] text-[10px]"
        >
          Hour of day
        </text>
      </svg>
    </div>
  );
}

function HourlyComparisonChart({
  series,
}: {
  series: AnalyticsHourlySeries[];
}) {
  const width = 760;
  const height = 300;
  const left = 46;
  const right = 12;
  const top = 18;
  const bottom = 42;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const maxValue = Math.max(
    1,
    ...series.flatMap((month) => month.averageCheckInsByHour),
  );
  const ticks = [0, maxValue / 2, maxValue];

  return (
    <>
      <div className="overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="Average check-ins by hour compared across the last six completed months"
          className="w-full min-w-[38rem]"
        >
          <text x="4" y="12" className="fill-[#9AA7B8] text-[10px]">
            Avg check-ins
          </text>
          {ticks.map((tick, index) => {
            const y = top + plotHeight - (tick / maxValue) * plotHeight;
            return (
              <g key={index}>
                <line
                  x1={left}
                  x2={width - right}
                  y1={y}
                  y2={y}
                  stroke="rgba(255,255,255,0.10)"
                  strokeDasharray={index === 0 ? undefined : '3 4'}
                />
                <text
                  x={left - 7}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-[#64748B] text-[10px]"
                >
                  {tick.toFixed(1)}
                </text>
              </g>
            );
          })}
          {series.map((month, monthIndex) => {
            const points = month.averageCheckInsByHour.map((value, hour) => {
              const x = left + (hour / 23) * plotWidth;
              const y = top + plotHeight - (value / maxValue) * plotHeight;
              return `${hour === 0 ? 'M' : 'L'}${x},${y}`;
            });
            return (
              <g key={month.month}>
                <path
                  d={points.join(' ')}
                  fill="none"
                  stroke={MONTH_COLORS[monthIndex % MONTH_COLORS.length]}
                  strokeWidth="2"
                  vectorEffect="non-scaling-stroke"
                >
                  <title>
                    {formatMonth(month.month)}: {month.attendedDays} attended days
                  </title>
                </path>
              </g>
            );
          })}
          {[0, 6, 12, 18, 23].map((hour) => {
            const x = left + (hour / 23) * plotWidth;
            return (
              <text
                key={hour}
                x={x}
                y={height - 18}
                textAnchor="middle"
                className="fill-[#9AA7B8] text-[10px]"
              >
                {String(hour).padStart(2, '0')}
              </text>
            );
          })}
          <text
            x={left + plotWidth / 2}
            y={height - 2}
            textAnchor="middle"
            className="fill-[#64748B] text-[10px]"
          >
            Hour of day
          </text>
        </svg>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2">
        {series.map((month, index) => (
          <span
            key={month.month}
            className="inline-flex items-center gap-1.5 text-xs text-[#9AA7B8]"
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: MONTH_COLORS[index % MONTH_COLORS.length] }}
            />
            {formatMonthShort(month.month)}
          </span>
        ))}
      </div>
    </>
  );
}

function MemberStatusChart({
  months,
}: {
  months: MonthlyMemberStatusCounts[];
}) {
  const width = 760;
  const height = 300;
  const left = 46;
  const right = 12;
  const top = 18;
  const bottom = 48;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const maxValue = Math.max(
    1,
    ...months.flatMap((month) => [
      month.active,
      month.atRisk,
      month.inactive,
    ]),
  );
  const tickStep = Math.max(1, Math.ceil(maxValue / 3));
  const ticks = [0, tickStep, tickStep * 2, tickStep * 3].filter(
    (tick) => tick <= maxValue || tick === 0,
  );
  const labelStep = Math.max(1, Math.ceil(months.length / 8));

  return (
    <>
      <div className="overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="Month-end member counts by active, at-risk, and inactive status"
          className="w-full min-w-[38rem]"
        >
          <text x="4" y="12" className="fill-[#9AA7B8] text-[10px]">
            Members
          </text>
          {ticks.map((tick) => {
            const y = top + plotHeight - (tick / maxValue) * plotHeight;
            return (
              <g key={tick}>
                <line
                  x1={left}
                  x2={width - right}
                  y1={y}
                  y2={y}
                  stroke="rgba(255,255,255,0.10)"
                  strokeDasharray={tick === 0 ? undefined : '3 4'}
                />
                <text
                  x={left - 7}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-[#64748B] text-[10px]"
                >
                  {tick}
                </text>
              </g>
            );
          })}
          {STATUS_SERIES.map((status) => {
            const points = months.map((month, index) => {
              const value = month[status.key];
              const x =
                left +
                (months.length <= 1 ? plotWidth / 2 : (index / (months.length - 1)) * plotWidth);
              const y = top + plotHeight - (value / maxValue) * plotHeight;
              return `${index === 0 ? 'M' : 'L'}${x},${y}`;
            });
            return (
              <path
                key={status.key}
                d={points.join(' ')}
                fill="none"
                stroke={status.color}
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
              >
                <title>{status.label} members</title>
              </path>
            );
          })}
          {months.map((month, index) => {
            if (index % labelStep !== 0 && index !== months.length - 1) return null;
            const x =
              left +
              (months.length <= 1 ? plotWidth / 2 : (index / (months.length - 1)) * plotWidth);
            return (
              <text
                key={month.month}
                x={x}
                y={height - 18}
                textAnchor="middle"
                className="fill-[#9AA7B8] text-[10px]"
              >
                {formatMonthShort(month.month)}
              </text>
            );
          })}
          <text
            x={left + plotWidth / 2}
            y={height - 2}
            textAnchor="middle"
            className="fill-[#64748B] text-[10px]"
          >
            Month-end
          </text>
        </svg>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2">
        {STATUS_SERIES.map((status) => (
          <span
            key={status.key}
            className="inline-flex items-center gap-1.5 text-xs text-[#9AA7B8]"
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: status.color }}
            />
            {status.label}
          </span>
        ))}
      </div>
    </>
  );
}

export function AnalyticsScreen({
  analytics,
  selectedMonth,
  loading,
  refreshing,
  error,
  onSelectMonth,
  onRefresh,
}: AnalyticsScreenProps) {
  const availableMonths = analytics?.availableMonths ?? [];
  const hasSavedAnalytics = Boolean(analytics?.lastRefreshedAt);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#EF4444]">
            Studio insights
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-[#DFE2EF]">
            Attendance Analytics
          </h1>
          <p className="mt-1 text-sm text-[#9AA7B8]">
            Aggregates are saved when refreshed; opening this page only reads saved results.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-40">
            <label
              htmlFor="analytics-month"
              className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-[#9AA7B8]"
            >
              Selected month
            </label>
            <select
              id="analytics-month"
              value={selectedMonth}
              disabled={availableMonths.length === 0 || loading || refreshing}
              onChange={(event) => onSelectMonth(event.target.value)}
              className="h-10 w-full rounded border border-white/10 bg-[#141B2B] px-3 text-sm text-[#DFE2EF] disabled:opacity-50"
            >
              {availableMonths.length === 0 ? (
                <option value={selectedMonth}>No saved months</option>
              ) : (
                availableMonths.map((month) => (
                  <option key={month} value={month}>
                    {formatMonth(month)}
                  </option>
                ))
              )}
            </select>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing || loading}
            className="inline-flex h-10 items-center justify-center gap-2 rounded bg-[#E62020] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#F13333] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {refreshing ? (
              <LoaderCircle className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
            {refreshing ? 'Refreshing...' : 'Refresh analytics'}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-white/[0.08] bg-[#111827] px-4 py-3 text-xs text-[#9AA7B8]">
        <span>
          {analytics?.lastRefreshedAt
            ? `Last refreshed: ${formatRefreshTime(analytics.lastRefreshedAt)}`
            : 'Analytics have not been generated yet.'}
        </span>
        <span>Refresh after recording new attendance to update these saved results.</span>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-md border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200"
        >
          {error}
        </div>
      )}

      {!hasSavedAnalytics ? (
        <div className="rounded-lg border border-dashed border-white/15 bg-[#111827] px-5 py-12 text-center">
          <p className="font-display text-lg font-semibold text-[#DFE2EF]">
            Refresh to generate analytics
          </p>
          <p className="mt-2 text-sm text-[#9AA7B8]">
            This will aggregate attendance and member statuses for all completed months.
          </p>
        </div>
      ) : (
        <>
          <section className="rounded-lg border border-white/[0.08] bg-[#111827] p-4 sm:p-5">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-semibold text-[#DFE2EF]">
                  Peak-hour check-ins
                </h2>
                <p className="mt-1 text-xs text-[#9AA7B8]">
                  Average check-ins per hour on days with attendance in {formatMonth(selectedMonth)}.
                </p>
              </div>
              <span className="rounded border border-white/10 bg-[#0B101C] px-2 py-1 font-mono text-xs text-[#9AA7B8]">
                {analytics?.selectedMonthHourly.attendedDays ?? 0} attended days
              </span>
            </div>
            {loading ? (
              <div className="flex h-56 items-center justify-center text-sm text-[#9AA7B8]">
                <LoaderCircle className="mr-2 h-4 w-4 animate-spin" />
                Loading saved analytics...
              </div>
            ) : (
              <HourlyBarChart
                series={
                  analytics?.selectedMonthHourly ?? {
                    month: selectedMonth,
                    attendedDays: 0,
                    averageCheckInsByHour: Array<number>(24).fill(0),
                  }
                }
              />
            )}
          </section>

          <section className="rounded-lg border border-white/[0.08] bg-[#111827] p-4 sm:p-5">
            <div className="mb-4">
              <h2 className="font-display text-base font-semibold text-[#DFE2EF]">
                Hourly pattern: last six completed months
              </h2>
              <p className="mt-1 text-xs text-[#9AA7B8]">
                Each month is normalized by its number of attended days.
              </p>
            </div>
            <HourlyComparisonChart series={analytics?.sixMonthHourly ?? []} />
          </section>

          <section className="rounded-lg border border-white/[0.08] bg-[#111827] p-4 sm:p-5">
            <div className="mb-4">
              <h2 className="font-display text-base font-semibold text-[#DFE2EF]">
                Month-end member status
              </h2>
              <p className="mt-1 text-xs text-[#9AA7B8]">
                Active: visited within 7 days; At Risk: 8-30 days; Inactive: over 30 days or no visits.
              </p>
            </div>
            {analytics?.memberStatuses.length ? (
              <MemberStatusChart months={analytics.memberStatuses} />
            ) : (
              <p className="py-12 text-center text-sm text-[#64748B]">
                No member status history is available in the saved analytics.
              </p>
            )}
          </section>
        </>
      )}
    </div>
  );
}
