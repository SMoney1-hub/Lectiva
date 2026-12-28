import React, { useState } from 'react';
import {
  Bell,
  BookOpen,
  Building2,
  Calendar,
  ClipboardCheck,
  FileText,
  Film,
  GraduationCap,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Menu,
  Radio,
  Settings,
  Shield,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { PWAInstallButton } from './PWAInstallButton';
import { useAuth } from '../contexts/AuthContext';
import type { UserRole } from '../lib/types';

interface NavItem {
  label: string;
  path: string;
  icon: React.ComponentType<{ className?: string }>;
}

function getNavForRole(role: UserRole): NavItem[] {
  if (role === 'student') {
    return [
      { label: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
      { label: 'My Courses', path: '/courses', icon: BookOpen },
      { label: 'Join Classroom', path: '/join', icon: Radio },
      { label: 'Schedule', path: '/schedule', icon: Calendar },
      { label: 'Materials', path: '/materials', icon: FileText },
      { label: 'Assignments', path: '/assignments', icon: ClipboardCheck },
      { label: 'Quizzes', path: '/quizzes', icon: HelpCircle },
      { label: 'Recordings', path: '/recordings', icon: Film },
      { label: 'Notifications', path: '/notifications', icon: Bell },
      { label: 'Settings', path: '/settings', icon: Settings },
    ];
  }

  if (role === 'institution_admin') {
    return [
      { label: 'Overview', path: '/dashboard', icon: LayoutDashboard },
      { label: 'Teachers', path: '/students?view=teachers', icon: UserCheck },
      { label: 'Students', path: '/students', icon: GraduationCap },
      { label: 'Courses', path: '/courses', icon: BookOpen },
      { label: 'Classrooms', path: '/classrooms', icon: Radio },
      { label: 'Schedule', path: '/schedule', icon: Calendar },
      { label: 'Attendance', path: '/attendance', icon: ClipboardCheck },
      { label: 'Notifications', path: '/notifications', icon: Bell },
      { label: 'Org Settings', path: '/settings', icon: Building2 },
    ];
  }

  if (role === 'super_admin') {
    return [
      { label: 'Overview', path: '/dashboard', icon: LayoutDashboard },
      { label: 'Users', path: '/admin?tab=users', icon: Users },
      { label: 'Institutions', path: '/admin?tab=institutions', icon: Building2 },
      { label: 'Courses', path: '/courses', icon: BookOpen },
      { label: 'Reports', path: '/admin?tab=reports', icon: Shield },
      { label: 'Audit Logs', path: '/admin?tab=logs', icon: ClipboardCheck },
      { label: 'Settings', path: '/settings', icon: Settings },
    ];
  }

  return [
    { label: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
    { label: 'My Courses', path: '/courses', icon: BookOpen },
    { label: 'Classrooms', path: '/classrooms', icon: Radio },
    { label: 'Schedule', path: '/schedule', icon: Calendar },
    { label: 'Students', path: '/students', icon: Users },
    { label: 'Attendance', path: '/attendance', icon: UserCheck },
    { label: 'Materials', path: '/materials', icon: FileText },
    { label: 'Assignments', path: '/assignments', icon: ClipboardCheck },
    { label: 'Quizzes', path: '/quizzes', icon: HelpCircle },
    { label: 'Recordings', path: '/recordings', icon: Film },
    { label: 'Notifications', path: '/notifications', icon: Bell },
    { label: 'Settings', path: '/settings', icon: Settings },
  ];
}

const ROLE_LABELS: Record<UserRole, string> = {
  teacher: 'Educator',
  student: 'Student',
  institution_admin: 'Institution Admin',
  super_admin: 'Super Admin',
};

interface AppShellProps {
  currentPath: string;
  title: string;
  onNavigate: (path: string) => void;
  unreadCount: number;
  headerAction?: React.ReactNode;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  currentPath,
  title,
  onNavigate,
  unreadCount,
  headerAction,
  children,
}) => {
  const { profile, user, logout, resendVerification } = useAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const role: UserRole = profile?.role ?? 'student';
  const navItems = getNavForRole(role);

  const handleLogout = async () => {
    await logout();
    onNavigate('/');
  };

  const renderNavContent = () => (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
        <button type="button" onClick={() => onNavigate('/dashboard')}>
          <BrandLogo compact />
        </button>
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          aria-label="Close navigation"
          className="lg:hidden rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5" aria-label="Workspace">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active =
            currentPath === item.path ||
            (item.path === '/dashboard' && currentPath === '/dashboard') ||
            (item.path !== '/dashboard' && item.path.split('?')[0] === currentPath.split('?')[0] && !item.path.includes('?'));
          return (
            <button
              key={item.path}
              type="button"
              onClick={() => {
                onNavigate(item.path);
                setDrawerOpen(false);
              }}
              className={`flex w-full items-center justify-between gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-blue-50 text-academic-blue'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span className="inline-flex items-center gap-2.5 truncate">
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.path === '/notifications' && unreadCount > 0 && (
                <span className="font-mono text-xs font-semibold text-academic-blue tabular-nums">
                  {unreadCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="border-t border-slate-200 p-4 space-y-3">
        <PWAInstallButton variant="sidebar" />
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-academic-blue text-xs font-semibold text-white">
            {(profile?.fullName ?? user?.displayName ?? 'U').slice(0, 2).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-slate-900">
              {profile?.fullName ?? user?.displayName ?? 'User'}
            </p>
            <p className="truncate text-xs text-slate-500">{ROLE_LABELS[role]}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void handleLogout()}
          className="flex w-full items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 border-r border-slate-200 bg-white sticky top-0 h-screen">
        {renderNavContent()}
      </aside>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setDrawerOpen(false)} />
          <aside className="relative w-72 max-w-[85vw] bg-white h-full border-r border-slate-200">
            {renderNavContent()}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-700"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="truncate text-lg font-semibold text-slate-900">{title}</h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {headerAction}
            <button
              type="button"
              onClick={() => onNavigate('/notifications')}
              aria-label={`Notifications (${unreadCount} unread)`}
              className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-academic-blue px-1 font-mono text-[10px] font-semibold text-white">
                  {unreadCount}
                </span>
              )}
            </button>
          </div>
        </header>

        {user && !user.emailVerified && user.providerData.some((p) => p.providerId === 'password') && (
          <div className="border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2 sm:px-6 lg:px-8">
            <span>Please verify your email address ({user.email}) to unlock full administrative protections.</span>
            <button
              type="button"
              onClick={() => void resendVerification()}
              className="font-medium underline underline-offset-2 hover:text-amber-950"
            >
              Resend verification email
            </button>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>

        <footer className="border-t border-slate-200 bg-white px-4 py-4 text-xs text-slate-500 sm:px-6 lg:px-8 flex flex-wrap items-center justify-between gap-2">
          <span>Lectiva · Learn. Connect. Excel.</span>
          <span>Built by CoreStack Digital.</span>
        </footer>
      </div>
    </div>
  );
};
