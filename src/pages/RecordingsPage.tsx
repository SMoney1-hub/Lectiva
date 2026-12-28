import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Eye, Film, Lock, Play, Trash2, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../components/Toast';
import {
  deleteRecording,
  listPublishedRecordingsForCourse,
  listRecordingsForTeacher,
  listStudentEnrollments,
  updateRecording,
} from '../lib/firestore-service';
import { formatDuration, isSafeExternalUrl } from '../lib/domain';
import type { RecordingRecord, RecordingStatus } from '../lib/types';

const STATUS_STYLE: Record<RecordingStatus, string> = {
  pending: 'text-slate-600',
  recording: 'text-red-700',
  processing: 'text-amber-700',
  ready: 'text-emerald-700',
  failed: 'text-red-700',
};

export const RecordingsPage: React.FC = () => {
  const { profile } = useAuth();
  const { notify: toast } = useToast();
  const isTeacher = profile?.role === 'teacher' || profile?.role === 'institution_admin' || profile?.role === 'super_admin';

  const [recordings, setRecordings] = useState<RecordingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'all' | RecordingStatus>('all');
  const [playing, setPlaying] = useState<RecordingRecord | null>(null);
  const [renameTarget, setRenameTarget] = useState<RecordingRecord | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const loadData = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    try {
      if (isTeacher) {
        setRecordings(await listRecordingsForTeacher(profile.uid));
      } else {
        const enrollments = await listStudentEnrollments(profile.uid);
        const activeIds = enrollments.filter((e) => e.status === 'active').map((e) => e.courseId);
        const groups = await Promise.all(activeIds.map((id) => listPublishedRecordingsForCourse(id)));
        setRecordings(groups.flat());
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to load recordings.', 'error');
    } finally {
      setLoading(false);
    }
  }, [profile, isTeacher, toast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filtered = useMemo(() => {
    if (statusFilter === 'all') return recordings;
    return recordings.filter((r) => r.status === statusFilter);
  }, [recordings, statusFilter]);

  const handleTogglePublish = async (rec: RecordingRecord) => {
    try {
      const next = !rec.publishedToStudents;
      await updateRecording(rec.id, { publishedToStudents: next });
      setRecordings((prev) => prev.map((r) => (r.id === rec.id ? { ...r, publishedToStudents: next } : r)));
      toast(next ? 'Recording published to students.' : 'Recording restricted to host.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update visibility.', 'error');
    }
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTarget || !renameValue.trim()) return;
    try {
      await updateRecording(renameTarget.id, { title: renameValue.trim() });
      setRecordings((prev) =>
        prev.map((r) => (r.id === renameTarget.id ? { ...r, title: renameValue.trim() } : r))
      );
      toast('Recording renamed.', 'success');
      setRenameTarget(null);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to rename recording.', 'error');
    }
  };

  const handleDelete = async (rec: RecordingRecord) => {
    try {
      await deleteRecording(rec.id);
      setRecordings((prev) => prev.filter((r) => r.id !== rec.id));
      toast('Recording metadata deleted.', 'info');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to delete recording.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-slate-900">Lecture Recordings</h2>
        <p className="text-sm text-slate-600 mt-1">
          Server-side LiveKit Egress recordings appear here once{' '}
          <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">STORAGE_CONFIGURATION</code> and
          LiveKit credentials are configured.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        {(['all', 'pending', 'recording', 'processing', 'ready', 'failed'] as const).map((status) => (
          <button
            key={status}
            type="button"
            onClick={() => setStatusFilter(status)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
              statusFilter === status
                ? 'bg-academic-blue text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {status}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading recordings...
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
          <Film className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-3 text-sm font-medium text-slate-900">No recordings found</p>
          <p className="mt-1 text-xs text-slate-500">
            Recordings started from the Live Classroom will track their processing lifecycle here.
          </p>
        </div>
      ) : (
        <div className="grid gap-3">
          {filtered.map((rec) => (
            <article
              key={rec.id}
              className="rounded-xl border border-slate-200 bg-white p-5 flex flex-wrap items-center justify-between gap-4"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span className={`font-semibold uppercase tracking-wide ${STATUS_STYLE[rec.status]}`}>
                    {rec.status}
                  </span>
                  <span className="text-slate-500">{rec.courseTitle || 'Course'}</span>
                  <span className="font-mono text-slate-500 tabular-nums">
                    {formatDuration(rec.durationSeconds)}
                  </span>
                </div>
                <h3 className="mt-1.5 text-base font-semibold text-slate-900 truncate">{rec.title}</h3>
                <p className="mt-1 text-xs text-slate-500">
                  Visibility: {rec.publishedToStudents ? 'Published to enrolled students' : 'Restricted to instructor'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setPlaying(rec)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-academic-blue px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-900"
                >
                  <Play className="h-3.5 w-3.5" />
                  Playback
                </button>
                {isTeacher && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setRenameTarget(rec);
                        setRenameValue(rec.title);
                      }}
                      className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Rename
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleTogglePublish(rec)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      {rec.publishedToStudents ? <Lock className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      {rec.publishedToStudents ? 'Restrict' : 'Publish'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(rec)}
                      aria-label={`Delete ${rec.title}`}
                      className="rounded-lg border border-red-200 p-2 text-red-700 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {playing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-2xl rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h3 className="text-base font-semibold text-slate-900 truncate">{playing.title}</h3>
              <button type="button" onClick={() => setPlaying(null)} className="text-slate-400 hover:text-slate-700">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6">
              {playing.status === 'ready' && playing.storageRef && isSafeExternalUrl(playing.storageRef) ? (
                <video
                  controls
                  src={playing.storageRef}
                  className="w-full rounded-lg bg-slate-950 aspect-video"
                />
              ) : (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-10 text-center space-y-2">
                  <Film className="mx-auto h-8 w-8 text-slate-400" />
                  <p className="text-sm font-medium text-slate-900">
                    Playback unavailable ({playing.status})
                  </p>
                  <p className="text-xs text-slate-600 max-w-md mx-auto">
                    {playing.status === 'failed'
                      ? 'The recording pipeline reported a failure. Verify LiveKit Egress and storage credentials.'
                      : 'Once LiveKit Egress finishes writing to your configured cloud storage bucket, the streamable video URL will play here.'}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {renameTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">Rename Recording</h3>
            <form onSubmit={(e) => void handleRenameSubmit(e)} className="space-y-4">
              <input
                type="text"
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                required
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRenameTarget(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-academic-blue px-4 py-2 text-sm font-medium text-white hover:bg-blue-900"
                >
                  Save Name
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
