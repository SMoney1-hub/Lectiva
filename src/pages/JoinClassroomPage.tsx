import React, { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, Radio, Search } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../components/Toast';
import { isValidJoinCode, normalizeJoinCode } from '../lib/domain';
import { createNotification, enrollStudent, lookupJoinCode } from '../lib/firestore-service';
import type { JoinCodeRecord } from '../lib/types';

export const JoinClassroomPage: React.FC<{ onNavigate: (path: string) => void; initialCode?: string | null }> = ({
  onNavigate,
  initialCode,
}) => {
  const { user, profile } = useAuth();
  const { notify } = useToast();
  const [code, setCode] = useState(initialCode ? normalizeJoinCode(initialCode) : '');
  const [lookupResult, setLookupResult] = useState<JoinCodeRecord | null>(null);
  const [loading, setLoading] = useState(false);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enrolledStatus, setEnrolledStatus] = useState<'active' | 'pending' | null>(null);

  const handleLookup = async (rawCode: string) => {
    const clean = normalizeJoinCode(rawCode);
    setCode(clean);
    setError(null);
    setEnrolledStatus(null);
    setLookupResult(null);

    if (!isValidJoinCode(clean)) {
      setError('Enter a valid 6–12 character alphanumeric joining code.');
      return;
    }

    if (!user) {
      setError('Please sign in first to look up and join a course or classroom.');
      return;
    }

    setLoading(true);
    try {
      const record = await lookupJoinCode(clean);
      if (!record || !record.active) {
        setError('No active course or classroom matches that joining code.');
      } else {
        setLookupResult(record);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify joining code.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialCode && user) {
      void handleLookup(initialCode);
    }
  }, [initialCode, user?.uid]);

  const handleJoin = async () => {
    if (!lookupResult || !profile) return;
    setJoining(true);
    setError(null);
    try {
      const requestedStatus = lookupResult.requireApproval ? 'pending' : 'active';
      const enrollment = await enrollStudent({
        courseId: lookupResult.courseId,
        courseTitle: lookupResult.courseTitle,
        studentId: profile.uid,
        studentName: profile.fullName,
        teacherId: lookupResult.teacherId,
        organizationId: lookupResult.organizationId,
        method: initialCode ? 'invite_link' : 'code',
        status: requestedStatus,
      });
      const finalStatus = enrollment.status === 'pending' ? 'pending' : 'active';
      try {
        await createNotification({
          userId: lookupResult.teacherId,
          senderId: profile.uid,
          category: 'enrolment',
          title: finalStatus === 'pending' ? 'New enrolment request' : 'New student enrolled',
          body: `${profile.fullName} joined ${lookupResult.courseTitle} via code ${lookupResult.code}.`,
          link: `/courses?id=${lookupResult.courseId}`,
        });
      } catch {
        // Best-effort notification; enrolment succeeded
      }
      setEnrolledStatus(finalStatus);
      notify(
        finalStatus === 'pending'
          ? 'Request sent. Waiting for teacher approval.'
          : `You are now enrolled in ${lookupResult.courseTitle}.`,
        'success'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete enrolment.');
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl py-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-8">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-academic-blue">
          <Radio className="h-5 w-5" />
        </div>
        <h2 className="mt-4 text-xl font-semibold text-slate-900">Join a course or classroom</h2>
        <p className="mt-1 text-sm text-slate-600">
          Enter the joining code provided by your educator or open an invitation link.
        </p>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleLookup(code);
          }}
          className="mt-6 flex flex-col gap-3 sm:flex-row"
        >
          <input
            type="text"
            aria-label="Joining code"
            value={code}
            onChange={(e) => setCode(normalizeJoinCode(e.target.value))}
            placeholder="e.g., K8M4P2QR"
            maxLength={12}
            className="flex-1 rounded-lg border border-slate-300 px-4 py-2.5 font-mono text-sm uppercase tracking-wider placeholder:normal-case placeholder:tracking-normal text-slate-900 focus:border-academic-blue focus:outline-none focus:ring-2 focus:ring-blue-100"
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-academic-blue px-5 py-2.5 text-sm font-medium text-white hover:bg-academic-blue-hover disabled:opacity-60"
          >
            <Search className="h-4 w-4" />
            {loading ? 'Checking...' : 'Find Course'}
          </button>
        </form>

        {!user && (
          <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700 flex items-center justify-between gap-2">
            <span>Sign in to enrol with your joining code.</span>
            <button
              type="button"
              onClick={() => onNavigate('/login')}
              className="font-semibold text-academic-blue hover:underline"
            >
              Sign in
            </button>
          </div>
        )}

        {error && (
          <div role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
            {error}
          </div>
        )}

        {lookupResult && !enrolledStatus && (
          <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-5">
            <p className="text-xs font-medium text-slate-500">Course found</p>
            <h3 className="mt-1 text-lg font-semibold text-slate-900">{lookupResult.courseTitle}</h3>
            <p className="mt-1 text-sm text-slate-600">
              Educator: {lookupResult.teacherName} · Code <span className="font-mono">{lookupResult.code}</span>
            </p>
            <p className="mt-2 text-xs text-slate-500">
              {lookupResult.requireApproval
                ? 'Teacher approval is required before full course access is granted.'
                : 'Open enrolment — you will gain immediate access.'}
            </p>
            <button
              type="button"
              disabled={joining}
              onClick={() => void handleJoin()}
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-academic-teal px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-60"
            >
              {joining ? 'Enrolling...' : lookupResult.requireApproval ? 'Request Enrolment' : 'Complete Enrolment'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        )}

        {enrolledStatus && (
          <div className="mt-6 rounded-xl border border-teal-200 bg-teal-50 p-5 flex items-start gap-3">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-teal-700 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-teal-900">
                {enrolledStatus === 'pending' ? 'Enrolment request submitted' : 'Enrolment confirmed'}
              </p>
              <p className="mt-1 text-xs text-teal-800">
                {enrolledStatus === 'pending'
                  ? 'Your educator will review and approve your request.'
                  : 'You can now view course materials, assignments, and join live lectures.'}
              </p>
              <button
                type="button"
                onClick={() => onNavigate('/courses')}
                className="mt-3 text-xs font-semibold text-teal-900 underline underline-offset-2"
              >
                Go to My Courses
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
