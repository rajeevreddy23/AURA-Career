'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { useTheme } from '@/contexts/ThemeContext';
import { useLanguage, SUPPORTED_LANGUAGES } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { cn } from '@/lib/utils';
import { toast } from 'react-hot-toast';
import { TEACHERS, type TeacherId } from '@/lib/ai/teachers';
import { playAuraVoice, stopAllVoicePlayback } from '@/lib/ai/voice';
import VoiceSettingsPanel from '@/components/voice/VoiceSettingsPanel';
import { downloadText } from '@/lib/utils/clipboard';
import { deleteCurrentAccount, authErrorMessage } from '@/lib/firebase/auth';
import {
  getFontSize, setFontSize as saveFontSizePref, type FontSize,
  getAudioPrefs, setAudioPrefs, type AudioPrefs,
  getNotificationPrefs, setNotificationPrefs, type NotificationPrefs,
} from '@/lib/preferences';
import {
  Sun, Moon, Monitor, Bell, Download, Volume2, Keyboard, Shield, Palette,
  Database, Trash2, Languages, Check, Play, Square,
} from 'lucide-react';

const settingsSections = [
  { id: 'appearance', label: 'Appearance', icon: Palette },
  { id: 'language', label: 'Language', icon: Languages },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'audio', label: 'Audio & Voice', icon: Volume2 },
  { id: 'keyboard', label: 'Keyboard Shortcuts', icon: Keyboard },
  { id: 'storage', label: 'Storage', icon: Database },
  { id: 'privacy', label: 'Privacy & Account', icon: Shield },
];

const NOTIFICATION_LABELS: Record<keyof NotificationPrefs, { title: string; desc: string }> = {
  learning: { title: 'Learning progress', desc: 'Courses to continue and lessons you are close to finishing' },
  achievements: { title: 'Achievements', desc: 'Certificates earned, study streaks and quiz results' },
  community: { title: 'Community', desc: 'Replies to discussions you started' },
  suggestions: { title: 'Study suggestions', desc: 'What to study next, based on your quiz scores and activity' },
};

const SPEEDS = [0.8, 1, 1.15, 1.3, 1.5];

const Toggle = ({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) => (
  <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={onClick}
    className={cn('h-7 w-12 rounded-full transition-colors relative shrink-0', on ? 'bg-primary' : 'bg-muted')}>
    <span className={cn('absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform', on ? 'translate-x-6' : 'translate-x-0.5')} />
  </button>
);

export default function SettingsPage() {
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const { language, setLanguage } = useLanguage();
  const { user, logout } = useAuth();
  const [activeSection, setActiveSection] = useState('appearance');
  const [isClient, setIsClient] = useState(false);

  const [fontSize, setFontSize] = useState<FontSize>('medium');
  const [notifications, setNotifications] = useState<NotificationPrefs>(getNotificationPrefs());
  const [audio, setAudio] = useState<AudioPrefs>(getAudioPrefs());
  const [defaultTeacher, setDefaultTeacher] = useState<TeacherId>('professor');
  const [previewing, setPreviewing] = useState(false);
  const [storageUsage, setStorageUsage] = useState(0);
  const [deleteAccountText, setDeleteAccountText] = useState('');
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showClearModal, setShowClearModal] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const measureStorage = () => {
    let total = 0;
    try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i) || ''; total += (k.length + (localStorage.getItem(k) || '').length) * 2; } } catch { /* ignore */ }
    setStorageUsage(total);
  };

  useEffect(() => {
    setIsClient(true);
    setFontSize(getFontSize());
    setNotifications(getNotificationPrefs());
    setAudio(getAudioPrefs());
    const t = localStorage.getItem('aura_teacher');
    if (t && TEACHERS.some(x => x.id === t)) setDefaultTeacher(t as TeacherId);
    measureStorage();
    return () => stopAllVoicePlayback();
  }, []);

  const saveFontSize = (size: FontSize) => {
    setFontSize(size); saveFontSizePref(size);
    toast.success(`Text size set to ${size}`);
  };
  const saveNotifications = (next: NotificationPrefs) => {
    setNotifications(next); setNotificationPrefs(next);
    toast.success('Notification preferences saved');
  };
  const saveAudio = (next: AudioPrefs, quiet = false) => {
    setAudio(next); setAudioPrefs(next);
    if (!quiet) toast.success('Voice settings saved');
  };
  const saveTeacher = (id: TeacherId) => {
    setDefaultTeacher(id); localStorage.setItem('aura_teacher', id);
    toast.success(`${TEACHERS.find(t => t.id === id)?.name} will teach your next class`);
  };
  const previewVoice = () => {
    if (previewing) { stopAllVoicePlayback(); setPreviewing(false); return; }
    const t = TEACHERS.find(x => x.id === defaultTeacher)!;
    setPreviewing(true);
    playAuraVoice({ text: `Hi, I am ${t.name}. This is how fast I will speak in class.`, teacherId: t.id, speed: audio.voiceSpeed, lang: 'en', onEnd: () => setPreviewing(false), onError: () => setPreviewing(false) });
  };

  const clearLocalData = () => {
    try {
      // Keep the sign-in session ("Remember me" keeps it under firebase:* keys) and the theme
      const keep = Object.keys(localStorage).filter(k => k.startsWith('firebase:') || k === 'aura-theme');
      const saved = keep.map(k => [k, localStorage.getItem(k) || ''] as const);
      localStorage.clear();
      saved.forEach(([k, v]) => localStorage.setItem(k, v));
      toast.success('Local data cleared');
      setTimeout(() => window.location.reload(), 600);
    } catch {
      toast.error('Could not clear local data');
    }
  };

  const exportData = () => {
    try {
      const data: Record<string, unknown> = {};
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i) || '';
        if (k.startsWith('firebase:')) continue; // sign-in tokens don't belong in a file people may share
        const v = localStorage.getItem(k) || '';
        try { data[k] = JSON.parse(v); } catch { data[k] = v; }
      }
      downloadText(`auracareer-data-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ exportedAt: new Date().toISOString(), account: user?.email || null, data }, null, 2), 'application/json');
      toast.success('Your data was downloaded');
    } catch {
      toast.error('Export failed');
    }
  };

  const deleteAccount = async () => {
    if (!user) {
      // No account: deleting means wiping this browser's data
      clearLocalData();
      setShowDeleteModal(false);
      return;
    }
    setDeleting(true);
    try {
      await deleteCurrentAccount();
      try { localStorage.clear(); } catch { /* ignore */ }
      toast.success('Your account and progress were deleted');
      setShowDeleteModal(false);
      router.push('/');
    } catch (error) {
      const code = String((error as { code?: string })?.code || '');
      toast.error(authErrorMessage(error, 'Could not delete the account. Please try again.'));
      if (code === 'auth/requires-recent-login') {
        setShowDeleteModal(false);
        await logout();
        router.push('/auth/login');
      }
    } finally {
      setDeleting(false);
      setDeleteAccountText('');
    }
  };

  if (!isClient) return null;

  return (
    <main className="min-h-screen bg-background text-foreground">
      <Navbar />
      <div className="pt-24 pb-16">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
            <div>
              <h1 className="text-3xl font-bold text-foreground">Platform Settings</h1>
              <p className="text-sm text-muted-foreground mt-1">Theme, language, teacher voice, notifications, and your data.</p>
            </div>

            <div className="grid lg:grid-cols-4 gap-6 items-start">
              <Card className="lg:col-span-1 border border-border shadow-sm">
                <CardContent className="p-2 space-y-1" role="tablist" aria-orientation="vertical">
                  {settingsSections.map((section) => (
                    <button key={section.id} role="tab" aria-selected={activeSection === section.id} onClick={() => setActiveSection(section.id)}
                      className={cn('w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all text-left',
                        activeSection === section.id ? 'bg-primary/10 text-primary font-bold shadow-sm' : 'text-muted-foreground hover:text-foreground hover:bg-accent')}>
                      <section.icon className="h-4 w-4 shrink-0" />
                      <span>{section.label}</span>
                    </button>
                  ))}
                </CardContent>
              </Card>

              <div className="lg:col-span-3 space-y-6">
                {activeSection === 'appearance' && (
                  <div className="space-y-6">
                    <Card>
                      <CardHeader>
                        <CardTitle>Color Scheme</CardTitle>
                        <CardDescription>Choose your interface theme</CardDescription>
                      </CardHeader>
                      <CardContent>
                        <div className="grid grid-cols-3 gap-4">
                          {[{ id: 'light', icon: Sun, label: 'Light' }, { id: 'dark', icon: Moon, label: 'Dark' }, { id: 'system', icon: Monitor, label: 'System' }].map((t) => (
                            <button key={t.id} aria-pressed={theme === t.id}
                              onClick={() => { setTheme(t.id as 'light' | 'dark' | 'system'); toast.success(`Theme set to ${t.label}`); }}
                              className={cn('flex flex-col items-center gap-3 p-5 rounded-2xl border-2 transition-all',
                                theme === t.id ? 'border-primary bg-primary/5 text-primary' : 'border-border hover:border-primary/50 text-muted-foreground')}>
                              <t.icon className="h-6 w-6" />
                              <span className="text-xs font-bold">{t.label}</span>
                            </button>
                          ))}
                        </div>
                      </CardContent>
                    </Card>

                    <Card>
                      <CardHeader>
                        <CardTitle>Text Size</CardTitle>
                        <CardDescription>Makes text and spacing larger or smaller on every page</CardDescription>
                      </CardHeader>
                      <CardContent>
                        <div className="flex flex-wrap gap-3">
                          {(['small', 'medium', 'large'] as FontSize[]).map((size) => (
                            <button key={size} aria-pressed={fontSize === size} onClick={() => saveFontSize(size)}
                              className={cn('px-6 py-2.5 rounded-xl border text-xs font-bold transition-all capitalize',
                                fontSize === size ? 'border-primary bg-primary/10 text-primary shadow-sm' : 'border-border hover:border-primary/40 text-muted-foreground')}>
                              {size} Text
                            </button>
                          ))}
                        </div>
                      </CardContent>
                    </Card>
                  </div>
                )}

                {activeSection === 'language' && (
                  <Card>
                    <CardHeader>
                      <CardTitle>Teaching Language</CardTitle>
                      <CardDescription>
                        The AI teachers answer, and read answers aloud, in this language. Certificates use it too. Menus stay in English.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {SUPPORTED_LANGUAGES.map((lang) => (
                          <button key={lang.code} aria-pressed={language === lang.code} onClick={() => setLanguage(lang.code)}
                            className={cn('p-3.5 rounded-2xl border transition-all flex items-center justify-between text-left',
                              language === lang.code ? 'border-primary bg-primary/10 text-primary font-bold shadow-sm' : 'border-border hover:border-primary/40 text-muted-foreground')}>
                            <div className="flex items-center space-x-3">
                              <span className="text-2xl">{lang.flag}</span>
                              <div>
                                <p className="text-sm font-semibold text-foreground">{lang.name}</p>
                                <p className="text-xs text-muted-foreground">{lang.nativeName}</p>
                              </div>
                            </div>
                            {language === lang.code && <Check className="w-4 h-4 text-primary" />}
                          </button>
                        ))}
                      </div>
                      <p className="text-xs text-muted-foreground">Spoken answers in other languages use a voice for that language when your device or the voice service has one.</p>
                    </CardContent>
                  </Card>
                )}

                {activeSection === 'notifications' && (
                  <Card>
                    <CardHeader>
                      <CardTitle>Notification Preferences</CardTitle>
                      <CardDescription>Choose what appears on your Notifications page</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-5">
                      {(Object.keys(NOTIFICATION_LABELS) as (keyof NotificationPrefs)[]).map((key) => (
                        <div key={key} className="flex items-center justify-between py-1 gap-4">
                          <div>
                            <p className="font-semibold text-sm text-foreground">{NOTIFICATION_LABELS[key].title}</p>
                            <p className="text-xs text-muted-foreground">{NOTIFICATION_LABELS[key].desc}</p>
                          </div>
                          <Toggle on={notifications[key]} label={NOTIFICATION_LABELS[key].title} onClick={() => saveNotifications({ ...notifications, [key]: !notifications[key] })} />
                        </div>
                      ))}
                      <Button variant="outline" size="sm" onClick={() => router.push('/notifications')}><Bell className="h-4 w-4 mr-2" /> Open Notifications</Button>
                    </CardContent>
                  </Card>
                )}

                {activeSection === 'audio' && (
                  <div className="space-y-4">
                  <Card>
                    <CardHeader>
                      <CardTitle>Teacher Voice</CardTitle>
                      <CardDescription>How the AI teachers speak in the Live Classroom</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-6">
                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <p className="font-medium text-sm text-foreground">Read answers aloud</p>
                          <p className="text-xs text-muted-foreground">When off, the class starts muted. You can still unmute with the speaker button.</p>
                        </div>
                        <Toggle on={audio.autoPlay} label="Read answers aloud" onClick={() => saveAudio({ ...audio, autoPlay: !audio.autoPlay })} />
                      </div>

                      <div className="space-y-2 pt-2 border-t">
                        <p className="font-medium text-sm text-foreground pt-3">Speaking speed</p>
                        <div className="flex flex-wrap gap-2">
                          {SPEEDS.map(s => (
                            <button key={s} aria-pressed={audio.voiceSpeed === s} onClick={() => saveAudio({ ...audio, voiceSpeed: s })}
                              className={cn('px-4 py-2 rounded-xl border text-xs font-bold', audio.voiceSpeed === s ? 'border-primary bg-primary/10 text-primary' : 'border-border text-muted-foreground hover:border-primary/40')}>
                              {s}x
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-4 border-t gap-4 flex-wrap">
                        <div>
                          <p className="font-medium text-sm text-foreground">Default teacher</p>
                          <p className="text-xs text-muted-foreground">Who teaches when you open the Live Classroom</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <select value={defaultTeacher} onChange={(e) => saveTeacher(e.target.value as TeacherId)} aria-label="Default teacher"
                            className="px-3.5 py-2 rounded-xl border bg-background text-xs font-semibold">
                            {TEACHERS.map(t => <option key={t.id} value={t.id}>{t.name} — {t.role}</option>)}
                          </select>
                          <Button variant="outline" size="sm" onClick={previewVoice}>
                            {previewing ? <><Square className="h-3.5 w-3.5 mr-1.5" /> Stop</> : <><Play className="h-3.5 w-3.5 mr-1.5" /> Preview</>}
                          </Button>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardHeader>
                      <CardTitle>Voices and Languages</CardTitle>
                      <CardDescription>Language, volume and a voice for each teacher</CardDescription>
                    </CardHeader>
                    <CardContent><VoiceSettingsPanel hideSpeed /></CardContent>
                  </Card>
                  </div>
                )}

                {activeSection === 'keyboard' && (
                  <Card>
                    <CardHeader>
                      <CardTitle>Keyboard Shortcuts</CardTitle>
                      <CardDescription>Shortcuts that work across AuraCareer</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {[
                          { key: 'Ctrl / ⌘ + K', desc: 'Open search (any page)' },
                          { key: 'Esc', desc: 'Close search or menus' },
                          { key: 'Enter', desc: 'Send your question (Live Classroom)' },
                          { key: 'Shift + Enter', desc: 'New line in your question' },
                        ].map((shortcut) => (
                          <div key={shortcut.key} className="flex items-center justify-between p-3 rounded-xl bg-accent/40 border border-border">
                            <span className="text-xs font-medium text-muted-foreground">{shortcut.desc}</span>
                            <kbd className="px-2 py-1 rounded-lg bg-background border text-xs font-bold font-mono text-primary">{shortcut.key}</kbd>
                          </div>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                )}

                {activeSection === 'storage' && (
                  <Card>
                    <CardHeader>
                      <CardTitle>Data on This Device</CardTitle>
                      <CardDescription>Progress, certificates, notes and settings are saved in this browser</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-5">
                      <div className="flex items-center justify-between p-4 border rounded-2xl bg-card gap-4">
                        <div>
                          <p className="font-semibold text-sm text-foreground">Export my data</p>
                          <p className="text-xs text-muted-foreground">Download everything saved in this browser as a JSON file</p>
                        </div>
                        <Button variant="outline" size="sm" onClick={exportData}><Download className="h-4 w-4 mr-1.5" /> Export</Button>
                      </div>
                      <div className="flex items-center justify-between p-4 border rounded-2xl bg-card gap-4">
                        <div>
                          <p className="font-semibold text-sm text-foreground">Clear local data</p>
                          <p className="text-xs text-muted-foreground">{(storageUsage / 1024).toFixed(1)} KB used. Removes progress, certificates and settings from this browser. You stay signed in.</p>
                        </div>
                        <Button variant="destructive" size="sm" onClick={() => setShowClearModal(true)}>Clear</Button>
                      </div>
                    </CardContent>
                  </Card>
                )}

                {activeSection === 'privacy' && (
                  <Card>
                    <CardHeader>
                      <CardTitle>Privacy & Account</CardTitle>
                      <CardDescription>Your data and your AuraCareer account</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <p className="text-sm text-muted-foreground">
                        AuraCareer has no ads or tracking. Questions, code and resume text you submit are sent to the AI service to generate answers.
                        Read the <a href="/privacy" className="text-primary underline">Privacy Policy</a> for details.
                      </p>
                      <div className="pt-4 border-t space-y-3">
                        <Button variant="outline" className="w-full justify-start text-xs font-semibold" onClick={exportData}>
                          <Download className="h-4 w-4 mr-2" /> Export my data
                        </Button>
                        <Button variant="destructive" className="w-full justify-start text-xs font-semibold bg-destructive/10 text-destructive hover:bg-destructive hover:text-white" onClick={() => setShowDeleteModal(true)}>
                          <Trash2 className="h-4 w-4 mr-2" /> {user ? 'Delete account & progress' : 'Delete my progress'}
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      </div>

      {showClearModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <Card className="w-full max-w-md shadow-2xl bg-card">
            <CardHeader>
              <CardTitle>Clear local data?</CardTitle>
              <CardDescription>This removes your progress, certificates, notes and settings from this browser. It cannot be undone. Export first if you want a copy.</CardDescription>
            </CardHeader>
            <CardContent className="flex gap-2 justify-end">
              <Button variant="outline" onClick={() => setShowClearModal(false)}>Cancel</Button>
              <Button variant="destructive" onClick={() => { setShowClearModal(false); clearLocalData(); }}>Clear data</Button>
            </CardContent>
          </Card>
        </div>
      )}

      {showDeleteModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <Card className="w-full max-w-md shadow-2xl border-destructive/30 bg-card">
            <CardHeader>
              <CardTitle className="text-destructive">{user ? 'Delete Account' : 'Delete Progress'}</CardTitle>
              <CardDescription>
                {user
                  ? `This permanently deletes the account ${user.email || ''} and all progress, certificates and notes in this browser. This cannot be undone.`
                  : 'This permanently erases all progress, certificates and notes saved in this browser.'}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <label htmlFor="confirm-delete" className="text-xs font-semibold">
                  Type <span className="font-mono bg-muted px-1.5 py-0.5 rounded text-destructive">DELETE</span> to confirm
                </label>
                <input id="confirm-delete" type="text" value={deleteAccountText} onChange={(e) => setDeleteAccountText(e.target.value)}
                  className="w-full px-3.5 py-2 border rounded-xl bg-background text-sm" placeholder="DELETE" autoFocus />
              </div>
              <div className="flex gap-2 justify-end pt-2">
                <Button variant="outline" onClick={() => { setShowDeleteModal(false); setDeleteAccountText(''); }}>Cancel</Button>
                <Button variant="destructive" disabled={deleteAccountText !== 'DELETE' || deleting} isLoading={deleting} onClick={deleteAccount}>
                  {user ? 'Delete Account' : 'Delete Progress'}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      <Footer />
    </main>
  );
}
