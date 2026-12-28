import type { AttendanceStatus, ClassroomMode, QuizQuestion, UserRole } from './types';

export const MAX_CLASSROOM_PARTICIPANTS = 300;
export const DEFAULT_TIMEZONE = 'Africa/Lagos';

export const COMMON_TIMEZONES: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'Africa/Lagos', label: 'Africa/Lagos (WAT, UTC+1)' },
  { value: 'Africa/Accra', label: 'Africa/Accra (GMT, UTC+0)' },
  { value: 'Africa/Nairobi', label: 'Africa/Nairobi (EAT, UTC+3)' },
  { value: 'Africa/Johannesburg', label: 'Africa/Johannesburg (SAST, UTC+2)' },
  { value: 'Africa/Cairo', label: 'Africa/Cairo (EET, UTC+2)' },
  { value: 'Europe/London', label: 'Europe/London (GMT/BST)' },
  { value: 'Europe/Paris', label: 'Europe/Paris (CET/CEST)' },
  { value: 'America/New_York', label: 'America/New_York (ET)' },
  { value: 'America/Toronto', label: 'America/Toronto (ET)' },
  { value: 'Asia/Dubai', label: 'Asia/Dubai (GST, UTC+4)' },
  { value: 'UTC', label: 'UTC' },
];

export const JOIN_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function normalizeJoinCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
}

export function isValidJoinCode(raw: string): boolean {
  const code = normalizeJoinCode(raw);
  return code.length >= 6 && code.length <= 12 && /^[A-Z0-9]+$/.test(code);
}

export function generateJoinCode(length = 8): string {
  const safeLen = Math.max(6, Math.min(12, length));
  let result = '';
  for (let i = 0; i < safeLen; i++) {
    const idx = Math.floor(Math.random() * JOIN_CODE_ALPHABET.length);
    result += JOIN_CODE_ALPHABET[idx];
  }
  return result;
}

export function generateDocId(prefix = 'id'): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20) || 'id';
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${cleanPrefix}_${ts}_${rand}`;
}

export function isSafeExternalUrl(url: string): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (trimmed.startsWith('/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function calculateAttendanceStatus(params: {
  scheduledStartIso: string;
  scheduledEndIso: string;
  joinIso: string;
  leaveIso?: string;
  lateThresholdMinutes?: number;
  minCompletionRatio?: number;
}): { status: AttendanceStatus; durationMinutes: number } {
  const lateThreshold = params.lateThresholdMinutes ?? 10;
  const minRatio = params.minCompletionRatio ?? 0.6;

  const schedStart = Date.parse(params.scheduledStartIso);
  const schedEnd = Date.parse(params.scheduledEndIso);
  const joined = Date.parse(params.joinIso);
  const left = params.leaveIso ? Date.parse(params.leaveIso) : joined;

  if (Number.isNaN(joined) || Number.isNaN(schedStart) || Number.isNaN(schedEnd)) {
    return { status: 'absent', durationMinutes: 0 };
  }

  const durationMinutes = Math.max(0, Math.round((Math.max(left, joined) - joined) / 60000));
  const scheduledDurationMinutes = Math.max(1, Math.round((schedEnd - schedStart) / 60000));
  const delayMinutes = Math.round((joined - schedStart) / 60000);

  if (durationMinutes === 0 && !params.leaveIso) {
    // Student just entered the session; mark late if past threshold, otherwise present
    return {
      status: delayMinutes > lateThreshold ? 'late' : 'present',
      durationMinutes: 0,
    };
  }

  if (durationMinutes < 1) {
    return { status: 'absent', durationMinutes: 0 };
  }

  if (params.leaveIso && durationMinutes / scheduledDurationMinutes < minRatio) {
    return { status: 'early_departure', durationMinutes };
  }

  if (delayMinutes > lateThreshold) {
    return { status: 'late', durationMinutes };
  }

  return { status: 'present', durationMinutes };
}

export function computeAttendanceSummary(records: ReadonlyArray<{ status: AttendanceStatus }>) {
  const summary = {
    total: records.length,
    present: 0,
    late: 0,
    earlyDeparture: 0,
    absent: 0,
    attendanceRatePercent: 0,
  };
  for (const r of records) {
    if (r.status === 'present') summary.present++;
    else if (r.status === 'late') summary.late++;
    else if (r.status === 'early_departure') summary.earlyDeparture++;
    else summary.absent++;
  }
  if (summary.total > 0) {
    summary.attendanceRatePercent = Math.round(
      ((summary.present + summary.late + summary.earlyDeparture) / summary.total) * 100
    );
  }
  return summary;
}

export function gradeQuizAttempt(
  questions: ReadonlyArray<Pick<QuizQuestion, 'id' | 'type' | 'correctAnswer' | 'marks'>>,
  answers: Record<string, string>
): {
  score: number;
  totalMarks: number;
  percentage: number;
  needsManualReview: boolean;
  perQuestion: Array<{ questionId: string; correct: boolean | null; awarded: number; maxMarks: number }>;
} {
  let score = 0;
  let totalMarks = 0;
  let needsManualReview = false;
  const perQuestion: Array<{ questionId: string; correct: boolean | null; awarded: number; maxMarks: number }> = [];

  for (const q of questions) {
    totalMarks += q.marks;
    const rawAns = (answers[q.id] ?? '').trim();
    const expected = q.correctAnswer.trim();

    if (q.type === 'short_answer') {
      const exactMatch = rawAns.length > 0 && rawAns.toLowerCase() === expected.toLowerCase();
      if (exactMatch) {
        score += q.marks;
        perQuestion.push({ questionId: q.id, correct: true, awarded: q.marks, maxMarks: q.marks });
      } else {
        needsManualReview = true;
        perQuestion.push({ questionId: q.id, correct: null, awarded: 0, maxMarks: q.marks });
      }
      continue;
    }

    const isCorrect = rawAns.toLowerCase() === expected.toLowerCase();
    const awarded = isCorrect ? q.marks : 0;
    score += awarded;
    perQuestion.push({ questionId: q.id, correct: isCorrect, awarded, maxMarks: q.marks });
  }

  const percentage = totalMarks > 0 ? Math.round((score / totalMarks) * 100) : 0;
  return { score, totalMarks, percentage, needsManualReview, perQuestion };
}

export type ClassroomAction =
  | 'mute_all'
  | 'lock_room'
  | 'switch_mode'
  | 'start_recording'
  | 'stop_recording'
  | 'remove_participant'
  | 'admit_waiting'
  | 'grant_whiteboard'
  | 'end_session'
  | 'delete_message'
  | 'launch_poll';

export function canPerformClassroomAction(role: UserRole | 'moderator', action: ClassroomAction): boolean {
  if (role === 'super_admin' || role === 'teacher') return true;
  if (role === 'institution_admin') {
    return action === 'lock_room' || action === 'end_session' || action === 'remove_participant';
  }
  if (role === 'moderator') {
    return (
      action === 'mute_all' ||
      action === 'admit_waiting' ||
      action === 'remove_participant' ||
      action === 'delete_message' ||
      action === 'grant_whiteboard'
    );
  }
  return false;
}

export interface LiveKitPermissionPlan {
  canPublish: boolean;
  canPublishData: boolean;
  canSubscribe: boolean;
  roomAdmin: boolean;
  roomRecord: boolean;
  hidden: boolean;
  autoSubscribeVideo: boolean;
}

export function buildLiveKitGrants(params: {
  role: UserRole | 'moderator';
  mode: ClassroomMode;
  explicitSpeakPermission?: boolean;
}): LiveKitPermissionPlan {
  const isHost = params.role === 'teacher' || params.role === 'super_admin';
  const isMod = params.role === 'moderator';

  if (isHost) {
    return {
      canPublish: true,
      canPublishData: true,
      canSubscribe: true,
      roomAdmin: true,
      roomRecord: true,
      hidden: false,
      autoSubscribeVideo: false,
    };
  }

  if (isMod) {
    return {
      canPublish: true,
      canPublishData: true,
      canSubscribe: true,
      roomAdmin: false,
      roomRecord: false,
      hidden: false,
      autoSubscribeVideo: false,
    };
  }

  const canStudentPublish =
    params.explicitSpeakPermission === true ||
    (params.mode === 'discussion' && params.explicitSpeakPermission !== false);

  return {
    canPublish: params.mode === 'break' ? false : canStudentPublish,
    canPublishData: true,
    canSubscribe: true,
    roomAdmin: false,
    roomRecord: false,
    hidden: false,
    // Selective subscription keeps 300-participant classrooms scalable
    autoSubscribeVideo: false,
  };
}

const ALLOWED_EXTENSIONS = new Set([
  'pdf',
  'doc',
  'docx',
  'ppt',
  'pptx',
  'png',
  'jpg',
  'jpeg',
  'webp',
  'txt',
]);

export function validateFileUpload(file: { name: string; sizeBytes: number }, maxMB = 25): {
  ok: boolean;
  error?: string;
} {
  if (!file.name || !file.name.includes('.')) {
    return { ok: false, error: 'File must have a valid extension.' };
  }
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return {
      ok: false,
      error: `Unsupported file type ".${ext}". Allowed: PDF, DOC/DOCX, PPT/PPTX, PNG, JPG, WEBP, TXT.`,
    };
  }
  if (file.sizeBytes <= 0) {
    return { ok: false, error: 'File appears to be empty.' };
  }
  if (file.sizeBytes > maxMB * 1024 * 1024) {
    return { ok: false, error: `File exceeds maximum allowed size of ${maxMB} MB.` };
  }
  return { ok: true };
}

export function formatInTimezone(isoString: string, timezone = DEFAULT_TIMEZONE): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(date);
  } catch {
    return date.toUTCString();
  }
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
