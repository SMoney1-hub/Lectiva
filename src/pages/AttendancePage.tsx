import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ClipboardCheck, Edit3, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../components/Toast';
import {
  correctAttendanceRecord,
  listAttendanceForStudent,
  listAttendanceForTeacher,
} from '../lib/firestore-service';
import { computeAttendanceSummary, formatInTimezone } from '../lib/domain';
import type { AttendanceRecord, AttendanceStatus } from '../lib/types';

const STATUS_STYLE: Record<AttendanceStatus, string> = {
  present: 'text-emerald-700',
  late: 'text-amber-700',
  early_departure: 'text-orange-700',
  absent: 'text-red-700',
};

export const AttendancePage: React.FC = () => {
  const { profile } = useAuth();
  const { notify: toast } = useToast();
  const isTeacher = profile?.role === 'teacher' || profile?.role === 'institution_admin' || profile?.role === 'super_admin';

  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<AttendanceRecord | null>(null);
  const [newStatus, setNewStatus] = useState<AttendanceStatus>('present');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    try {
      const list = isTeacher
        ? await listAttendanceForTeacher(profile.uid)
        : await listAttendanceForStudent(profile.uid);
      setRecords(list);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to load attendance logs.', 'error');
    } finally {
      setLoading(false);
    }
  }, [profile, isTeacher, toast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const summary = useMemo(() => computeAttendanceSummary(records), [records]);

  const handleCorrectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !editing) return;
    if (note.trim().length < 5) {
      toast('Enter an audit note (at least 5 characters) explaining this correction.', 'error');
      return;
    }
    setSaving(true);
    try {
      await correctAttendanceRecord({
        attendanceId: editing.id,
        status: newStatus,
        correctedBy: profile.uid,
        actorName: profile.fullName,
        correctionNote: note.trim(),
      });
      toast('Attendance updated and recorded in audit log.', 'success');
      setEditing(null);
      setNote('');
      await loadData();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update attendance.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-slate-900">Attendance Logs</h2>
        <p className="text-sm text-slate-600 mt-1">
          Automatic join/leave tracking with audited manual corrections.
        </p>
      </div>

      <section className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500 uppercase tracking-wide font-medium">Attendance Rate</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-academic-blue tabular-nums">
            {summary.attendanceRatePercent}%
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500 uppercase tracking-wide font-medium">Present</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">{summary.present}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500 uppercase tracking-wide font-medium">Late</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-amber-700 tabular-nums">{summary.late}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500 uppercase tracking-wide font-medium">Early Exit</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-orange-700 tabular-nums">
            {summary.earlyDeparture}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500 uppercase tracking-wide font-medium">Absent</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-red-700 tabular-nums">{summary.absent}</p>
        </div>
      </section>

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading attendance records...
        </div>
      ) : records.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
          <ClipboardCheck className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-3 text-sm font-medium text-slate-900">No attendance logs yet</p>
          <p className="mt-1 text-xs text-slate-500">
            Attendance is logged automatically whenever learners join a live classroom session.
          </p>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3">Learner</th>
                <th className="px-5 py-3">Joined</th>
                <th className="px-5 py-3">Duration</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3">Audit Note</th>
                {isTeacher && <th className="px-5 py-3 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {records.map((rec) => (
                <tr key={rec.id} className="hover:bg-slate-50">
                  <td className="px-5 py-3 font-medium text-slate-900">{rec.studentName || rec.studentId}</td>
                  <td className="px-5 py-3 text-slate-600 tabular-nums">
                    {formatInTimezone(rec.joinTime, profile?.timezone)}
                  </td>
                  <td className="px-5 py-3 font-mono tabular-nums text-slate-700">{rec.durationMinutes} min</td>
                  <td className={`px-5 py-3 font-semibold uppercase tracking-wide ${STATUS_STYLE[rec.status]}`}>
                    {rec.status.replace('_', ' ')}
                  </td>
                  <td className="px-5 py-3 text-slate-600 max-w-xs truncate">
                    {rec.correctionNote || '—'}
                  </td>
                  {isTeacher && (
                    <td className="px-5 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setEditing(rec);
                          setNewStatus(rec.status);
                          setNote(rec.correctionNote ?? '');
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-100"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Correct
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h3 className="text-base font-semibold text-slate-900">Correct Attendance</h3>
              <button type="button" onClick={() => setEditing(null)} className="text-slate-400 hover:text-slate-700">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={(e) => void handleCorrectSubmit(e)} className="p-6 space-y-4">
              <p className="text-xs text-slate-600">
                Student: <span className="font-semibold text-slate-900">{editing.studentName || editing.studentId}</span>
              </p>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Updated Status</label>
                <select
                  value={newStatus}
                  onChange={(e) => setNewStatus(e.target.value as AttendanceStatus)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="present">Present</option>
                  <option value="late">Late</option>
                  <option value="early_departure">Early Departure</option>
                  <option value="absent">Absent</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Mandatory Audit Note</label>
                <textarea
                  rows={3}
                  required
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Reason for manual adjustment (logged permanently)"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-academic-blue px-4 py-2 text-sm font-medium text-white hover:bg-blue-900 disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save Correction'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
