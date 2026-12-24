import React from 'react';
import { useExchangeStore } from '../../store/useExchangeStore';

export const NotificationPanel: React.FC = () => {
  const open = useExchangeStore((s) => s.notificationsOpen);
  const setOpen = useExchangeStore((s) => s.setNotificationsOpen);
  const notifications = useExchangeStore((s) => s.notifications);
  const markAllRead = useExchangeStore((s) => s.markAllNotificationsRead);

  if (!open) return null;

  const toneBar: Record<string, string> = {
    bull: 'bg-bull',
    bear: 'bg-bear',
    primary: 'bg-primary',
    amber: 'bg-amber',
  };

  return (
    <>
      <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
      <div className="fixed top-12 right-3 z-40 w-80 bg-surface border border-border-subtle rounded-md overflow-hidden">
        <div className="px-3 py-2 bg-surface-elevated border-b border-border flex items-center justify-between">
          <span className="font-label text-label-md text-on-surface">Execution Alerts</span>
          <button
            type="button"
            onClick={markAllRead}
            className="font-mono text-mono-xs text-primary hover:underline"
          >
            Mark all read
          </button>
        </div>
        <div className="max-h-80 overflow-y-auto divide-y divide-border">
          {notifications.length === 0 ? (
            <div className="p-4 text-center font-mono text-mono-xs text-on-surface-variant">
              No notifications
            </div>
          ) : (
            notifications.map((n) => (
              <div
                key={n.id}
                className={`px-3 py-2.5 flex gap-2.5 items-start ${
                  n.read ? 'bg-surface' : 'bg-surface-elevated/60'
                }`}
              >
                <span className={`w-1.5 h-1.5 mt-1.5 rounded-full shrink-0 ${toneBar[n.tone] || 'bg-primary'}`} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-label text-label-md text-on-surface truncate">{n.title}</span>
                    <span className="font-mono text-mono-xs text-on-surface-muted shrink-0">{n.ts}</span>
                  </div>
                  <p className="font-mono text-mono-xs text-on-surface-variant mt-0.5">{n.detail}</p>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </>
  );
};
