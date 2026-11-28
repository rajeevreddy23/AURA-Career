'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import { useRouter } from 'next/navigation';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { Card, CardContent } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { cn, formatTimeAgo } from '@/lib/utils';
import { useAuth } from '@/contexts/AuthContext';
import { getNotifications, markNotificationsRead, dismissNotifications, type AppNotification, type NotificationKind } from '@/lib/notifications';
import { Bell, BookOpen, Award, MessageSquare, CheckCheck, X, Bot, Trash2, Settings } from 'lucide-react';

type Tab = 'All' | 'Unread' | NotificationKind;
const TABS: Tab[] = ['All', 'Unread', 'Learning', 'Achievement', 'Community', 'AI'];
const TAB_LABEL: Record<Tab, string> = { All: 'All', Unread: 'Unread', Learning: 'Learning', Achievement: 'Achievements', Community: 'Community', AI: 'Suggestions' };
const STYLE: Record<NotificationKind, { icon: React.ElementType; color: string }> = {
  Learning: { icon: BookOpen, color: 'bg-blue-500/10 text-blue-500' },
  Achievement: { icon: Award, color: 'bg-orange-500/10 text-orange-500' },
  Community: { icon: MessageSquare, color: 'bg-green-500/10 text-green-500' },
  AI: { icon: Bot, color: 'bg-primary/10 text-primary' },
};

export default function NotificationsPage() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const uid = user?.uid;
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [activeTab, setActiveTab] = useState<Tab>('All');

  const refresh = useCallback(() => setNotifications(getNotifications(uid)), [uid]);
  useEffect(() => {
    if (loading) return;
    refresh();
    const on = () => refresh();
    window.addEventListener('aura:activity', on);
    window.addEventListener('aura:prefs', on);
    window.addEventListener('storage', on);
    return () => { window.removeEventListener('aura:activity', on); window.removeEventListener('aura:prefs', on); window.removeEventListener('storage', on); };
  }, [loading, refresh]);

  const unreadCount = notifications.filter(n => !n.read).length;
  const filtered = notifications.filter(n => activeTab === 'All' ? true : activeTab === 'Unread' ? !n.read : n.kind === activeTab);

  const markAsRead = (id: string) => { markNotificationsRead([id], uid); refresh(); };
  const markAllRead = () => { markNotificationsRead(notifications.map(n => n.id), uid); refresh(); };
  const remove = (id: string) => { dismissNotifications([id], uid); refresh(); };
  const clearAll = () => { dismissNotifications(filtered.map(n => n.id), uid); refresh(); };

  return (
    <main className="min-h-screen">
      <Navbar />
      <div className="pt-20 pb-10">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-8 gap-4">
              <div className="flex items-center gap-3">
                <h1 className="text-3xl font-bold">Notifications</h1>
                {unreadCount > 0 && <Badge variant="default" className="text-sm">{unreadCount} new</Badge>}
              </div>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={markAllRead} disabled={!unreadCount}><CheckCheck className="h-4 w-4 mr-2" /> Mark All Read</Button>
                <Button variant="ghost" size="sm" onClick={clearAll} disabled={!filtered.length} className="text-destructive hover:text-destructive"><Trash2 className="h-4 w-4 mr-2" /> Clear {activeTab === 'All' ? 'All' : 'These'}</Button>
                <Link href="/settings" aria-label="Notification settings" title="Notification settings" className="h-9 w-9 grid place-items-center rounded-lg hover:bg-accent text-muted-foreground"><Settings className="h-4 w-4" /></Link>
              </div>
            </div>

            <div className="flex overflow-x-auto pb-2 mb-6 gap-2 no-scrollbar">
              {TABS.map(tab => {
                const n = tab === 'All' ? notifications.length : tab === 'Unread' ? unreadCount : notifications.filter(x => x.kind === tab).length;
                return (
                  <Button key={tab} variant={activeTab === tab ? 'default' : 'secondary'} size="sm" onClick={() => setActiveTab(tab)} aria-pressed={activeTab === tab} className="rounded-full whitespace-nowrap">
                    {TAB_LABEL[tab]}{n ? ` (${n})` : ''}
                  </Button>
                );
              })}
            </div>

            <div className="space-y-3">
              <AnimatePresence>
                {filtered.length === 0 ? (
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="text-center py-12 text-muted-foreground space-y-3">
                    <Bell className="h-12 w-12 mx-auto opacity-20" />
                    <p>{activeTab === 'All' ? 'You are all caught up.' : `Nothing in ${TAB_LABEL[activeTab]}.`}</p>
                    <p className="text-sm">Notifications appear as you enrol in courses, take quizzes, earn certificates and post in the Community.</p>
                  </motion.div>
                ) : filtered.map((notif) => {
                  const { icon: Icon, color } = STYLE[notif.kind];
                  return (
                    <motion.div key={notif.id} layout initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 100 }} transition={{ duration: 0.2 }}>
                      <Card className={cn('transition-all relative group cursor-pointer overflow-hidden', !notif.read ? 'bg-primary/[0.03] border-primary/30 shadow-sm' : 'hover:border-border/80')}
                        onClick={() => { if (!notif.read) markAsRead(notif.id); }}>
                        <CardContent className="flex items-start gap-4 py-4 pr-12">
                          <div className={cn('h-10 w-10 rounded-xl flex items-center justify-center shrink-0', color)}><Icon className="h-5 w-5" /></div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-start justify-between gap-4">
                              <div className="space-y-1">
                                <h4 className={cn('font-medium text-sm', !notif.read && 'font-semibold')}>{notif.title}</h4>
                                <p className="text-sm text-muted-foreground">{notif.description}</p>
                                {notif.actionUrl && (
                                  <Button size="sm" variant="secondary" className="mt-2 text-xs h-7"
                                    onClick={(e) => { e.stopPropagation(); markAsRead(notif.id); router.push(notif.actionUrl!); }}>
                                    {notif.actionLabel || 'Open'}
                                  </Button>
                                )}
                              </div>
                              {new Date(notif.at).getTime() > 0 && <span className="text-xs text-muted-foreground shrink-0">{formatTimeAgo(notif.at)}</span>}
                            </div>
                          </div>
                          {!notif.read && <span className="absolute top-1/2 -translate-y-1/2 right-12 h-2 w-2 rounded-full bg-primary shrink-0" />}
                          <Button variant="ghost" size="icon" aria-label="Dismiss notification"
                            className="absolute right-2 top-2 sm:opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity h-8 w-8 text-muted-foreground hover:text-destructive"
                            onClick={(e) => { e.stopPropagation(); remove(notif.id); }}>
                            <X className="h-4 w-4" />
                          </Button>
                        </CardContent>
                      </Card>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </div>
          </motion.div>
        </div>
      </div>
      <Footer />
    </main>
  );
}
