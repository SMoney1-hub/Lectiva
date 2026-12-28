import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildLiveKitGrants,
  calculateAttendanceStatus,
  canPerformClassroomAction,
  computeAttendanceSummary,
  formatDuration,
  formatInTimezone,
  generateJoinCode,
  gradeQuizAttempt,
  isSafeExternalUrl,
  isValidJoinCode,
  normalizeJoinCode,
  validateFileUpload,
} from './domain';

test('join code generation and normalization obey alphanumeric rules', () => {
  const code = generateJoinCode(8);
  assert.equal(code.length, 8);
  assert.equal(isValidJoinCode(code), true);
  assert.equal(normalizeJoinCode(' ab-12 cd '), 'AB12CD');
  assert.equal(isValidJoinCode('ab'), false);
  assert.equal(isValidJoinCode('12345678'), true);
});

test('attendance calculator distinguishes present, late, early departure, and absent', () => {
  const start = '2026-12-28T10:00:00.000Z';
  const end = '2026-12-28T11:00:00.000Z';

  const present = calculateAttendanceStatus({
    scheduledStartIso: start,
    scheduledEndIso: end,
    joinIso: '2026-12-28T10:04:00.000Z',
    leaveIso: '2026-12-28T10:58:00.000Z',
  });
  assert.equal(present.status, 'present');
  assert.equal(present.durationMinutes, 54);

  const late = calculateAttendanceStatus({
    scheduledStartIso: start,
    scheduledEndIso: end,
    joinIso: '2026-12-28T10:18:00.000Z',
    leaveIso: '2026-12-28T11:00:00.000Z',
  });
  assert.equal(late.status, 'late');

  const early = calculateAttendanceStatus({
    scheduledStartIso: start,
    scheduledEndIso: end,
    joinIso: '2026-12-28T10:00:00.000Z',
    leaveIso: '2026-12-28T10:15:00.000Z',
  });
  assert.equal(early.status, 'early_departure');

  const absent = calculateAttendanceStatus({
    scheduledStartIso: start,
    scheduledEndIso: end,
    joinIso: '2026-12-28T10:00:00.000Z',
    leaveIso: '2026-12-28T10:00:10.000Z',
  });
  assert.equal(absent.status, 'absent');

  const summary = computeAttendanceSummary([
    { status: 'present' },
    { status: 'late' },
    { status: 'early_departure' },
    { status: 'absent' },
  ]);
  assert.equal(summary.total, 4);
  assert.equal(summary.attendanceRatePercent, 75);
});

test('quiz auto-grader handles mcq, true_false, and flags non-exact short answers', () => {
  const result = gradeQuizAttempt(
    [
      { id: 'q1', type: 'mcq', correctAnswer: 'Paris', marks: 2 },
      { id: 'q2', type: 'true_false', correctAnswer: 'true', marks: 3 },
      { id: 'q3', type: 'short_answer', correctAnswer: 'Mitochondria', marks: 5 },
    ],
    { q1: 'paris', q2: 'false', q3: 'powerhouse of cell' }
  );
  assert.equal(result.score, 2);
  assert.equal(result.totalMarks, 10);
  assert.equal(result.percentage, 20);
  assert.equal(result.needsManualReview, true);
});

test('classroom RBAC and LiveKit grants isolate teacher and student permissions', () => {
  assert.equal(canPerformClassroomAction('teacher', 'mute_all'), true);
  assert.equal(canPerformClassroomAction('student', 'mute_all'), false);
  assert.equal(canPerformClassroomAction('moderator', 'admit_waiting'), true);
  assert.equal(canPerformClassroomAction('moderator', 'start_recording'), false);

  const studentLecture = buildLiveKitGrants({ role: 'student', mode: 'lecture' });
  assert.equal(studentLecture.canPublish, false);
  assert.equal(studentLecture.roomAdmin, false);
  assert.equal(studentLecture.autoSubscribeVideo, false);

  const studentGranted = buildLiveKitGrants({
    role: 'student',
    mode: 'qa',
    explicitSpeakPermission: true,
  });
  assert.equal(studentGranted.canPublish, true);

  const studentBreak = buildLiveKitGrants({
    role: 'student',
    mode: 'break',
    explicitSpeakPermission: true,
  });
  assert.equal(studentBreak.canPublish, false);

  const teacherHost = buildLiveKitGrants({ role: 'teacher', mode: 'lecture' });
  assert.equal(teacherHost.canPublish, true);
  assert.equal(teacherHost.roomAdmin, true);
  assert.equal(teacherHost.roomRecord, true);
});

test('URL safety and upload validation reject dangerous protocols and oversize files', () => {
  assert.equal(isSafeExternalUrl('https://example.edu/notes.pdf'), true);
  assert.equal(isSafeExternalUrl('javascript:alert(1)'), false);
  assert.equal(isSafeExternalUrl('data:text/html,<script>'), false);

  assert.equal(validateFileUpload({ name: 'slides.pptx', sizeBytes: 1024 * 500 }).ok, true);
  assert.equal(validateFileUpload({ name: 'malware.exe', sizeBytes: 1024 }).ok, false);
  assert.equal(validateFileUpload({ name: 'huge.pdf', sizeBytes: 30 * 1024 * 1024 }).ok, false);
});

test('timezone and duration formatting produce consistent human labels', () => {
  assert.match(formatInTimezone('2026-12-28T10:00:00.000Z', 'Africa/Lagos'), /11:00/);
  assert.equal(formatDuration(125), '02:05');
  assert.equal(formatDuration(3665), '1:01:05');
});
