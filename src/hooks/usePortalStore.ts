import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppView,
  AnalyticsSnapshot,
  AuthSession,
  AuthStatus,
  CheckInEntry,
  Member,
  OutreachDispatchBanner,
  ToastMessage,
  WorkoutCatalogItem,
  WorkoutKey,
  getLastCompletedMonthLabel,
  getTodayIsoDate,
} from '../types/portal';

const DEFAULT_OUTREACH_TEMPLATE =
  "Hey [First Name]! Coach Danny noticed you missed this week at DANNY'STHENICS. Please let me know if you have any questions or concerns. We hope to see you back in the studio soon!";

export function usePortalStore() {
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [session, setSession] = useState<AuthSession | null>(null);
  const tokenRef = useRef<string | null>(null);

  const [activeView, setActiveView] = useState<AppView>('attendance');
  const [selectedDate, setSelectedDate] = useState<string>(getTodayIsoDate);
  const [members, setMembers] = useState<Member[]>([]);
  const [checkIns, setCheckIns] = useState<CheckInEntry[]>([]);
  const [workouts, setWorkouts] = useState<WorkoutCatalogItem[]>([]);
  const [workoutCatalogError, setWorkoutCatalogError] = useState<string | null>(
    null,
  );
  const [queuedMemberIds, setQueuedMemberIds] = useState<string[]>([]);
  const [outreachTemplate, setOutreachTemplateState] = useState(
    DEFAULT_OUTREACH_TEMPLATE,
  );
  const [outreachTemplateSaveStatus, setOutreachTemplateSaveStatus] = useState<
    'idle' | 'saving' | 'saved' | 'error'
  >('idle');
  const [latestDispatch, setLatestDispatch] =
    useState<OutreachDispatchBanner | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [loadingAttendanceDate, setLoadingAttendanceDate] = useState(false);
  const [confirmingBatchCheckIn, setConfirmingBatchCheckIn] = useState(false);
  const [confirmingBatchMemberCount, setConfirmingBatchMemberCount] = useState(0);
  const [pendingWorkoutTags, setPendingWorkoutTags] = useState<
    { checkInId: string; workoutKey: WorkoutKey }[]
  >([]);
  const [removingCheckInId, setRemovingCheckInId] = useState<string | null>(null);
  const [sendingOutreach, setSendingOutreach] = useState<{
    memberIds: string[];
    channel: 'WhatsApp' | 'SMS';
  } | null>(null);
  const [addingMember, setAddingMember] = useState(false);
  const [resettingDemoData, setResettingDemoData] = useState(false);
  const [analytics, setAnalytics] = useState<AnalyticsSnapshot | null>(null);
  const [selectedAnalyticsMonth, setSelectedAnalyticsMonth] = useState(
    getLastCompletedMonthLabel,
  );
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [refreshingAnalytics, setRefreshingAnalytics] = useState(false);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const batchCheckInLock = useRef(false);
  const workoutCheckInLocks = useRef(new Set<string>());
  const removeCheckInLocks = useRef(new Set<string>());
  const outreachLock = useRef(false);
  const addMemberLock = useRef(false);
  const resetDemoLock = useRef(false);
  const analyticsRefreshLock = useRef(false);
  const analyticsLoadSequence = useRef(0);
  const outreachTemplateSaveTimer = useRef<number | null>(null);
  const outreachTemplateSaveSequence = useRef(0);
  const outreachTemplateSaveQueue = useRef<Promise<void>>(Promise.resolve());
  const attendanceDateLoadLock = useRef(false);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [{ ...toast, id }, ...prev].slice(0, 3));
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const apiFetch = useCallback(
    async <T,>(url: string, init?: RequestInit): Promise<T> => {
      const headers = new Headers(init?.headers || {});
      if (!headers.has('Content-Type') && init?.body) {
        headers.set('Content-Type', 'application/json');
      }
      if (tokenRef.current) {
        headers.set('Authorization', `Bearer ${tokenRef.current}`);
      }
      const res = await fetch(url, { ...init, headers });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 401 && tokenRef.current) {
          tokenRef.current = null;
          setSession(null);
        }
        throw new Error(
          typeof data?.error === 'string' ? data.error : 'Request failed.',
        );
      }
      return data as T;
    },
    [],
  );

  // Check whether first-run coach setup is needed
  const refreshAuthStatus = useCallback(async () => {
    try {
      const status = await apiFetch<AuthStatus>('/api/auth/status');
      setAuthStatus(status);
    } catch {
      setAuthStatus({ storageMode: 'preview', needsSetup: false });
    }
  }, [apiFetch]);

  useEffect(() => {
    refreshAuthStatus();
  }, [refreshAuthStatus]);

  const loadWorkspaceData = useCallback(
    async (dateIso: string, seedInitialQueue = false) => {
      if (!tokenRef.current) return;
      setLoadingData(true);
      setWorkoutCatalogError(null);
      try {
        const workoutCatalogPromise = apiFetch<{
          workouts: WorkoutCatalogItem[];
        }>('/api/workouts?includeInactive=true').then(
          (result) => ({ workouts: result.workouts, error: null }),
          (err: unknown) => ({
            workouts: null,
            error:
              err instanceof Error ? err.message : 'Unable to load workouts.',
          }),
        );
        const [membersRes, attendanceRes, outreachRes, workoutsRes] =
          await Promise.all([
            apiFetch<{ members: Member[] }>('/api/members'),
            apiFetch<{ sessionDate: string; checkIns: CheckInEntry[] }>(
              `/api/attendance?date=${encodeURIComponent(dateIso)}`,
            ),
            apiFetch<{
              template: string;
              latestDispatch: OutreachDispatchBanner | null;
            }>('/api/outreach/meta'),
            workoutCatalogPromise,
          ]);

        setMembers(membersRes.members);
        setCheckIns(attendanceRes.checkIns);
        if (workoutsRes.workouts) {
          setWorkouts(workoutsRes.workouts);
          setWorkoutCatalogError(null);
        } else {
          setWorkouts([]);
          setWorkoutCatalogError(workoutsRes.error);
          pushToast({
            title: 'Workout categories unavailable',
            detail: workoutsRes.error,
            tone: 'crimson',
          });
        }
        setOutreachTemplateState(outreachRes.template);
        setLatestDispatch((prev) => {
          if (!outreachRes.latestDispatch) return null;
          if (prev?.id === outreachRes.latestDispatch.id && prev.dismissed) {
            return prev;
          }
          return { ...outreachRes.latestDispatch, dismissed: false };
        });

        if (seedInitialQueue) {
          const checkedSet = new Set(attendanceRes.checkIns.map((c) => c.memberId));
          const defaultQueue = membersRes.members
            .filter((m) => ['#849', '#112', '#902'].includes(m.pfId) && !checkedSet.has(m.id))
            .map((m) => m.id);
          setQueuedMemberIds(defaultQueue);
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Unable to load studio data.';
        pushToast({
          title: 'Sync failed',
          detail: message,
          tone: 'crimson',
        });
      } finally {
        setLoadingData(false);
      }
    },
    [apiFetch, pushToast],
  );

  const loadAttendanceForDate = useCallback(
    async (dateIso: string) => {
      if (attendanceDateLoadLock.current) return;
      setSelectedDate(dateIso);
      setQueuedMemberIds([]);
      if (!tokenRef.current) return;
      attendanceDateLoadLock.current = true;
      setLoadingAttendanceDate(true);
      try {
        const res = await apiFetch<{ sessionDate: string; checkIns: CheckInEntry[] }>(
          `/api/attendance?date=${encodeURIComponent(dateIso)}`,
        );
        setCheckIns(res.checkIns);
      } catch (err) {
        pushToast({
          title: 'Could not load attendance date',
          detail: err instanceof Error ? err.message : 'Please try again.',
          tone: 'crimson',
        });
      } finally {
        attendanceDateLoadLock.current = false;
        setLoadingAttendanceDate(false);
      }
    },
    [apiFetch, pushToast],
  );

  const setupCoach = useCallback(
    async (input: {
      email: string;
      password: string;
      fullName: string;
      rememberMe: boolean;
    }): Promise<string | null> => {
      try {
        const res = await apiFetch<{ token: string; coach: AuthSession }>(
          '/api/auth/setup',
          {
            method: 'POST',
            body: JSON.stringify(input),
          },
        );
        tokenRef.current = res.token;
        setSession(res.coach);
        setAuthStatus((prev) => (prev ? { ...prev, needsSetup: false } : prev));
        setActiveView('attendance');
        const today = getTodayIsoDate();
        setSelectedDate(today);
        await loadWorkspaceData(today, true);
        pushToast({
          title: `Workstation initialized for ${res.coach.coachName}`,
          detail: 'Coach credentials securely hashed on the server.',
          tone: 'emerald',
        });
        return null;
      } catch (err) {
        return err instanceof Error ? err.message : 'Unable to complete coach setup.';
      }
    },
    [apiFetch, loadWorkspaceData, pushToast],
  );

  const signIn = useCallback(
    async (
      email: string,
      password: string,
      rememberMe: boolean,
    ): Promise<string | null> => {
      try {
        const res = await apiFetch<{ token: string; coach: AuthSession }>(
          '/api/auth/login',
          {
            method: 'POST',
            body: JSON.stringify({ email, password, rememberMe }),
          },
        );
        tokenRef.current = res.token;
        setSession(res.coach);
        setActiveView('attendance');
        const today = getTodayIsoDate();
        setSelectedDate(today);
        await loadWorkspaceData(today, true);
        pushToast({
          title: `Welcome back, ${res.coach.coachName}`,
          detail: 'Workstation connected to API.',
          tone: 'emerald',
        });
        return null;
      } catch (err) {
        return err instanceof Error ? err.message : 'Sign-in failed.';
      }
    },
    [apiFetch, loadWorkspaceData, pushToast],
  );

  const signOut = useCallback(() => {
    if (outreachTemplateSaveTimer.current !== null) {
      window.clearTimeout(outreachTemplateSaveTimer.current);
      outreachTemplateSaveTimer.current = null;
    }
    outreachTemplateSaveSequence.current += 1;
    setOutreachTemplateSaveStatus('idle');
    tokenRef.current = null;
    setSession(null);
    setWorkouts([]);
    setWorkoutCatalogError(null);
    setQueuedMemberIds([]);
    refreshAuthStatus();
  }, [refreshAuthStatus]);

  const queueMember = useCallback(
    (memberId: string) => {
      if (checkIns.some((c) => c.memberId === memberId)) return;
      setQueuedMemberIds((prev) =>
        prev.includes(memberId) ? prev : [...prev, memberId],
      );
    },
    [checkIns],
  );

  const unqueueMember = useCallback((memberId: string) => {
    setQueuedMemberIds((prev) => prev.filter((id) => id !== memberId));
  }, []);

  const clearQueue = useCallback(() => {
    setQueuedMemberIds([]);
  }, []);

  const confirmBatchCheckIn = useCallback(async (checkInTime: string) => {
    if (batchCheckInLock.current || queuedMemberIds.length === 0) return;
    batchCheckInLock.current = true;
    setConfirmingBatchCheckIn(true);
    setConfirmingBatchMemberCount(queuedMemberIds.length);
    try {
      const res = await apiFetch<{ addedCount: number; checkIns: CheckInEntry[] }>(
        '/api/attendance/batch',
        {
          method: 'POST',
          body: JSON.stringify({
            sessionDate: selectedDate,
            memberIds: queuedMemberIds,
            checkInTime,
          }),
        },
      );
      setCheckIns(res.checkIns);
      setQueuedMemberIds([]);
      if (res.addedCount > 0) {
        pushToast({
          title: `Checked in ${res.addedCount} ${res.addedCount === 1 ? 'athlete' : 'athletes'}`,
          detail: `Recorded for ${selectedDate} at ${checkInTime} IST.`,
          tone: 'emerald',
        });
      }
      try {
        const membersRes = await apiFetch<{ members: Member[] }>('/api/members');
        setMembers(membersRes.members);
      } catch (err) {
        pushToast({
          title: 'Check-in recorded; member list refresh failed',
          detail: err instanceof Error ? err.message : 'Refresh the member list to see updated attendance.',
          tone: 'crimson',
        });
      }
    } catch (err) {
      pushToast({
        title: 'Batch check-in failed',
        detail: err instanceof Error ? err.message : 'Please try again.',
        tone: 'crimson',
      });
    } finally {
      batchCheckInLock.current = false;
      setConfirmingBatchCheckIn(false);
      setConfirmingBatchMemberCount(0);
    }
  }, [
    apiFetch,
    pushToast,
    queuedMemberIds,
    selectedDate,
  ]);

  const toggleWorkoutTag = useCallback(
    async (checkInId: string, workoutKey: WorkoutKey) => {
      if (workoutCheckInLocks.current.has(checkInId)) return;
      workoutCheckInLocks.current.add(checkInId);
      setPendingWorkoutTags((prev) => [...prev, { checkInId, workoutKey }]);
      try {
        const res = await apiFetch<{ checkIn: CheckInEntry }>(
          `/api/attendance/${encodeURIComponent(checkInId)}/workouts`,
          {
            method: 'PATCH',
            body: JSON.stringify({ workoutKey }),
          },
        );
        setCheckIns((prev) =>
          prev.map((c) => (c.id === checkInId ? res.checkIn : c)),
        );
        setMembers((prev) =>
          prev.map((m) =>
            m.id === res.checkIn.memberId
              ? {
                  ...m,
                  attendanceHistory: m.attendanceHistory.map((h) =>
                    h.checkInId === checkInId
                      ? {
                          ...h,
                          workouts: res.checkIn.workouts,
                          workoutKeys: res.checkIn.workoutKeys,
                          trainerComment:
                            res.checkIn.trainerComment ?? null,
                        }
                      : h,
                  ),
                }
              : m,
          ),
        );
      } catch (err) {
        pushToast({
          title: 'Could not update workout tag',
          detail: err instanceof Error ? err.message : 'Please try again.',
          tone: 'crimson',
        });
      } finally {
        workoutCheckInLocks.current.delete(checkInId);
        setPendingWorkoutTags((prev) =>
          prev.filter(
            (tag) =>
              tag.checkInId !== checkInId || tag.workoutKey !== workoutKey,
          ),
        );
      }
    },
    [apiFetch, pushToast],
  );

  const saveWorkoutTags = useCallback(
    async (
      checkInId: string,
      workoutKeys: WorkoutKey[],
      checkInTime: string,
      trainerComment: string,
      notify = true,
    ): Promise<{ saved: boolean; error?: string }> => {
      try {
        const res = await apiFetch<{ checkIn: CheckInEntry }>(
          `/api/attendance/${encodeURIComponent(checkInId)}`,
          {
            method: 'PATCH',
            body: JSON.stringify({ workoutKeys, checkInTime, trainerComment }),
          },
        );
        setCheckIns((prev) =>
          prev.map((c) => (c.id === checkInId ? res.checkIn : c)),
        );
        setMembers((prev) =>
          prev.map((m) =>
            m.id === res.checkIn.memberId
              ? (() => {
                  const previousLatestVisit = m.attendanceHistory[0];
                  const matchingHistoryEntry = m.attendanceHistory.find(
                    (entry) => entry.checkInId === checkInId,
                  );
                  return {
                    ...m,
                    lastAttendedLabel:
                      previousLatestVisit?.checkInId === checkInId &&
                      matchingHistoryEntry
                        ? m.lastAttendedLabel.replace(
                            matchingHistoryEntry.checkInTime,
                            res.checkIn.checkInTime,
                          )
                        : m.lastAttendedLabel,
                    attendanceHistory: m.attendanceHistory.map((entry) =>
                      entry.checkInId === checkInId
                        ? {
                            ...entry,
                            checkInTime: res.checkIn.checkInTime,
                            workouts: res.checkIn.workouts,
                            workoutKeys: res.checkIn.workoutKeys,
                            trainerComment:
                              res.checkIn.trainerComment ?? null,
                          }
                        : entry,
                    ),
                  };
                })()
              : m,
          ),
        );
        if (notify) {
          pushToast({
            title: 'Attendance changes saved',
            tone: 'emerald',
          });
        }
        return { saved: true };
      } catch (err) {
        const error =
          err instanceof Error ? err.message : 'Please try again.';
        if (notify) {
          pushToast({
            title: 'Could not save attendance changes',
            detail: error,
            tone: 'crimson',
          });
        }
        return { saved: false, error };
      }
    },
    [apiFetch, pushToast],
  );

  const removeCheckIn = useCallback(
    async (checkInId: string) => {
      if (removeCheckInLocks.current.size > 0) return;
      removeCheckInLocks.current.add(checkInId);
      setRemovingCheckInId(checkInId);
      const target = checkIns.find((c) => c.id === checkInId);
      const member = target
        ? members.find((m) => m.id === target.memberId)
        : undefined;
      try {
        try {
          await apiFetch(`/api/attendance/${encodeURIComponent(checkInId)}`, {
            method: 'DELETE',
          });
          setCheckIns((prev) => prev.filter((c) => c.id !== checkInId));
        } catch (err) {
          pushToast({
            title: 'Delete failed',
            detail: err instanceof Error ? err.message : 'Please try again.',
            tone: 'crimson',
          });
          return;
        }
        try {
          const membersRes = await apiFetch<{ members: Member[] }>('/api/members');
          setMembers(membersRes.members);
        } catch (err) {
          pushToast({
            title: 'Check-in removed; member list refresh failed',
            detail: err instanceof Error ? err.message : 'Refresh the member list to see updated attendance.',
            tone: 'crimson',
          });
          return;
        }
        pushToast({
          title: `Removed ${member?.name ?? 'athlete'} from ${selectedDate}`,
          detail: 'Check-in deleted and session credit restored if deducted.',
          tone: 'emerald',
        });
      } finally {
        removeCheckInLocks.current.delete(checkInId);
        setRemovingCheckInId(null);
      }
    },
    [apiFetch, checkIns, members, pushToast, selectedDate],
  );

  const setOutreachTemplate = useCallback(
    (template: string) => {
      setOutreachTemplateState(template);
      outreachTemplateSaveSequence.current += 1;
      const sequence = outreachTemplateSaveSequence.current;
      if (outreachTemplateSaveTimer.current !== null) {
        window.clearTimeout(outreachTemplateSaveTimer.current);
      }
      if (template.trim().length < 5) {
        setOutreachTemplateSaveStatus('idle');
        return;
      }

      setOutreachTemplateSaveStatus('saving');
      outreachTemplateSaveTimer.current = window.setTimeout(() => {
        outreachTemplateSaveQueue.current =
          outreachTemplateSaveQueue.current.then(async () => {
            try {
              await apiFetch('/api/outreach/template', {
                method: 'PUT',
                body: JSON.stringify({ template }),
              });
              if (sequence === outreachTemplateSaveSequence.current) {
                setOutreachTemplateSaveStatus('saved');
              }
            } catch (err) {
              if (sequence === outreachTemplateSaveSequence.current) {
                setOutreachTemplateSaveStatus('error');
                pushToast({
                  title: 'Template save failed',
                  detail: err instanceof Error ? err.message : 'Please try editing the template again.',
                  tone: 'crimson',
                });
              }
            }
          });
      }, 500);
    },
    [apiFetch, pushToast],
  );

  const dismissDispatchBanner = useCallback(() => {
    setLatestDispatch((prev) => (prev ? { ...prev, dismissed: true } : null));
  }, []);

  const sendOutreach = useCallback(
    async (memberIds: string[], channel: 'WhatsApp' | 'SMS') => {
      if (outreachLock.current || memberIds.length === 0) return;
      outreachLock.current = true;
      setSendingOutreach({ memberIds, channel });
      try {
        let dispatch: OutreachDispatchBanner;
        try {
          const res = await apiFetch<{
            dispatch: OutreachDispatchBanner;
            count: number;
          }>('/api/outreach', {
            method: 'POST',
            body: JSON.stringify({ memberIds, channel }),
          });
          dispatch = res.dispatch;
        } catch (err) {
          pushToast({
            title: 'Outreach failed',
            detail: err instanceof Error ? err.message : 'Please try again.',
            tone: 'crimson',
          });
          return;
        }
        setLatestDispatch({ ...dispatch, dismissed: false });
        try {
          const membersRes = await apiFetch<{ members: Member[] }>('/api/members');
          setMembers(membersRes.members);
        } catch (err) {
          pushToast({
            title: 'Outreach logged; member list refresh failed',
            detail: err instanceof Error ? err.message : 'Refresh the member list to update outreach history.',
            tone: 'crimson',
          });
          return;
        }
        pushToast({
          title: `${channel} outreach logged`,
          detail: `Sent to ${dispatch.recipientSummary} at ${dispatch.timestamp}.`,
          tone: 'emerald',
        });
      } finally {
        outreachLock.current = false;
        setSendingOutreach(null);
      }
    },
    [apiFetch, pushToast],
  );

  const addNewMember = useCallback(
    async (input: {
      name: string;
      phone: string;
    }): Promise<boolean> => {
      if (addMemberLock.current) return false;
      addMemberLock.current = true;
      setAddingMember(true);
      try {
        const res = await apiFetch<{ member: Member }>('/api/members', {
          method: 'POST',
          body: JSON.stringify(input),
        });
        setMembers((prev) => [res.member, ...prev]);
        pushToast({
          title: `${res.member.name} enrolled`,
          detail: `Member ID ${res.member.pfId}.`,
          tone: 'emerald',
        });
        return true;
      } catch (err) {
        pushToast({
          title: 'Enrollment failed',
          detail: err instanceof Error ? err.message : 'Please try again.',
          tone: 'crimson',
        });
        return false;
      } finally {
        addMemberLock.current = false;
        setAddingMember(false);
      }
    },
    [apiFetch, pushToast],
  );

  const resetDemoData = useCallback(async () => {
    if (resetDemoLock.current) return;
    resetDemoLock.current = true;
    setResettingDemoData(true);
    try {
      await apiFetch('/api/demo/reset', { method: 'POST' });
      const today = getTodayIsoDate();
      setSelectedDate(today);
      await loadWorkspaceData(today, true);
      pushToast({
        title: 'Demo data restored',
        detail: 'Cohorts, date-wise check-ins, and workout tags reset.',
        tone: 'volt',
      });
    } catch (err) {
      pushToast({
        title: 'Reset unavailable',
        detail: err instanceof Error ? err.message : 'Not supported in live MySQL mode.',
        tone: 'crimson',
      });
    } finally {
      resetDemoLock.current = false;
      setResettingDemoData(false);
    }
  }, [apiFetch, loadWorkspaceData, pushToast]);

  const loadAnalytics = useCallback(
    async (month?: string) => {
      if (!tokenRef.current) return;
      const requestSequence = analyticsLoadSequence.current + 1;
      analyticsLoadSequence.current = requestSequence;
      setLoadingAnalytics(true);
      setAnalyticsError(null);
      try {
        const query = month ? `?month=${encodeURIComponent(month)}` : '';
        const result = await apiFetch<{ analytics: AnalyticsSnapshot }>(
          `/api/analytics${query}`,
        );
        if (requestSequence !== analyticsLoadSequence.current) return;
        setAnalytics(result.analytics);
        setSelectedAnalyticsMonth(result.analytics.selectedMonth);
      } catch (err) {
        if (requestSequence !== analyticsLoadSequence.current) return;
        const message =
          err instanceof Error ? err.message : 'Could not load saved analytics.';
        setAnalyticsError(message);
      } finally {
        if (requestSequence === analyticsLoadSequence.current) {
          setLoadingAnalytics(false);
        }
      }
    },
    [apiFetch],
  );

  const refreshAnalytics = useCallback(async () => {
    if (!tokenRef.current || analyticsRefreshLock.current) return;
    analyticsRefreshLock.current = true;
    setRefreshingAnalytics(true);
    setAnalyticsError(null);
    try {
      const result = await apiFetch<{ analytics: AnalyticsSnapshot }>(
        '/api/analytics/refresh',
        { method: 'POST' },
      );
      setAnalytics(result.analytics);
      setSelectedAnalyticsMonth(result.analytics.selectedMonth);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Could not refresh analytics.';
      setAnalyticsError(message);
    } finally {
      analyticsRefreshLock.current = false;
      setRefreshingAnalytics(false);
    }
  }, [apiFetch]);

  return {
    authStatus,
    session,
    activeView,
    selectedDate,
    members,
    checkIns,
    workouts,
    workoutCatalogError,
    queuedMemberIds,
    outreachTemplate,
    outreachTemplateSaveStatus,
    latestDispatch,
    loadingData,
    loadingAttendanceDate,
    confirmingBatchCheckIn,
    confirmingBatchMemberCount,
    pendingWorkoutTags,
    removingCheckInId,
    sendingOutreach,
    addingMember,
    resettingDemoData,
    analytics,
    selectedAnalyticsMonth,
    loadingAnalytics,
    refreshingAnalytics,
    analyticsError,
    toasts,
    dismissToast,
    setupCoach,
    signIn,
    signOut,
    setActiveView,
    loadAttendanceForDate,
    queueMember,
    unqueueMember,
    clearQueue,
    confirmBatchCheckIn,
    toggleWorkoutTag,
    saveWorkoutTags,
    removeCheckIn,
    setOutreachTemplate,
    dismissDispatchBanner,
    sendOutreach,
    addNewMember,
    resetDemoData,
    loadAnalytics,
    refreshAnalytics,
  };
}
