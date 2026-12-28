import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Building2,
  Calendar,
  ClipboardCheck,
  FileText,
  Plus,
  Radio,
  Shield,
  Users,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../components/Toast';
import {
  adminUpdateUserStatus,
  listAssignmentsForCourse,
  listAssignmentsForTeacher,
  listAttendanceForStudent,
  listAttendanceForTeacher,
  listAuditLogs,
  listMaterialsForTeacher,
  listMembershipsForOrg,
  listOrganizations,
  listReports,
  listSessionsForCourse,
  listSessionsForTeacher,
  listStudentEnrollments,
  listSubmissionsForTeacher,
  listTeacherCourses,
  listTeacherEnrollments,
  listUsersByRole,
  updateReportStatus,
} from '../lib/firestore-service';
import { computeAttendanceSummary, formatInTimezone } from '../lib/domain';
import type {
  Assignment,
  AuditLog,
  Course,
  Enrollment,
  Membership,
  Organization,
  ReportRecord,
  Session,
  UserProfile,
} from '../lib/types';

interface DashboardProps {
  onNavigate: (path: string) => void;
}

const MetricBlock: React.FC<{ label: string; value: string | number; sub?: string }> = ({
  label,
  value,
  sub,
}) => (
  <div className="rounded-xl border border-slate-200 bg-white p-5">
    <p className="text-xs font-medium text-slate-500">{label}</p>
    <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">{value}</p>
    {sub && <p className="mt-1 text-xs text-slate-500">{sub}</p>}
  </div>
);

export const TeacherDashboard: React.FC<DashboardProps> = ({ onNavigate }) => {
  const { profile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [courses, setCourses] = useState<Course[]>([]);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [pendingGrading, setPendingGrading] = useState(0);
  const [attendanceRate, setAttendanceRate] = useState(0);
  const [materialCount, setMaterialCount] = useState(0);

  useEffect(() => {
    if (!profile) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const [c, e, s, a, sub, att, mat] = await Promise.all([
          listTeacherCourses(profile.uid),
          listTeacherEnrollments(profile.uid),
          listSessionsForTeacher(profile.uid),
          listAssignmentsForTeacher(profile.uid),
          listSubmissionsForTeacher(profile.uid),
          listAttendanceForTeacher(profile.uid),
          listMaterialsForTeacher(profile.uid),
        ]);
        if (cancelled) return;
        setCourses(c);
        setEnrollments(e);
        setSessions(s);
        setAssignments(a);
        setPendingGrading(sub.filter((x) => x.status !== 'returned').length);
        setAttendanceRate(computeAttendanceSummary(att).attendanceRatePercent);
        setMaterialCount(mat.length);
      } catch (err) {
        console.error('Teacher dashboard load error:', err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [profile]);

  if (loading) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-24 rounded-xl border border-slate-200 bg-white animate-pulse" />
        ))}
      </div>
    );
  }

  const activeStudents = new Set(enrollments.filter((e) => e.status === 'active').map((e) => e.studentId)).size;
  const upcoming = sessions
    .filter((s) => s.status === 'scheduled' || s.status === 'live')
    .sort((a, b) => a.scheduledStart.localeCompare(b.scheduledStart));

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Welcome back, {profile?.fullName}</h2>
          <p className="mt-1 text-sm text-slate-600">
            Manage courses, schedule live lectures, and track student participation.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onNavigate('/courses?new=1')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-academic-blue px-4 py-2 text-sm font-medium text-white hover:bg-academic-blue-hover transition-colors"
          >
            <Plus className="h-4 w-4" />
            Create Course
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/schedule?new=1')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors"
          >
            <Calendar className="h-4 w-4" />
            Schedule Lecture
          </button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricBlock label="Total Students" value={activeStudents} sub={`${enrollments.filter((e) => e.status === 'pending').length} pending requests`} />
        <MetricBlock label="Active Courses" value={courses.length} sub={`${courses.filter((c) => c.status === 'published').length} published`} />
        <MetricBlock label="Attendance Overview" value={`${attendanceRate}%`} sub={`${materialCount} materials shared`} />
        <MetricBlock label="Submissions to Review" value={pendingGrading} sub={`${assignments.length} assignments`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <section className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <h3 className="text-base font-semibold text-slate-900">Upcoming Lectures</h3>
            <button type="button" onClick={() => onNavigate('/schedule')} className="text-xs font-medium text-academic-blue hover:underline">
              View schedule
            </button>
          </div>
          {upcoming.length === 0 ? (
            <div className="py-10 text-center">
              <Radio className="mx-auto h-7 w-7 text-slate-300" />
              <p className="mt-2 text-sm text-slate-600">No upcoming lectures scheduled yet.</p>
              <button
                type="button"
                onClick={() => onNavigate('/schedule?new=1')}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50"
              >
                Schedule your first lecture
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {upcoming.slice(0, 5).map((ses) => (
                <li key={ses.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900">{ses.title}</p>
                    <p className="text-xs text-slate-500 font-mono tabular-nums">
                      {formatInTimezone(ses.scheduledStart, profile?.timezone)} · {ses.courseTitle} · {ses.status === 'live' ? 'Live now' : 'Scheduled'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate(`/classroom/lobby?sessionId=${encodeURIComponent(ses.id)}&courseId=${encodeURIComponent(ses.courseId)}`)}
                    className="rounded-lg bg-academic-blue px-3.5 py-1.5 text-xs font-medium text-white hover:bg-academic-blue-hover whitespace-nowrap shrink-0"
                  >
                    {ses.status === 'live' ? 'Enter Class' : 'Start Live Class'}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <h3 className="text-base font-semibold text-slate-900">Quick Actions</h3>
          </div>
          <div className="mt-4 space-y-2.5">
            {[
              { label: 'Create course', icon: BookOpen, path: '/courses?new=1' },
              { label: 'Schedule lecture', icon: Calendar, path: '/schedule?new=1' },
              { label: 'Start live classroom', icon: Radio, path: '/classrooms' },
              { label: 'Upload learning material', icon: FileText, path: '/materials?new=1' },
              { label: 'Create assignment', icon: ClipboardCheck, path: '/assignments?new=1' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => onNavigate(item.path)}
                  className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Icon className="h-4 w-4 text-academic-blue" />
                    {item.label}
                  </span>
                  <ArrowRight className="h-4 w-4 text-slate-400" />
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
};

export const StudentDashboard: React.FC<DashboardProps> = ({ onNavigate }) => {
  const { profile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [attendanceRate, setAttendanceRate] = useState(0);

  useEffect(() => {
    if (!profile) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const [enr, att] = await Promise.all([
          listStudentEnrollments(profile.uid),
          listAttendanceForStudent(profile.uid),
        ]);
        const activeEnr = enr.filter((e) => e.status === 'active');
        const sessionGroups = await Promise.all(activeEnr.map((e) => listSessionsForCourse(e.courseId)));
        const assignmentGroups = await Promise.all(activeEnr.map((e) => listAssignmentsForCourse(e.courseId)));
        if (cancelled) return;
        setEnrollments(enr);
        setSessions(sessionGroups.flat());
        setAssignments(assignmentGroups.flat());
        setAttendanceRate(computeAttendanceSummary(att).attendanceRatePercent);
      } catch (err) {
        console.error('Student dashboard load error:', err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [profile]);

  if (loading) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-24 rounded-xl border border-slate-200 bg-white animate-pulse" />
        ))}
      </div>
    );
  }

  const activeCourses = enrollments.filter((e) => e.status === 'active');
  const nextLive = sessions
    .filter((s) => s.status === 'live' || s.status === 'scheduled')
    .sort((a, b) => a.scheduledStart.localeCompare(b.scheduledStart))[0];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Hello, {profile?.fullName}</h2>
          <p className="mt-1 text-sm text-slate-600">Your enrolled courses, upcoming lectures, and deadlines.</p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('/join')}
          className="inline-flex items-center gap-2 rounded-lg bg-academic-blue px-4 py-2 text-sm font-medium text-white hover:bg-academic-blue-hover"
        >
          <Radio className="h-4 w-4" />
          Join Classroom
        </button>
      </div>

      {nextLive && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-academic-blue">
              {nextLive.status === 'live' ? 'Live class in progress' : 'Next scheduled lecture'}
            </p>
            <h3 className="mt-1 text-lg font-semibold text-slate-900">{nextLive.title}</h3>
            <p className="mt-0.5 text-sm text-slate-600 font-mono tabular-nums">
              {formatInTimezone(nextLive.scheduledStart, profile?.timezone)} · {nextLive.courseTitle}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate(`/classroom/lobby?sessionId=${encodeURIComponent(nextLive.id)}&courseId=${encodeURIComponent(nextLive.courseId)}`)}
            className="rounded-lg bg-academic-blue px-5 py-2.5 text-sm font-medium text-white hover:bg-academic-blue-hover"
          >
            Join Class
          </button>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricBlock label="Enrolled Courses" value={activeCourses.length} sub={`${enrollments.filter((e) => e.status === 'pending').length} pending approval`} />
        <MetricBlock label="Upcoming Lectures" value={sessions.filter((s) => s.status === 'scheduled' || s.status === 'live').length} />
        <MetricBlock label="Pending Assignments" value={assignments.length} />
        <MetricBlock label="Attendance Rate" value={`${attendanceRate}%`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <h3 className="text-base font-semibold text-slate-900">Enrolled Courses</h3>
            <button type="button" onClick={() => onNavigate('/join')} className="text-xs font-medium text-academic-blue hover:underline">
              Join by code
            </button>
          </div>
          {activeCourses.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm text-slate-600">You are not enrolled in any courses yet.</p>
              <button
                type="button"
                onClick={() => onNavigate('/join')}
                className="mt-3 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50"
              >
                Enter a course joining code
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {activeCourses.map((enr) => (
                <li key={enr.id} className="flex items-center justify-between py-3">
                  <span className="text-sm font-medium text-slate-900">{enr.courseTitle || enr.courseId}</span>
                  <button
                    type="button"
                    onClick={() => onNavigate(`/courses?id=${enr.courseId}`)}
                    className="text-xs font-medium text-academic-blue hover:underline"
                  >
                    Open course
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <h3 className="text-base font-semibold text-slate-900">Recent Assignments</h3>
            <button type="button" onClick={() => onNavigate('/assignments')} className="text-xs font-medium text-academic-blue hover:underline">
              View all
            </button>
          </div>
          {assignments.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-600">No assignments posted yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {assignments.slice(0, 5).map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-2 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900">{a.title}</p>
                    <p className="text-xs text-slate-500 font-mono tabular-nums">
                      Due {formatInTimezone(a.dueDate, profile?.timezone)} · {a.maxMarks} marks
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('/assignments')}
                    className="text-xs font-medium text-academic-blue hover:underline whitespace-nowrap"
                  >
                    Open
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
};

export const InstitutionDashboard: React.FC<DashboardProps> = ({ onNavigate }) => {
  const { profile } = useAuth();
  const [org, setOrg] = useState<Organization | null>(null);
  const [members, setMembers] = useState<Membership[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!profile) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const orgs = await listOrganizations(profile.uid);
        const currentOrg = orgs[0] ?? null;
        if (cancelled) return;
        setOrg(currentOrg);
        if (currentOrg) {
          const [m, c, s] = await Promise.all([
            listMembershipsForOrg(currentOrg.id),
            listTeacherCourses(profile.uid),
            listSessionsForTeacher(profile.uid),
          ]);
          if (cancelled) return;
          setMembers(m);
          setCourses(c);
          setSessions(s);
        }
      } catch (err) {
        console.error('Institution dashboard error:', err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [profile]);

  if (loading) {
    return <div className="h-40 rounded-xl border border-slate-200 bg-white animate-pulse" />;
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">{org?.name ?? 'Institution Workspace'}</h2>
          <p className="mt-1 text-sm text-slate-600">
            {org ? `${org.type.replace('_', ' ')} · ${org.country}` : 'Configure your institution settings to start onboarding staff.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('/settings')}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
        >
          <Building2 className="h-4 w-4" />
          Organisation Settings
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricBlock label="Members" value={members.length} />
        <MetricBlock label="Teachers" value={members.filter((m) => m.role === 'teacher').length} />
        <MetricBlock label="Courses" value={courses.length} />
        <MetricBlock label="Sessions" value={sessions.length} />
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <h3 className="text-base font-semibold text-slate-900">Organisation Members</h3>
          <button type="button" onClick={() => onNavigate('/students')} className="text-xs font-medium text-academic-blue hover:underline">
            Manage members
          </button>
        </div>
        {members.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-600">No members added yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs font-medium text-slate-500">
                <tr>
                  <th className="py-3 pr-4">Name</th>
                  <th className="py-3 pr-4">Role</th>
                  <th className="py-3 pr-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {members.map((m) => (
                  <tr key={m.id}>
                    <td className="py-3 pr-4 font-medium text-slate-900">{m.userName || m.userId}</td>
                    <td className="py-3 pr-4 text-slate-600 capitalize">{m.role.replace('_', ' ')}</td>
                    <td className="py-3 pr-4 text-slate-600 capitalize">{m.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};

export const SuperAdminDashboard: React.FC<{ onNavigate: (path: string) => void; initialTab?: string }> = ({
  initialTab,
}) => {
  const { notify } = useToast();
  const [tab, setTab] = useState(initialTab || 'overview');
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [reports, setReports] = useState<ReportRecord[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [u, o, r, l] = await Promise.all([
        listUsersByRole(),
        listOrganizations(),
        listReports(),
        listAuditLogs(),
      ]);
      setUsers(u);
      setOrgs(o);
      setReports(r);
      setLogs(l);
    } catch (err) {
      console.error('Admin load error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const toggleUserStatus = async (u: UserProfile) => {
    const next = u.accountStatus === 'active' ? 'suspended' : 'active';
    try {
      await adminUpdateUserStatus(u.uid, next);
      notify(`Account ${next}.`, 'success');
      void loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to update status.', 'error');
    }
  };

  const filteredUsers = users.filter((u) =>
    `${u.fullName} ${u.role} ${u.uid}`.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div className="inline-flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1">
        {[
          { id: 'overview', label: 'Overview' },
          { id: 'users', label: 'Users' },
          { id: 'institutions', label: 'Institutions' },
          { id: 'reports', label: 'Reports' },
          { id: 'logs', label: 'Audit Logs' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              tab === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="h-40 rounded-xl border border-slate-200 bg-white animate-pulse" />
      ) : (
        <>
          {tab === 'overview' && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <MetricBlock label="Total Users" value={users.length} />
              <MetricBlock label="Registered Teachers" value={users.filter((u) => u.role === 'teacher').length} />
              <MetricBlock label="Registered Students" value={users.filter((u) => u.role === 'student').length} />
              <MetricBlock label="Institutions" value={orgs.length} sub={`${reports.filter((r) => r.status === 'open').length} open reports`} />
            </div>
          )}

          {tab === 'users' && (
            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                  <Users className="h-4 w-4 text-academic-blue" />
                  Platform Users
                </h3>
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name or role..."
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs text-slate-500">
                    <tr>
                      <th className="py-2.5 pr-4">Name</th>
                      <th className="py-2.5 pr-4">Role</th>
                      <th className="py-2.5 pr-4">Status</th>
                      <th className="py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredUsers.map((u) => (
                      <tr key={u.uid}>
                        <td className="py-3 pr-4 font-medium text-slate-900">{u.fullName}</td>
                        <td className="py-3 pr-4 text-slate-600">{u.role}</td>
                        <td className="py-3 pr-4 text-slate-600">{u.accountStatus}</td>
                        <td className="py-3 text-right">
                          {u.role !== 'super_admin' && (
                            <button
                              type="button"
                              onClick={() => void toggleUserStatus(u)}
                              className="text-xs font-medium text-academic-blue hover:underline"
                            >
                              {u.accountStatus === 'active' ? 'Suspend' : 'Reactivate'}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'institutions' && (
            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <h3 className="text-base font-semibold text-slate-900">Registered Institutions</h3>
              {orgs.length === 0 ? (
                <p className="py-6 text-sm text-slate-600">No institutions registered yet.</p>
              ) : (
                <ul className="mt-4 divide-y divide-slate-100">
                  {orgs.map((o) => (
                    <li key={o.id} className="flex items-center justify-between py-3 text-sm">
                      <div>
                        <p className="font-medium text-slate-900">{o.name}</p>
                        <p className="text-xs text-slate-500">{o.type} · {o.country}</p>
                      </div>
                      <span className="text-xs text-slate-600 capitalize">{o.status}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {tab === 'reports' && (
            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <Shield className="h-4 w-4 text-academic-blue" />
                Reports &amp; Complaints
              </h3>
              {reports.length === 0 ? (
                <p className="py-6 text-sm text-slate-600">No reports submitted.</p>
              ) : (
                <ul className="mt-4 divide-y divide-slate-100">
                  {reports.map((r) => (
                    <li key={r.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-medium text-slate-900">{r.subject}</p>
                        <p className="text-xs text-slate-600">{r.details}</p>
                      </div>
                      <select
                        value={r.status}
                        onChange={(e) => {
                          void updateReportStatus(r.id, e.target.value as ReportRecord['status']).then(() => {
                            notify('Report status updated.', 'success');
                            void loadAll();
                          });
                        }}
                        className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                      >
                        <option value="open">Open</option>
                        <option value="reviewing">Reviewing</option>
                        <option value="resolved">Resolved</option>
                      </select>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {tab === 'logs' && (
            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <h3 className="text-base font-semibold text-slate-900">System Audit Logs</h3>
              {logs.length === 0 ? (
                <p className="py-6 text-sm text-slate-600">No audit entries recorded yet.</p>
              ) : (
                <ul className="mt-4 divide-y divide-slate-100 text-sm">
                  {logs.map((l) => (
                    <li key={l.id} className="py-2.5">
                      <span className="font-mono text-xs text-academic-blue">{l.action}</span>{' '}
                      <span className="text-slate-700">— {l.details || `${l.targetType}:${l.targetId}`}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};
