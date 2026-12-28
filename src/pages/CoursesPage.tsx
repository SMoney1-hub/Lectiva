import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Copy,
  Plus,
  Radio,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { ConfirmDialog, useToast } from '../components/Toast';
import {
  addCourseModule,
  createCourse,
  createNotification,
  createSession,
  deleteCourse,
  deleteCourseModule,
  enrollStudent,
  getCourse,
  listClassroomsForTeacher,
  listCourseModules,
  listPublishedCourses,
  listSessionsForCourse,
  listSessionsForTeacher,
  listStudentEnrollments,
  listTeacherCourses,
  listTeacherEnrollments,
  listUsersByRole,
  updateCourse,
  updateEnrollmentStatus,
  updateSessionState,
} from '../lib/firestore-service';
import { DEFAULT_TIMEZONE } from '../lib/domain';
import type { Course, CourseModule, Enrollment, UserProfile } from '../lib/types';

export const CoursesPage: React.FC<{ onNavigate: (path: string) => void; openNew?: boolean; initialCourseId?: string | null }> = ({
  onNavigate,
  openNew,
  initialCourseId,
}) => {
  const { profile } = useAuth();
  const { notify } = useToast();
  const isTeacherLike =
    profile?.role === 'teacher' || profile?.role === 'institution_admin' || profile?.role === 'super_admin';

  const [courses, setCourses] = useState<Course[]>([]);
  const [selectedCourse, setSelectedCourse] = useState<Course | null>(null);
  const [modules, setModules] = useState<CourseModule[]>([]);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [studentsDir, setStudentsDir] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);

  const [showCreate, setShowCreate] = useState(Boolean(openNew));
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [courseCode, setCourseCode] = useState('');
  const [description, setDescription] = useState('');
  const [requireApproval, setRequireApproval] = useState(false);
  const [publishNow, setPublishNow] = useState(true);
  const [saving, setSaving] = useState(false);

  const [modTitle, setModTitle] = useState('');
  const [modSummary, setModSummary] = useState('');
  const [modLesson, setModLesson] = useState('');
  const [studentSearch, setStudentSearch] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Course | null>(null);
  const [launchingLive, setLaunchingLive] = useState(false);

  const loadCourses = async () => {
    if (!profile) return;
    setLoading(true);
    try {
      if (isTeacherLike) {
        const list = profile.role === 'super_admin'
          ? await listPublishedCourses()
          : await listTeacherCourses(profile.uid);
        setCourses(list);
      } else {
        const enr = await listStudentEnrollments(profile.uid);
        const fetched = await Promise.all(
          enr.filter((e) => e.status === 'active').map((e) => getCourse(e.courseId))
        );
        setCourses(fetched.filter((c): c is Course => c !== null));
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load courses.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadCourses();
  }, [profile?.uid]);

  useEffect(() => {
    if (initialCourseId) {
      void openCourseDetail(initialCourseId);
    }
  }, [initialCourseId]);

  const openCourseDetail = async (courseId: string) => {
    const course = courses.find((c) => c.id === courseId) ?? (await getCourse(courseId));
    if (!course) return;
    setSelectedCourse(course);
    try {
      const [mods, enr] = await Promise.all([
        listCourseModules(course.id),
        isTeacherLike && profile ? listTeacherEnrollments(profile.uid) : Promise.resolve([]),
      ]);
      setModules(mods);
      setEnrollments(enr.filter((e) => e.courseId === course.id));
      if (isTeacherLike) {
        const allStudents = await listUsersByRole('student');
        setStudentsDir(allStudents);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not load course details.', 'error');
    }
  };

  const handleCreateCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    try {
      const created = await createCourse({
        title,
        subject,
        courseCode,
        description,
        teacherId: profile.uid,
        teacherName: profile.fullName,
        organizationId: profile.organizationId,
        requireApproval,
        publishImmediately: publishNow,
      });
      notify(`Course "${created.title}" created with join code ${created.joinCode}.`, 'success');
      setShowCreate(false);
      setTitle('');
      setSubject('');
      setCourseCode('');
      setDescription('');
      await loadCourses();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to create course.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAddModule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourse || !modTitle.trim()) return;
    try {
      await addCourseModule({
        courseId: selectedCourse.id,
        title: modTitle,
        summary: modSummary,
        lessonText: modLesson,
        order: modules.length,
      });
      setModTitle('');
      setModSummary('');
      setModLesson('');
      setModules(await listCourseModules(selectedCourse.id));
      notify('Module added.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not add module.', 'error');
    }
  };

  const handleManualEnroll = async (student: UserProfile) => {
    if (!selectedCourse || !profile) return;
    try {
      await enrollStudent({
        courseId: selectedCourse.id,
        courseTitle: selectedCourse.title,
        studentId: student.uid,
        studentName: student.fullName,
        teacherId: profile.uid,
        organizationId: selectedCourse.organizationId,
        method: 'manual',
        status: 'active',
      });
      await createNotification({
        userId: student.uid,
        senderId: profile.uid,
        category: 'enrolment',
        title: `Enrolled in ${selectedCourse.title}`,
        body: `${profile.fullName} enrolled you in ${selectedCourse.title}.`,
        link: `/courses?id=${selectedCourse.id}`,
      });
      const updated = await listTeacherEnrollments(profile.uid);
      setEnrollments(updated.filter((e) => e.courseId === selectedCourse.id));
      notify(`${student.fullName} enrolled.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to enrol student.', 'error');
    }
  };

  const copyInviteLink = (joinCode: string) => {
    const link = `${window.location.origin}/join?code=${joinCode}`;
    void navigator.clipboard.writeText(link);
    notify('Invitation link copied to clipboard.', 'success');
  };

  if (selectedCourse) {
    const matchedStudents = studentsDir.filter(
      (s) =>
        s.fullName.toLowerCase().includes(studentSearch.toLowerCase()) &&
        !enrollments.some((e) => e.studentId === s.uid && e.status === 'active')
    );

    return (
      <div className="space-y-6">
        <button
          type="button"
          onClick={() => setSelectedCourse(null)}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to courses
        </button>

        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="font-mono text-xs text-slate-500">
                {selectedCourse.courseCode} · {selectedCourse.subject} · {selectedCourse.status}
              </p>
              <h2 className="mt-1 text-2xl font-semibold text-slate-900">{selectedCourse.title}</h2>
              {selectedCourse.description && (
                <p className="mt-2 max-w-2xl text-sm text-slate-600 leading-relaxed">{selectedCourse.description}</p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {isTeacherLike ? (
                <>
                  <button
                    type="button"
                    disabled={launchingLive}
                    onClick={() => {
                      if (!profile) return;
                      setLaunchingLive(true);
                      void (async () => {
                        try {
                          const existingSessions = (await listSessionsForTeacher(profile.uid)).filter(
                            (s) => s.courseId === selectedCourse.id
                          );
                          const reusable =
                            existingSessions.find((s) => s.status === 'live') ??
                            existingSessions.find((s) => s.status === 'scheduled');
                          if (reusable) {
                            if (reusable.status === 'scheduled') {
                              await updateSessionState(reusable.id, { status: 'live' });
                            }
                            onNavigate(
                              `/classroom/lobby?sessionId=${encodeURIComponent(reusable.id)}&courseId=${encodeURIComponent(selectedCourse.id)}`
                            );
                            return;
                          }
                          const rooms = await listClassroomsForTeacher(profile.uid);
                          const room = rooms.find((r) => r.courseId === selectedCourse.id);
                          const created = await createSession({
                            courseId: selectedCourse.id,
                            courseTitle: selectedCourse.title,
                            classroomId: room?.id ?? selectedCourse.id,
                            title: `${selectedCourse.title} — Live Class`,
                            description: 'Instant live classroom session',
                            teacherId: profile.uid,
                            teacherName: profile.fullName,
                            organizationId: selectedCourse.organizationId,
                            scheduledStart: new Date().toISOString(),
                            scheduledEnd: new Date(Date.now() + 60 * 60_000).toISOString(),
                            timezone: profile.timezone || DEFAULT_TIMEZONE,
                            recurrence: 'none',
                            autoRecord: room?.defaultAutoRecord ?? false,
                          });
                          await updateSessionState(created.id, { status: 'live' });
                          onNavigate(
                            `/classroom/lobby?sessionId=${encodeURIComponent(created.id)}&courseId=${encodeURIComponent(selectedCourse.id)}`
                          );
                        } catch (err) {
                          notify(err instanceof Error ? err.message : 'Unable to start live classroom.', 'error');
                        } finally {
                          setLaunchingLive(false);
                        }
                      })();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-academic-blue px-4 py-2 text-xs font-medium text-white hover:bg-academic-blue-hover disabled:opacity-60"
                  >
                    <Radio className="h-3.5 w-3.5" />
                    {launchingLive ? 'Starting...' : 'Go Live'}
                  </button>
                  <button
                    type="button"
                    onClick={() => copyInviteLink(selectedCourse.joinCode)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Copy Invite Link ({selectedCourse.joinCode})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const nextStatus = selectedCourse.status === 'published' ? 'draft' : 'published';
                      void updateCourse(selectedCourse.id, { status: nextStatus }).then(() => {
                        setSelectedCourse({ ...selectedCourse, status: nextStatus });
                        notify(`Course marked ${nextStatus}.`, 'success');
                        void loadCourses();
                      });
                    }}
                    className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    {selectedCourse.status === 'published' ? 'Unpublish' : 'Publish'}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={launchingLive}
                  onClick={() => {
                    setLaunchingLive(true);
                    void (async () => {
                      try {
                        const existingSessions = await listSessionsForCourse(selectedCourse.id);
                        const live =
                          existingSessions.find((s) => s.status === 'live') ??
                          existingSessions.find((s) => s.status === 'scheduled');
                        if (!live) {
                          notify('No live or scheduled lecture is open for this course right now.', 'info');
                          return;
                        }
                        onNavigate(
                          `/classroom/lobby?sessionId=${encodeURIComponent(live.id)}&courseId=${encodeURIComponent(selectedCourse.id)}`
                        );
                      } catch (err) {
                        notify(err instanceof Error ? err.message : 'Unable to check live session.', 'error');
                      } finally {
                        setLaunchingLive(false);
                      }
                    })();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-academic-blue px-4 py-2 text-xs font-medium text-white hover:bg-academic-blue-hover disabled:opacity-60"
                >
                  <Radio className="h-3.5 w-3.5" />
                  Join Live Class
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Modules */}
          <section className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Modules &amp; Lessons</h3>
            {modules.length === 0 ? (
              <p className="text-sm text-slate-500">No modules added yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {modules.map((m, idx) => (
                  <div key={m.id} className="py-4 flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {idx + 1}. {m.title}
                      </p>
                      {m.summary && <p className="mt-1 text-xs text-slate-600">{m.summary}</p>}
                      {m.lessonText && (
                        <p className="mt-2 whitespace-pre-line text-sm text-slate-700 leading-relaxed">
                          {m.lessonText}
                        </p>
                      )}
                    </div>
                    {isTeacherLike && (
                      <button
                        type="button"
                        aria-label={`Delete module ${m.title}`}
                        onClick={() => {
                          void deleteCourseModule(selectedCourse.id, m.id).then(async () => {
                            setModules(await listCourseModules(selectedCourse.id));
                            notify('Module removed.', 'success');
                          });
                        }}
                        className="text-slate-400 hover:text-red-700"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {isTeacherLike && (
              <form onSubmit={(e) => void handleAddModule(e)} className="border-t border-slate-200 pt-4 space-y-3">
                <p className="text-xs font-medium text-slate-700">Add new module</p>
                <input
                  type="text"
                  required
                  value={modTitle}
                  onChange={(e) => setModTitle(e.target.value)}
                  placeholder="Module title (e.g., Week 1: Foundations)"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  value={modSummary}
                  onChange={(e) => setModSummary(e.target.value)}
                  placeholder="Short summary (optional)"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <textarea
                  rows={3}
                  value={modLesson}
                  onChange={(e) => setModLesson(e.target.value)}
                  placeholder="Lesson notes or reading guidance (optional)"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Module
                </button>
              </form>
            )}
          </section>

          {/* Enrolments */}
          {isTeacherLike && (
            <section className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6 space-y-5">
              <div>
                <h3 className="text-base font-semibold text-slate-900">Enrolled Students</h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Joining code: <span className="font-mono font-semibold text-slate-900">{selectedCourse.joinCode}</span>
                </p>
              </div>

              {enrollments.length === 0 ? (
                <p className="text-sm text-slate-500">No students enrolled yet.</p>
              ) : (
                <ul className="divide-y divide-slate-100 text-sm">
                  {enrollments.map((enr) => (
                    <li key={enr.id} className="flex items-center justify-between gap-2 py-2.5">
                      <div>
                        <p className="font-medium text-slate-900">{enr.studentName || enr.studentId}</p>
                        <p className="text-xs text-slate-500 capitalize">
                          {enr.status} · {enr.method.replace('_', ' ')}
                        </p>
                      </div>
                      <select
                        value={enr.status}
                        onChange={(e) => {
                          const st = e.target.value as Enrollment['status'];
                          void updateEnrollmentStatus(enr.id, st).then(() => {
                            setEnrollments((prev) => prev.map((x) => (x.id === enr.id ? { ...x, status: st } : x)));
                            notify('Enrolment status updated.', 'success');
                          });
                        }}
                        className="rounded border border-slate-300 px-2 py-1 text-xs"
                      >
                        <option value="pending">Pending</option>
                        <option value="active">Active</option>
                        <option value="removed">Removed</option>
                      </select>
                    </li>
                  ))}
                </ul>
              )}

              <div className="border-t border-slate-200 pt-4 space-y-2.5">
                <p className="text-xs font-medium text-slate-700">Manually enrol student</p>
                <input
                  type="search"
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  placeholder="Search registered students..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <div className="max-h-40 overflow-y-auto divide-y divide-slate-100">
                  {matchedStudents.slice(0, 6).map((s) => (
                    <div key={s.uid} className="flex items-center justify-between py-2 text-xs">
                      <span className="font-medium text-slate-800">{s.fullName}</span>
                      <button
                        type="button"
                        onClick={() => void handleManualEnroll(s)}
                        className="inline-flex items-center gap-1 font-medium text-academic-blue hover:underline"
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                        Enrol
                      </button>
                    </div>
                  ))}
                  {matchedStudents.length === 0 && (
                    <p className="py-2 text-xs text-slate-400">No matching unenrolled students found.</p>
                  )}
                </div>
              </div>
            </section>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-slate-600">
          {isTeacherLike
            ? 'Create courses, structure modules, and invite students with codes or links.'
            : 'Courses you are currently enrolled in.'}
        </p>
        {isTeacherLike ? (
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-academic-blue px-4 py-2 text-sm font-medium text-white hover:bg-academic-blue-hover"
          >
            <Plus className="h-4 w-4" />
            New Course
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onNavigate('/join')}
            className="rounded-lg bg-academic-blue px-4 py-2 text-sm font-medium text-white"
          >
            Join with Code
          </button>
        )}
      </div>

      {showCreate && isTeacherLike && (
        <form onSubmit={(e) => void handleCreateCourse(e)} className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <h3 className="text-base font-semibold text-slate-900">Create a course</h3>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label htmlFor="crs-title" className="block text-xs font-medium text-slate-700">Course title</label>
              <input
                id="crs-title"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Introduction to Algorithms"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="crs-code" className="block text-xs font-medium text-slate-700">Course code</label>
              <input
                id="crs-code"
                required
                value={courseCode}
                onChange={(e) => setCourseCode(e.target.value)}
                placeholder="CSC201"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono uppercase"
              />
            </div>
          </div>
          <div>
            <label htmlFor="crs-subject" className="block text-xs font-medium text-slate-700">Subject / Department</label>
            <input
              id="crs-subject"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Computer Science"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="crs-desc" className="block text-xs font-medium text-slate-700">Description</label>
            <textarea
              id="crs-desc"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Outline learning objectives and course expectations."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex flex-wrap gap-6 text-xs text-slate-700">
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={publishNow} onChange={(e) => setPublishNow(e.target.checked)} />
              Publish immediately
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={requireApproval} onChange={(e) => setRequireApproval(e.target.checked)} />
              Require teacher approval for self-enrolment
            </label>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-academic-blue px-4 py-2 text-sm font-medium text-white hover:bg-academic-blue-hover disabled:opacity-60"
            >
              {saving ? 'Creating...' : 'Create Course'}
            </button>
            <button type="button" onClick={() => setShowCreate(false)} className="text-sm text-slate-600 hover:text-slate-900">
              Cancel
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-44 rounded-xl border border-slate-200 bg-white animate-pulse" />
          ))}
        </div>
      ) : courses.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-12 text-center">
          <BookOpen className="mx-auto h-8 w-8 text-slate-300" />
          <h3 className="mt-3 text-base font-semibold text-slate-900">No courses yet</h3>
          <p className="mt-1 text-sm text-slate-600">
            {isTeacherLike ? 'Create your first course to start scheduling lectures and enrolling students.' : 'Use a course joining code from your teacher to get started.'}
          </p>
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {courses.map((c) => (
            <article key={c.id} className="rounded-xl border border-slate-200 bg-white p-6 flex flex-col">
              <p className="font-mono text-xs text-slate-500">
                {c.courseCode} · {c.subject} · {c.status}
              </p>
              <h3 className="mt-2 text-base font-semibold text-slate-900">{c.title}</h3>
              <p className="mt-1.5 flex-1 text-sm text-slate-600 line-clamp-2">
                {c.description || 'No description provided yet.'}
              </p>
              <div className="mt-4 pt-4 border-t border-slate-100 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => void openCourseDetail(c.id)}
                  className="text-sm font-medium text-academic-blue hover:underline"
                >
                  Open Course
                </button>
                {isTeacherLike && (
                  <button
                    type="button"
                    aria-label={`Delete ${c.title}`}
                    onClick={() => setDeleteTarget(c)}
                    className="text-slate-400 hover:text-red-700"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete course?"
        description={`This permanently removes "${deleteTarget?.title}" and disables its joining code. Enrolled records will lose access.`}
        confirmLabel="Delete Course"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (!deleteTarget) return;
          void deleteCourse(deleteTarget.id, deleteTarget.joinCode).then(() => {
            notify('Course deleted.', 'success');
            setDeleteTarget(null);
            void loadCourses();
          });
        }}
      />
    </div>
  );
};
