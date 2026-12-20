'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { motion } from 'framer-motion';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { Card, CardContent } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { cn } from '@/lib/utils';
import { useAuth } from '@/contexts/AuthContext';
import { search, countByKind, type SearchKind } from '@/lib/search';
import { Search, BookOpen, Code2, Map, History, GraduationCap, X } from 'lucide-react';

const searchFilters: { id: SearchKind | 'all'; label: string }[] = [
  { id: 'all', label: 'All Results' },
  { id: 'course', label: 'Courses' },
  { id: 'lesson', label: 'Lessons' },
  { id: 'code', label: 'Code Examples' },
  { id: 'roadmap', label: 'Roadmaps' },
  { id: 'activity', label: 'My Questions' },
];

const KIND_ICON: Record<SearchKind, React.ElementType> = { course: GraduationCap, lesson: BookOpen, code: Code2, roadmap: Map, activity: History };
const KIND_LABEL: Record<SearchKind, string> = { course: 'Course', lesson: 'Lesson', code: 'Code', roadmap: 'Roadmap', activity: 'Mine' };
const SUGGESTIONS = ['python lists', 'neural networks', 'SQL joins', 'react', 'AWS', 'binary search'];

function SearchInner() {
  const router = useRouter();
  const params = useSearchParams();
  const { user } = useAuth();
  const [query, setQuery] = useState(params.get('q') || '');
  const [activeFilter, setActiveFilter] = useState<SearchKind | 'all'>((params.get('type') as SearchKind) || 'all');

  // a new search from the navbar changes the URL while this page stays open: follow it
  useEffect(() => {
    const q = params.get('q') || '';
    const type = (params.get('type') as SearchKind) || 'all';
    setQuery(cur => (cur.trim() === q ? cur : q));
    setActiveFilter(cur => (cur === type ? cur : type));
  }, [params]);

  // keep the URL in sync so results can be shared / revisited with Back
  useEffect(() => {
    const t = setTimeout(() => {
      const sp = new URLSearchParams();
      if (query.trim()) sp.set('q', query.trim());
      if (activeFilter !== 'all') sp.set('type', activeFilter);
      const next = sp.toString();
      if (next !== params.toString()) router.replace(`/search${next ? `?${next}` : ''}`, { scroll: false });
    }, 250);
    return () => clearTimeout(t);
  }, [query, activeFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  const all = useMemo(() => search(query, { uid: user?.uid, limit: 200 }), [query, user?.uid]);
  const counts = useMemo(() => countByKind(all), [all]);
  const results = useMemo(() => (activeFilter === 'all' ? all : all.filter(r => r.kind === activeFilter)).slice(0, 60), [all, activeFilter]);

  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
      <form className="relative mb-8" onSubmit={e => e.preventDefault()} role="search">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
        <input
          type="search"
          aria-label="Search"
          placeholder="Search courses, lessons, code, roadmaps..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="w-full h-14 pl-12 pr-12 rounded-2xl border border-border bg-card text-lg focus:outline-none focus:ring-2 focus:ring-primary"
          autoFocus
        />
        {query && (
          <button type="button" onClick={() => setQuery('')} aria-label="Clear search" className="absolute right-4 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
            <X className="h-5 w-5" />
          </button>
        )}
      </form>

      <div className="flex flex-wrap gap-2 mb-8">
        {searchFilters.map((filter) => (
          <button
            key={filter.id}
            onClick={() => setActiveFilter(filter.id)}
            aria-pressed={activeFilter === filter.id}
            className={cn(
              'px-4 py-2 rounded-full text-sm font-medium transition-colors border',
              activeFilter === filter.id
                ? 'bg-primary text-primary-foreground border-primary'
                : 'bg-background text-muted-foreground border-border hover:border-primary/50'
            )}
          >
            {filter.label}{query.trim() ? ` (${counts[filter.id]})` : ''}
          </button>
        ))}
      </div>

      {!query.trim() ? (
        <div className="text-center py-16">
          <Search className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
          <p className="text-lg text-muted-foreground">Search across all your learning content</p>
          <p className="text-sm text-muted-foreground mt-1">Courses, lessons, code examples, career roadmaps, and questions you asked</p>
          <div className="flex flex-wrap justify-center gap-2 mt-6">
            {SUGGESTIONS.map(s => (
              <button key={s} onClick={() => setQuery(s)} className="px-3 py-1.5 rounded-full border border-border text-sm hover:bg-accent">{s}</button>
            ))}
          </div>
        </div>
      ) : results.length === 0 ? (
        <div className="text-center py-16 space-y-3">
          <p className="text-lg">No {activeFilter === 'all' ? 'results' : searchFilters.find(f => f.id === activeFilter)?.label.toLowerCase()} for &ldquo;{query}&rdquo;</p>
          {activeFilter !== 'all' && counts.all > 0 && (
            <button onClick={() => setActiveFilter('all')} className="text-primary underline text-sm">Show all {counts.all} results</button>
          )}
          <p className="text-sm text-muted-foreground">
            Or <Link href={`/classroom?topic=${encodeURIComponent(query)}`} className="text-primary underline">ask the AI teacher about &ldquo;{query}&rdquo;</Link>
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">{results.length}{results.length === 60 ? '+' : ''} result{results.length === 1 ? '' : 's'}</p>
          {results.map((r) => {
            const Icon = KIND_ICON[r.kind];
            return (
              <Link key={r.id} href={r.href} className="block">
                <Card hover className="cursor-pointer">
                  <CardContent className="flex items-start gap-4 py-4">
                    <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                      <Icon className="h-5 w-5 text-primary" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <h4 className="font-medium">{r.title}</h4>
                      <p className={cn('text-sm text-muted-foreground line-clamp-2', r.kind === 'code' && 'font-mono whitespace-pre-wrap text-xs')}>{r.snippet}</p>
                      <div className="flex items-center gap-2 mt-2">
                        <Badge variant="default" size="sm">{KIND_LABEL[r.kind]}</Badge>
                        <span className="text-xs text-muted-foreground truncate">{r.meta}</span>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </motion.div>
  );
}

export default function SearchPage() {
  return (
    <main className="min-h-screen">
      <Navbar />
      <div className="pt-20 pb-10">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <Suspense fallback={null}><SearchInner /></Suspense>
        </div>
      </div>
      <Footer />
    </main>
  );
}
