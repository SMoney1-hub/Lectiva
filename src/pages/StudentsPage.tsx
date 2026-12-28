import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Search, UserPlus, Users, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../components/Toast';
import {
  enrollStudent,
  inviteOrgMember,
  listMembershipsForOrg,
  listTeacherCourses,
  listTeacherEnrollments,
  listUsersByRole,
  updateEnrollmentStatus,
} from '../lib/firestore-service';
import type { Course, Enrollment, EnrollmentStatus, Membership, UserProfile } from '../lib/types';

export const StudentsPage: React.FC<{ view?: 'students' | 'teachers' }> = ({ view = 'students' }) => {
  const { profile } = useAuth();
  const { notify: toast } = useToast();
  const isInstitutionAdmin = profile?.role === 'institution_admin';
  const showTeachersView = view === 'teachers' && isInstitutionAdmin;

  const [courses, setCourses] = useState<Course[]>([]);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [directoryUsers, setDirectoryUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | EnrollmentStatus>('all');
  const [showEnrollModal, setShowEnrollModal] = useState(false);

  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState<'teacher' | 'student'>(showTeachersView ? 'teacher' : 'student');
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    try {
      const [crs, enrs, users] = await Promise.all([
        listTeacherCourses(profile.uid),
        listTeacherEnrollments(profile.uid),
        listUsersByRole(showTeachersView ? 'teacher' : 'student'),
      ]);
      setCourses(crs);
      setEnrollments(enrs);
      setDirectoryUsers(users);
      if (crs.length > 0 && !selectedCourseId) setSelectedCourseId(crs[0].id);
      if (isInstitutionAdmin && profile.organizationId) {
        setMemberships(await listMembershipsForOrg(profile.organizationId));
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to load directory.', 'error');
    } finally {
      setLoading(false);
    }
  }, [profile, isInstitutionAdmin, showTeachersView, selectedCourseId, toast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredEnrollments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enrollments.filter((e) => {
      if (statusFilter !== 'all' && e.status !== statusFilter) return false;
      if (
        q &&
        !(e.studentName ?? '').toLowerCase().includes(q) &&
        !(e.courseTitle ?? '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [enrollments, search, statusFilter]);

  const handleEnrollmentAction = async (enr: Enrollment, next: EnrollmentStatus) => {
    try {
      await updateEnrollmentStatus(enr.id, next);
      setEnrollments((prev) => prev.map((item) => (item.id === enr.id ? { ...item, status: next } : item)));
      toast(`Enrolment updated to ${next}.`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update enrolment.', 'error');
    }
  };

  const handleManualEnroll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSubmitting(true);
    try {
      if (showTeachersView && isInstitutionAdmin && profile.organizationId) {
        const fakeUserId = selectedStudentId || `inv_${Date.now().toString(36)}`;
        await inviteOrgMember({
          organizationId: profile.organizationId,
          userId: fakeUserId,
          userName: inviteName.trim() || 'Invited Educator',
          userEmail: inviteEmail.trim(),
          role: inviteRole,
        });
        toast('Invitation recorded in organisation directory.', 'success');
      } else {
        const course = courses.find((c) => c.id === selectedCourseId);
        const student = directoryUsers.find((u) => u.uid === selectedStudentId);
        if (!course || !student) {
          toast('Select both a course and a registered learner.', 'error');
          setSubmitting(false);
          return;
        }
        await enrollStudent({
          courseId: course.id,
          courseTitle: course.title,
          studentId: student.uid,
          studentName: student.fullName,
          teacherId: profile.uid,
          organizationId: course.organizationId,
          method: 'manual',
          status: 'active',
        });
        toast(`${student.fullName} enrolled in ${course.title}.`, 'success');
      }
      setShowEnrollModal(false);
      setInviteEmail('');
      setInviteName('');
      await loadData();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Action failed.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">
            {showTeachersView ? 'Institution Educators' : 'Students & Enrolments'}
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            {showTeachersView
              ? 'Manage educators belonging to your institution workspace.'
              : 'Approve pending join requests, enrol students manually, and manage course rosters.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowEnrollModal(true)}
          className="inline-flex items-center gap-2 rounded-lg bg-academic-blue px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-900"
        >
          <UserPlus className="h-4 w-4" />
          {showTeachersView ? 'Invite Educator' : 'Enrol Student'}
        </button>
      </div>

      {showTeachersView && isInstitutionAdmin ? (
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
          {memberships.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No organisation members found yet. Invite educators to begin.
            </div>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3">Name</th>
                  <th className="px-5 py-3">Email</th>
                  <th className="px-5 py-3">Role</th>
                  <th className="px-5 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {memberships.map((m) => (
                  <tr key={m.id}>
                    <td className="px-5 py-3 font-medium text-slate-900">{m.userName || m.userId}</td>
                    <td className="px-5 py-3 text-slate-600">{m.userEmail || '—'}</td>
                    <td className="px-5 py-3 uppercase font-mono text-slate-600">{m.role.replace('_', ' ')}</td>
                    <td className="px-5 py-3 capitalize font-medium text-academic-blue">{m.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search student or course..."
                className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm focus:border-academic-blue focus:outline-none"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | EnrollmentStatus)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="all">All statuses</option>
              <option value="pending">Pending approval</option>
              <option value="active">Active</option>
              <option value="removed">Removed</option>
            </select>
          </div>

          {loading ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              Loading roster...
            </div>
          ) : filteredEnrollments.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
              <Users className="mx-auto h-8 w-8 text-slate-400" />
              <p className="mt-3 text-sm font-medium text-slate-900">No students enrolled yet</p>
              <p className="mt-1 text-xs text-slate-500">
                Share a course join code or enrol registered students manually.
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Student</th>
                    <th className="px-5 py-3">Course</th>
                    <th className="px-5 py-3">Method</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {filteredEnrollments.map((enr) => (
                    <tr key={enr.id} className="hover:bg-slate-50">
                      <td className="px-5 py-3 font-medium text-slate-900">{enr.studentName || enr.studentId}</td>
                      <td className="px-5 py-3 text-slate-600">{enr.courseTitle || enr.courseId}</td>
                      <td className="px-5 py-3 text-slate-500 capitalize">{enr.method.replace('_', ' ')}</td>
                      <td
                        className={`px-5 py-3 font-semibold uppercase tracking-wide ${
                          enr.status === 'active'
                            ? 'text-emerald-700'
                            : enr.status === 'pending'
                            ? 'text-amber-700'
                            : 'text-red-700'
                        }`}
                      >
                        {enr.status}
                      </td>
                      <td className="px-5 py-3 text-right whitespace-nowrap space-x-2">
                        {enr.status !== 'active' && (
                          <button
                            type="button"
                            onClick={() => void handleEnrollmentAction(enr, 'active')}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 px-2.5 py-1.5 font-medium text-emerald-700 hover:bg-emerald-50"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Approve
                          </button>
                        )}
                        {enr.status !== 'removed' && (
                          <button
                            type="button"
                            onClick={() => void handleEnrollmentAction(enr, 'removed')}
                            className="rounded-lg border border-red-200 px-2.5 py-1.5 font-medium text-red-700 hover:bg-red-50"
                          >
                            Remove
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {showEnrollModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h3 className="text-base font-semibold text-slate-900">
                {showTeachersView ? 'Invite Educator' : 'Enrol Student Manually'}
              </h3>
              <button type="button" onClick={() => setShowEnrollModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={(e) => void handleManualEnroll(e)} className="p-6 space-y-4">
              {showTeachersView && isInstitutionAdmin ? (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                    <input
                      type="text"
                      value={inviteName}
                      onChange={(e) => setInviteName(e.target.value)}
                      required
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Email Address</label>
                    <input
                      type="email"
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      required
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Role</label>
                    <select
                      value={inviteRole}
                      onChange={(e) => setInviteRole(e.target.value as 'teacher' | 'student')}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    >
                      <option value="teacher">Educator</option>
                      <option value="student">Student</option>
                    </select>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Course</label>
                    <select
                      value={selectedCourseId}
                      onChange={(e) => setSelectedCourseId(e.target.value)}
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
                    <label className="block text-xs font-medium text-slate-700 mb-1">Registered Learner</label>
                    <select
                      value={selectedStudentId}
                      onChange={(e) => setSelectedStudentId(e.target.value)}
                      required
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    >
                      <option value="">Choose a learner...</option>
                      {directoryUsers.map((u) => (
                        <option key={u.uid} value={u.uid}>
                          {u.fullName}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowEnrollModal(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-academic-blue px-4 py-2 text-sm font-medium text-white hover:bg-blue-900 disabled:opacity-60"
                >
                  {submitting ? 'Saving...' : showTeachersView ? 'Send Invite' : 'Enrol Student'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
