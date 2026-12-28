import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ClipboardCheck, ExternalLink, Plus, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../components/Toast';
import {
  createAssignment,
  gradeSubmission,
  listAssignmentsForCourse,
  listAssignmentsForTeacher,
  listStudentEnrollments,
  listSubmissionsForStudent,
  listSubmissionsForTeacher,
  listTeacherCourses,
  submitAssignment,
} from '../lib/firestore-service';
import { formatInTimezone, isSafeExternalUrl } from '../lib/domain';
import type { Assignment, Course, Submission, SubmissionType } from '../lib/types';

export const AssignmentsPage: React.FC = () => {
  const { profile } = useAuth();
  const { notify: toast } = useToast();
  const isTeacher = profile?.role === 'teacher' || profile?.role === 'institution_admin' || profile?.role === 'super_admin';

  const [courses, setCourses] = useState<Course[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);

  const [courseId, setCourseId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dueDateLocal, setDueDateLocal] = useState(() => {
    const d = new Date(Date.now() + 7 * 86400_000);
    return d.toISOString().slice(0, 16);
  });
  const [maxMarks, setMaxMarks] = useState(100);
  const [submissionType, setSubmissionType] = useState<SubmissionType>('both');
  const [submitting, setSubmitting] = useState(false);

  const [activeAssignment, setActiveAssignment] = useState<Assignment | null>(null);
  const [writtenAnswer, setWrittenAnswer] = useState('');
  const [fileUrl, setFileUrl] = useState('');

  const [gradingTarget, setGradingTarget] = useState<Submission | null>(null);
  const [marksAwarded, setMarksAwarded] = useState(0);
  const [feedback, setFeedback] = useState('');

  const loadData = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    try {
      if (isTeacher) {
        const [crs, asgs, subs] = await Promise.all([
          listTeacherCourses(profile.uid),
          listAssignmentsForTeacher(profile.uid),
          listSubmissionsForTeacher(profile.uid),
        ]);
        setCourses(crs);
        setAssignments(asgs);
        setSubmissions(subs);
        if (crs.length > 0 && !courseId) setCourseId(crs[0].id);
      } else {
        const [enrollments, mySubs] = await Promise.all([
          listStudentEnrollments(profile.uid),
          listSubmissionsForStudent(profile.uid),
        ]);
        const activeIds = enrollments.filter((e) => e.status === 'active').map((e) => e.courseId);
        const groups = await Promise.all(activeIds.map((id) => listAssignmentsForCourse(id)));
        setAssignments(groups.flat());
        setSubmissions(mySubs);
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to load assignments.', 'error');
    } finally {
      setLoading(false);
    }
  }, [profile, isTeacher, courseId, toast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !courseId || !title.trim()) return;
    const course = courses.find((c) => c.id === courseId);
    setSubmitting(true);
    try {
      await createAssignment({
        courseId,
        courseTitle: course?.title ?? '',
        title: title.trim(),
        description: description.trim(),
        instructions: description.trim(),
        dueDate: new Date(dueDateLocal).toISOString(),
        maxMarks: Math.max(1, Math.min(1000, maxMarks)),
        submissionType,
        teacherId: profile.uid,
        organizationId: course?.organizationId ?? '',
      });
      toast('Assignment created.', 'success');
      setTitle('');
      setDescription('');
      setShowCreate(false);
      await loadData();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not create assignment.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStudentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !activeAssignment) return;
    if (fileUrl.trim() && !isSafeExternalUrl(fileUrl)) {
      toast('Please enter a valid http:// or https:// file link.', 'error');
      return;
    }
    if (!writtenAnswer.trim() && !fileUrl.trim()) {
      toast('Provide a written answer or attach a submission link.', 'error');
      return;
    }
    const isLate = Date.now() > Date.parse(activeAssignment.dueDate);
    setSubmitting(true);
    try {
      await submitAssignment({
        assignmentId: activeAssignment.id,
        courseId: activeAssignment.courseId,
        studentId: profile.uid,
        studentName: profile.fullName,
        teacherId: activeAssignment.teacherId,
        writtenAnswer: writtenAnswer.trim(),
        fileUrl: fileUrl.trim(),
        isLate,
      });
      toast(isLate ? 'Submitted (marked late).' : 'Assignment submitted.', 'success');
      setActiveAssignment(null);
      setWrittenAnswer('');
      setFileUrl('');
      await loadData();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not submit assignment.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGradeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gradingTarget) return;
    setSubmitting(true);
    try {
      await gradeSubmission({
        submissionId: gradingTarget.id,
        marksAwarded,
        feedback: feedback.trim(),
      });
      toast('Grade and feedback returned to student.', 'success');
      setGradingTarget(null);
      await loadData();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not save grade.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Assignments & Grading</h2>
          <p className="text-sm text-slate-600 mt-1">
            {isTeacher
              ? 'Create coursework, track late flags, and return grades with feedback.'
              : 'Review deadlines, submit coursework, and view instructor feedback.'}
          </p>
        </div>
        {isTeacher && (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-academic-blue px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-900"
          >
            <Plus className="h-4 w-4" />
            New Assignment
          </button>
        )}
      </div>

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading assignments...
        </div>
      ) : assignments.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
          <ClipboardCheck className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-3 text-sm font-medium text-slate-900">No assignments yet</p>
          <p className="mt-1 text-xs text-slate-500">
            {isTeacher ? 'Create an assignment for any active course.' : 'No assignments have been posted for your courses.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {assignments.map((asg) => {
            const asgSubs = submissions.filter((s) => s.assignmentId === asg.id);
            const mySub = !isTeacher ? asgSubs[0] : undefined;
            const pastDue = Date.now() > Date.parse(asg.dueDate);

            return (
              <article key={asg.id} className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="p-5 flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      <span className="font-semibold text-academic-blue">{asg.courseTitle || 'Course'}</span>
                      <span className={pastDue ? 'text-red-700 font-medium' : 'text-slate-500'}>
                        Due {formatInTimezone(asg.dueDate, profile?.timezone)}
                      </span>
                      <span className="font-mono text-slate-600 tabular-nums">{asg.maxMarks} marks</span>
                    </div>
                    <h3 className="mt-1.5 text-base font-semibold text-slate-900">{asg.title}</h3>
                    {asg.description && <p className="mt-1.5 text-sm text-slate-600">{asg.description}</p>}
                  </div>

                  {!isTeacher && (
                    <div className="shrink-0 text-right">
                      {mySub ? (
                        <div className="space-y-1">
                          <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {mySub.status === 'returned'
                              ? `Graded: ${mySub.marksAwarded ?? 0}/${asg.maxMarks}`
                              : mySub.status === 'late'
                              ? 'Submitted (Late)'
                              : 'Submitted'}
                          </p>
                          {mySub.feedback && (
                            <p className="text-xs text-slate-600 max-w-xs">Feedback: {mySub.feedback}</p>
                          )}
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveAssignment(asg);
                            setWrittenAnswer('');
                            setFileUrl('');
                          }}
                          className="rounded-lg bg-academic-blue px-4 py-2 text-xs font-medium text-white hover:bg-blue-900"
                        >
                          Submit Work
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {isTeacher && (
                  <div className="border-t border-slate-200 bg-slate-50 px-5 py-3">
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-700 mb-2">
                      <span>Submissions ({asgSubs.length})</span>
                    </div>
                    {asgSubs.length === 0 ? (
                      <p className="text-xs text-slate-500">No student submissions yet.</p>
                    ) : (
                      <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
                        {asgSubs.map((sub) => (
                          <div key={sub.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs">
                            <div className="min-w-0 flex-1">
                              <span className="font-semibold text-slate-900">{sub.studentName || sub.studentId}</span>
                              <span className="ml-2 uppercase text-[11px] font-medium text-slate-500">
                                {sub.status}
                              </span>
                              {sub.writtenAnswer && (
                                <p className="mt-1 text-slate-600 line-clamp-2">{sub.writtenAnswer}</p>
                              )}
                              {sub.fileUrl && isSafeExternalUrl(sub.fileUrl) && (
                                <a
                                  href={sub.fileUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="mt-1 inline-flex items-center gap-1 text-academic-blue hover:underline"
                                >
                                  <ExternalLink className="h-3 w-3" />
                                  Open attachment
                                </a>
                              )}
                            </div>
                            <div className="flex items-center gap-3">
                              {sub.status === 'returned' && (
                                <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                                  {sub.marksAwarded ?? 0}/{asg.maxMarks}
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setGradingTarget(sub);
                                  setMarksAwarded(sub.marksAwarded ?? 0);
                                  setFeedback(sub.feedback ?? '');
                                }}
                                className="rounded-lg border border-slate-200 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
                              >
                                {sub.status === 'returned' ? 'Edit Grade' : 'Grade'}
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h3 className="text-base font-semibold text-slate-900">Create Assignment</h3>
              <button type="button" onClick={() => setShowCreate(false)} className="text-slate-400 hover:text-slate-700">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={(e) => void handleCreate(e)} className="p-6 space-y-4">
              {courses.length === 0 ? (
                <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
                  Create a course first before creating assignments.
                </p>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Course</label>
                    <select
                      value={courseId}
                      onChange={(e) => setCourseId(e.target.value)}
                      required
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    >
                      {courses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Title</label>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      required
                      placeholder="e.g. Case Study Analysis"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Instructions</label>
                    <textarea
                      rows={3}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      required
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-1">
                      <label className="block text-xs font-medium text-slate-700 mb-1">Max Marks</label>
                      <input
                        type="number"
                        min={1}
                        max={1000}
                        value={maxMarks}
                        onChange={(e) => setMaxMarks(Number(e.target.value))}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-slate-700 mb-1">Due Date</label>
                      <input
                        type="datetime-local"
                        value={dueDateLocal}
                        onChange={(e) => setDueDateLocal(e.target.value)}
                        required
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Submission Format</label>
                    <select
                      value={submissionType}
                      onChange={(e) => setSubmissionType(e.target.value as SubmissionType)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    >
                      <option value="both">Written answer or link</option>
                      <option value="written">Written answer only</option>
                      <option value="file_link">File link only</option>
                    </select>
                  </div>
                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setShowCreate(false)}
                      className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="rounded-lg bg-academic-blue px-4 py-2 text-sm font-medium text-white hover:bg-blue-900 disabled:opacity-60"
                    >
                      {submitting ? 'Creating...' : 'Create Assignment'}
                    </button>
                  </div>
                </>
              )}
            </form>
          </div>
        </div>
      )}

      {activeAssignment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h3 className="text-base font-semibold text-slate-900">Submit: {activeAssignment.title}</h3>
              <button type="button" onClick={() => setActiveAssignment(null)} className="text-slate-400 hover:text-slate-700">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={(e) => void handleStudentSubmit(e)} className="p-6 space-y-4">
              {activeAssignment.submissionType !== 'file_link' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Written Answer</label>
                  <textarea
                    rows={5}
                    value={writtenAnswer}
                    onChange={(e) => setWrittenAnswer(e.target.value)}
                    placeholder="Type your response here..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              )}
              {activeAssignment.submissionType !== 'written' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Document / Project Link (HTTPS)</label>
                  <input
                    type="url"
                    value={fileUrl}
                    onChange={(e) => setFileUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setActiveAssignment(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-academic-blue px-4 py-2 text-sm font-medium text-white hover:bg-blue-900 disabled:opacity-60"
                >
                  {submitting ? 'Submitting...' : 'Submit Assignment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {gradingTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Grade Submission</h3>
            <p className="text-xs text-slate-600">{gradingTarget.studentName || gradingTarget.studentId}</p>
            <form onSubmit={(e) => void handleGradeSubmit(e)} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Marks Awarded</label>
                <input
                  type="number"
                  min={0}
                  value={marksAwarded}
                  onChange={(e) => setMarksAwarded(Number(e.target.value))}
                  required
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Feedback</label>
                <textarea
                  rows={3}
                  value={feedback}
                  onChange={(e) => setFeedback(e.target.value)}
                  placeholder="Share constructive comments..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setGradingTarget(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-academic-blue px-4 py-2 text-sm font-medium text-white hover:bg-blue-900 disabled:opacity-60"
                >
                  Return Grade
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
