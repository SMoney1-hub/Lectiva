import React, { useEffect, useState } from 'react';
import { Building2, KeyRound, LogOut, Save, ShieldAlert } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../components/Toast';
import {
  getOrganization,
  getUserPrivateInfo,
  submitReport,
  updateNotificationPrefs,
  updateOrganization,
  updateUserProfileFields,
} from '../lib/firestore-service';
import { COMMON_TIMEZONES, DEFAULT_TIMEZONE, isSafeExternalUrl } from '../lib/domain';
import type { OrganizationType } from '../lib/types';

interface SettingsPageProps {
  onNavigate: (path: string) => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({ onNavigate }) => {
  const { profile, user, refreshProfile, sendResetEmail: requestPasswordReset, logout } = useAuth();
  const { notify: toast } = useToast();
  const isInstitutionAdmin = profile?.role === 'institution_admin';

  const [fullName, setFullName] = useState(profile?.fullName ?? '');
  const [timezone, setTimezone] = useState(profile?.timezone || DEFAULT_TIMEZONE);
  const [subjects, setSubjects] = useState(profile?.subjects ?? '');
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [savingProfile, setSavingProfile] = useState(false);

  const [notifyLectures, setNotifyLectures] = useState(true);
  const [notifyAssignments, setNotifyAssignments] = useState(true);
  const [notifyMaterials, setNotifyMaterials] = useState(true);
  const [notifyAnnouncements, setNotifyAnnouncements] = useState(true);

  // Institution settings
  const [orgName, setOrgName] = useState('');
  const [orgType, setOrgType] = useState<OrganizationType>('school');
  const [orgCountry, setOrgCountry] = useState('');
  const [orgEmail, setOrgEmail] = useState('');
  const [orgDesc, setOrgDesc] = useState('');
  const [orgLogoUrl, setOrgLogoUrl] = useState('');
  const [orgBrandColor, setOrgBrandColor] = useState('#1E3A8A');
  const [savingOrg, setSavingOrg] = useState(false);

  // Report form
  const [reportSubject, setReportSubject] = useState('');
  const [reportDetails, setReportDetails] = useState('');
  const [sendingReport, setSendingReport] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setFullName(profile.fullName);
    setTimezone(profile.timezone || DEFAULT_TIMEZONE);
    setSubjects(profile.subjects ?? '');
    setBio(profile.bio ?? '');

    void getUserPrivateInfo(profile.uid)
      .then((info) => {
        if (!info) return;
        setNotifyLectures(info.notifyLectures ?? true);
        setNotifyAssignments(info.notifyAssignments ?? true);
        setNotifyMaterials(info.notifyMaterials ?? true);
        setNotifyAnnouncements(info.notifyAnnouncements ?? true);
      })
      .catch(() => {});

    if (isInstitutionAdmin && profile.organizationId) {
      void getOrganization(profile.organizationId)
        .then((org) => {
          if (!org) return;
          setOrgName(org.name);
          setOrgType(org.type);
          setOrgCountry(org.country);
          setOrgEmail(org.officialEmail ?? '');
          setOrgDesc(org.description ?? '');
          setOrgLogoUrl(org.logoURL ?? '');
          setOrgBrandColor(org.brandColor ?? '#1E3A8A');
        })
        .catch(() => {});
    }
  }, [profile, isInstitutionAdmin]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSavingProfile(true);
    try {
      await updateUserProfileFields(profile.uid, {
        fullName: fullName.trim(),
        timezone,
        subjects: subjects.trim(),
        bio: bio.trim(),
      });
      await updateNotificationPrefs(profile.uid, {
        notifyLectures,
        notifyAssignments,
        notifyMaterials,
        notifyAnnouncements,
      });
      await refreshProfile();
      toast('Profile and preferences saved.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not update settings.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile?.organizationId) return;
    if (orgLogoUrl.trim() && !isSafeExternalUrl(orgLogoUrl)) {
      toast('Logo URL must be a valid http:// or https:// address.', 'error');
      return;
    }
    setSavingOrg(true);
    try {
      await updateOrganization(profile.organizationId, {
        name: orgName.trim(),
        type: orgType,
        country: orgCountry.trim(),
        officialEmail: orgEmail.trim(),
        description: orgDesc.trim(),
        logoURL: orgLogoUrl.trim(),
        brandColor: orgBrandColor,
      });
      toast('Organisation settings saved.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update organisation.', 'error');
    } finally {
      setSavingOrg(false);
    }
  };

  const handlePasswordReset = async () => {
    if (!user?.email) return;
    try {
      await requestPasswordReset(user.email);
      toast(`Password reset link sent to ${user.email}.`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not send password reset email.', 'error');
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !reportSubject.trim() || !reportDetails.trim()) return;
    setSendingReport(true);
    try {
      await submitReport({
        reporterId: profile.uid,
        subject: reportSubject.trim(),
        details: reportDetails.trim(),
      });
      setReportSubject('');
      setReportDetails('');
      toast('Support report submitted to platform administrators.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not submit report.', 'error');
    } finally {
      setSendingReport(false);
    }
  };

  return (
    <div className="space-y-8 max-w-3xl">
      <div>
        <h2 className="text-xl font-semibold text-slate-900">Account & Workspace Settings</h2>
        <p className="text-sm text-slate-600 mt-1">
          Manage your profile, timezone, notifications, security, and support reports.
        </p>
      </div>

      {/* User Profile */}
      <form
        onSubmit={(e) => void handleSaveProfile(e)}
        className="rounded-xl border border-slate-200 bg-white p-6 space-y-5"
      >
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <h3 className="text-base font-semibold text-slate-900">Personal Profile</h3>
          <span className="font-mono text-xs uppercase text-slate-500">
            Role: {profile?.role.replace('_', ' ')}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Timezone</label>
            <select
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {COMMON_TIMEZONES.map((tz) => (
                <option key={tz.value} value={tz.value}>
                  {tz.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Subjects / Focus Areas</label>
          <input
            type="text"
            value={subjects}
            onChange={(e) => setSubjects(e.target.value)}
            placeholder="e.g. Mathematics, Physics, Computer Science"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Short Bio</label>
          <textarea
            rows={3}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div className="border-t border-slate-200 pt-4 space-y-2">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-600">Notification Preferences</h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-700">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={notifyLectures}
                onChange={(e) => setNotifyLectures(e.target.checked)}
                className="rounded border-slate-300 text-academic-blue"
              />
              Lecture schedules & reminders
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={notifyAssignments}
                onChange={(e) => setNotifyAssignments(e.target.checked)}
                className="rounded border-slate-300 text-academic-blue"
              />
              Assignments & grading updates
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={notifyMaterials}
                onChange={(e) => setNotifyMaterials(e.target.checked)}
                className="rounded border-slate-300 text-academic-blue"
              />
              New learning materials
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={notifyAnnouncements}
                onChange={(e) => setNotifyAnnouncements(e.target.checked)}
                className="rounded border-slate-300 text-academic-blue"
              />
              Course announcements
            </label>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingProfile}
            className="inline-flex items-center gap-2 rounded-lg bg-academic-blue px-4 py-2 text-sm font-medium text-white hover:bg-blue-900 disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            {savingProfile ? 'Saving...' : 'Save Preferences'}
          </button>
        </div>
      </form>

      {/* Institution Settings */}
      {isInstitutionAdmin && profile?.organizationId && (
        <form
          onSubmit={(e) => void handleSaveOrg(e)}
          className="rounded-xl border border-slate-200 bg-white p-6 space-y-4"
        >
          <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
            <Building2 className="h-4 w-4 text-academic-blue" />
            <h3 className="text-base font-semibold text-slate-900">Organisation Settings</h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Institution Name</label>
              <input
                type="text"
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                required
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Institution Type</label>
              <select
                value={orgType}
                onChange={(e) => setOrgType(e.target.value as OrganizationType)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="school">School</option>
                <option value="university">University</option>
                <option value="college">College</option>
                <option value="training_center">Training Center</option>
                <option value="tutoring_academy">Tutoring Academy</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Country</label>
              <input
                type="text"
                value={orgCountry}
                onChange={(e) => setOrgCountry(e.target.value)}
                required
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Official Email</label>
              <input
                type="email"
                value={orgEmail}
                onChange={(e) => setOrgEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Logo URL (HTTPS)</label>
              <input
                type="url"
                value={orgLogoUrl}
                onChange={(e) => setOrgLogoUrl(e.target.value)}
                placeholder="https://..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Brand Accent</label>
              <input
                type="color"
                value={orgBrandColor}
                onChange={(e) => setOrgBrandColor(e.target.value)}
                className="h-9 w-full rounded-lg border border-slate-300 p-1"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
            <textarea
              rows={2}
              value={orgDesc}
              onChange={(e) => setOrgDesc(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingOrg}
              className="rounded-lg bg-academic-blue px-4 py-2 text-sm font-medium text-white hover:bg-blue-900 disabled:opacity-60"
            >
              {savingOrg ? 'Saving...' : 'Save Organisation'}
            </button>
          </div>
        </form>
      )}

      {/* Security & Session */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
          <KeyRound className="h-4 w-4 text-academic-blue" />
          <h3 className="text-base font-semibold text-slate-900">Account Security</h3>
        </div>
        <p className="text-xs text-slate-600">
          Signed in as <span className="font-medium text-slate-900">{user?.email}</span>. Roles are protected server-side and cannot be changed from client settings.
        </p>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => void handlePasswordReset()}
            className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Send Password Reset Email
          </button>
          <button
            type="button"
            onClick={() => {
              void logout().then(() => onNavigate('/'));
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-4 py-2 text-xs font-medium text-red-700 hover:bg-red-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </section>

      {/* Support / Abuse Report */}
      <form
        onSubmit={(e) => void handleSubmitReport(e)}
        className="rounded-xl border border-slate-200 bg-white p-6 space-y-4"
      >
        <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
          <ShieldAlert className="h-4 w-4 text-academic-blue" />
          <h3 className="text-base font-semibold text-slate-900">Submit a Report or Support Request</h3>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Subject</label>
          <input
            type="text"
            value={reportSubject}
            onChange={(e) => setReportSubject(e.target.value)}
            required
            placeholder="Brief summary of the issue"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Details</label>
          <textarea
            rows={3}
            value={reportDetails}
            onChange={(e) => setReportDetails(e.target.value)}
            required
            placeholder="Describe what happened..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={sendingReport}
            className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            {sendingReport ? 'Submitting...' : 'Submit Report'}
          </button>
        </div>
      </form>
    </div>
  );
};
