import React, { useEffect, useRef, useState } from 'react';
import {
  LiveKitRoom,
  VideoConference,
} from '@livekit/components-react';
import '@livekit/components-styles';
import {
  BarChart3,
  Camera,
  CameraOff,
  Clock,
  FileText,
  Hand,
  Lock,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  PenTool,
  PhoneOff,
  Radio,
  Send,
  Trash2,
  Unlock,
  Users,
  Video,
  VolumeX,
  X,
} from 'lucide-react';
import { collection, doc, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../components/Toast';
import { WhiteboardCanvas, type WhiteboardItem } from '../components/WhiteboardCanvas';
import {
  createRecordingRecord,
  deleteSessionMessage,
  getSession,
  recordAttendanceJoin,
  recordAttendanceLeave,
  sendSessionMessage,
  updateSessionState,
} from '../lib/firestore-service';
import { calculateAttendanceStatus, formatDuration } from '../lib/domain';
import type { ClassroomMode, Session, SessionMessage } from '../lib/types';

interface RoomParticipant {
  uid: string;
  name: string;
  role: string;
  handRaised: boolean;
  canSpeak: boolean;
  canDraw: boolean;
}

interface ActivePollView {
  id: string;
  question: string;
  options: string[];
  anonymous: boolean;
  closed: boolean;
  totalVotes: number;
  counts: number[];
}

export const LiveClassroomPage: React.FC<{
  sessionId: string;
  courseId?: string;
  onNavigate: (path: string) => void;
}> = ({
  sessionId,
  onNavigate,
}) => {
  const { profile, getIdToken } = useAuth();
  const { notify } = useToast();

  const [session, setSession] = useState<Session | null>(null);
  const [stage, setStage] = useState<'video' | 'whiteboard' | 'screen' | 'slides'>('whiteboard');
  const [sidePanel, setSidePanel] = useState<'chat' | 'participants' | 'polls' | null>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? null : 'chat'
  );
  const [messages, setMessages] = useState<SessionMessage[]>([]);
  const [chatText, setChatText] = useState('');
  const [asAnnouncement, setAsAnnouncement] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  // Real-time room state via WebSocket (/ws)
  const wsRef = useRef<WebSocket | null>(null);
  const [participants, setParticipants] = useState<RoomParticipant[]>([]);
  const [mode, setMode] = useState<ClassroomMode>('lecture');
  const [locked, setLocked] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [whiteboardItems, setWhiteboardItems] = useState<WhiteboardItem[]>([]);
  const [activePoll, setActivePoll] = useState<ActivePollView | null>(null);

  // LiveKit token state
  const [lkToken, setLkToken] = useState<{ token: string; url: string } | null>(null);
  const [lkMissing, setLkMissing] = useState<string[] | null>(null);
  const [lkUnavailableStatus, setLkUnavailableStatus] = useState<number | null>(null);
  const [micOn, setMicOn] = useState(false);
  const [camOn, setCamOn] = useState(false);

  // Screen share preview (real browser getDisplayMedia)
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);
  const [slideUrl, setSlideUrl] = useState('');

  useEffect(() => {
    screenStreamRef.current = screenStream;
  }, [screenStream]);

  // Poll composer state
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptionsText, setPollOptionsText] = useState('Option A\nOption B\nOption C');
  const [pollAnonymous, setPollAnonymous] = useState(true);

  const attendanceIdRef = useRef<string | null>(null);
  const joinedAtRef = useRef<number>(Date.now());

  const isHost = profile?.role === 'teacher' || profile?.role === 'super_admin';
  const myRoomState = participants.find((p) => p.uid === profile?.uid);
  const canDraw = isHost || Boolean(myRoomState?.canDraw);

  // Load session + mark live for host + record real attendance for students
  useEffect(() => {
    if (!profile) return;
    let cancelled = false;
    (async () => {
      let ses: Session | null = null;
      try {
        ses = await getSession(sessionId);
      } catch (err) {
        if (!cancelled) {
          notify(err instanceof Error ? err.message : 'Unable to load lecture session.', 'error');
          onNavigate('/schedule');
        }
        return;
      }
      if (cancelled) return;
      if (!ses) {
        notify('This lecture session could not be found.', 'error');
        onNavigate('/schedule');
        return;
      }
      if (ses.status === 'ended' || ses.status === 'cancelled') {
        notify(ses.status === 'ended' ? 'This lecture has already ended.' : 'This lecture was cancelled.', 'info');
        onNavigate('/schedule');
        return;
      }
      setSession(ses);
      setMode(ses.mode);
      setLocked(ses.locked);
      setIsRecording(ses.isRecording);

      if (isHost && ses.status === 'scheduled') {
        await updateSessionState(sessionId, { status: 'live' });
      }
      if (!isHost) {
        const computed = calculateAttendanceStatus({
          scheduledStartIso: ses.scheduledStart,
          scheduledEndIso: ses.scheduledEnd,
          joinIso: new Date().toISOString(),
        });
        try {
          const rec = await recordAttendanceJoin({
            sessionId: ses.id,
            courseId: ses.courseId,
            studentId: profile.uid,
            studentName: profile.fullName,
            teacherId: ses.teacherId,
            status: computed.status,
          });
          attendanceIdRef.current = rec.id;
        } catch (err) {
          console.warn('Attendance join log warning:', err);
        }
      }

      // Request signed LiveKit token from Express backend
      try {
        const idToken = await getIdToken();
        if (idToken) {
          const res = await fetch('/api/livekit/token', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              sessionId: ses.id,
              classroomId: ses.classroomId,
              displayName: profile.fullName,
              role: profile.role,
              mode: ses.mode,
              canPublish: isHost,
            }),
          });
          const contentType = res.headers.get('content-type') ?? '';
          if (res.ok && contentType.includes('application/json')) {
            const payload = (await res.json()) as { token: string; url: string };
            if (!cancelled) {
              setLkToken(payload);
              setStage('video');
            }
          } else if (contentType.includes('application/json')) {
            const errBody = (await res.json()) as { missingEnvVars?: string[] };
            if (!cancelled) setLkMissing(errBody.missingEnvVars ?? ['LIVEKIT_URL', 'LIVEKIT_API_KEY', 'LIVEKIT_API_SECRET']);
          } else if (!cancelled) {
            setLkUnavailableStatus(res.status);
            setLkMissing(['API_UNAVAILABLE']);
          }
        }
      } catch {
        if (!cancelled) setLkMissing(['LIVEKIT_URL', 'LIVEKIT_API_KEY', 'LIVEKIT_API_SECRET']);
      }
    })();

    return () => {
      cancelled = true;
      if (attendanceIdRef.current) {
        const mins = Math.max(0, Math.round((Date.now() - joinedAtRef.current) / 60000));
        void recordAttendanceLeave(attendanceIdRef.current, mins);
      }
    };
  }, [sessionId, profile?.uid]);

  // Real-time session status listener so ending a class from any device exits all participants.
  useEffect(() => {
    if (!profile) return;
    const unsub = onSnapshot(
      doc(db, 'sessions', sessionId),
      (snap) => {
        if (!snap.exists()) {
          screenStreamRef.current?.getTracks().forEach((t) => t.stop());
          notify('This lecture session was removed.', 'info');
          onNavigate('/schedule');
          return;
        }
        const latest = snap.data() as Session;
        setSession(latest);
        if (latest.status === 'ended' || latest.status === 'cancelled') {
          screenStreamRef.current?.getTracks().forEach((t) => t.stop());
          if (!isHost) {
            notify(
              latest.status === 'ended' ? 'The host has ended this lecture.' : 'This lecture was cancelled.',
              'info'
            );
            onNavigate('/schedule');
          }
        }
      },
      () => {
        // Ignore transient listener errors.
      }
    );
    return unsub;
  }, [sessionId, profile?.uid, isHost]);

  // Session elapsed timer
  useEffect(() => {
    const timer = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Firestore real-time chat subscription
  useEffect(() => {
    if (!profile) return;
    const path = `sessions/${sessionId}/messages`;
    const q = query(collection(db, 'sessions', sessionId, 'messages'), orderBy('createdAt', 'asc'), limit(150));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setMessages(snap.docs.map((d) => d.data() as SessionMessage));
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
    return unsub;
  }, [sessionId, profile?.uid]);

  // WebSocket real-time hub for whiteboard, modes, hands, polls, moderation
  useEffect(() => {
    if (!profile) return;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
    wsRef.current = ws;

    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          type: 'room:join',
          sessionId,
          uid: profile.uid,
          name: profile.fullName,
          role: profile.role,
        })
      );
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data)) as Record<string, unknown>;
        if (msg.type === 'room:init' || msg.type === 'room:state') {
          const st = msg.state as {
            mode: ClassroomMode;
            locked: boolean;
            isRecording: boolean;
            participants: RoomParticipant[];
            whiteboard?: WhiteboardItem[];
            activePoll: ActivePollView | null;
          };
          setMode(st.mode);
          setLocked(st.locked);
          setIsRecording(st.isRecording);
          setParticipants(st.participants);
          setActivePoll(st.activePoll);
          if (msg.type === 'room:init' && Array.isArray(st.whiteboard)) {
            setWhiteboardItems(st.whiteboard);
          }
        } else if (msg.type === 'whiteboard:add') {
          const item = msg.item as WhiteboardItem;
          setWhiteboardItems((prev) => (prev.some((x) => x.id === item.id) ? prev : [...prev, item]));
        } else if (msg.type === 'whiteboard:replace') {
          setWhiteboardItems((msg.items as WhiteboardItem[]) ?? []);
        } else if (msg.type === 'room:muted_all' && !isHost) {
          setMicOn(false);
          notify('The teacher muted all student microphones.', 'info');
        } else if (msg.type === 'room:removed') {
          notify('You have been removed from the classroom by the host.', 'error');
          onNavigate('/dashboard');
        } else if (msg.type === 'room:ended') {
          screenStreamRef.current?.getTracks().forEach((t) => t.stop());
          notify('The host has ended this lecture.', 'info');
          onNavigate('/schedule');
        }
      } catch {
        // Ignore malformed messages
      }
    };

    ws.onerror = () => {
      // Optional WebSocket hub is unavailable on serverless hosts (e.g., Vercel); LiveKit and Firestore remain active.
    };

    return () => {
      ws.close();
      wsRef.current = null;
    };
  }, [sessionId, profile?.uid]);

  useEffect(() => {
    if (screenVideoRef.current && screenStream) {
      screenVideoRef.current.srcObject = screenStream;
    }
  }, [screenStream, stage]);

  const sendWs = (payload: Record<string, unknown>) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !chatText.trim()) return;
    try {
      await sendSessionMessage({
        sessionId,
        senderId: profile.uid,
        senderName: profile.fullName,
        senderRole: profile.role === 'institution_admin' ? 'teacher' : profile.role,
        text: chatText,
        isAnnouncement: isHost && asAnnouncement,
      });
      setChatText('');
      setAsAnnouncement(false);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Message failed to send.', 'error');
    }
  };

  const handleToggleScreenShare = async () => {
    if (screenStream) {
      screenStream.getTracks().forEach((t) => t.stop());
      setScreenStream(null);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      stream.getVideoTracks()[0].onended = () => setScreenStream(null);
      setScreenStream(stream);
      setStage('screen');
    } catch {
      notify('Screen sharing was cancelled or is unsupported on this device.', 'info');
    }
  };

  const handleToggleRecording = async () => {
    if (!session || !profile) return;
    const next = !isRecording;
    if (next) {
      const idToken = await getIdToken();
      let res: Response;
      try {
        res = await fetch('/api/livekit/recording/start', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken ?? ''}` },
          body: JSON.stringify({ sessionId: session.id, courseId: session.courseId }),
        });
      } catch {
        notify('Recording service is currently unreachable.', 'error');
        return;
      }
      if (!res.ok) {
        const contentType = res.headers.get('content-type') ?? '';
        if (contentType.includes('application/json')) {
          const err = (await res.json()) as { error?: string };
          notify(err.error ?? 'Configure LiveKit Egress and storage to record video.', 'error');
        } else {
          notify('Recording endpoint is unavailable on this deployment.', 'error');
        }
        return;
      }
      await createRecordingRecord({
        sessionId: session.id,
        courseId: session.courseId,
        courseTitle: session.courseTitle,
        title: `${session.title} Recording`,
        teacherId: profile.uid,
        status: 'recording',
      });
    }
    await updateSessionState(session.id, { isRecording: next });
    sendWs({ type: 'classroom:recording', isRecording: next });
    setIsRecording(next);
    notify(next ? 'Recording started.' : 'Recording stopped.', 'success');
  };

  const handleEndSession = async () => {
    if (!session) return;
    try {
      screenStream?.getTracks().forEach((t) => t.stop());
      setScreenStream(null);
      if (session.status !== 'ended') {
        await updateSessionState(session.id, { status: 'ended', isRecording: false });
      }
      sendWs({ type: 'classroom:end' });
      setSession({ ...session, status: 'ended', isRecording: false });
      notify('Lecture session ended.', 'success');
      onNavigate('/schedule');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not end lecture session.', 'error');
    }
  };

  const handleLeave = () => {
    screenStream?.getTracks().forEach((t) => t.stop());
    onNavigate('/dashboard');
  };

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-slate-950 text-white">
      {/* Top Classroom Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-900 px-4 py-2.5">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-academic-blue">
            <Radio className="h-4 w-4 text-white" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{session?.title ?? 'Live Classroom'}</p>
            <p className="truncate text-xs text-slate-400">
              {session?.courseTitle ?? ''} · Mode: <span className="capitalize text-teal-300">{mode}</span>
              {locked ? ' · Locked' : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 text-xs">
          {isRecording && (
            <span className="rounded bg-red-600/20 border border-red-500/40 px-2.5 py-1 font-medium text-red-200">
              Recording Active
            </span>
          )}
          <span className="inline-flex items-center gap-1.5 font-mono text-slate-300 tabular-nums">
            <Clock className="h-3.5 w-3.5" />
            {formatDuration(elapsedSeconds)}
          </span>
          <span className="inline-flex items-center gap-1.5 font-mono text-slate-300 tabular-nums">
            <Users className="h-3.5 w-3.5" />
            {participants.length || 1}
          </span>

          {isHost && (
            <select
              aria-label="Classroom mode"
              value={mode}
              onChange={(e) => {
                const m = e.target.value as ClassroomMode;
                sendWs({ type: 'classroom:mode', mode: m });
                void updateSessionState(sessionId, { mode: m });
                setMode(m);
              }}
              className="rounded-md border border-slate-700 bg-slate-800 px-2 py-1 text-xs text-white"
            >
              <option value="lecture">Lecture mode</option>
              <option value="discussion">Discussion mode</option>
              <option value="qa">Q&amp;A mode</option>
              <option value="break">Break mode</option>
            </select>
          )}
        </div>
      </header>

      {mode === 'break' && (
        <div className="bg-amber-500/20 border-b border-amber-500/40 px-4 py-2 text-center text-xs font-medium text-amber-200">
          Session paused for a short break. Student microphones are disabled until the teacher resumes.
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        <div className="flex-1 min-w-0 flex flex-col p-3 gap-3">
          {/* Stage Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex gap-1 rounded-lg bg-slate-900 p-1 border border-slate-800">
              {[
                { id: 'video' as const, label: 'Video Stage', icon: Video },
                { id: 'whiteboard' as const, label: 'Whiteboard', icon: PenTool },
                { id: 'screen' as const, label: 'Screen Share', icon: MonitorUp },
                { id: 'slides' as const, label: 'PDF / Slides', icon: FileText },
              ].map((s) => {
                const Icon = s.icon;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setStage(s.id)}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                      stage === s.id ? 'bg-academic-blue text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">{s.label}</span>
                  </button>
                );
              })}
            </div>

            {isHost && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => sendWs({ type: 'classroom:mute_all' })}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
                >
                  <VolumeX className="h-3.5 w-3.5" />
                  Mute All
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = !locked;
                    sendWs({ type: 'classroom:lock', locked: next });
                    void updateSessionState(sessionId, { locked: next });
                    setLocked(next);
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
                >
                  {locked ? <Lock className="h-3.5 w-3.5 text-amber-300" /> : <Unlock className="h-3.5 w-3.5" />}
                  {locked ? 'Unlock' : 'Lock'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleToggleRecording()}
                  className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs ${
                    isRecording
                      ? 'border-red-500 bg-red-600/20 text-red-200'
                      : 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                  }`}
                >
                  <Radio className="h-3.5 w-3.5" />
                  {isRecording ? 'Stop Rec' : 'Record'}
                </button>
              </div>
            )}
          </div>

          {/* Stage Viewport */}
          <div className="flex-1 min-h-0 overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
            {stage === 'whiteboard' && (
              <WhiteboardCanvas
                items={whiteboardItems}
                canEdit={canDraw}
                isHost={isHost}
                onAddItem={(item) => sendWs({ type: 'whiteboard:add', item })}
                onUndo={() => sendWs({ type: 'whiteboard:undo' })}
                onClear={() => sendWs({ type: 'whiteboard:clear' })}
              />
            )}

            {stage === 'video' && (
              lkToken ? (
                <LiveKitRoom
                  serverUrl={lkToken.url}
                  token={lkToken.token}
                  connect
                  audio={micOn}
                  video={camOn}
                  data-lk-theme="default"
                  style={{ height: '100%' }}
                >
                  <VideoConference />
                </LiveKitRoom>
              ) : (
                <div className="h-full flex flex-col items-center justify-center text-center p-8">
                  <Video className="h-10 w-10 text-slate-500" />
                  {lkMissing?.includes('API_UNAVAILABLE') ? (
                    <>
                      <h3 className="mt-3 text-base font-semibold text-white">LiveKit video service unavailable</h3>
                      <p className="mt-2 max-w-md text-xs leading-relaxed text-slate-400">
                        The live video token endpoint (<span className="font-mono text-slate-200">/api/livekit/token</span>) returned a non-server response
                        {lkUnavailableStatus ? ` (HTTP ${lkUnavailableStatus})` : ''} on this link. This usually means you are opening a static deployment or an outdated shared link where the backend server is not running. Use the live app server URL or republish the app with its backend active.
                      </p>
                    </>
                  ) : (
                    <>
                      <h3 className="mt-3 text-base font-semibold text-white">LiveKit video is not configured</h3>
                      <p className="mt-2 max-w-md text-xs leading-relaxed text-slate-400">
                        To connect real-time audio/video streams (up to 300 participants via selective SFU subscriptions), set{' '}
                        <span className="font-mono text-slate-200">{(lkMissing ?? ['LIVEKIT_URL', 'LIVEKIT_API_KEY', 'LIVEKIT_API_SECRET']).join(', ')}</span>{' '}
                        on the server environment. Meanwhile, whiteboard, chat, polls, hand raises, and attendance remain fully synced in real time.
                      </p>
                    </>
                  )}
                </div>
              )
            )}

            {stage === 'screen' && (
              screenStream ? (
                <video ref={screenVideoRef} autoPlay playsInline className="h-full w-full object-contain bg-black" />
              ) : (
                <div className="h-full flex flex-col items-center justify-center text-center p-8">
                  <MonitorUp className="h-10 w-10 text-slate-500" />
                  <p className="mt-3 text-sm text-slate-300">No screen is currently being shared.</p>
                  <button
                    type="button"
                    onClick={() => void handleToggleScreenShare()}
                    className="mt-4 rounded-lg bg-academic-blue px-4 py-2 text-xs font-medium text-white"
                  >
                    Share Screen / Window / Tab
                  </button>
                </div>
              )
            )}

            {stage === 'slides' && (
              <div className="h-full flex flex-col p-4 gap-3 bg-slate-900">
                <div className="flex items-center gap-2">
                  <input
                    type="url"
                    value={slideUrl}
                    onChange={(e) => setSlideUrl(e.target.value)}
                    placeholder="Paste HTTPS PDF or slide document URL to display..."
                    className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                  />
                </div>
                {slideUrl.startsWith('https://') ? (
                  <iframe title="Presentation viewer" src={slideUrl} className="flex-1 rounded-lg bg-white" />
                ) : (
                  <div className="flex-1 flex items-center justify-center text-xs text-slate-400">
                    Enter a valid HTTPS PDF or presentation URL above to inspect it here.
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Side Panel (docked on md+, full-screen overlay drawer on mobile) */}
        {sidePanel && (
          <aside className="fixed inset-0 z-50 flex flex-col bg-slate-900 md:static md:z-auto md:w-80 md:shrink-0 md:border-l md:border-slate-800">
            <div className="flex items-center border-b border-slate-800 text-xs font-medium">
              {[
                { id: 'chat' as const, label: 'Chat', icon: MessageSquare },
                { id: 'participants' as const, label: 'People', icon: Users },
                { id: 'polls' as const, label: 'Polls', icon: BarChart3 },
              ].map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSidePanel(t.id)}
                    className={`flex-1 inline-flex items-center justify-center gap-1.5 py-3 border-b-2 transition-colors ${
                      sidePanel === t.id
                        ? 'border-teal-400 text-white'
                        : 'border-transparent text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {t.label}
                  </button>
                );
              })}
              <button
                type="button"
                aria-label="Close panel"
                onClick={() => setSidePanel(null)}
                className="md:hidden px-3.5 py-3 text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {sidePanel === 'chat' && (
              <div className="flex-1 min-h-0 flex flex-col">
                <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
                  {messages.length === 0 && (
                    <p className="text-center text-xs text-slate-500 pt-8">No messages yet. Start the discussion.</p>
                  )}
                  {messages.map((m) => (
                    <div
                      key={m.id}
                      className={`rounded-lg p-2.5 text-xs ${
                        m.isAnnouncement
                          ? 'bg-blue-900/50 border border-blue-500/40'
                          : 'bg-slate-800/80'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-200">
                          {m.senderName}{' '}
                          <span className="font-normal text-slate-400">· {m.isAnnouncement ? 'Announcement' : m.senderRole}</span>
                        </span>
                        {(isHost || m.senderId === profile?.uid) && (
                          <button
                            type="button"
                            aria-label="Remove message"
                            onClick={() => void deleteSessionMessage(sessionId, m.id)}
                            className="text-slate-500 hover:text-red-400"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                      <p className="mt-1 text-slate-100 leading-relaxed break-words">{m.text}</p>
                    </div>
                  ))}
                </div>
                <form onSubmit={(e) => void handleSendChat(e)} className="border-t border-slate-800 p-3 space-y-2">
                  {isHost && (
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
                      <input type="checkbox" checked={asAnnouncement} onChange={(e) => setAsAnnouncement(e.target.checked)} />
                      Send as announcement
                    </label>
                  )}
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={chatText}
                      onChange={(e) => setChatText(e.target.value)}
                      placeholder="Write a message..."
                      className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-teal-400 focus:outline-none"
                    />
                    <button
                      type="submit"
                      aria-label="Send message"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-academic-blue text-white hover:bg-academic-blue-hover"
                    >
                      <Send className="h-4 w-4" />
                    </button>
                  </div>
                </form>
              </div>
            )}

            {sidePanel === 'participants' && (
              <div className="flex-1 overflow-y-auto p-3 space-y-2">
                {participants.map((p) => (
                  <div key={p.uid} className="rounded-lg bg-slate-800/80 p-2.5 text-xs space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="font-medium text-white">{p.name}</p>
                        <p className="text-[11px] text-slate-400 capitalize">{p.role}</p>
                      </div>
                      {p.handRaised && (
                        <span className="inline-flex items-center gap-1 text-amber-300 font-medium">
                          <Hand className="h-3.5 w-3.5" />
                          Raised
                        </span>
                      )}
                    </div>
                    {isHost && p.uid !== profile?.uid && (
                      <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-700">
                        <button
                          type="button"
                          onClick={() => sendWs({ type: 'classroom:permission', targetUid: p.uid, canSpeak: !p.canSpeak })}
                          className="rounded border border-slate-600 px-2 py-0.5 text-[10px] hover:bg-slate-700"
                        >
                          {p.canSpeak ? 'Revoke Mic' : 'Allow Mic'}
                        </button>
                        <button
                          type="button"
                          onClick={() => sendWs({ type: 'classroom:permission', targetUid: p.uid, canDraw: !p.canDraw })}
                          className="rounded border border-slate-600 px-2 py-0.5 text-[10px] hover:bg-slate-700"
                        >
                          {p.canDraw ? 'Revoke Board' : 'Allow Board'}
                        </button>
                        <button
                          type="button"
                          onClick={() => sendWs({ type: 'classroom:kick', targetUid: p.uid })}
                          className="rounded border border-red-500/40 px-2 py-0.5 text-[10px] text-red-300 hover:bg-red-900/40"
                        >
                          Remove
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {sidePanel === 'polls' && (
              <div className="flex-1 overflow-y-auto p-3 space-y-4 text-xs">
                {activePoll ? (
                  <div className="rounded-lg border border-slate-700 bg-slate-800/80 p-3 space-y-3">
                    <p className="font-semibold text-white">{activePoll.question}</p>
                    <div className="space-y-2">
                      {activePoll.options.map((opt, idx) => {
                        const count = activePoll.counts[idx] ?? 0;
                        const pct = activePoll.totalVotes > 0 ? Math.round((count / activePoll.totalVotes) * 100) : 0;
                        return (
                          <button
                            key={opt}
                            type="button"
                            disabled={activePoll.closed}
                            onClick={() => sendWs({ type: 'poll:vote', option: opt })}
                            className="w-full rounded border border-slate-700 bg-slate-900 p-2 text-left hover:border-teal-400 disabled:opacity-70"
                          >
                            <div className="flex justify-between">
                              <span>{opt}</span>
                              <span className="font-mono text-slate-300 tabular-nums">{count} ({pct}%)</span>
                            </div>
                            <div className="mt-1 h-1.5 w-full rounded bg-slate-800 overflow-hidden">
                              <div className="h-full bg-teal-500" style={{ width: `${pct}%` }} />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-[11px] text-slate-400">
                      {activePoll.totalVotes} responses · {activePoll.anonymous ? 'Anonymous' : 'Identified'} · {activePoll.closed ? 'Closed' : 'Live'}
                    </p>
                    {isHost && !activePoll.closed && (
                      <button
                        type="button"
                        onClick={() => sendWs({ type: 'poll:close' })}
                        className="w-full rounded bg-slate-700 py-1.5 font-medium text-white hover:bg-slate-600"
                      >
                        Close Poll
                      </button>
                    )}
                  </div>
                ) : (
                  <p className="text-center text-slate-500 pt-4">No active poll.</p>
                )}

                {isHost && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const opts = pollOptionsText.split('\n').map((s) => s.trim()).filter(Boolean);
                      if (!pollQuestion.trim() || opts.length < 2) return;
                      sendWs({ type: 'poll:launch', question: pollQuestion, options: opts, anonymous: pollAnonymous });
                      setPollQuestion('');
                    }}
                    className="border-t border-slate-800 pt-4 space-y-2.5"
                  >
                    <p className="font-semibold text-slate-200">Launch a live poll</p>
                    <input
                      type="text"
                      value={pollQuestion}
                      onChange={(e) => setPollQuestion(e.target.value)}
                      placeholder="Question prompt"
                      className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-2 text-white"
                    />
                    <textarea
                      rows={3}
                      value={pollOptionsText}
                      onChange={(e) => setPollOptionsText(e.target.value)}
                      placeholder="One option per line"
                      className="w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-2 text-white"
                    />
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
                      <input type="checkbox" checked={pollAnonymous} onChange={(e) => setPollAnonymous(e.target.checked)} />
                      Anonymous responses
                    </label>
                    <button type="submit" className="w-full rounded bg-academic-teal py-2 font-medium text-white">
                      Launch Poll
                    </button>
                  </form>
                )}
              </div>
            )}
          </aside>
        )}
      </div>

      {/* Bottom Classroom Toolbar */}
      <footer className="flex flex-wrap items-center justify-center gap-2 border-t border-slate-800 bg-slate-900 px-3 py-3">
        <button
          type="button"
          onClick={() => setMicOn((v) => !v)}
          className={`inline-flex h-11 items-center gap-2 rounded-lg px-3.5 text-xs font-medium ${
            micOn ? 'bg-slate-700 text-white' : 'bg-slate-800 text-slate-300'
          }`}
        >
          {micOn ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
          <span className="hidden sm:inline">{micOn ? 'Mute' : 'Unmute'}</span>
        </button>
        <button
          type="button"
          onClick={() => setCamOn((v) => !v)}
          className={`inline-flex h-11 items-center gap-2 rounded-lg px-3.5 text-xs font-medium ${
            camOn ? 'bg-slate-700 text-white' : 'bg-slate-800 text-slate-300'
          }`}
        >
          {camOn ? <Camera className="h-4 w-4" /> : <CameraOff className="h-4 w-4" />}
          <span className="hidden sm:inline">{camOn ? 'Stop Video' : 'Video'}</span>
        </button>
        <button
          type="button"
          onClick={() => void handleToggleScreenShare()}
          className={`inline-flex h-11 items-center gap-2 rounded-lg px-3.5 text-xs font-medium ${
            screenStream ? 'bg-teal-700 text-white' : 'bg-slate-800 text-slate-300'
          }`}
        >
          <MonitorUp className="h-4 w-4" />
          <span className="hidden sm:inline">{screenStream ? 'Stop Share' : 'Share Screen'}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            const next = !handRaised;
            setHandRaised(next);
            sendWs({ type: 'classroom:hand', raised: next });
          }}
          className={`inline-flex h-11 items-center gap-2 rounded-lg px-3.5 text-xs font-medium ${
            handRaised ? 'bg-amber-600 text-white' : 'bg-slate-800 text-slate-300'
          }`}
        >
          <Hand className="h-4 w-4" />
          <span className="hidden sm:inline">{handRaised ? 'Lower Hand' : 'Raise Hand'}</span>
        </button>
        <button
          type="button"
          onClick={() => setSidePanel(sidePanel === 'chat' ? null : 'chat')}
          className={`inline-flex h-11 items-center gap-2 rounded-lg px-3.5 text-xs font-medium ${
            sidePanel === 'chat' ? 'bg-academic-blue text-white' : 'bg-slate-800 text-slate-300'
          }`}
        >
          <MessageSquare className="h-4 w-4" />
          <span className="hidden sm:inline">Chat</span>
        </button>
        <button
          type="button"
          onClick={() => setSidePanel(sidePanel === 'participants' ? null : 'participants')}
          className={`inline-flex h-11 items-center gap-2 rounded-lg px-3.5 text-xs font-medium ${
            sidePanel === 'participants' ? 'bg-academic-blue text-white' : 'bg-slate-800 text-slate-300'
          }`}
        >
          <Users className="h-4 w-4" />
          <span className="hidden sm:inline">People</span>
        </button>
        <button
          type="button"
          onClick={handleLeave}
          className="inline-flex h-11 items-center gap-2 rounded-lg bg-red-700 px-4 text-xs font-medium text-white hover:bg-red-800"
        >
          <PhoneOff className="h-4 w-4" />
          Leave
        </button>
        {isHost && (
          <button
            type="button"
            onClick={() => void handleEndSession()}
            className="inline-flex h-11 items-center rounded-lg border border-red-500/40 px-3.5 text-xs font-medium text-red-200 hover:bg-red-900/40"
          >
            End for All
          </button>
        )}
      </footer>
    </div>
  );
};
