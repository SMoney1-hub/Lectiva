import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ExternalLink, FileText, Plus, Search, Trash2, Upload, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../components/Toast';
import {
  createMaterial,
  deleteMaterial,
  listMaterialsForCourse,
  listMaterialsForTeacher,
  listStudentEnrollments,
  listTeacherCourses,
} from '../lib/firestore-service';
import { isSafeExternalUrl, validateFileUpload } from '../lib/domain';
import type { Course, LearningMaterial, MaterialFileType } from '../lib/types';

const TYPE_LABELS: Record<MaterialFileType, string> = {
  pdf: 'PDF Document',
  doc: 'Word Document',
  ppt: 'Presentation',
  image: 'Image',
  video_link: 'Video Link',
  other: 'Resource',
};

export const MaterialsPage: React.FC = () => {
  const { profile } = useAuth();
  const { notify: toast } = useToast();
  const isTeacher = profile?.role === 'teacher' || profile?.role === 'institution_admin' || profile?.role === 'super_admin';

  const [courses, setCourses] = useState<Course[]>([]);
  const [materials, setMaterials] = useState<LearningMaterial[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [courseFilter, setCourseFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState<'all' | MaterialFileType>('all');
  const [showAdd, setShowAdd] = useState(false);

  const [title, setTitle] = useState('');
  const [courseId, setCourseId] = useState('');
  const [fileType, setFileType] = useState<MaterialFileType>('pdf');
  const [resourceUrl, setResourceUrl] = useState('');
  const [fileSizeLabel, setFileSizeLabel] = useState('');
  const [allowDownload, setAllowDownload] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    try {
      if (isTeacher) {
        const [crs, mats] = await Promise.all([
          listTeacherCourses(profile.uid),
          listMaterialsForTeacher(profile.uid),
        ]);
        setCourses(crs);
        setMaterials(mats);
        if (crs.length > 0 && !courseId) setCourseId(crs[0].id);
      } else {
        const enrollments = await listStudentEnrollments(profile.uid);
        const activeIds = enrollments.filter((e) => e.status === 'active').map((e) => e.courseId);
        const groups = await Promise.all(activeIds.map((id) => listMaterialsForCourse(id)));
        setMaterials(groups.flat());
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Unable to load learning materials.', 'error');
    } finally {
      setLoading(false);
    }
  }, [profile, isTeacher, courseId, toast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return materials.filter((m) => {
      if (courseFilter !== 'all' && m.courseId !== courseFilter) return false;
      if (typeFilter !== 'all' && m.fileType !== typeFilter) return false;
      if (q && !m.title.toLowerCase().includes(q) && !(m.courseTitle ?? '').toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [materials, search, courseFilter, typeFilter]);

  const handleFileCheck = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const result = validateFileUpload({ name: file.name, sizeBytes: file.size });
    if (!result.ok) {
      toast(result.error || 'Unsupported file.', 'error');
      e.target.value = '';
      return;
    }
    setFileSizeLabel(`${(file.size / (1024 * 1024)).toFixed(2)} MB`);
    if (!title.trim()) {
      setTitle(file.name.replace(/\.[^.]+$/, ''));
    }
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (ext === 'pdf') setFileType('pdf');
    else if (ext === 'doc' || ext === 'docx') setFileType('doc');
    else if (ext === 'ppt' || ext === 'pptx') setFileType('ppt');
    else if (['png', 'jpg', 'jpeg', 'webp'].includes(ext)) setFileType('image');
    else setFileType('other');
    toast('File validated. Paste your hosted HTTPS document URL below to share it with students.', 'info');
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !courseId || !title.trim()) return;
    if (!isSafeExternalUrl(resourceUrl)) {
      toast('Enter a valid http:// or https:// resource URL.', 'error');
      return;
    }
    const course = courses.find((c) => c.id === courseId);
    setSubmitting(true);
    try {
      await createMaterial({
        courseId,
        courseTitle: course?.title ?? '',
        title: title.trim(),
        fileType,
        resourceUrl: resourceUrl.trim(),
        fileSizeLabel: fileSizeLabel || 'External link',
        teacherId: profile.uid,
        organizationId: course?.organizationId ?? '',
        allowDownload,
      });
      toast('Material added to library.', 'success');
      setTitle('');
      setResourceUrl('');
      setFileSizeLabel('');
      setShowAdd(false);
      await loadData();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to save material.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (mat: LearningMaterial) => {
    try {
      await deleteMaterial(mat.id);
      toast('Material removed.', 'info');
      setMaterials((prev) => prev.filter((item) => item.id !== mat.id));
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to remove material.', 'error');
    }
  };

  const uniqueCourseOptions = useMemo(() => {
    const map = new Map<string, string>();
    materials.forEach((m) => {
      if (m.courseId) map.set(m.courseId, m.courseTitle || m.courseId);
    });
    return Array.from(map.entries());
  }, [materials]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Learning Materials Library</h2>
          <p className="text-sm text-slate-600 mt-1">
            Organised lecture slides, readings, PDFs, and reference links across your courses.
          </p>
        </div>
        {isTeacher && (
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-academic-blue px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-900"
          >
            <Plus className="h-4 w-4" />
            Add Material
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search materials by title or course..."
            className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm focus:border-academic-blue focus:outline-none"
          />
        </div>
        <select
          value={courseFilter}
          onChange={(e) => setCourseFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-academic-blue focus:outline-none"
        >
          <option value="all">All courses</option>
          {uniqueCourseOptions.map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as 'all' | MaterialFileType)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-academic-blue focus:outline-none"
        >
          <option value="all">All types</option>
          {Object.entries(TYPE_LABELS).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading materials...
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
          <FileText className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-3 text-sm font-medium text-slate-900">No materials available</p>
          <p className="mt-1 text-xs text-slate-500">
            {isTeacher ? 'Share PDFs, slides, or verified resource links with your learners.' : 'Your instructors have not published materials yet.'}
          </p>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3">Title</th>
                <th className="px-5 py-3">Course</th>
                <th className="px-5 py-3">Type</th>
                <th className="px-5 py-3">Access</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filtered.map((mat) => (
                <tr key={mat.id} className="hover:bg-slate-50">
                  <td className="px-5 py-3.5 font-medium text-slate-900">{mat.title}</td>
                  <td className="px-5 py-3.5 text-slate-600">{mat.courseTitle || '—'}</td>
                  <td className="px-5 py-3.5 text-xs text-slate-600 uppercase font-mono">
                    {TYPE_LABELS[mat.fileType]}
                  </td>
                  <td className="px-5 py-3.5 text-xs text-slate-600">
                    {mat.allowDownload ? 'View & download' : 'View only'}
                  </td>
                  <td className="px-5 py-3.5 text-right whitespace-nowrap space-x-2">
                    <a
                      href={isSafeExternalUrl(mat.resourceUrl) ? mat.resourceUrl : '#'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-academic-blue hover:bg-blue-50"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Open
                    </a>
                    {isTeacher && (
                      <button
                        type="button"
                        onClick={() => void handleDelete(mat)}
                        aria-label={`Delete ${mat.title}`}
                        className="inline-flex items-center rounded-lg border border-red-200 p-1.5 text-red-700 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h3 className="text-base font-semibold text-slate-900">Add Learning Material</h3>
              <button type="button" onClick={() => setShowAdd(false)} className="text-slate-400 hover:text-slate-700">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={(e) => void handleAdd(e)} className="p-6 space-y-4">
              {courses.length === 0 ? (
                <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
                  Create a course first before adding materials.
                </p>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Course</label>
                    <select
                      value={courseId}
                      onChange={(e) => setCourseId(e.target.value)}
                      required
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-academic-blue focus:outline-none"
                    >
                      {courses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Validate Local File Metadata (optional)</label>
                    <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-3 text-xs text-slate-600 hover:bg-slate-100">
                      <Upload className="h-4 w-4" />
                      Check file type & size (PDF, DOC, PPT, Images, TXT · max 25 MB)
                      <input type="file" onChange={handleFileCheck} className="sr-only" />
                    </label>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Direct cloud binary uploads require Firebase Storage configuration. Paste a hosted HTTPS link below to publish immediately.
                    </p>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Material Title</label>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      required
                      placeholder="e.g. Week 3 Lecture Slides"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-academic-blue focus:outline-none"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Resource Type</label>
                      <select
                        value={fileType}
                        onChange={(e) => setFileType(e.target.value as MaterialFileType)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-academic-blue focus:outline-none"
                      >
                        {Object.entries(TYPE_LABELS).map(([k, label]) => (
                          <option key={k} value={k}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Size Label (optional)</label>
                      <input
                        type="text"
                        value={fileSizeLabel}
                        onChange={(e) => setFileSizeLabel(e.target.value)}
                        placeholder="e.g. 2.4 MB"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-academic-blue focus:outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Resource URL (HTTPS)</label>
                    <input
                      type="url"
                      value={resourceUrl}
                      onChange={(e) => setResourceUrl(e.target.value)}
                      required
                      placeholder="https://drive.google.com/..."
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-academic-blue focus:outline-none"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={allowDownload}
                      onChange={(e) => setAllowDownload(e.target.checked)}
                      className="rounded border-slate-300 text-academic-blue"
                    />
                    Allow students to download this resource
                  </label>
                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setShowAdd(false)}
                      className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="rounded-lg bg-academic-blue px-4 py-2 text-sm font-medium text-white hover:bg-blue-900 disabled:opacity-60"
                    >
                      {submitting ? 'Saving...' : 'Publish Material'}
                    </button>
                  </div>
                </>
              )}
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
