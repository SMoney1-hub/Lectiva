import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { DEFAULT_TIMEZONE, generateDocId, generateJoinCode, normalizeJoinCode } from './domain';
import type {
  Announcement,
  Assignment,
  AttendanceRecord,
  AttendanceStatus,
  AuditLog,
  Classroom,
  ClassroomMode,
  Course,
  CourseModule,
  Enrollment,
  EnrollmentStatus,
  JoinCodeRecord,
  LearningMaterial,
  Membership,
  NotificationCategory,
  NotificationItem,
  Organization,
  OrganizationType,
  Quiz,
  QuizAttempt,
  QuizQuestion,
  RecordingRecord,
  RecordingStatus,
  ReportRecord,
  Session,
  SessionMessage,
  SessionStatus,
  Submission,
  UserPrivateInfo,
  UserProfile,
  UserRole,
} from './types';

// ------------------------------------------------------------------
// Users & Private PII
// ------------------------------------------------------------------
export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    return snap.exists() ? (snap.data() as UserProfile) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function getUserPrivateInfo(uid: string): Promise<UserPrivateInfo | null> {
  const path = `users/${uid}/private/info`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'private', 'info'));
    return snap.exists() ? (snap.data() as UserPrivateInfo) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function createOrCompleteUserProfile(params: {
  uid: string;
  email: string;
  emailVerified: boolean;
  fullName: string;
  role: UserRole;
  photoURL?: string;
  bio?: string;
  subjects?: string;
  timezone?: string;
  organizationId?: string;
  onboarded?: boolean;
}): Promise<UserProfile> {
  const existing = await getUserProfile(params.uid);
  const now = serverTimestamp();

  const safeFullName = params.fullName.trim().slice(0, 120) || 'Lectiva User';
  const safeTimezone = (params.timezone || DEFAULT_TIMEZONE).slice(0, 64);
  const safePhoto = (params.photoURL ?? '').slice(0, 500);
  const safeBio = (params.bio ?? '').slice(0, 1000);
  const safeSubjects = (params.subjects ?? '').slice(0, 300);

  if (!existing) {
    const profilePayload: UserProfile = {
      uid: params.uid,
      fullName: safeFullName,
      role: params.role,
      photoURL: safePhoto,
      bio: safeBio,
      subjects: safeSubjects,
      timezone: safeTimezone,
      organizationId: params.organizationId ?? '',
      accountStatus: 'active',
      onboarded: params.onboarded ?? true,
      createdAt: now,
      updatedAt: now,
    };
    const privatePayload: UserPrivateInfo = {
      uid: params.uid,
      email: params.email.slice(0, 200),
      emailVerified: params.emailVerified,
      notifyLectures: true,
      notifyAssignments: true,
      notifyMaterials: true,
      notifyAnnouncements: true,
      updatedAt: now,
    };
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'users', params.uid), profilePayload);
      batch.set(doc(db, 'users', params.uid, 'private', 'info'), privatePayload);
      await batch.commit();
      return profilePayload;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${params.uid}`);
    }
  }

  try {
    await updateDoc(doc(db, 'users', params.uid), {
      fullName: safeFullName,
      photoURL: safePhoto,
      bio: safeBio,
      subjects: safeSubjects,
      timezone: safeTimezone,
      organizationId: params.organizationId ?? existing.organizationId ?? '',
      onboarded: true,
      updatedAt: now,
    });
    return { ...existing, fullName: safeFullName, timezone: safeTimezone, onboarded: true };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${params.uid}`);
  }
}

export async function updateUserProfileFields(
  uid: string,
  fields: Partial<Pick<UserProfile, 'fullName' | 'photoURL' | 'bio' | 'subjects' | 'timezone' | 'organizationId' | 'onboarded'>>
): Promise<void> {
  try {
    const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (fields.fullName !== undefined) clean.fullName = fields.fullName.trim().slice(0, 120);
    if (fields.photoURL !== undefined) clean.photoURL = fields.photoURL.trim().slice(0, 500);
    if (fields.bio !== undefined) clean.bio = fields.bio.trim().slice(0, 1000);
    if (fields.subjects !== undefined) clean.subjects = fields.subjects.trim().slice(0, 300);
    if (fields.timezone !== undefined) clean.timezone = fields.timezone.trim().slice(0, 64);
    if (fields.organizationId !== undefined) clean.organizationId = fields.organizationId.trim().slice(0, 128);
    if (fields.onboarded !== undefined) clean.onboarded = fields.onboarded;
    await updateDoc(doc(db, 'users', uid), clean);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function updateNotificationPrefs(
  uid: string,
  prefs: Partial<Pick<UserPrivateInfo, 'notifyLectures' | 'notifyAssignments' | 'notifyMaterials' | 'notifyAnnouncements'>>
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid, 'private', 'info'), {
      ...prefs,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/private/info`);
  }
}

export async function listUsersByRole(role?: 'student' | 'teacher'): Promise<UserProfile[]> {
  try {
    const q = role
      ? query(collection(db, 'users'), where('role', '==', role), limit(100))
      : query(collection(db, 'users'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }
}

export async function adminUpdateUserStatus(
  targetUid: string,
  accountStatus: 'active' | 'suspended'
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      accountStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${targetUid}`);
  }
}

// ------------------------------------------------------------------
// Organizations & Memberships
// ------------------------------------------------------------------
export async function createOrganization(params: {
  ownerId: string;
  ownerName: string;
  ownerEmail: string;
  name: string;
  type: OrganizationType;
  officialEmail?: string;
  country: string;
  description?: string;
  logoURL?: string;
  brandColor?: string;
}): Promise<Organization> {
  const id = generateDocId('org');
  const now = serverTimestamp();
  const org: Organization = {
    id,
    name: params.name.trim().slice(0, 160),
    type: params.type,
    officialEmail: (params.officialEmail ?? '').trim().slice(0, 200),
    country: params.country.trim().slice(0, 100),
    description: (params.description ?? '').trim().slice(0, 1200),
    logoURL: (params.logoURL ?? '').trim().slice(0, 500),
    brandColor: /^#[0-9a-fA-F]{6}$/.test(params.brandColor ?? '') ? params.brandColor : '#1E3A8A',
    ownerId: params.ownerId,
    status: 'active',
    createdAt: now,
    updatedAt: now,
  };
  const membershipId = `${id}_${params.ownerId}`;
  const membership: Membership = {
    id: membershipId,
    organizationId: id,
    userId: params.ownerId,
    userName: params.ownerName.slice(0, 120),
    userEmail: params.ownerEmail.slice(0, 200),
    role: 'institution_admin',
    status: 'active',
    createdAt: now,
    updatedAt: now,
  };
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'organizations', id), org);
    batch.set(doc(db, 'memberships', membershipId), membership);
    await batch.commit();
    return org;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `organizations/${id}`);
  }
}

export async function getOrganization(orgId: string): Promise<Organization | null> {
  try {
    const snap = await getDoc(doc(db, 'organizations', orgId));
    return snap.exists() ? (snap.data() as Organization) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `organizations/${orgId}`);
  }
}

export async function listOrganizations(ownerId?: string): Promise<Organization[]> {
  try {
    const q = ownerId
      ? query(collection(db, 'organizations'), where('ownerId', '==', ownerId), limit(50))
      : query(collection(db, 'organizations'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Organization);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'organizations');
  }
}

export async function updateOrganization(
  orgId: string,
  updates: Partial<Pick<Organization, 'name' | 'type' | 'officialEmail' | 'country' | 'description' | 'logoURL' | 'brandColor'>>
): Promise<void> {
  try {
    await updateDoc(doc(db, 'organizations', orgId), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `organizations/${orgId}`);
  }
}

export async function listMembershipsForOrg(orgId: string): Promise<Membership[]> {
  try {
    const q = query(collection(db, 'memberships'), where('organizationId', '==', orgId), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Membership);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'memberships');
  }
}

export async function inviteOrgMember(params: {
  organizationId: string;
  userId: string;
  userName: string;
  userEmail: string;
  role: 'institution_admin' | 'teacher' | 'student';
}): Promise<Membership> {
  const id = `${params.organizationId}_${params.userId}`;
  const now = serverTimestamp();
  const payload: Membership = {
    id,
    organizationId: params.organizationId,
    userId: params.userId,
    userName: params.userName.slice(0, 120),
    userEmail: params.userEmail.slice(0, 200),
    role: params.role,
    status: 'invited',
    createdAt: now,
    updatedAt: now,
  };
  try {
    await setDoc(doc(db, 'memberships', id), payload);
    return payload;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `memberships/${id}`);
  }
}

// ------------------------------------------------------------------
// Courses & Modules
// ------------------------------------------------------------------
export async function createCourse(params: {
  title: string;
  description?: string;
  subject: string;
  courseCode: string;
  teacherId: string;
  teacherName: string;
  organizationId?: string;
  requireApproval?: boolean;
  publishImmediately?: boolean;
}): Promise<Course> {
  const id = generateDocId('crs');
  const joinCode = generateJoinCode(8);
  const now = serverTimestamp();
  const course: Course = {
    id,
    title: params.title.trim().slice(0, 160),
    description: (params.description ?? '').trim().slice(0, 2000),
    subject: params.subject.trim().slice(0, 100),
    courseCode: params.courseCode.trim().toUpperCase().slice(0, 32),
    joinCode,
    teacherId: params.teacherId,
    teacherName: params.teacherName.trim().slice(0, 120),
    organizationId: params.organizationId ?? '',
    status: params.publishImmediately ? 'published' : 'draft',
    requireApproval: Boolean(params.requireApproval),
    createdAt: now,
    updatedAt: now,
  };
  const joinDoc: JoinCodeRecord = {
    code: joinCode,
    courseId: id,
    courseTitle: course.title,
    teacherId: course.teacherId,
    teacherName: course.teacherName,
    organizationId: course.organizationId,
    requireApproval: course.requireApproval,
    active: true,
    updatedAt: now,
  };
  const classroomId = generateDocId('cls');
  const classroom: Classroom = {
    id: classroomId,
    courseId: id,
    courseTitle: course.title,
    name: `${course.title} Live Room`.slice(0, 160),
    joinCode,
    teacherId: course.teacherId,
    organizationId: course.organizationId,
    waitingRoomEnabled: true,
    locked: false,
    allowStudentScreenShare: false,
    defaultAutoRecord: false,
    createdAt: now,
    updatedAt: now,
  };
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'courses', id), course);
    batch.set(doc(db, 'joinCodes', joinCode), joinDoc);
    batch.set(doc(db, 'classrooms', classroomId), classroom);
    await batch.commit();
    return course;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `courses/${id}`);
  }
}

export async function listTeacherCourses(teacherId: string): Promise<Course[]> {
  try {
    const q = query(collection(db, 'courses'), where('teacherId', '==', teacherId), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Course);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'courses');
  }
}

export async function listPublishedCourses(): Promise<Course[]> {
  try {
    const q = query(collection(db, 'courses'), where('status', '==', 'published'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Course);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'courses');
  }
}

export async function getCourse(courseId: string): Promise<Course | null> {
  try {
    const snap = await getDoc(doc(db, 'courses', courseId));
    return snap.exists() ? (snap.data() as Course) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `courses/${courseId}`);
  }
}

export async function updateCourse(
  courseId: string,
  updates: Partial<Pick<Course, 'title' | 'description' | 'subject' | 'courseCode' | 'status' | 'requireApproval'>>
): Promise<void> {
  try {
    await updateDoc(doc(db, 'courses', courseId), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
    if (updates.requireApproval !== undefined || updates.title !== undefined) {
      const snap = await getDoc(doc(db, 'courses', courseId));
      const joinCode = snap.exists() ? (snap.data() as Course).joinCode : '';
      if (joinCode) {
        const joinUpdates: Record<string, unknown> = { updatedAt: serverTimestamp() };
        if (updates.requireApproval !== undefined) joinUpdates.requireApproval = updates.requireApproval;
        if (updates.title !== undefined) joinUpdates.courseTitle = updates.title.trim().slice(0, 160);
        await updateDoc(doc(db, 'joinCodes', joinCode), joinUpdates).catch(() => {});
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `courses/${courseId}`);
  }
}

export async function deleteCourse(courseId: string, joinCode?: string): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'courses', courseId));
    if (joinCode) {
      batch.delete(doc(db, 'joinCodes', joinCode));
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `courses/${courseId}`);
  }
}

export async function listCourseModules(courseId: string): Promise<CourseModule[]> {
  try {
    const q = query(
      collection(db, 'courses', courseId, 'modules'),
      orderBy('order', 'asc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as CourseModule);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `courses/${courseId}/modules`);
  }
}

export async function addCourseModule(params: {
  courseId: string;
  title: string;
  summary?: string;
  lessonText?: string;
  order: number;
}): Promise<CourseModule> {
  const id = generateDocId('mod');
  const now = serverTimestamp();
  const payload: CourseModule = {
    id,
    courseId: params.courseId,
    title: params.title.trim().slice(0, 160),
    summary: (params.summary ?? '').trim().slice(0, 1000),
    lessonText: (params.lessonText ?? '').trim().slice(0, 8000),
    order: params.order,
    createdAt: now,
    updatedAt: now,
  };
  try {
    await setDoc(doc(db, 'courses', params.courseId, 'modules', id), payload);
    return payload;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `courses/${params.courseId}/modules/${id}`);
  }
}

export async function deleteCourseModule(courseId: string, moduleId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'courses', courseId, 'modules', moduleId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `courses/${courseId}/modules/${moduleId}`);
  }
}

// ------------------------------------------------------------------
// Join Codes & Enrolments
// ------------------------------------------------------------------
export async function lookupJoinCode(rawCode: string): Promise<JoinCodeRecord | null> {
  const code = normalizeJoinCode(rawCode);
  if (code.length < 6) return null;
  try {
    const snap = await getDoc(doc(db, 'joinCodes', code));
    return snap.exists() ? (snap.data() as JoinCodeRecord) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `joinCodes/${code}`);
  }
}

export async function enrollStudent(params: {
  courseId: string;
  courseTitle: string;
  studentId: string;
  studentName: string;
  teacherId: string;
  organizationId?: string;
  method: 'code' | 'invite_link' | 'manual';
  status: EnrollmentStatus;
}): Promise<Enrollment> {
  const id = `${params.courseId}_${params.studentId}`;
  const ref = doc(db, 'enrollments', id);
  const now = serverTimestamp();

  // If enrolling via join code / invite link, return existing active/pending enrollment cleanly
  // instead of hitting Firestore update rules (which only allow the teacher to update enrollments).
  if (params.method !== 'manual') {
    try {
      const existingSnap = await getDoc(ref);
      if (existingSnap.exists()) {
        const existingData = existingSnap.data() as Enrollment;
        if (existingData.status === 'removed') {
          throw new Error('Your enrolment for this course was removed by the instructor. Please ask them to re-enrol you.');
        }
        return existingData;
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('removed by the instructor')) {
        throw err;
      }
      // Continue to create attempt if pre-check could not read
    }
  }

  const payload: Enrollment = {
    id,
    courseId: params.courseId,
    courseTitle: params.courseTitle.slice(0, 160),
    studentId: params.studentId,
    studentName: params.studentName.slice(0, 120),
    teacherId: params.teacherId,
    organizationId: params.organizationId ?? '',
    status: params.status,
    method: params.method,
    createdAt: now,
    updatedAt: now,
  };
  try {
    await setDoc(ref, payload);
    return payload;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `enrollments/${id}`);
  }
}

export async function listStudentEnrollments(studentId: string): Promise<Enrollment[]> {
  try {
    const q = query(collection(db, 'enrollments'), where('studentId', '==', studentId), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Enrollment);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'enrollments');
  }
}

export async function listTeacherEnrollments(teacherId: string): Promise<Enrollment[]> {
  try {
    const q = query(collection(db, 'enrollments'), where('teacherId', '==', teacherId), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Enrollment);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'enrollments');
  }
}

export async function updateEnrollmentStatus(enrollmentId: string, status: EnrollmentStatus): Promise<void> {
  try {
    await updateDoc(doc(db, 'enrollments', enrollmentId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `enrollments/${enrollmentId}`);
  }
}

// ------------------------------------------------------------------
// Classrooms & Sessions
// ------------------------------------------------------------------
export async function listClassroomsForTeacher(teacherId: string): Promise<Classroom[]> {
  try {
    const q = query(collection(db, 'classrooms'), where('teacherId', '==', teacherId), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Classroom);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'classrooms');
  }
}

export async function getSession(sessionId: string): Promise<Session | null> {
  try {
    const snap = await getDoc(doc(db, 'sessions', sessionId));
    return snap.exists() ? (snap.data() as Session) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `sessions/${sessionId}`);
  }
}

export async function listSessionsForTeacher(teacherId: string): Promise<Session[]> {
  try {
    const q = query(collection(db, 'sessions'), where('teacherId', '==', teacherId), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Session);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'sessions');
  }
}

export async function listSessionsForCourse(courseId: string): Promise<Session[]> {
  try {
    const q = query(collection(db, 'sessions'), where('courseId', '==', courseId), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Session);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'sessions');
  }
}

export async function createSession(params: {
  courseId: string;
  courseTitle: string;
  classroomId: string;
  title: string;
  description?: string;
  teacherId: string;
  teacherName: string;
  organizationId?: string;
  scheduledStart: string;
  scheduledEnd: string;
  timezone: string;
  recurrence: 'none' | 'daily' | 'weekly' | 'biweekly';
  autoRecord: boolean;
}): Promise<Session> {
  const id = generateDocId('ses');
  const now = serverTimestamp();
  const payload: Session = {
    id,
    courseId: params.courseId,
    courseTitle: params.courseTitle.slice(0, 160),
    classroomId: params.classroomId,
    title: params.title.trim().slice(0, 160),
    description: (params.description ?? '').trim().slice(0, 1000),
    teacherId: params.teacherId,
    teacherName: params.teacherName.slice(0, 120),
    organizationId: params.organizationId ?? '',
    scheduledStart: params.scheduledStart,
    scheduledEnd: params.scheduledEnd,
    timezone: params.timezone || DEFAULT_TIMEZONE,
    recurrence: params.recurrence,
    autoRecord: params.autoRecord,
    isRecording: false,
    locked: false,
    mode: 'lecture',
    status: 'scheduled',
    createdAt: now,
    updatedAt: now,
  };
  try {
    await setDoc(doc(db, 'sessions', id), payload);
    return payload;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `sessions/${id}`);
  }
}

export async function updateSessionState(
  sessionId: string,
  updates: Partial<{
    status: SessionStatus;
    mode: ClassroomMode;
    locked: boolean;
    isRecording: boolean;
    scheduledStart: string;
    scheduledEnd: string;
    title: string;
  }>
): Promise<void> {
  try {
    await updateDoc(doc(db, 'sessions', sessionId), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `sessions/${sessionId}`);
  }
}

export async function deleteSession(sessionId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'sessions', sessionId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `sessions/${sessionId}`);
  }
}

export async function sendSessionMessage(params: {
  sessionId: string;
  senderId: string;
  senderName: string;
  senderRole: SessionMessage['senderRole'];
  text: string;
  isAnnouncement: boolean;
}): Promise<void> {
  const id = generateDocId('msg');
  try {
    await setDoc(doc(db, 'sessions', params.sessionId, 'messages', id), {
      id,
      sessionId: params.sessionId,
      senderId: params.senderId,
      senderName: params.senderName.slice(0, 120),
      senderRole: params.senderRole,
      text: params.text.trim().slice(0, 1000),
      isAnnouncement: params.isAnnouncement,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `sessions/${params.sessionId}/messages/${id}`);
  }
}

export async function deleteSessionMessage(sessionId: string, messageId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'sessions', sessionId, 'messages', messageId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `sessions/${sessionId}/messages/${messageId}`);
  }
}

// ------------------------------------------------------------------
// Attendance
// ------------------------------------------------------------------
export async function recordAttendanceJoin(params: {
  sessionId: string;
  courseId: string;
  studentId: string;
  studentName: string;
  teacherId: string;
  status: AttendanceStatus;
}): Promise<AttendanceRecord> {
  const id = `${params.sessionId}_${params.studentId}`;
  const now = serverTimestamp();
  const payload: AttendanceRecord = {
    id,
    sessionId: params.sessionId,
    courseId: params.courseId,
    studentId: params.studentId,
    studentName: params.studentName.slice(0, 120),
    teacherId: params.teacherId,
    joinTime: new Date().toISOString(),
    durationMinutes: 0,
    status: params.status,
    createdAt: now,
    updatedAt: now,
  };
  try {
    await setDoc(doc(db, 'attendance', id), payload);
    return payload;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `attendance/${id}`);
  }
}

export async function recordAttendanceLeave(attendanceId: string, durationMinutes: number): Promise<void> {
  try {
    await updateDoc(doc(db, 'attendance', attendanceId), {
      leaveTime: new Date().toISOString(),
      durationMinutes: Math.max(0, Math.min(1440, Math.round(durationMinutes))),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `attendance/${attendanceId}`);
  }
}

export async function listAttendanceForTeacher(teacherId: string): Promise<AttendanceRecord[]> {
  try {
    const q = query(collection(db, 'attendance'), where('teacherId', '==', teacherId), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as AttendanceRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'attendance');
  }
}

export async function listAttendanceForStudent(studentId: string): Promise<AttendanceRecord[]> {
  try {
    const q = query(collection(db, 'attendance'), where('studentId', '==', studentId), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as AttendanceRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'attendance');
  }
}

export async function correctAttendanceRecord(params: {
  attendanceId: string;
  status: AttendanceStatus;
  correctedBy: string;
  actorName: string;
  correctionNote: string;
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'attendance', params.attendanceId), {
      status: params.status,
      correctedBy: params.correctedBy,
      correctionNote: params.correctionNote.trim().slice(0, 400),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      actorId: params.correctedBy,
      actorName: params.actorName,
      action: 'attendance.corrected',
      targetType: 'attendance',
      targetId: params.attendanceId,
      details: `Updated status to ${params.status}: ${params.correctionNote.slice(0, 200)}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `attendance/${params.attendanceId}`);
  }
}

// ------------------------------------------------------------------
// Materials
// ------------------------------------------------------------------
export async function createMaterial(params: Omit<LearningMaterial, 'id' | 'createdAt' | 'updatedAt'>): Promise<LearningMaterial> {
  const id = generateDocId('mat');
  const now = serverTimestamp();
  const payload: LearningMaterial = {
    ...params,
    id,
    title: params.title.trim().slice(0, 160),
    resourceUrl: params.resourceUrl.trim().slice(0, 1000),
    createdAt: now,
    updatedAt: now,
  };
  try {
    await setDoc(doc(db, 'materials', id), payload);
    return payload;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `materials/${id}`);
  }
}

export async function listMaterialsForTeacher(teacherId: string): Promise<LearningMaterial[]> {
  try {
    const q = query(collection(db, 'materials'), where('teacherId', '==', teacherId), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as LearningMaterial);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'materials');
  }
}

export async function listMaterialsForCourse(courseId: string): Promise<LearningMaterial[]> {
  try {
    const q = query(collection(db, 'materials'), where('courseId', '==', courseId), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as LearningMaterial);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'materials');
  }
}

export async function deleteMaterial(materialId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'materials', materialId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `materials/${materialId}`);
  }
}

// ------------------------------------------------------------------
// Assignments & Submissions
// ------------------------------------------------------------------
export async function createAssignment(params: Omit<Assignment, 'id' | 'createdAt' | 'updatedAt'>): Promise<Assignment> {
  const id = generateDocId('asg');
  const now = serverTimestamp();
  const payload: Assignment = {
    ...params,
    id,
    title: params.title.trim().slice(0, 160),
    createdAt: now,
    updatedAt: now,
  };
  try {
    await setDoc(doc(db, 'assignments', id), payload);
    return payload;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `assignments/${id}`);
  }
}

export async function listAssignmentsForTeacher(teacherId: string): Promise<Assignment[]> {
  try {
    const q = query(collection(db, 'assignments'), where('teacherId', '==', teacherId), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Assignment);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'assignments');
  }
}

export async function listAssignmentsForCourse(courseId: string): Promise<Assignment[]> {
  try {
    const q = query(collection(db, 'assignments'), where('courseId', '==', courseId), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Assignment);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'assignments');
  }
}

export async function submitAssignment(params: {
  assignmentId: string;
  courseId: string;
  studentId: string;
  studentName: string;
  teacherId: string;
  writtenAnswer?: string;
  fileUrl?: string;
  isLate: boolean;
}): Promise<Submission> {
  const id = `${params.assignmentId}_${params.studentId}`;
  const now = serverTimestamp();
  const payload: Submission = {
    id,
    assignmentId: params.assignmentId,
    courseId: params.courseId,
    studentId: params.studentId,
    studentName: params.studentName.slice(0, 120),
    teacherId: params.teacherId,
    writtenAnswer: (params.writtenAnswer ?? '').trim().slice(0, 6000),
    fileUrl: (params.fileUrl ?? '').trim().slice(0, 1000),
    status: params.isLate ? 'late' : 'submitted',
    createdAt: now,
    updatedAt: now,
  };
  try {
    await setDoc(doc(db, 'submissions', id), payload);
    return payload;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `submissions/${id}`);
  }
}

export async function listSubmissionsForTeacher(teacherId: string): Promise<Submission[]> {
  try {
    const q = query(collection(db, 'submissions'), where('teacherId', '==', teacherId), limit(150));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Submission);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'submissions');
  }
}

export async function listSubmissionsForStudent(studentId: string): Promise<Submission[]> {
  try {
    const q = query(collection(db, 'submissions'), where('studentId', '==', studentId), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Submission);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'submissions');
  }
}

export async function gradeSubmission(params: {
  submissionId: string;
  marksAwarded: number;
  feedback: string;
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'submissions', params.submissionId), {
      marksAwarded: params.marksAwarded,
      feedback: params.feedback.trim().slice(0, 2000),
      status: 'returned',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `submissions/${params.submissionId}`);
  }
}

// ------------------------------------------------------------------
// Quizzes, Questions & Attempts
// ------------------------------------------------------------------
export async function createQuizWithQuestions(params: {
  quiz: Omit<Quiz, 'id' | 'createdAt' | 'updatedAt' | 'totalMarks'>;
  questions: Array<Omit<QuizQuestion, 'id' | 'quizId' | 'teacherId' | 'createdAt' | 'order'>>;
}): Promise<Quiz> {
  const quizId = generateDocId('qz');
  const now = serverTimestamp();
  const totalMarks = params.questions.reduce((acc, q) => acc + Math.max(1, q.marks), 0);
  const quizDoc: Quiz = {
    ...params.quiz,
    id: quizId,
    title: params.quiz.title.trim().slice(0, 160),
    totalMarks: Math.max(1, totalMarks),
    createdAt: now,
    updatedAt: now,
  };
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'quizzes', quizId), quizDoc);
    params.questions.forEach((q, idx) => {
      const qId = generateDocId('qq');
      batch.set(doc(db, 'quizQuestions', qId), {
        id: qId,
        quizId,
        teacherId: params.quiz.teacherId,
        type: q.type,
        prompt: q.prompt.trim().slice(0, 1000),
        options: q.options ?? [],
        correctAnswer: q.correctAnswer.trim().slice(0, 500),
        marks: Math.max(1, Math.min(100, q.marks)),
        order: idx,
        createdAt: now,
      });
    });
    await batch.commit();
    return quizDoc;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `quizzes/${quizId}`);
  }
}

export async function listQuizzesForTeacher(teacherId: string): Promise<Quiz[]> {
  try {
    const q = query(collection(db, 'quizzes'), where('teacherId', '==', teacherId), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Quiz);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'quizzes');
  }
}

export async function listPublishedQuizzesForCourse(courseId: string): Promise<Quiz[]> {
  try {
    const q = query(
      collection(db, 'quizzes'),
      where('courseId', '==', courseId),
      where('published', '==', true),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Quiz);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'quizzes');
  }
}

export async function listQuizQuestions(quizId: string): Promise<QuizQuestion[]> {
  try {
    const q = query(collection(db, 'quizQuestions'), where('quizId', '==', quizId), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as QuizQuestion).sort((a, b) => a.order - b.order);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'quizQuestions');
  }
}

export async function saveQuizAttempt(params: Omit<QuizAttempt, 'id' | 'createdAt'>): Promise<QuizAttempt> {
  const id = generateDocId('qa');
  const payload: QuizAttempt = {
    ...params,
    id,
    createdAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'quizAttempts', id), payload);
    return payload;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `quizAttempts/${id}`);
  }
}

export async function listQuizAttemptsForStudent(studentId: string): Promise<QuizAttempt[]> {
  try {
    const q = query(collection(db, 'quizAttempts'), where('studentId', '==', studentId), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as QuizAttempt);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'quizAttempts');
  }
}

export async function listQuizAttemptsForTeacher(teacherId: string): Promise<QuizAttempt[]> {
  try {
    const q = query(collection(db, 'quizAttempts'), where('teacherId', '==', teacherId), limit(150));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as QuizAttempt);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'quizAttempts');
  }
}

// ------------------------------------------------------------------
// Recordings
// ------------------------------------------------------------------
export async function createRecordingRecord(params: {
  sessionId: string;
  courseId: string;
  courseTitle?: string;
  title: string;
  teacherId: string;
  organizationId?: string;
  status: RecordingStatus;
  storageRef?: string;
}): Promise<RecordingRecord> {
  const id = generateDocId('rec');
  const now = serverTimestamp();
  const payload: RecordingRecord = {
    id,
    sessionId: params.sessionId,
    courseId: params.courseId,
    courseTitle: params.courseTitle ?? '',
    title: params.title.trim().slice(0, 160),
    teacherId: params.teacherId,
    organizationId: params.organizationId ?? '',
    status: params.status,
    storageRef: params.storageRef ?? '',
    durationSeconds: 0,
    publishedToStudents: false,
    startTime: new Date().toISOString(),
    createdAt: now,
    updatedAt: now,
  };
  try {
    await setDoc(doc(db, 'recordings', id), payload);
    return payload;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `recordings/${id}`);
  }
}

export async function listRecordingsForTeacher(teacherId: string): Promise<RecordingRecord[]> {
  try {
    const q = query(collection(db, 'recordings'), where('teacherId', '==', teacherId), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as RecordingRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'recordings');
  }
}

export async function listPublishedRecordingsForCourse(courseId: string): Promise<RecordingRecord[]> {
  try {
    const q = query(
      collection(db, 'recordings'),
      where('courseId', '==', courseId),
      where('publishedToStudents', '==', true),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as RecordingRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'recordings');
  }
}

export async function updateRecording(
  recordingId: string,
  updates: Partial<Pick<RecordingRecord, 'title' | 'publishedToStudents' | 'status' | 'durationSeconds' | 'endTime'>>
): Promise<void> {
  try {
    await updateDoc(doc(db, 'recordings', recordingId), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `recordings/${recordingId}`);
  }
}

export async function deleteRecording(recordingId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'recordings', recordingId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `recordings/${recordingId}`);
  }
}

// ------------------------------------------------------------------
// Notifications, Announcements, Audit Logs & Reports
// ------------------------------------------------------------------
export async function createNotification(params: {
  userId: string;
  senderId: string;
  category: NotificationCategory;
  title: string;
  body: string;
  link?: string;
}): Promise<void> {
  const id = generateDocId('ntf');
  try {
    await setDoc(doc(db, 'notifications', id), {
      id,
      userId: params.userId,
      senderId: params.senderId,
      category: params.category,
      title: params.title.trim().slice(0, 140),
      body: params.body.trim().slice(0, 600),
      link: (params.link ?? '').slice(0, 200),
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `notifications/${id}`);
  }
}

export async function listNotificationsForUser(userId: string): Promise<NotificationItem[]> {
  try {
    const q = query(collection(db, 'notifications'), where('userId', '==', userId), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as NotificationItem);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'notifications');
  }
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notificationId), { read: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `notifications/${notificationId}`);
  }
}

export async function createAnnouncement(params: Omit<Announcement, 'id' | 'createdAt'>): Promise<void> {
  const id = generateDocId('ann');
  try {
    await setDoc(doc(db, 'announcements', id), {
      ...params,
      id,
      title: params.title.trim().slice(0, 160),
      body: params.body.trim().slice(0, 2000),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `announcements/${id}`);
  }
}

export async function writeAuditLog(params: Omit<AuditLog, 'id' | 'createdAt'>): Promise<void> {
  const id = generateDocId('log');
  try {
    await setDoc(doc(db, 'auditLogs', id), {
      ...params,
      id,
      action: params.action.slice(0, 120),
      targetType: params.targetType.slice(0, 60),
      details: (params.details ?? '').slice(0, 600),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `auditLogs/${id}`);
  }
}

export async function listAuditLogs(actorId?: string): Promise<AuditLog[]> {
  try {
    const q = actorId
      ? query(collection(db, 'auditLogs'), where('actorId', '==', actorId), limit(100))
      : query(collection(db, 'auditLogs'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as AuditLog);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'auditLogs');
  }
}

export async function listReports(reporterId?: string): Promise<ReportRecord[]> {
  try {
    const q = reporterId
      ? query(collection(db, 'reports'), where('reporterId', '==', reporterId), limit(50))
      : query(collection(db, 'reports'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ReportRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'reports');
  }
}

export async function submitReport(params: {
  reporterId: string;
  subject: string;
  details: string;
}): Promise<void> {
  const id = generateDocId('rpt');
  const now = serverTimestamp();
  try {
    await setDoc(doc(db, 'reports', id), {
      id,
      reporterId: params.reporterId,
      subject: params.subject.trim().slice(0, 160),
      details: params.details.trim().slice(0, 2000),
      status: 'open',
      createdAt: now,
      updatedAt: now,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `reports/${id}`);
  }
}

export async function updateReportStatus(reportId: string, status: 'open' | 'reviewing' | 'resolved'): Promise<void> {
  try {
    await updateDoc(doc(db, 'reports', reportId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `reports/${reportId}`);
  }
}
