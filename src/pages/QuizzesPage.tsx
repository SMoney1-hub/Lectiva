import React, { useCallback, useEffect, useState } from 'react';
import { Clock, HelpCircle, Play, Plus, Trash2, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../components/Toast';
import {
  createQuizWithQuestions,
  listPublishedQuizzesForCourse,
  listQuizAttemptsForStudent,
  listQuizAttemptsForTeacher,
  listQuizQuestions,
  listQuizzesForTeacher,
  listStudentEnrollments,
  listTeacherCourses,
  saveQuizAttempt,
} from '../lib/firestore-service';
import { formatDuration, gradeQuizAttempt } from '../lib/domain';
import type { Course, QuestionType, Quiz, QuizAttempt, QuizQuestion } from '../lib/types';

interface DraftQuestion {
  type: QuestionType;
  prompt: string;
  optionsText: string;
  correctAnswer: string;
  marks: number;
}

export const QuizzesPage: React.FC = () => {
  const { profile } = useAuth();
  const { notify: toast } = useToast();
  const isTeacher = profile?.role === 'teacher' || profile?.role === 'institution_admin' || profile?.role === 'super_admin';

  const [courses, setCourses] = useState<Course[]>([]);
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [attempts, setAttempts] = useState<QuizAttempt[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);

  const [courseId, setCourseId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [timeLimitMinutes, setTimeLimitMinutes] = useState(15);
  const [published, setPublished] = useState(true);
  const [questions, setQuestions] = useState<DraftQuestion[]>([
    { type: 'mcq', prompt: '', optionsText: 'Option A\nOption B\nOption C\nOption D', correctAnswer: 'Option A', marks: 5 },
  ]);
  const [submitting, setSubmitting] = useState(false);

  // Student quiz player
  const [activeQuiz, setActiveQuiz] = useState<Quiz | null>(null);
  const [activeQuestions, setActiveQuestions] = useState<QuizQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [attemptResult, setAttemptResult] = useState<QuizAttempt | null>(null);

  const loadData = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    try {
      if (isTeacher) {
        const [crs, qzs, atts] = await Promise.all([
          listTeacherCourses(profile.uid),
          listQuizzesForTeacher(profile.uid),
          listQuizAttemptsForTeacher(profile.uid),
        ]);
        setCourses(crs);
        setQuizzes(qzs);
        setAttempts(atts);
        if (crs.length > 0 && !courseId) setCourseId(crs[0].id);
      } else {
        const [enrollments, myAtts] = await Promise.all([
          listStudentEnrollments(profile.uid),
          listQuizAttemptsForStudent(profile.uid),
        ]);
        const activeIds = enrollments.filter((e) => e.status === 'active').map((e) => e.courseId);
        const groups = await Promise.all(activeIds.map((id) => listPublishedQuizzesForCourse(id)));
        setQuizzes(groups.flat());
        setAttempts(myAtts);
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to load quizzes.', 'error');
    } finally {
      setLoading(false);
    }
  }, [profile, isTeacher, courseId, toast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const finishQuizAttempt = useCallback(async () => {
    if (!profile || !activeQuiz) return;
    const result = gradeQuizAttempt(activeQuestions, answers);
    try {
      const saved = await saveQuizAttempt({
        quizId: activeQuiz.id,
        courseId: activeQuiz.courseId,
        studentId: profile.uid,
        studentName: profile.fullName,
        teacherId: activeQuiz.teacherId,
        score: result.score,
        totalMarks: result.totalMarks,
        percentage: result.percentage,
        needsManualReview: result.needsManualReview,
      });
      setAttemptResult(saved);
      setActiveQuiz(null);
      await loadData();
      toast(`Quiz submitted: ${result.score}/${result.totalMarks} (${result.percentage}%).`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to save quiz attempt.', 'error');
    }
  }, [profile, activeQuiz, activeQuestions, answers, loadData, toast]);

  useEffect(() => {
    if (!activeQuiz || secondsLeft <= 0) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          void finishQuizAttempt();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeQuiz, secondsLeft, finishQuizAttempt]);

  const handleStartQuiz = async (quiz: Quiz) => {
    try {
      const qs = await listQuizQuestions(quiz.id);
      if (qs.length === 0) {
        toast('This quiz has no questions yet.', 'error');
        return;
      }
      setActiveQuestions(qs);
      setAnswers({});
      setSecondsLeft(Math.max(60, quiz.timeLimitMinutes * 60));
      setAttemptResult(null);
      setActiveQuiz(quiz);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not start quiz.', 'error');
    }
  };

  const handleCreateQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !courseId || !title.trim()) return;
    const validQs = questions.filter((q) => q.prompt.trim() && q.correctAnswer.trim());
    if (validQs.length === 0) {
      toast('Add at least one complete question with a correct answer.', 'error');
      return;
    }
    const course = courses.find((c) => c.id === courseId);
    setSubmitting(true);
    try {
      await createQuizWithQuestions({
        quiz: {
          courseId,
          courseTitle: course?.title ?? '',
          title: title.trim(),
          description: description.trim(),
          timeLimitMinutes: Math.max(1, Math.min(180, timeLimitMinutes)),
          published,
          teacherId: profile.uid,
          organizationId: course?.organizationId ?? '',
        },
        questions: validQs.map((q) => ({
          type: q.type,
          prompt: q.prompt.trim(),
          options:
            q.type === 'mcq'
              ? q.optionsText.split('\n').map((s) => s.trim()).filter(Boolean)
              : q.type === 'true_false'
              ? ['True', 'False']
              : [],
          correctAnswer: q.correctAnswer.trim(),
          marks: Math.max(1, q.marks),
        })),
      });
      toast('Quiz saved.', 'success');
      setTitle('');
      setDescription('');
      setShowCreate(false);
      await loadData();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not create quiz.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Quizzes & Auto-Grading</h2>
          <p className="text-sm text-slate-600 mt-1">
            Timed multiple-choice, true/false, and short-answer assessments with automatic scoring.
          </p>
        </div>
        {isTeacher && (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-academic-blue px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-900"
          >
            <Plus className="h-4 w-4" />
            Create Quiz
          </button>
        )}
      </div>

      {attemptResult && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5">
          <p className="text-sm font-semibold text-emerald-900">
            Latest Result: {attemptResult.score}/{attemptResult.totalMarks} ({attemptResult.percentage}%)
          </p>
          {attemptResult.needsManualReview && (
            <p className="mt-1 text-xs text-emerald-800">
              One or more short-answer responses are flagged for instructor review.
            </p>
          )}
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading quizzes...
        </div>
      ) : quizzes.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
          <HelpCircle className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-3 text-sm font-medium text-slate-900">No quizzes available</p>
          <p className="mt-1 text-xs text-slate-500">
            {isTeacher ? 'Build your first timed quiz to assess learner comprehension.' : 'Published course quizzes will appear here.'}
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {quizzes.map((qz) => {
            const qzAttempts = attempts.filter((a) => a.quizId === qz.id);
            const best = qzAttempts.length > 0 ? Math.max(...qzAttempts.map((a) => a.percentage)) : null;

            return (
              <article key={qz.id} className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-academic-blue">{qz.courseTitle || 'Course'}</span>
                    <span className="font-mono text-slate-500 tabular-nums">
                      {qz.timeLimitMinutes} min · {qz.totalMarks} marks
                    </span>
                  </div>
                  <h3 className="mt-1.5 text-base font-semibold text-slate-900">{qz.title}</h3>
                  {qz.description && <p className="mt-1 text-xs text-slate-600">{qz.description}</p>}
                </div>

                <div className="flex items-center justify-between border-t border-slate-100 pt-3">
                  <span className="text-xs text-slate-500 tabular-nums">
                    {isTeacher
                      ? `${qzAttempts.length} attempt${qzAttempts.length === 1 ? '' : 's'} · ${qz.published ? 'Published' : 'Draft'}`
                      : best !== null
                      ? `Best score: ${best}%`
                      : 'Not attempted yet'}
                  </span>
                  {!isTeacher && (
                    <button
                      type="button"
                      onClick={() => void handleStartQuiz(qz)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-academic-blue px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-900"
                    >
                      <Play className="h-3.5 w-3.5" />
                      {qzAttempts.length > 0 ? 'Retake Quiz' : 'Start Quiz'}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {isTeacher && attempts.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
          <div className="border-b border-slate-200 px-5 py-3.5">
            <h3 className="text-sm font-semibold text-slate-900">Recent Student Attempts</h3>
          </div>
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-5 py-3">Student</th>
                <th className="px-5 py-3">Score</th>
                <th className="px-5 py-3">Percent</th>
                <th className="px-5 py-3">Review</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {attempts.map((a) => (
                <tr key={a.id}>
                  <td className="px-5 py-3 font-medium text-slate-900">{a.studentName || a.studentId}</td>
                  <td className="px-5 py-3 font-mono tabular-nums">
                    {a.score}/{a.totalMarks}
                  </td>
                  <td className="px-5 py-3 font-mono tabular-nums">{a.percentage}%</td>
                  <td className="px-5 py-3 text-slate-600">
                    {a.needsManualReview ? 'Needs review' : 'Auto-graded'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {/* Teacher Create Quiz Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="sticky top-0 flex items-center justify-between border-b border-slate-200 bg-white px-6 py-4">
              <h3 className="text-base font-semibold text-slate-900">Create Timed Quiz</h3>
              <button type="button" onClick={() => setShowCreate(false)} className="text-slate-400 hover:text-slate-700">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={(e) => void handleCreateQuiz(e)} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                  <label className="block text-xs font-medium text-slate-700 mb-1">Time Limit (minutes)</label>
                  <input
                    type="number"
                    min={1}
                    max={180}
                    value={timeLimitMinutes}
                    onChange={(e) => setTimeLimitMinutes(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Quiz Title</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                  placeholder="e.g. Module 2 Checkpoint"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="space-y-3 border-t border-slate-200 pt-4">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-600">Questions</h4>
                  <button
                    type="button"
                    onClick={() =>
                      setQuestions((prev) => [
                        ...prev,
                        { type: 'mcq', prompt: '', optionsText: 'Option A\nOption B\nOption C\nOption D', correctAnswer: 'Option A', marks: 5 },
                      ])
                    }
                    className="text-xs font-medium text-academic-blue hover:underline"
                  >
                    + Add Question
                  </button>
                </div>

                {questions.map((q, idx) => (
                  <div key={idx} className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-700">Question {idx + 1}</span>
                      {questions.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setQuestions((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-red-600 hover:text-red-800"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <select
                        value={q.type}
                        onChange={(e) => {
                          const val = e.target.value as QuestionType;
                          setQuestions((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? {
                                    ...item,
                                    type: val,
                                    correctAnswer: val === 'true_false' ? 'True' : item.correctAnswer,
                                  }
                                : item
                            )
                          );
                        }}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      >
                        <option value="mcq">Multiple Choice</option>
                        <option value="true_false">True / False</option>
                        <option value="short_answer">Short Answer</option>
                      </select>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={q.marks}
                        onChange={(e) =>
                          setQuestions((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, marks: Number(e.target.value) } : item))
                          )
                        }
                        placeholder="Marks"
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs tabular-nums"
                      />
                      <input
                        type="text"
                        value={q.correctAnswer}
                        onChange={(e) =>
                          setQuestions((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, correctAnswer: e.target.value } : item))
                          )
                        }
                        placeholder="Exact correct answer"
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <input
                      type="text"
                      value={q.prompt}
                      onChange={(e) =>
                        setQuestions((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, prompt: e.target.value } : item))
                        )
                      }
                      placeholder="Question prompt"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    />
                    {q.type === 'mcq' && (
                      <textarea
                        rows={2}
                        value={q.optionsText}
                        onChange={(e) =>
                          setQuestions((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, optionsText: e.target.value } : item))
                          )
                        }
                        placeholder="One option per line"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                      />
                    )}
                  </div>
                ))}
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={published}
                  onChange={(e) => setPublished(e.target.checked)}
                  className="rounded border-slate-300 text-academic-blue"
                />
                Publish immediately to enrolled students
              </label>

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
                  {submitting ? 'Saving...' : 'Save Quiz'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Student Timed Quiz Player */}
      {activeQuiz && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="sticky top-0 flex items-center justify-between border-b border-slate-200 bg-white px-6 py-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900">{activeQuiz.title}</h3>
                <p className="text-xs text-slate-500">{activeQuestions.length} questions</p>
              </div>
              <div className="inline-flex items-center gap-1.5 font-mono text-sm font-semibold text-academic-blue tabular-nums">
                <Clock className="h-4 w-4" />
                {formatDuration(secondsLeft)}
              </div>
            </div>
            <div className="p-6 space-y-5">
              {activeQuestions.map((q, idx) => (
                <div key={q.id} className="space-y-2 border-b border-slate-100 pb-4 last:border-b-0">
                  <p className="text-sm font-medium text-slate-900">
                    {idx + 1}. {q.prompt}{' '}
                    <span className="text-xs font-normal text-slate-500">({q.marks} marks)</span>
                  </p>
                  {q.type === 'short_answer' ? (
                    <input
                      type="text"
                      value={answers[q.id] ?? ''}
                      onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                      placeholder="Type your answer..."
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  ) : (
                    <div className="space-y-1.5">
                      {(q.options && q.options.length > 0 ? q.options : ['True', 'False']).map((opt) => (
                        <label
                          key={opt}
                          className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-sm transition-colors ${
                            answers[q.id] === opt
                              ? 'border-academic-blue bg-blue-50 text-academic-blue'
                              : 'border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <input
                            type="radio"
                            name={`q_${q.id}`}
                            checked={answers[q.id] === opt}
                            onChange={() => setAnswers((prev) => ({ ...prev, [q.id]: opt }))}
                            className="text-academic-blue"
                          />
                          {opt}
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              ))}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setActiveQuiz(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Exit
                </button>
                <button
                  type="button"
                  onClick={() => void finishQuizAttempt()}
                  className="rounded-lg bg-academic-blue px-4 py-2 text-sm font-medium text-white hover:bg-blue-900"
                >
                  Submit Quiz
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
