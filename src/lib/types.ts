export type UserRole = 'student' | 'teacher' | 'institution_admin' | 'super_admin';
export type AccountStatus = 'active' | 'suspended';
export type OrganizationType = 'school' | 'university' | 'college' | 'training_center' | 'tutoring_academy';
export type MembershipRole = 'institution_admin' | 'teacher' | 'student';
export type MembershipStatus = 'invited' | 'active' | 'removed';
export type CourseStatus = 'draft' | 'published' | 'archived';
export type EnrollmentStatus = 'pending' | 'active' | 'removed';
export type EnrollmentMethod = 'code' | 'invite_link' | 'manual';
export type ClassroomMode = 'lecture' | 'discussion' | 'qa' | 'break';
export type SessionStatus = 'scheduled' | 'live' | 'ended' | 'cancelled';
export type RecurrenceType = 'none' | 'daily' | 'weekly' | 'biweekly';
export type AttendanceStatus = 'present' | 'late' | 'early_departure' | 'absent';
export type MaterialFileType = 'pdf' | 'doc' | 'ppt' | 'image' | 'video_link' | 'other';
export type SubmissionType = 'written' | 'file_link' | 'both';
export type SubmissionStatus = 'submitted' | 'late' | 'returned';
export type QuestionType = 'mcq' | 'true_false' | 'short_answer';
export type RecordingStatus = 'pending' | 'recording' | 'processing' | 'ready' | 'failed';
export type NotificationCategory =
  | 'enrolment'
  | 'material'
  | 'lecture'
  | 'cancellation'
  | 'assignment'
  | 'quiz'
  | 'recording'
  | 'announcement';

export interface UserProfile {
  uid: string;
  fullName: string;
  role: UserRole;
  photoURL?: string;
  bio?: string;
  subjects?: string;
  timezone: string;
  organizationId?: string;
  accountStatus: AccountStatus;
  onboarded: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserPrivateInfo {
  uid: string;
  email: string;
  emailVerified?: boolean;
  notifyLectures?: boolean;
  notifyAssignments?: boolean;
  notifyMaterials?: boolean;
  notifyAnnouncements?: boolean;
  updatedAt?: unknown;
}

export interface Organization {
  id: string;
  name: string;
  type: OrganizationType;
  officialEmail?: string;
  country: string;
  description?: string;
  logoURL?: string;
  brandColor?: string;
  ownerId: string;
  status: AccountStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Membership {
  id: string;
  organizationId: string;
  userId: string;
  userName?: string;
  userEmail?: string;
  role: MembershipRole;
  status: MembershipStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Course {
  id: string;
  title: string;
  description?: string;
  subject: string;
  courseCode: string;
  joinCode: string;
  coverImage?: string;
  teacherId: string;
  teacherName: string;
  organizationId?: string;
  status: CourseStatus;
  requireApproval: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CourseModule {
  id: string;
  courseId: string;
  title: string;
  summary?: string;
  lessonText?: string;
  order: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Enrollment {
  id: string;
  courseId: string;
  courseTitle?: string;
  studentId: string;
  studentName?: string;
  teacherId: string;
  organizationId?: string;
  status: EnrollmentStatus;
  method: EnrollmentMethod;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface JoinCodeRecord {
  code: string;
  courseId: string;
  courseTitle: string;
  teacherId: string;
  teacherName: string;
  organizationId?: string;
  requireApproval: boolean;
  active: boolean;
  updatedAt?: unknown;
}

export interface Classroom {
  id: string;
  courseId: string;
  courseTitle?: string;
  name: string;
  joinCode: string;
  teacherId: string;
  organizationId?: string;
  waitingRoomEnabled: boolean;
  locked: boolean;
  allowStudentScreenShare: boolean;
  defaultAutoRecord: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Session {
  id: string;
  courseId: string;
  courseTitle?: string;
  classroomId: string;
  title: string;
  description?: string;
  teacherId: string;
  teacherName?: string;
  organizationId?: string;
  scheduledStart: string;
  scheduledEnd: string;
  timezone: string;
  recurrence: RecurrenceType;
  autoRecord: boolean;
  isRecording: boolean;
  locked: boolean;
  mode: ClassroomMode;
  status: SessionStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SessionMessage {
  id: string;
  sessionId: string;
  senderId: string;
  senderName: string;
  senderRole: 'teacher' | 'moderator' | 'student' | 'institution_admin' | 'super_admin';
  text: string;
  isAnnouncement: boolean;
  createdAt?: unknown;
}

export interface AttendanceRecord {
  id: string;
  sessionId: string;
  courseId: string;
  studentId: string;
  studentName?: string;
  teacherId: string;
  joinTime: string;
  leaveTime?: string;
  durationMinutes: number;
  status: AttendanceStatus;
  correctedBy?: string;
  correctionNote?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LearningMaterial {
  id: string;
  courseId: string;
  courseTitle?: string;
  moduleId?: string;
  title: string;
  fileType: MaterialFileType;
  resourceUrl: string;
  fileSizeLabel?: string;
  teacherId: string;
  organizationId?: string;
  allowDownload: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Assignment {
  id: string;
  courseId: string;
  courseTitle?: string;
  title: string;
  description?: string;
  instructions?: string;
  dueDate: string;
  maxMarks: number;
  submissionType: SubmissionType;
  attachmentUrl?: string;
  teacherId: string;
  organizationId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Submission {
  id: string;
  assignmentId: string;
  courseId: string;
  studentId: string;
  studentName?: string;
  teacherId: string;
  writtenAnswer?: string;
  fileUrl?: string;
  status: SubmissionStatus;
  marksAwarded?: number;
  feedback?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Quiz {
  id: string;
  courseId: string;
  courseTitle?: string;
  title: string;
  description?: string;
  timeLimitMinutes: number;
  totalMarks: number;
  published: boolean;
  teacherId: string;
  organizationId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface QuizQuestion {
  id: string;
  quizId: string;
  teacherId: string;
  type: QuestionType;
  prompt: string;
  options?: string[];
  correctAnswer: string;
  marks: number;
  order: number;
  createdAt?: unknown;
}

export interface QuizAttempt {
  id: string;
  quizId: string;
  courseId: string;
  studentId: string;
  studentName?: string;
  teacherId: string;
  score: number;
  totalMarks: number;
  percentage: number;
  needsManualReview: boolean;
  createdAt?: unknown;
}

export interface RecordingRecord {
  id: string;
  sessionId: string;
  courseId: string;
  courseTitle?: string;
  title: string;
  teacherId: string;
  organizationId?: string;
  status: RecordingStatus;
  storageRef?: string;
  durationSeconds: number;
  publishedToStudents: boolean;
  startTime?: string;
  endTime?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface NotificationItem {
  id: string;
  userId: string;
  senderId: string;
  category: NotificationCategory;
  title: string;
  body: string;
  link?: string;
  read: boolean;
  createdAt?: unknown;
}

export interface Announcement {
  id: string;
  courseId?: string;
  organizationId?: string;
  authorId: string;
  authorName: string;
  title: string;
  body: string;
  createdAt?: unknown;
}

export interface AuditLog {
  id: string;
  actorId: string;
  actorName?: string;
  action: string;
  targetType: string;
  targetId: string;
  details?: string;
  organizationId?: string;
  createdAt?: unknown;
}

export interface ReportRecord {
  id: string;
  reporterId: string;
  subject: string;
  details: string;
  status: 'open' | 'reviewing' | 'resolved';
  createdAt?: unknown;
  updatedAt?: unknown;
}
