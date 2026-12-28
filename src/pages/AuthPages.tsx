import React, { useState } from 'react';
import { ArrowLeft, Building2, CheckCircle2, GraduationCap, Mail, UserCheck } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../components/Toast';
import { COMMON_TIMEZONES, DEFAULT_TIMEZONE } from '../lib/domain';
import { createOrCompleteUserProfile, createOrganization } from '../lib/firestore-service';
import type { OrganizationType, UserRole } from '../lib/types';

function formatAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  if (code === 'auth/operation-not-allowed') {
    return 'Email/Password sign-in is not enabled yet in this Firebase project. Enable it in Firebase Console → Authentication → Sign-in method, or continue with Google sign-in.';
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'Google sign-in popup was closed before completing.';
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'Invalid email address or password.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'An account with this email already exists. Try signing in instead.';
  }
  if (code === 'auth/weak-password') {
    return 'Password should be at least 6 characters.';
  }
  return err instanceof Error ? err.message : 'Authentication failed. Please try again.';
}

const GoogleButton: React.FC<{ label: string; onClick: () => void; loading: boolean }> = ({
  label,
  onClick,
  loading,
}) => (
  <button
    type="button"
    disabled={loading}
    onClick={onClick}
    className="flex w-full items-center justify-center gap-2.5 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60 transition-colors"
  >
    <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.955 1.19 15.245 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
    {label}
  </button>
);

export const LoginPage: React.FC<{ onNavigate: (path: string) => void }> = ({ onNavigate }) => {
  const { signInWithGoogle, signInWithEmail, sendResetEmail } = useAuth();
  const { notify } = useToast();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState<'login' | 'reset'>('login');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resetSent, setResetSent] = useState(false);

  const handleGoogle = async () => {
    setError(null);
    setLoading(true);
    try {
      const existing = await signInWithGoogle();
      notify('Signed in successfully.', 'success');
      onNavigate(existing?.onboarded ? '/dashboard' : '/onboarding');
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === 'reset') {
        await sendResetEmail(email);
        setResetSent(true);
        notify('Password recovery email sent.', 'success');
      } else {
        await signInWithEmail(email, password);
        notify('Welcome back to Lectiva.', 'success');
        onNavigate('/dashboard');
      }
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <div className="mx-auto w-full max-w-6xl px-4 py-6 flex items-center justify-between">
        <button type="button" onClick={() => onNavigate('/')} aria-label="Back to home">
          <BrandLogo />
        </button>
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to site
        </button>
      </div>

      <div className="flex-1 flex items-center justify-center px-4 pb-16">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            {mode === 'login' ? 'Sign in to Lectiva' : 'Reset your password'}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            {mode === 'login'
              ? 'Access your courses, live classrooms, and academic schedule.'
              : 'Enter your account email and we will send a recovery link.'}
          </p>

          {error && (
            <div role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 leading-relaxed">
              {error}
            </div>
          )}

          {resetSent && mode === 'reset' && (
            <div className="mt-4 rounded-lg border border-teal-200 bg-teal-50 px-3.5 py-2.5 text-xs text-teal-900 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-700" />
              <span>Recovery link sent if an account exists for {email}.</span>
            </div>
          )}

          {mode === 'login' && (
            <div className="mt-6">
              <GoogleButton label="Continue with Google" onClick={() => void handleGoogle()} loading={loading} />
              <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
                <span className="h-px flex-1 bg-slate-200" />
                <span>or use email</span>
                <span className="h-px flex-1 bg-slate-200" />
              </div>
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div>
              <label htmlFor="login-email" className="block text-sm font-medium text-slate-700">
                Email address
              </label>
              <input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@institution.edu"
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-academic-blue focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
            </div>

            {mode === 'login' && (
              <div>
                <div className="flex items-center justify-between">
                  <label htmlFor="login-password" className="block text-sm font-medium text-slate-700">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setResetSent(false);
                      setMode('reset');
                    }}
                    className="text-xs font-medium text-academic-blue hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
                <input
                  id="login-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-academic-blue focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-academic-blue px-4 py-2.5 text-sm font-medium text-white hover:bg-academic-blue-hover disabled:opacity-60 transition-colors"
            >
              {loading
                ? 'Please wait...'
                : mode === 'login'
                ? 'Sign In'
                : 'Send Recovery Link'}
            </button>
          </form>

          {mode === 'reset' && (
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className="mt-4 w-full text-center text-sm font-medium text-slate-600 hover:text-slate-900"
            >
              Return to sign in
            </button>
          )}

          <p className="mt-6 text-center text-sm text-slate-600">
            New to Lectiva?{' '}
            <button
              type="button"
              onClick={() => onNavigate('/register')}
              className="font-medium text-academic-blue hover:underline"
            >
              Create an account
            </button>
          </p>
        </div>
      </div>
    </div>
  );
};

export const RegisterPage: React.FC<{ onNavigate: (path: string) => void; initialRole?: UserRole }> = ({
  onNavigate,
  initialRole,
}) => {
  const { signInWithGoogle, registerWithEmail } = useAuth();
  const { notify } = useToast();
  const [role, setRole] = useState<'teacher' | 'institution_admin' | 'student'>(
    initialRole === 'student' || initialRole === 'institution_admin' || initialRole === 'teacher'
      ? initialRole
      : 'teacher'
  );
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [subjects, setSubjects] = useState('');
  const [bio, setBio] = useState('');
  const [orgName, setOrgName] = useState('');
  const [orgType, setOrgType] = useState<OrganizationType>('university');
  const [country, setCountry] = useState('Nigeria');
  const [timezone, setTimezone] = useState(DEFAULT_TIMEZONE);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGoogle = async () => {
    setError(null);
    setLoading(true);
    try {
      const existing = await signInWithGoogle();
      if (existing?.onboarded) {
        onNavigate('/dashboard');
      } else {
        onNavigate(`/onboarding?role=${role}`);
      }
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (role === 'institution_admin' && !orgName.trim()) {
      setError('Please enter your institution name.');
      return;
    }
    setLoading(true);
    try {
      const createdUser = await registerWithEmail({
        fullName,
        email,
        password,
        role,
        subjects: role === 'teacher' ? subjects : '',
        bio: role === 'teacher' ? bio : '',
        timezone,
      });
      if (role === 'institution_admin') {
        const org = await createOrganization({
          ownerId: createdUser.uid,
          ownerName: fullName,
          ownerEmail: email,
          name: orgName,
          type: orgType,
          officialEmail: email,
          country,
        });
        await createOrCompleteUserProfile({
          uid: createdUser.uid,
          email,
          emailVerified: createdUser.emailVerified,
          fullName,
          role: 'institution_admin',
          timezone,
          organizationId: org.id,
          onboarded: true,
        });
      }
      notify('Account created. Please check your inbox to verify your email.', 'success');
      onNavigate('/dashboard');
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <div className="mx-auto w-full max-w-6xl px-4 py-6 flex items-center justify-between">
        <button type="button" onClick={() => onNavigate('/')} aria-label="Back to home">
          <BrandLogo />
        </button>
        <button
          type="button"
          onClick={() => onNavigate('/login')}
          className="text-sm font-medium text-slate-700 hover:text-academic-blue"
        >
          Already have an account? Sign in
        </button>
      </div>

      <div className="flex-1 mx-auto w-full max-w-2xl px-4 pb-16">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Create your Lectiva account</h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Free access for educators, educational institutions, and students.
          </p>

          {/* Role Selection */}
          <div className="mt-6 grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Choose account type">
            {[
              { id: 'teacher' as const, label: 'Individual Educator', desc: 'Courses & live classes', icon: UserCheck },
              { id: 'institution_admin' as const, label: 'Institution', desc: 'Schools & universities', icon: Building2 },
              { id: 'student' as const, label: 'Student', desc: 'Join courses & learn', icon: GraduationCap },
            ].map((item) => {
              const Icon = item.icon;
              const selected = role === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setRole(item.id)}
                  className={`rounded-xl border p-3.5 text-left transition-colors ${
                    selected
                      ? 'border-academic-blue bg-blue-50/50 text-slate-900'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Icon className={`h-4 w-4 ${selected ? 'text-academic-blue' : 'text-slate-500'}`} />
                  <p className="mt-2 text-sm font-semibold">{item.label}</p>
                  <p className="mt-0.5 text-xs text-slate-500">{item.desc}</p>
                </button>
              );
            })}
          </div>

          {error && (
            <div role="alert" className="mt-5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 leading-relaxed">
              {error}
            </div>
          )}

          <div className="mt-6">
            <GoogleButton
              label={`Continue with Google as ${
                role === 'teacher' ? 'Educator' : role === 'institution_admin' ? 'Institution Admin' : 'Student'
              }`}
              onClick={() => void handleGoogle()}
              loading={loading}
            />
            <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
              <span className="h-px flex-1 bg-slate-200" />
              <span>or register with email</span>
              <span className="h-px flex-1 bg-slate-200" />
            </div>
          </div>

          <form onSubmit={(e) => void handleRegister(e)} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="reg-name" className="block text-sm font-medium text-slate-700">
                  Full name
                </label>
                <input
                  id="reg-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Dr. Amina Bello"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-academic-blue focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
              </div>
              <div>
                <label htmlFor="reg-email" className="block text-sm font-medium text-slate-700">
                  {role === 'institution_admin' ? 'Official admin email' : 'Email address'}
                </label>
                <input
                  id="reg-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@domain.edu"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-academic-blue focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="reg-password" className="block text-sm font-medium text-slate-700">
                  Password
                </label>
                <input
                  id="reg-password"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-academic-blue focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
              </div>
              <div>
                <label htmlFor="reg-tz" className="block text-sm font-medium text-slate-700">
                  Timezone
                </label>
                <select
                  id="reg-tz"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-academic-blue focus:outline-none focus:ring-2 focus:ring-blue-100"
                >
                  {COMMON_TIMEZONES.map((tz) => (
                    <option key={tz.value} value={tz.value}>
                      {tz.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {role === 'teacher' && (
              <>
                <div>
                  <label htmlFor="reg-subjects" className="block text-sm font-medium text-slate-700">
                    Teaching subjects or areas of expertise
                  </label>
                  <input
                    id="reg-subjects"
                    type="text"
                    value={subjects}
                    onChange={(e) => setSubjects(e.target.value)}
                    placeholder="Computer Science, Mathematics, Data Analysis"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-academic-blue focus:outline-none focus:ring-2 focus:ring-blue-100"
                  />
                </div>
                <div>
                  <label htmlFor="reg-bio" className="block text-sm font-medium text-slate-700">
                    Biography <span className="font-normal text-slate-400">(optional)</span>
                  </label>
                  <textarea
                    id="reg-bio"
                    rows={3}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Brief academic background and teaching focus"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-academic-blue focus:outline-none focus:ring-2 focus:ring-blue-100"
                  />
                </div>
              </>
            )}

            {role === 'institution_admin' && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label htmlFor="reg-org" className="block text-sm font-medium text-slate-700">
                    Institution name
                  </label>
                  <input
                    id="reg-org"
                    type="text"
                    required
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    placeholder="e.g., Lagos Institute of Science"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-academic-blue focus:outline-none focus:ring-2 focus:ring-blue-100"
                  />
                </div>
                <div>
                  <label htmlFor="reg-org-type" className="block text-sm font-medium text-slate-700">
                    Institution type
                  </label>
                  <select
                    id="reg-org-type"
                    value={orgType}
                    onChange={(e) => setOrgType(e.target.value as OrganizationType)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-academic-blue focus:outline-none"
                  >
                    <option value="university">University</option>
                    <option value="college">College</option>
                    <option value="school">School</option>
                    <option value="training_center">Training Center</option>
                    <option value="tutoring_academy">Tutoring Academy</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="reg-country" className="block text-sm font-medium text-slate-700">
                    Country
                  </label>
                  <input
                    id="reg-country"
                    type="text"
                    required
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-academic-blue focus:outline-none"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-academic-blue px-4 py-2.5 text-sm font-medium text-white hover:bg-academic-blue-hover disabled:opacity-60 transition-colors"
            >
              {loading ? 'Creating account...' : 'Create Account'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};

export const OnboardingPage: React.FC<{ onNavigate: (path: string) => void; initialRole?: string | null }> = ({
  onNavigate,
  initialRole,
}) => {
  const { user, refreshProfile } = useAuth();
  const { notify } = useToast();
  const [role, setRole] = useState<'teacher' | 'institution_admin' | 'student'>(
    initialRole === 'student' || initialRole === 'institution_admin' ? initialRole : 'teacher'
  );
  const [fullName, setFullName] = useState(user?.displayName ?? '');
  const [subjects, setSubjects] = useState('');
  const [bio, setBio] = useState('');
  const [orgName, setOrgName] = useState('');
  const [orgType, setOrgType] = useState<OrganizationType>('university');
  const [country, setCountry] = useState('Nigeria');
  const [timezone, setTimezone] = useState(DEFAULT_TIMEZONE);
  const [saving, setSaving] = useState(false);

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
        <div className="max-w-sm rounded-xl border border-slate-200 bg-white p-6 text-center">
          <Mail className="mx-auto h-8 w-8 text-academic-blue" />
          <h2 className="mt-3 text-lg font-semibold text-slate-900">Sign in required</h2>
          <p className="mt-1 text-sm text-slate-600">Sign in first to complete your Lectiva profile.</p>
          <button
            type="button"
            onClick={() => onNavigate('/login')}
            className="mt-4 w-full rounded-lg bg-academic-blue px-4 py-2 text-sm font-medium text-white"
          >
            Go to Sign In
          </button>
        </div>
      </div>
    );
  }

  const handleFinish = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      let organizationId = '';
      if (role === 'institution_admin') {
        if (!orgName.trim()) {
          notify('Please enter your institution name.', 'error');
          setSaving(false);
          return;
        }
        const org = await createOrganization({
          ownerId: user.uid,
          ownerName: fullName || user.displayName || 'Administrator',
          ownerEmail: user.email ?? '',
          name: orgName,
          type: orgType,
          officialEmail: user.email ?? '',
          country,
        });
        organizationId = org.id;
      }

      const isBootstrapAdmin = user.emailVerified && user.email === 'smoney1098@gmail.com';
      await createOrCompleteUserProfile({
        uid: user.uid,
        email: user.email ?? '',
        emailVerified: user.emailVerified,
        fullName: fullName || user.displayName || 'Lectiva Member',
        role: isBootstrapAdmin ? 'super_admin' : role,
        photoURL: user.photoURL ?? '',
        subjects: role === 'teacher' ? subjects : '',
        bio: role === 'teacher' ? bio : '',
        timezone,
        organizationId,
        onboarded: true,
      });
      await refreshProfile();
      notify('Your Lectiva workspace is ready.', 'success');
      onNavigate('/dashboard');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save profile.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-12 flex items-center justify-center">
      <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-8">
        <BrandLogo />
        <h1 className="mt-6 text-2xl font-semibold tracking-tight text-slate-900">
          Complete your profile
        </h1>
        <p className="mt-1.5 text-sm text-slate-600">
          Choose how you will use Lectiva. Roles cannot be elevated after onboarding without administrator approval.
        </p>

        <form onSubmit={(e) => void handleFinish(e)} className="mt-6 space-y-5">
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              { id: 'teacher' as const, label: 'Individual Educator', icon: UserCheck },
              { id: 'institution_admin' as const, label: 'Institution', icon: Building2 },
              { id: 'student' as const, label: 'Student', icon: GraduationCap },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setRole(item.id)}
                  className={`rounded-xl border p-3.5 text-left transition-colors ${
                    role === item.id ? 'border-academic-blue bg-blue-50/50' : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <Icon className="h-4 w-4 text-academic-blue" />
                  <p className="mt-2 text-sm font-medium text-slate-900">{item.label}</p>
                </button>
              );
            })}
          </div>

          <div>
            <label htmlFor="onb-name" className="block text-sm font-medium text-slate-700">
              Full name
            </label>
            <input
              id="onb-name"
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label htmlFor="onb-tz" className="block text-sm font-medium text-slate-700">
              Local timezone
            </label>
            <select
              id="onb-tz"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm"
            >
              {COMMON_TIMEZONES.map((tz) => (
                <option key={tz.value} value={tz.value}>
                  {tz.label}
                </option>
              ))}
            </select>
          </div>

          {role === 'teacher' && (
            <>
              <div>
                <label htmlFor="onb-subjects" className="block text-sm font-medium text-slate-700">
                  Teaching subjects
                </label>
                <input
                  id="onb-subjects"
                  type="text"
                  value={subjects}
                  onChange={(e) => setSubjects(e.target.value)}
                  placeholder="e.g., Economics, Engineering, Literature"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="onb-bio" className="block text-sm font-medium text-slate-700">
                  Biography (optional)
                </label>
                <textarea
                  id="onb-bio"
                  rows={2}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>
            </>
          )}

          {role === 'institution_admin' && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="onb-org" className="block text-sm font-medium text-slate-700">
                  Institution name
                </label>
                <input
                  id="onb-org"
                  type="text"
                  required
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="onb-type" className="block text-sm font-medium text-slate-700">
                  Type
                </label>
                <select
                  id="onb-type"
                  value={orgType}
                  onChange={(e) => setOrgType(e.target.value as OrganizationType)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm"
                >
                  <option value="university">University</option>
                  <option value="college">College</option>
                  <option value="school">School</option>
                  <option value="training_center">Training Center</option>
                  <option value="tutoring_academy">Tutoring Academy</option>
                </select>
              </div>
              <div>
                <label htmlFor="onb-country" className="block text-sm font-medium text-slate-700">
                  Country
                </label>
                <input
                  id="onb-country"
                  type="text"
                  required
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-lg bg-academic-blue px-4 py-2.5 text-sm font-medium text-white hover:bg-academic-blue-hover disabled:opacity-60"
          >
            {saving ? 'Setting up workspace...' : 'Complete Onboarding'}
          </button>
        </form>
      </div>
    </div>
  );
};
