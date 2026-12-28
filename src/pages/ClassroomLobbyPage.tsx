import React, { useEffect, useRef, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import {
  Camera,
  CameraOff,
  Mic,
  MicOff,
  Radio,
  ShieldCheck,
  AlertCircle,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import {
  createSession,
  getCourse,
  getSession,
  listClassroomsForTeacher,
  listSessionsForCourse,
  listSessionsForTeacher,
  updateSessionState,
} from '../lib/firestore-service';
import { DEFAULT_TIMEZONE, formatInTimezone } from '../lib/domain';
import type { Session } from '../lib/types';

interface LiveKitStatusResponse {
  configured: boolean;
  provider: string;
  maxParticipants: number;
  recordingEnabled: boolean;
  missingEnvVars: string[];
}

export const ClassroomLobbyPage: React.FC<{
  sessionId: string;
  courseId?: string;
  onNavigate: (path: string) => void;
}> = ({ sessionId, courseId, onNavigate }) => {
  const { profile } = useAuth();
  const [session, setSession] = useState<Session | null>(null);
  const [lkStatus, setLkStatus] = useState<LiveKitStatusResponse | null>(null);
  const [lkApiUnavailable, setLkApiUnavailable] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [creatingInstant, setCreatingInstant] = useState(false);
  const [camEnabled, setCamEnabled] = useState(false);
  const [micEnabled, setMicEnabled] = useState(false);
  const [deviceError, setDeviceError] = useState<string | null>(null);
  const [consentChecked, setConsentChecked] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const isHost = profile?.role === 'teacher' || profile?.role === 'super_admin';

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      setLoadError(null);
      setLkApiUnavailable(false);

      // Fetch media server status independently so a non-JSON API response never blocks session lookup.
      const statusPromise = (async () => {
        try {
          const response = await fetch('/api/livekit/status');
          const contentType = response.headers.get('content-type') ?? '';
          if (!response.ok || !contentType.includes('application/json')) {
            if (active) setLkApiUnavailable(true);
            return;
          }
          const data = (await response.json()) as LiveKitStatusResponse;
          if (active) setLkStatus(data);
        } catch {
          if (active) setLkApiUnavailable(true);
        }
      })();

      try {
        let found: Session | null = null;
        if (sessionId && !sessionId.startsWith('crs_')) {
          try {
            found = await getSession(sessionId);
          } catch (err) {
            if (!courseId) {
              setLoadError(err instanceof Error ? err.message : 'Unable to load lecture session.');
            }
          }
        }

        const effectiveCourseId = courseId || (sessionId.startsWith('crs_') ? sessionId : '');
        if (!found && effectiveCourseId && profile) {
          try {
            const list = isHost
              ? (await listSessionsForTeacher(profile.uid)).filter((s) => s.courseId === effectiveCourseId)
              : await listSessionsForCourse(effectiveCourseId);
            found =
              list.find((s) => s.status === 'live') ??
              list.find((s) => s.status === 'scheduled') ??
              null;
          } catch (err) {
            setLoadError(err instanceof Error ? err.message : 'Unable to look up course sessions.');
          }
        }

        if (!active) return;
        setSession(found);
      } catch (err) {
        if (active) {
          setLoadError(err instanceof Error ? err.message : 'Lobby failed to load.');
        }
      } finally {
        await statusPromise;
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [sessionId, courseId, profile?.uid, isHost]);

  // Keep lobby session status synced in real time so ended classes close immediately.
  useEffect(() => {
    const activeSessionId = session?.id;
    if (!activeSessionId || !profile) return;
    const unsub = onSnapshot(
      doc(db, 'sessions', activeSessionId),
      (snap) => {
        if (!snap.exists()) {
          setSession(null);
          return;
        }
        setSession(snap.data() as Session);
      },
      () => {
        // Ignore transient listener errors; initial load already handled errors.
      }
    );
    return unsub;
  }, [session?.id, profile?.uid]);

  const handleCreateInstantSession = async () => {
    if (!profile) return;
    const effectiveCourseId = courseId || session?.courseId || (sessionId.startsWith('crs_') ? sessionId : '');
    if (!effectiveCourseId) {
      onNavigate('/classrooms');
      return;
    }
    setCreatingInstant(true);
    setLoadError(null);
    try {
      const existing = (await listSessionsForTeacher(profile.uid)).filter((s) => s.courseId === effectiveCourseId);
      const reusable =
        existing.find((s) => s.status === 'live') ??
        existing.find((s) => s.status === 'scheduled');
      if (reusable) {
        if (reusable.status === 'scheduled') {
          await updateSessionState(reusable.id, { status: 'live' });
        }
        setSession({ ...reusable, status: 'live' });
        onNavigate(`/classroom/lobby?sessionId=${encodeURIComponent(reusable.id)}&courseId=${encodeURIComponent(effectiveCourseId)}`);
        return;
      }

      const course = await getCourse(effectiveCourseId);
      if (!course) {
        setLoadError('Course not found.');
        return;
      }
      const rooms = await listClassroomsForTeacher(profile.uid);
      const room = rooms.find((r) => r.courseId === course.id);
      const created = await createSession({
        courseId: course.id,
        courseTitle: course.title,
        classroomId: room?.id ?? course.id,
        title: `${course.title} — Live Class`,
        description: 'Instant live classroom session',
        teacherId: profile.uid,
        teacherName: profile.fullName,
        organizationId: course.organizationId,
        scheduledStart: new Date().toISOString(),
        scheduledEnd: new Date(Date.now() + 60 * 60_000).toISOString(),
        timezone: profile.timezone || DEFAULT_TIMEZONE,
        recurrence: 'none',
        autoRecord: room?.defaultAutoRecord ?? false,
      });
      await updateSessionState(created.id, { status: 'live' });
      setSession({ ...created, status: 'live' });
      onNavigate(`/classroom/lobby?sessionId=${encodeURIComponent(created.id)}&courseId=${encodeURIComponent(course.id)}`);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not start live session.');
    } finally {
      setCreatingInstant(false);
    }
  };

  const togglePreviewCamera = async () => {
    setDeviceError(null);
    if (camEnabled) {
      streamRef.current?.getVideoTracks().forEach((t) => t.stop());
      setCamEnabled(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: micEnabled });
      streamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;
      setCamEnabled(true);
    } catch {
      setDeviceError('Camera access was blocked or unavailable in this browser.');
    }
  };

  const togglePreviewMic = async () => {
    setDeviceError(null);
    if (micEnabled) {
      streamRef.current?.getAudioTracks().forEach((t) => t.stop());
      setMicEnabled(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: camEnabled });
      streamRef.current = stream;
      setMicEnabled(true);
    } catch {
      setDeviceError('Microphone access was blocked or unavailable in this browser.');
    }
  };

  if (loading) {
    return <div className="h-64 rounded-xl border border-slate-200 bg-white animate-pulse" />;
  }

  if (!session) {
    const hasCourse = Boolean(courseId || sessionId.startsWith('crs_'));
    return (
      <div className="mx-auto max-w-md rounded-xl border border-slate-200 bg-white p-8 text-center">
        <AlertCircle className="mx-auto h-8 w-8 text-slate-400" />
        <h2 className="mt-3 text-lg font-semibold text-slate-900">Session not found</h2>
        <p className="mt-1 text-sm text-slate-600">
          {loadError || 'This lecture session may have been removed or you lack permission.'}
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {isHost && hasCourse && (
            <button
              type="button"
              disabled={creatingInstant}
              onClick={() => void handleCreateInstantSession()}
              className="rounded-lg bg-academic-blue px-4 py-2 text-sm font-medium text-white hover:bg-blue-900 disabled:opacity-60"
            >
              {creatingInstant ? 'Starting...' : 'Start Instant Live Class'}
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('/schedule')}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Back to Schedule
          </button>
        </div>
      </div>
    );
  }

  if (session.status === 'ended' || session.status === 'cancelled') {
    const isEnded = session.status === 'ended';
    return (
      <div className="mx-auto max-w-md rounded-xl border border-slate-200 bg-white p-8 text-center">
        <AlertCircle className="mx-auto h-8 w-8 text-slate-400" />
        <h2 className="mt-3 text-lg font-semibold text-slate-900">
          {isEnded ? 'This lecture has ended' : 'This lecture was cancelled'}
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          {isEnded
            ? `"${session.title}" has already been ended by the host and can no longer be joined.`
            : `"${session.title}" was cancelled by the host.`}
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {isHost && (
            <button
              type="button"
              disabled={creatingInstant}
              onClick={() => void handleCreateInstantSession()}
              className="rounded-lg bg-academic-blue px-4 py-2 text-sm font-medium text-white hover:bg-blue-900 disabled:opacity-60"
            >
              {creatingInstant ? 'Starting...' : 'Start New Live Class'}
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('/schedule')}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Back to Schedule
          </button>
        </div>
      </div>
    );
  }

  const requiresConsent = session.autoRecord || session.isRecording;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7 space-y-4">
          <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-900 flex items-center justify-center">
            {camEnabled ? (
              <video ref={videoRef} autoPlay playsInline muted className="h-full w-full object-cover scale-x-[-1]" />
            ) : (
              <div className="text-center text-slate-300 px-6">
                <CameraOff className="mx-auto h-9 w-9 text-slate-500" />
                <p className="mt-2 text-sm font-medium">Camera is off</p>
                <p className="mt-1 text-xs text-slate-400">
                  {isHost ? 'Preview your camera before starting the lecture.' : 'Students join with camera and microphone off by default.'}
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void togglePreviewMic()}
                className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-medium ${
                  micEnabled ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-800'
                }`}
              >
                {micEnabled ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
                {micEnabled ? 'Mic On' : 'Mic Off'}
              </button>
              <button
                type="button"
                onClick={() => void togglePreviewCamera()}
                className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-medium ${
                  camEnabled ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-800'
                }`}
              >
                {camEnabled ? <Camera className="h-4 w-4" /> : <CameraOff className="h-4 w-4" />}
                {camEnabled ? 'Camera On' : 'Camera Off'}
              </button>
            </div>
            <span className="text-xs text-slate-500">
              Mode: <strong className="text-slate-800 capitalize">{session.mode}</strong>
            </span>
          </div>

          {deviceError && (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              {deviceError}
            </p>
          )}
        </div>

        <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-6 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <div>
              <p className="text-xs font-medium text-academic-blue">{session.courseTitle}</p>
              <h2 className="mt-1 text-xl font-semibold text-slate-900">{session.title}</h2>
              <p className="mt-1 font-mono text-xs text-slate-500 tabular-nums">
                {formatInTimezone(session.scheduledStart, profile?.timezone)}
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700 space-y-1.5">
              <div className="flex items-center gap-2 font-medium text-slate-900">
                <Radio className="h-4 w-4 text-academic-blue" />
                Media server status
              </div>
              {lkStatus?.configured ? (
                <p>LiveKit connected ({lkStatus.provider === 'livekit_cloud' ? 'LiveKit Cloud' : 'Self-hosted'}). Capacity target: up to {lkStatus.maxParticipants} participants.</p>
              ) : lkApiUnavailable ? (
                <p className="text-amber-900">
                  LiveKit API endpoint could not be reached on this URL. You can still enter the classroom for chat, polls, and attendance; if you are using a shared/published link, republish the app to activate the live video server.
                </p>
              ) : (
                <p className="text-amber-900">
                  LiveKit video server is not configured yet (<span className="font-mono">{lkStatus?.missingEnvVars.join(', ') || 'LIVEKIT_*'}</span>). You can still enter the live classroom for real-time whiteboard, chat, announcements, polls, Q&amp;A, and attendance.
                </p>
              )}
            </div>

            {requiresConsent && (
              <label className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
                <input
                  type="checkbox"
                  checked={consentChecked}
                  onChange={(e) => setConsentChecked(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  This lecture is configured for recording. I understand the session may be recorded and stored for authorized course review.
                </span>
              </label>
            )}

            <div className="flex items-start gap-2 text-xs text-slate-500">
              <ShieldCheck className="h-4 w-4 shrink-0 text-academic-teal mt-0.5" />
              <span>Attendance is logged when you actively join the session and updated when you leave.</span>
            </div>
          </div>

          <button
            type="button"
            disabled={requiresConsent && !consentChecked}
            onClick={() => {
              streamRef.current?.getTracks().forEach((t) => t.stop());
              onNavigate(`/classroom/live?sessionId=${encodeURIComponent(session.id)}`);
            }}
            className="w-full rounded-lg bg-academic-blue px-4 py-3 text-sm font-medium text-white hover:bg-academic-blue-hover disabled:opacity-50 transition-colors"
          >
            {isHost ? 'Start / Enter Classroom' : 'Join Classroom Now'}
          </button>
        </div>
      </div>
    </div>
  );
};
