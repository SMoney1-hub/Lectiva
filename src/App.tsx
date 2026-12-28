/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastProvider } from './components/Toast';
import { AppShell } from './components/AppShell';
import { BrandLogo } from './components/BrandLogo';
import { OfflineIndicator } from './components/PWAInstallButton';
import { listNotificationsForUser } from './lib/firestore-service';
import type { UserRole } from './lib/types';

import { LandingPage } from './pages/LandingPage';
import { LoginPage, OnboardingPage, RegisterPage } from './pages/AuthPages';
import {
  InstitutionDashboard,
  StudentDashboard,
  SuperAdminDashboard,
  TeacherDashboard,
} from './pages/Dashboards';
import { CoursesPage } from './pages/CoursesPage';
import { JoinClassroomPage } from './pages/JoinClassroomPage';
import { ClassroomLobbyPage } from './pages/ClassroomLobbyPage';
import { LiveClassroomPage } from './pages/LiveClassroomPage';
import { SchedulePage } from './pages/SchedulePage';
import { MaterialsPage } from './pages/MaterialsPage';
import { AssignmentsPage } from './pages/AssignmentsPage';
import { QuizzesPage } from './pages/QuizzesPage';
import { RecordingsPage } from './pages/RecordingsPage';
import { AttendancePage } from './pages/AttendancePage';
import { StudentsPage } from './pages/StudentsPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { SettingsPage } from './pages/SettingsPage';

function usePathname() {
  const [fullPath, setFullPath] = useState(() => `${window.location.pathname}${window.location.search}`);

  useEffect(() => {
    const onPop = () => setFullPath(`${window.location.pathname}${window.location.search}`);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = useCallback((nextPath: string) => {
    const normalized = nextPath.startsWith('/') ? nextPath : `/${nextPath}`;
    if (normalized !== `${window.location.pathname}${window.location.search}`) {
      window.history.pushState({}, '', normalized);
      setFullPath(normalized);
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  const [pathname, searchStr = ''] = fullPath.split('?');
  const params = new URLSearchParams(searchStr);
  return { fullPath, pathname: pathname || '/', params, navigate };
}

const PageLoader: React.FC = () => (
  <div className="min-h-screen flex items-center justify-center bg-slate-50">
    <div className="text-center space-y-2">
      <div className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-slate-300 border-t-academic-blue" />
      <p className="text-xs font-medium text-slate-600">Loading Lectiva...</p>
    </div>
  </div>
);

const RouterView: React.FC = () => {
  const { user, profile, authReady, loadingProfile } = useAuth();
  const { fullPath, pathname, params, navigate } = usePathname();
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    if (!profile) {
      setUnreadCount(0);
      return;
    }
    void listNotificationsForUser(profile.uid)
      .then((list) => setUnreadCount(list.filter((n) => !n.read).length))
      .catch(() => {});
  }, [profile, pathname]);

  if (!authReady || loadingProfile) {
    return <PageLoader />;
  }

  // Public landing page
  if (pathname === '/') {
    return <LandingPage onNavigate={navigate} isSignedIn={Boolean(user && profile?.onboarded)} />;
  }

  // Auth pages
  if (pathname === '/login') {
    if (user && profile?.onboarded) {
      return (
        <AppShell currentPath="/dashboard" title="Dashboard" onNavigate={navigate} unreadCount={unreadCount}>
          {renderDashboardForRole(profile.role, navigate)}
        </AppShell>
      );
    }
    return <LoginPage onNavigate={navigate} />;
  }

  if (pathname === '/register') {
    const roleParam = params.get('role');
    const initialRole: UserRole | undefined =
      roleParam === 'teacher' || roleParam === 'institution_admin' || roleParam === 'student'
        ? roleParam
        : undefined;
    return <RegisterPage onNavigate={navigate} initialRole={initialRole} />;
  }

  // Join classroom can be previewed before auth; if signed in wrap in shell
  if (pathname === '/join') {
    const codeParam = params.get('code');
    if (user && profile?.onboarded) {
      return (
        <AppShell currentPath={fullPath} title="Join Classroom" onNavigate={navigate} unreadCount={unreadCount}>
          <JoinClassroomPage onNavigate={navigate} initialCode={codeParam} />
        </AppShell>
      );
    }
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col">
        <header className="h-16 border-b border-slate-200 bg-white px-6 flex items-center justify-between">
          <button type="button" onClick={() => navigate('/')} aria-label="Back to Lectiva home">
            <BrandLogo compact />
          </button>
          <button
            type="button"
            onClick={() => navigate('/login')}
            className="rounded-lg bg-academic-blue px-4 py-2 text-xs font-medium text-white hover:bg-blue-900"
          >
            Sign In
          </button>
        </header>
        <main className="flex-1 p-6 max-w-3xl w-full mx-auto">
          <JoinClassroomPage onNavigate={navigate} initialCode={codeParam} />
        </main>
        <footer className="border-t border-slate-200 bg-white px-6 py-4 text-xs text-slate-500 flex items-center justify-between">
          <span>Lectiva · Learn. Connect. Excel.</span>
          <span>Built by CoreStack Digital.</span>
        </footer>
      </div>
    );
  }

  // Onboarding
  if (pathname === '/onboarding') {
    if (!user) {
      return <LoginPage onNavigate={navigate} />;
    }
    return <OnboardingPage onNavigate={navigate} initialRole={params.get('role')} />;
  }

  // Protected routes require authenticated user
  if (!user) {
    return <LoginPage onNavigate={navigate} />;
  }

  if (!profile || !profile.onboarded) {
    return <OnboardingPage onNavigate={navigate} initialRole={params.get('role')} />;
  }

  // Full-screen classroom routes
  if (pathname === '/classroom/lobby') {
    const sessionId = params.get('sessionId') || params.get('session') || '';
    const courseId = params.get('courseId') || '';
    return <ClassroomLobbyPage sessionId={sessionId} courseId={courseId} onNavigate={navigate} />;
  }

  if (pathname === '/classroom/live') {
    const sessionId = params.get('sessionId') || params.get('session') || '';
    const courseId = params.get('courseId') || '';
    return <LiveClassroomPage sessionId={sessionId} courseId={courseId} onNavigate={navigate} />;
  }

  // Authenticated workspace routes inside AppShell
  const shellTitle = getTitleForPath(pathname, profile.role);
  return (
    <AppShell currentPath={fullPath} title={shellTitle} onNavigate={navigate} unreadCount={unreadCount}>
      {renderWorkspacePage(pathname, params, profile.role, navigate, setUnreadCount)}
    </AppShell>
  );
};

function renderDashboardForRole(role: UserRole, onNavigate: (path: string) => void) {
  if (role === 'student') return <StudentDashboard onNavigate={onNavigate} />;
  if (role === 'institution_admin') return <InstitutionDashboard onNavigate={onNavigate} />;
  if (role === 'super_admin') return <SuperAdminDashboard onNavigate={onNavigate} />;
  return <TeacherDashboard onNavigate={onNavigate} />;
}

function getTitleForPath(pathname: string, role: UserRole): string {
  switch (pathname) {
    case '/dashboard':
      return role === 'institution_admin'
        ? 'Institution Overview'
        : role === 'super_admin'
        ? 'Platform Administration'
        : 'Dashboard';
    case '/courses':
      return 'Courses';
    case '/classrooms':
      return 'Virtual Classrooms';
    case '/schedule':
      return 'Lecture Schedule';
    case '/students':
      return 'Directory & Enrolments';
    case '/attendance':
      return 'Attendance Logs';
    case '/materials':
      return 'Materials Library';
    case '/assignments':
      return 'Assignments';
    case '/quizzes':
      return 'Quizzes';
    case '/recordings':
      return 'Recordings';
    case '/notifications':
      return 'Notifications';
    case '/admin':
      return 'Platform Administration';
    case '/settings':
      return role === 'institution_admin' ? 'Organisation & Account Settings' : 'Settings';
    default:
      return 'Dashboard';
  }
}

function renderWorkspacePage(
  pathname: string,
  params: URLSearchParams,
  role: UserRole,
  onNavigate: (path: string) => void,
  onUnreadChange: (count: number) => void
) {
  switch (pathname) {
    case '/dashboard':
      return renderDashboardForRole(role, onNavigate);
    case '/courses':
      return (
        <CoursesPage
          onNavigate={onNavigate}
          openNew={params.get('new') === '1'}
          initialCourseId={params.get('id')}
        />
      );
    case '/classrooms':
      return <SchedulePage mode="classrooms" onNavigate={onNavigate} />;
    case '/schedule':
      return <SchedulePage mode="schedule" onNavigate={onNavigate} />;
    case '/students':
      return <StudentsPage view={params.get('view') === 'teachers' ? 'teachers' : 'students'} />;
    case '/attendance':
      return <AttendancePage />;
    case '/materials':
      return <MaterialsPage />;
    case '/assignments':
      return <AssignmentsPage />;
    case '/quizzes':
      return <QuizzesPage />;
    case '/recordings':
      return <RecordingsPage />;
    case '/notifications':
      return <NotificationsPage onNavigate={onNavigate} onUnreadChange={onUnreadChange} />;
    case '/admin':
      if (role !== 'super_admin') {
        return renderDashboardForRole(role, onNavigate);
      }
      return <SuperAdminDashboard onNavigate={onNavigate} initialTab={params.get('tab') || undefined} />;
    case '/settings':
      return <SettingsPage onNavigate={onNavigate} />;
    default:
      return renderDashboardForRole(role, onNavigate);
  }
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <OfflineIndicator />
          <RouterView />
        </AuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
