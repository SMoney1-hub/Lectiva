import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../components/Toast';
import { listNotificationsForUser, markNotificationRead } from '../lib/firestore-service';
import type { NotificationCategory, NotificationItem } from '../lib/types';

interface NotificationsPageProps {
  onNavigate: (path: string) => void;
  onUnreadChange?: (count: number) => void;
}

export const NotificationsPage: React.FC<NotificationsPageProps> = ({ onNavigate, onUnreadChange }) => {
  const { profile } = useAuth();
  const { notify: toast } = useToast();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState<'all' | NotificationCategory>('all');

  const loadData = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    try {
      const list = await listNotificationsForUser(profile.uid);
      setItems(list);
      onUnreadChange?.(list.filter((n) => !n.read).length);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not load notifications.', 'error');
    } finally {
      setLoading(false);
    }
  }, [profile, onUnreadChange, toast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filtered = useMemo(() => {
    if (category === 'all') return items;
    return items.filter((i) => i.category === category);
  }, [items, category]);

  const handleMarkRead = async (item: NotificationItem) => {
    if (!item.read) {
      try {
        await markNotificationRead(item.id);
        setItems((prev) => {
          const next = prev.map((n) => (n.id === item.id ? { ...n, read: true } : n));
          onUnreadChange?.(next.filter((n) => !n.read).length);
          return next;
        });
      } catch {
        // Ignore non-fatal read flag failure
      }
    }
    if (item.link) onNavigate(item.link);
  };

  const handleMarkAll = async () => {
    const unread = items.filter((i) => !i.read);
    if (unread.length === 0) return;
    try {
      await Promise.all(unread.map((i) => markNotificationRead(i.id)));
      setItems((prev) => prev.map((n) => ({ ...n, read: true })));
      onUnreadChange?.(0);
      toast('All notifications marked as read.', 'success');
    } catch {
      toast('Could not mark all notifications as read.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Notifications</h2>
          <p className="text-sm text-slate-600 mt-1">
            Stay updated on lectures, cancellations, materials, assignments, and announcements.
          </p>
        </div>
        {items.some((i) => !i.read) && (
          <button
            type="button"
            onClick={() => void handleMarkAll()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <CheckCheck className="h-4 w-4" />
            Mark all read
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        {(['all', 'lecture', 'cancellation', 'enrolment', 'material', 'assignment', 'quiz', 'recording', 'announcement'] as const).map(
          (cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize ${
                category === cat ? 'bg-academic-blue text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {cat}
            </button>
          )
        )}
      </div>

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading notifications...
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
          <Bell className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-3 text-sm font-medium text-slate-900">You are all caught up</p>
          <p className="mt-1 text-xs text-slate-500">No notifications in this category.</p>
        </div>
      ) : (
        <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white overflow-hidden">
          {filtered.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => void handleMarkRead(n)}
              className={`w-full text-left px-5 py-4 hover:bg-slate-50 transition-colors flex items-start justify-between gap-4 ${
                n.read ? 'bg-white' : 'bg-blue-50/40'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs">
                  <span className="uppercase font-semibold tracking-wide text-academic-blue">{n.category}</span>
                  {!n.read && <span className="text-slate-500 font-medium">· Unread</span>}
                </div>
                <p className="mt-1 text-sm font-semibold text-slate-900">{n.title}</p>
                <p className="mt-0.5 text-xs text-slate-600">{n.body}</p>
              </div>
              {n.link && <span className="shrink-0 text-xs font-medium text-academic-blue">Open</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
