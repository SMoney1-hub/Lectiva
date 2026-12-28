import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Calendar, Clock, Plus, Radio, Square, Trash2, Video, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { ConfirmDialog, useToast } from '../components/Toast';
import {
  createNotification,
  createSession,
  deleteSession,
  listClassroomsForTeacher,
  listSessionsForCourse,
  listSessionsForTeacher,
  listStudentEnrollments,
  listTeacherCourses,
  listTeacherEnrollments,
  updateSessionState,
} from '../lib/firestore-service';
import { COMMON_TIMEZONES, DEFAULT_TIMEZONE, formatInTimezone } from '../lib/domain';
import type { Classroom, Course, RecurrenceType, Session, SessionStatus } from '../lib/types';

interface SchedulePageProps {
  mode?: 'schedule' | 'classrooms';
  onNavigate: (path: string) => void;
}

const STATUS_STYLE: Record<SessionStatus, string> = {
  scheduled: 'text-academic-blue',
  live: 'text-emerald-700',
  ended: 'text-slate-500',
  cancelled: 'text-red-700',
};

export const SchedulePage: React.FC<SchedulePageProps> = ({ mode = 'schedule', onNavigate }) => {
  const { profile } = useAuth();
  const { notify: toast } = useToast();
  const isTeacher = profile?.role === 'teacher' || profile?.role === 'institution_admin' || profile?.role === 'super_admin';

  const [courses, setCourses] = useState<Course[]>([]);
  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | SessionStatus>('all');
  const [showCreate, setShowCreate] = useState(false);

  const [courseId, setCourseId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [startLocal, setStartLocal] = useState(() => {
    const d = new Date(Date.now() + 3600_000);
    d.setMinutes(0, 0, 0);
    return d.toISOString().slice(0, 16);
  });
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [timezone, setTimezone] = useState(profile?.timezone || DEFAULT_TIMEZONE);
  const [recurrence, setRecurrence] = useState<RecurrenceType>('none');
  const [autoRecord, setAutoRecord] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [rescheduleTarget, setRescheduleTarget] = useState<Session | null>(null);
  const [rescheduleStart, setRescheduleStart] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Session | null>(null);
  const [busySessionId, setBusySessionId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    setError(null);
    try {
      if (isTeacher) {
        const [crs, cls, ses] = await Promise.all([
          listTeacherCourses(profile.uid),
          listClassroomsForTeacher(profile.uid),
          listSessionsForTeacher(profile.uid),
        ]);
        setCourses(crs);
        setClassrooms(cls);
        setSessions(ses.sort((a, b) => Date.parse(a.scheduledStart) - Date.parse(b.scheduledStart)));
        if (crs.length > 0 && !courseId) setCourseId(crs[0].id);
      } else {
        const enrollments = await listStudentEnrollments(profile.uid);
        const activeCourseIds = enrollments.filter((e) => e.status === 'active').map((e) => e.courseId);
        const sessionGroups = await Promise.all(activeCourseIds.map((id) => listSessionsForCourse(id)));
        const flat = sessionGroups.flat().sort((a, b) => Date.parse(a.scheduledStart) - Date.parse(b.scheduledStart));
        setSessions(flat);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load schedule.');
    } finally {
      setLoading(false);
    }
  }, [profile, isTeacher, courseId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredSessions = useMemo(() => {
    if (statusFilter === 'all') return sessions;
    return sessions.filter((s) => s.status === statusFilter);
  }, [sessions, statusFilter]);

  const notifyEnrolledStudents = async (targetCourseId: string, category: 'lecture' | 'cancellation', heading: string, body: string) => {
    if (!profile) return;
    try {
      const enrollments = await listTeacherEnrollments(profile.uid);
      const recipients = enrollments.filter((e) => e.courseId === targetCourseId && e.status === 'active');
      await Promise.all(
        recipients.slice(0, 40).map((r) =>
          createNotification({
            userId: r.studentId,
            senderId: profile.uid,
            category,
            title: heading,
            body,
            link: '/schedule',
          })
        )
      );
    } catch {
      // Best-effort notification fanout; main session action already succeeded
    }
  };

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !courseId || !title.trim()) return;
    const course = courses.find((c) => c.id === courseId);
    if (!course) return;
    const classroom = classrooms.find((c) => c.courseId === courseId);
    const startMs = Date.parse(startLocal);
    if (Number.isNaN(startMs)) {
      toast('Please choose a valid start date and time.', 'error');
      return;
    }
    const endMs = startMs + Math.max(15, Math.min(480, durationMinutes)) * 60_000;
    const startIso = new Date(startMs).toISOString();
    const endIso = new Date(endMs).toISOString();

    setSubmitting(true);
    try {
      const created = await createSession({
        courseId: course.id,
        courseTitle: course.title,
        classroomId: classroom?.id ?? course.id,
        title: title.trim(),
        description: description.trim(),
        teacherId: profile.uid,
        teacherName: profile.fullName,
        organizationId: course.organizationId,
        scheduledStart: startIso,
        scheduledEnd: endIso,
        timezone,
        recurrence,
        autoRecord,
      });
      await notifyEnrolledStudents(
        course.id,
        'lecture',
        `New lecture scheduled: ${created.title}`,
        `${course.title} · ${formatInTimezone(startIso, timezone)}`
      );
      toast('Lecture scheduled successfully.', 'success');
      setTitle('');
      setDescription('');
      setAutoRecord(false);
      setRecurrence('none');
      setShowCreate(false);
      await loadData();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not schedule lecture.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelSession = async (session: Session) => {
    try {
      await updateSessionState(session.id, { status: 'cancelled' });
      await notifyEnrolledStudents(
        session.courseId,
        'cancellation',
        `Lecture cancelled: ${session.title}`,
        `${session.courseTitle ?? 'Course'} lecture originally set for ${formatInTimezone(session.scheduledStart, session.timezone)} was cancelled.`
      );
      toast('Session cancelled and enrolled students notified.', 'info');
      await loadData();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not cancel session.', 'error');
    }
  };

  const handleRescheduleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rescheduleTarget || !rescheduleStart) return;
    const newStartMs = Date.parse(rescheduleStart);
    if (Number.isNaN(newStartMs)) {
      toast('Invalid date selected.', 'error');
      return;
    }
    const prevDuration = Math.max(
      15 * 60_000,
      Date.parse(rescheduleTarget.scheduledEnd) - Date.parse(rescheduleTarget.scheduledStart)
    );
    const newStartIso = new Date(newStartMs).toISOString();
    const newEndIso = new Date(newStartMs + prevDuration).toISOString();
    try {
      await updateSessionState(rescheduleTarget.id, {
        scheduledStart: newStartIso,
        scheduledEnd: newEndIso,
        status: 'scheduled',
      });
      await notifyEnrolledStudents(
        rescheduleTarget.courseId,
        'lecture',
        `Lecture rescheduled: ${rescheduleTarget.title}`,
        `New time: ${formatInTimezone(newStartIso, rescheduleTarget.timezone)}`
      );
      toast('Session rescheduled.', 'success');
      setRescheduleTarget(null);
      await loadData();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to reschedule session.', 'error');
    }
  };

  const handleEndSession = async (session: Session) => {
    setBusySessionId(session.id);
    try {
      await updateSessionState(session.id, { status: 'ended', isRecording: false });
      toast('Live lecture ended.', 'success');
      await loadData();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not end live session.', 'error');
    } finally {
      setBusySessionId(null);
    }
  };

  const handleConfirmDeleteSession = async () => {
    if (!deleteTarget) return;
    setBusySessionId(deleteTarget.id);
    try {
      await deleteSession(deleteTarget.id);
      toast('Lecture session deleted.', 'success');
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not delete session.', 'error');
    } finally {
      setBusySessionId(null);
    }
  };

  const handleLaunchLive = async (session: Session) => {
    if (isTeacher && session.status === 'scheduled') {
      try {
        await updateSessionState(session.id, { status: 'live' });
      } catch {
        // Proceed to lobby even if state update fails
      }
    }
    onNavigate(`/classroom/lobby?sessionId=${encodeURIComponent(session.id)}&courseId=${encodeURIComponent(session.courseId)}`);
  };

  const handleOpenRoom = async (room: Classroom) => {
    if (!profile) return;
    const existing =
      sessions.find((s) => s.courseId === room.courseId && s.status === 'live') ??
      sessions.find((s) => s.courseId === room.courseId && s.status === 'scheduled');
    if (existing) {
      await handleLaunchLive(existing);
      return;
    }
    const course = courses.find((c) => c.id === room.courseId);
    const startIso = new Date().toISOString();
    const endIso = new Date(Date.now() + 60 * 60_000).toISOString();
    try {
      const created = await createSession({
        courseId: room.courseId,
        courseTitle: course?.title ?? room.courseTitle ?? room.name,
        classroomId: room.id,
        title: `${course?.title ?? room.courseTitle ?? room.name} — Live Class`,
        description: 'Instant live classroom session',
        teacherId: profile.uid,
        teacherName: profile.fullName,
        organizationId: room.organizationId ?? course?.organizationId,
        scheduledStart: startIso,
        scheduledEnd: endIso,
        timezone: profile.timezone || DEFAULT_TIMEZONE,
        recurrence: 'none',
        autoRecord: room.defaultAutoRecord,
      });
      await updateSessionState(created.id, { status: 'live' });
      onNavigate(`/classroom/lobby?sessionId=${encodeURIComponent(created.id)}&courseId=${encodeURIComponent(created.courseId)}`);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to start live classroom.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">
            {mode === 'classrooms' ? 'Virtual Classrooms' : 'Lecture Schedule'}
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            {mode === 'classrooms'
              ? 'Manage dedicated rooms, join codes, and launch live lectures.'
              : `All times adapt to your selected timezone (${profile?.timezone || DEFAULT_TIMEZONE}).`}
          </p>
        </div>
        {isTeacher && (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-academic-blue px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-900 transition-colors"
          >
            <Plus className="h-4 w-4" />
            Schedule Lecture
          </button>
        )}
      </div>

      {mode === 'classrooms' && isTeacher && (
        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="border-b border-slate-200 px-5 py-3.5 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Dedicated Course Rooms</h3>
            <span className="font-mono text-xs text-slate-500 tabular-nums">{classrooms.length} rooms</span>
          </div>
          {classrooms.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Create a course to automatically provision its dedicated virtual classroom and join code.
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {classrooms.map((room) => (
                <div key={room.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 truncate">{room.name}</p>
                    <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                      Join Code: <span className="text-slate-900 font-semibold">{room.joinCode}</span>
                      {room.waitingRoomEnabled ? ' · Waiting room enabled' : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(`${window.location.origin}/join?code=${room.joinCode}`);
                        toast('Invite link copied.', 'success');
                      }}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Copy Invite
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleOpenRoom(room)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-academic-blue px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-900"
                    >
                      <Radio className="h-3.5 w-3.5" />
                      Go Live
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        {(['all', 'live', 'scheduled', 'ended', 'cancelled'] as const).map((status) => (
          <button
            key={status}
            type="button"
            onClick={() => setStatusFilter(status)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
              statusFilter === status
                ? 'bg-academic-blue text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {status}
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>
      )}

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading lecture schedule...
        </div>
      ) : filteredSessions.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
          <Calendar className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-3 text-sm font-medium text-slate-900">No lectures found</p>
          <p className="mt-1 text-xs text-slate-500">
            {isTeacher
              ? 'Schedule your first live session to notify enrolled students.'
              : 'Join a course to view upcoming live classes.'}
          </p>
        </div>
      ) : (
        <div className="grid gap-3">
          {filteredSessions.map((ses) => (
            <article
              key={ses.id}
              className="rounded-xl border border-slate-200 bg-white p-5 flex flex-wrap items-center justify-between gap-4"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span className={`font-semibold uppercase tracking-wide ${STATUS_STYLE[ses.status]}`}>
                    {ses.status}
                  </span>
                  <span className="text-slate-500">{ses.courseTitle || 'Course'}</span>
                  {ses.recurrence !== 'none' && (
                    <span className="text-slate-500 capitalize">· Repeats {ses.recurrence}</span>
                  )}
                  {ses.autoRecord && <span className="text-teal-700 font-medium">· Auto-record</span>}
                </div>
                <h3 className="mt-1.5 text-base font-semibold text-slate-900 truncate">{ses.title}</h3>
                <div className="mt-1.5 flex flex-wrap items-center gap-4 text-xs text-slate-600 tabular-nums">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-slate-400" />
                    {formatInTimezone(ses.scheduledStart, profile?.timezone || ses.timezone)}
                  </span>
                  {ses.teacherName && <span>Host: {ses.teacherName}</span>}
                </div>
                {ses.description && <p className="mt-2 text-xs text-slate-600 line-clamp-2">{ses.description}</p>}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {ses.status !== 'cancelled' && ses.status !== 'ended' && (
                  <button
                    type="button"
                    onClick={() => void handleLaunchLive(ses)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-academic-blue px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-900"
                  >
                    <Video className="h-3.5 w-3.5" />
                    {isTeacher && ses.status === 'scheduled' ? 'Start Lobby' : 'Join Lobby'}
                  </button>
                )}
                {isTeacher && ses.status === 'live' && (ses.teacherId === profile?.uid || profile?.role === 'super_admin') && (
                  <button
                    type="button"
                    disabled={busySessionId === ses.id}
                    onClick={() => void handleEndSession(ses)}
                    aria-label={`End ${ses.title}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-60"
                  >
                    <Square className="h-3.5 w-3.5" />
                    {busySessionId === ses.id ? 'Ending...' : 'End Class'}
                  </button>
                )}
                {isTeacher && ses.status === 'scheduled' && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setRescheduleTarget(ses);
                        setRescheduleStart(ses.scheduledStart.slice(0, 16));
                      }}
                      className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Reschedule
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCancelSession(ses)}
                      aria-label={`Cancel ${ses.title}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Cancel
                    </button>
                  </>
                )}
                {isTeacher && (ses.status === 'ended' || ses.status === 'cancelled') && (ses.teacherId === profile?.uid || profile?.role === 'super_admin') && (
                  <button
                    type="button"
                    disabled={busySessionId === ses.id}
                    onClick={() => setDeleteTarget(ses)}
                    aria-label={`Delete ${ses.title}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-60"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h3 className="text-base font-semibold text-slate-900">Schedule Live Lecture</h3>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                aria-label="Close modal"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={(e) => void handleCreateSession(e)} className="p-6 space-y-4">
              {courses.length === 0 ? (
                <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
                  Create a course first before scheduling a live lecture.
                </p>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Course</label>
                    <select
                      value={courseId}
                      onChange={(e) => setCourseId(e.target.value)}
                      required
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-academic-blue focus:outline-none"
                    >
                      {courses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title} ({c.courseCode})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Lecture Title</label>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      required
                      placeholder="e.g. Week 4: Thermodynamics Review"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-academic-blue focus:outline-none"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Start Date & Time</label>
                      <input
                        type="datetime-local"
                        value={startLocal}
                        onChange={(e) => setStartLocal(e.target.value)}
                        required
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-academic-blue focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Duration (minutes)</label>
                      <input
                        type="number"
                        min={15}
                        max={480}
                        value={durationMinutes}
                        onChange={(e) => setDurationMinutes(Number(e.target.value))}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums focus:border-academic-blue focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Timezone</label>
                      <select
                        value={timezone}
                        onChange={(e) => setTimezone(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-academic-blue focus:outline-none"
                      >
                        {COMMON_TIMEZONES.map((tz) => (
                          <option key={tz.value} value={tz.value}>
                            {tz.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Recurrence</label>
                      <select
                        value={recurrence}
                        onChange={(e) => setRecurrence(e.target.value as RecurrenceType)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-academic-blue focus:outline-none"
                      >
                        <option value="none">One-time</option>
                        <option value="daily">Daily</option>
                        <option value="weekly">Weekly</option>
                        <option value="biweekly">Bi-weekly</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Agenda / Notes (optional)</label>
                    <textarea
                      rows={2}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Key reading chapters or preparation instructions"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-academic-blue focus:outline-none"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={autoRecord}
                      onChange={(e) => setAutoRecord(e.target.checked)}
                      className="rounded border-slate-300 text-academic-blue"
                    />
                    Auto-record when LiveKit Egress storage is configured
                  </label>
                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setShowCreate(false)}
                      className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="rounded-lg bg-academic-blue px-4 py-2 text-sm font-medium text-white hover:bg-blue-900 disabled:opacity-60"
                    >
                      {submitting ? 'Scheduling...' : 'Save Lecture'}
                    </button>
                  </div>
                </>
              )}
            </form>
          </div>
        </div>
      )}

      {rescheduleTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Reschedule Lecture</h3>
            <p className="text-xs text-slate-600">{rescheduleTarget.title}</p>
            <form onSubmit={(e) => void handleRescheduleSubmit(e)} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">New Start Date & Time</label>
                <input
                  type="datetime-local"
                  value={rescheduleStart}
                  onChange={(e) => setRescheduleStart(e.target.value)}
                  required
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-academic-blue focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRescheduleTarget(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-academic-blue px-4 py-2 text-sm font-medium text-white hover:bg-blue-900"
                >
                  Update Time
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete lecture session?"
        description={`This permanently removes "${deleteTarget?.title ?? ''}" from your schedule.`}
        confirmLabel="Delete Session"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDeleteSession()}
      />
    </div>
  );
};
