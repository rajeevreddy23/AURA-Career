import { NextRequest, NextResponse } from 'next/server';

const ADZUNA_APP_ID = process.env.ADZUNA_APP_ID || '';
const ADZUNA_API_KEY = process.env.ADZUNA_API_KEY || '';

const SOURCE_TAGS = {
  remotive: 'Remotive',
  remoteok: 'RemoteOK',
  arbeitnow: 'Arbeitnow',
  adzuna: 'Adzuna',
  jobicy: 'Jobicy',
  himalayas: 'Himalayas',
  themuse: 'The Muse',
};

// India tiers: Tier 1 metros, Tier 2 and Tier 3 cities (The Muse location names)
const INDIA_CITIES: Array<{ tier: 1 | 2 | 3; name: string }> = [
  { tier: 1, name: 'Bangalore, India' }, { tier: 1, name: 'Hyderabad, India' }, { tier: 1, name: 'Pune, India' },
  { tier: 1, name: 'Mumbai, India' }, { tier: 1, name: 'Chennai, India' }, { tier: 1, name: 'Delhi, India' },
  { tier: 2, name: 'Kolkata, India' }, { tier: 2, name: 'Ahmedabad, India' }, { tier: 2, name: 'Noida, India' }, { tier: 2, name: 'Gurgaon, India' },
  { tier: 3, name: 'Kochi, India' }, { tier: 3, name: 'Coimbatore, India' }, { tier: 3, name: 'Visakhapatnam, India' }, { tier: 3, name: 'Vijayawada, India' },
];

function normalizeText(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, ' ')
    .replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
}

function deduplicateJobs(jobs: Array<any>, seen: Set<string>, allJobs: Array<any>) {
  for (const job of jobs) {
    const title = normalizeText(job.title || job.role || job.position || job.name) || 'Position';
    const company = normalizeText(job.company || job.company_name || job.employer) || 'Unknown Company';
    const key = `${title}|${company}|${normalizeText(job.location)}`.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      allJobs.push(job);
    }
  }
}

function deriveTags(roles: string[], skills: string[]): string[] {
  const raw = [...roles, ...skills].join(' ').toLowerCase();
  const known: Record<string, string> = {
    'react': 'react',
    'reactjs': 'react',
    'react.js': 'react',
    'node': 'node',
    'node.js': 'node',
    'nodejs': 'node',
    'python': 'python',
    'javascript': 'javascript',
    'typescript': 'typescript',
    'go': 'golang',
    'golang': 'golang',
    'java': 'java',
    'rust': 'rust',
    'cpp': 'c++',
    'c++': 'c++',
    'sql': 'sql',
    'postgres': 'postgresql',
    'postgresql': 'postgresql',
    'mysql': 'mysql',
    'mongodb': 'mongodb',
    'aws': 'aws',
    'azure': 'azure',
    'gcp': 'gcp',
    'docker': 'docker',
    'kubernetes': 'kubernetes',
    'devops': 'devops',
    'frontend': 'frontend',
    'backend': 'backend',
    'fullstack': 'fullstack',
    'full-stack': 'fullstack',
    'data': 'data',
    'machine learning': 'machine-learning',
    'ai': 'ai',
    'linux': 'linux',
    'git': 'git',
    'laravel': 'laravel',
    'php': 'php',
    'ruby': 'ruby',
    'rails': 'rails',
    'graphql': 'graphql',
    'flutter': 'flutter',
    'android': 'android',
    'ios': 'ios',
    'c#': 'csharp',
    'csharp': 'csharp',
    'vue': 'vue',
    'angular': 'angular',
    'svelte': 'svelte',
    'nextjs': 'nextjs',
    'next.js': 'nextjs',
    'wordpress': 'wordpress',
    'design': 'design',
    'dev': 'dev',
  };
  const found: string[] = [];
  const allWords = raw.split(/[^a-z0-9+#.]+/);
  const has = (w: string) => raw.includes(w.toLowerCase());
  for (const key of Object.keys(known)) {
    if (has(key) && !found.includes(known[key])) found.push(known[key]);
  }
  if (found.length === 0 && allWords.length > 0) {
    // Fall back to role keywords (e.g. "engineer", "developer")
    for (const w of allWords) {
      if (['engineer', 'developer', 'software', 'analyst', 'manager', 'designer', 'scientist'].includes(w)) {
        if (!found.includes(w)) found.push(w);
        break;
      }
    }
  }
  return found.slice(0, 3);
}

const GENERIC_ROLE_WORDS = new Set([
  'developer', 'engineer', 'software', 'analyst', 'manager', 'designer', 'scientist',
  'systems', 'system', 'services', 'solutions', 'junior', 'senior', 'lead', 'principal', 'staff', 'full', 'stack', 'frontend',
  'backend', 'architect', 'specialist', 'associate', 'director', 'head', 'intern',
  'internship', 'golang', 'ios', 'data', 'product', 'remote', 'offshore', 'onsite',
]);

function roleHeadWords(roles: string[]): string[] {
  const words = new Set<string>();
  for (const role of roles) {
    for (const w of role.toLowerCase().replace(/[^a-z0-9+#.-]+/g, ' ').split(/\s+/)) {
      if ((w.length > 2 || w === 'ai' || w === 'ml') && !GENERIC_ROLE_WORDS.has(w)) words.add(w);
    }
  }
  return [...words];
}

function boundaryRegex(term: string): RegExp {
  const safe = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^a-z0-9+#])${safe}([^a-z0-9+#]|$)`, 'i');
}

function computeMatch(title: string, description: string, skills: string[], roles: string[]): number {
  const hay = `${title} ${description}`.toLowerCase();
  const terms: string[] = [];
  for (const s of skills) {
    const t = s.trim().toLowerCase();
    if (t.length > 1) terms.push(t);
  }
  for (const w of roleHeadWords(roles)) {
    if (!terms.includes(w)) terms.push(w);
  }
  if (terms.length === 0) return 50;

  let hits = 0;
  for (const term of terms) {
    if (term.includes(' ') ? hay.includes(term) : boundaryRegex(term).test(hay)) hits++;
  }
  let score = Math.round((hits / terms.length) * 100);

  const titleLower = title.toLowerCase();
  const titleHits = terms.filter((t) =>
    t.includes(' ') ? titleLower.includes(t) : boundaryRegex(t).test(titleLower)
  ).length;
  if (titleHits > 0) score = Math.min(99, score + 8 * titleHits);

  return score;
}

function matchesQuery(hay: string, skills: string[], roles: string[]): boolean {
  const h = hay.toLowerCase();
  for (const t of skills) {
    const term = t.trim().toLowerCase();
    if (term.length > 1 && (term.includes(' ') ? h.includes(term) : boundaryRegex(term).test(h))) return true;
  }
  for (const w of roleHeadWords(roles)) {
    if (boundaryRegex(w).test(h)) return true;
  }
  return false;
}

const TIMEOUT_MS = 10000;

function timedFetch(url: string, init?: RequestInit): Promise<Response> {
  return fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
}

type Job = { title: string; company: string; location: string; source: string; description: string; url: string; postedDate: string; matchScore: number };
type SourceStatus = { name: string; ok: boolean; count: number; error?: string };

type Region = 'any' | 'remote' | 'india' | 'us' | 'europe';
function regionOf(loc: string): Region {
  const l = (loc || '').toLowerCase().trim();
  if (!l) return 'any';
  if (/remote/.test(l)) return 'remote';
  if (/india|bangalore|bengaluru|hyderabad|mumbai|pune|chennai|delhi|noida|gurgaon|kolkata/.test(l)) return 'india';
  if (/^us$|usa|united states|america/.test(l)) return 'us';
  if (/europe|uk|germany|france|spain|netherlands|berlin|london/.test(l)) return 'europe';
  return 'any';
}
const REGION_WORDS: Record<Region, RegExp | null> = {
  any: null, remote: null,
  india: /india|bangalore|bengaluru|hyderabad|mumbai|pune|chennai|delhi|noida|gurgaon|gurugram|kolkata|apac|asia|worldwide|anywhere|global/i,
  us: /\busa?\b|united states|america|new york|san francisco|california|texas|seattle|austin|boston|chicago|worldwide|anywhere|global/i,
  europe: /europe|\buk\b|united kingdom|germany|france|spain|netherlands|berlin|london|paris|amsterdam|ireland|poland|portugal|emea|worldwide|anywhere|global/i,
};
const locationOk = (region: Region, loc: string) => { const re = REGION_WORDS[region]; return !re || re.test(loc || ''); };

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { roles, skills, location } = body;

    const searchRoles: string[] = Array.isArray(roles) && roles.filter(Boolean).length > 0 ? roles.filter(Boolean).slice(0, 3) : ['Software Engineer'];
    const searchSkills: string[] = Array.isArray(skills) ? skills.slice(0, 8) : [];
    const searchLocation: string = typeof location === 'string' ? location : '';
    const region = regionOf(searchLocation);
    // API search terms: drop qualifiers like "– Multi-Agent Systems" so boards return their real matches
    const primaryRole = (searchRoles[0].split(/[–—|\/(,]| - /)[0] || searchRoles[0]).trim();
    const query = [primaryRole, ...searchSkills].slice(0, 6).join(' ');
    const tags = deriveTags(searchRoles, searchSkills);
    const jobs: Job[] = [];
    const statuses: SourceStatus[] = [];
    const seen = new Set<string>();
    const mk = (title: string, company: string, loc: string, source: string, fullDescription: string, url: string, date: string | number | undefined): Job => ({
      title: title || 'Open role', company: company || 'Company not listed', location: loc || (region === 'remote' ? 'Remote' : 'Not specified'), source,
      description: fullDescription.slice(0, 400) || 'See the listing for details.', url,
      postedDate: date ? (isNaN(new Date(date).getTime()) ? 'Recent' : new Date(date).toLocaleDateString()) : 'Recent',
      matchScore: computeMatch(title, fullDescription, searchSkills, searchRoles),
    });
    // keep a listing when it matches the skills/role; if a board matched nothing, relax to the role words only
    const relevant = (hay: string) => {
      const titlePart = hay.slice(0, 90);
      if (matchesQuery(titlePart, searchSkills, searchRoles)) return true;
      const hits = searchSkills.filter((t) => { const x = t.trim().toLowerCase(); return x.length > 1 && (x.includes(' ') ? hay.toLowerCase().includes(x) : boundaryRegex(x).test(hay)); }).length;
      return hits >= 3;
    };

    const run = async (name: string, fn: () => Promise<Job[]>) => {
      try { const out = await fn(); deduplicateJobs(out, seen, jobs); statuses.push({ name, ok: true, count: out.length }); }
      catch (e: any) { statuses.push({ name, ok: false, count: 0, error: (e?.name === 'TimeoutError' ? 'timed out' : e?.message) || 'failed' }); }
    };
    const getJson = async (url: string, init?: RequestInit) => {
      const r = await timedFetch(url, init); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json();
    };

    await Promise.all([
      // Remotive: remote jobs in every category (search by role)
      run('Remotive', async () => {
        const d = await getJson(`https://remotive.com/api/remote-jobs?search=${encodeURIComponent(primaryRole)}&limit=60`);
        return (d.jobs || []).filter((j: any) => locationOk(region === 'remote' ? 'any' : region, normalizeText(j.candidate_required_location)) && relevant(`${normalizeText(j.title)} ${normalizeText(j.tags?.join(' '))} ${normalizeText(j.description)}`))
          .slice(0, 14).map((j: any) => mk(normalizeText(j.title), normalizeText(j.company_name), normalizeText(j.candidate_required_location) || 'Remote', SOURCE_TAGS.remotive, normalizeText(j.description), j.url || '', j.publication_date));
      }),
      run('RemoteOK', async () => {
        const d = await getJson(`https://remoteok.com/api${tags.length ? `?tags=${tags[0]}` : ''}`, { headers: { 'User-Agent': 'Mozilla/5.0' } });
        return (Array.isArray(d) ? d.slice(1) : []).filter((j: any) => locationOk(region === 'remote' ? 'any' : region, normalizeText(j.location)) && relevant(`${normalizeText(j.position)} ${normalizeText(j.tags?.join(' '))} ${normalizeText(j.description)}`))
          .slice(0, 14).map((j: any) => mk(normalizeText(j.position), normalizeText(j.company), normalizeText(j.location) || 'Remote', SOURCE_TAGS.remoteok, normalizeText(j.description), j.apply_url || (j.slug ? `https://remoteok.com/remote-jobs/${j.slug}` : j.url || ''), j.date));
      }),
      run('Arbeitnow', async () => {
        if (region === 'india' || region === 'us') return [];
        const d = await getJson('https://www.arbeitnow.com/api/job-board-api');
        return (d.data || []).filter((j: any) => (region !== 'remote' || j.remote) && relevant(`${normalizeText(j.title)} ${normalizeText(j.tags?.join(' '))} ${normalizeText(j.description)}`))
          .slice(0, 14).map((j: any) => mk(normalizeText(j.title), normalizeText(j.company_name), normalizeText(j.location) || (j.remote ? 'Remote' : ''), SOURCE_TAGS.arbeitnow, normalizeText(j.description), j.url || '', j.created_at ? j.created_at * 1000 : undefined));
      }),
      // Jobicy: remote jobs with a geography filter (India, USA, Europe)
      run('Jobicy', async () => {
        const geo = region === 'india' ? '&geo=india' : region === 'us' ? '&geo=usa' : region === 'europe' ? '&geo=europe' : '';
        const d = await getJson(`https://jobicy.com/api/v2/remote-jobs?count=50${geo}&tag=${encodeURIComponent(primaryRole)}`);
        return (d.jobs || []).filter((j: any) => relevant(`${normalizeText(j.jobTitle)} ${normalizeText(j.jobIndustry)} ${normalizeText(j.jobExcerpt)}`))
          .slice(0, 14).map((j: any) => mk(normalizeText(j.jobTitle), normalizeText(j.companyName), normalizeText(Array.isArray(j.jobGeo) ? j.jobGeo.join(', ') : j.jobGeo) || 'Remote', SOURCE_TAGS.jobicy, normalizeText(j.jobDescription || j.jobExcerpt), j.url || '', j.pubDate));
      }),
      // Himalayas: remote jobs, with country restrictions
      run('Himalayas', async () => {
        const d = await getJson(`https://himalayas.app/jobs/api/search?q=${encodeURIComponent(primaryRole)}&sort=recent`);
        return (d.jobs || []).filter((j: any) => locationOk(region === 'remote' ? 'any' : region, (j.locationRestrictions || []).join(', ') || 'worldwide') && relevant(`${normalizeText(j.title)} ${normalizeText((j.categories || []).join(' '))} ${normalizeText(j.excerpt)}`))
          .slice(0, 14).map((j: any) => mk(normalizeText(j.title), normalizeText(j.companyName), (j.locationRestrictions || []).join(', ') || 'Remote (worldwide)', SOURCE_TAGS.himalayas, normalizeText(j.description || j.excerpt), j.applicationLink || j.guid || '', j.pubDate ? j.pubDate * 1000 : undefined));
      }),
      // The Muse: on-site and hybrid roles by city (free, no key). India searches every tier-1/2/3 city.
      run('The Muse', async () => {
        if (region !== 'india' && region !== 'us' && region !== 'europe') return [];
        const cities = region === 'india' ? INDIA_CITIES.map(c => c.name) : region === 'us' ? ['New York City, NY', 'San Francisco, CA', 'Seattle, WA'] : ['London, United Kingdom', 'Berlin, Germany'];
        const out: Job[] = [];
        const results = await Promise.all(cities.map(c => getJson(`https://www.themuse.com/api/public/jobs?page=0&descending=true&location=${encodeURIComponent(c)}`).catch(() => ({ results: [] }))));
        results.forEach((d: any, i: number) => {
          for (const j of d.results || []) {
            const hay = `${normalizeText(j.name)} ${normalizeText((j.categories || []).map((c: any) => c.name).join(' '))} ${normalizeText(j.contents)}`;
            if (!relevant(hay)) continue;
            const loc = (j.locations || []).map((l: any) => l.name).join(' / ') || cities[i];
            out.push(mk(normalizeText(j.name), normalizeText(j.company?.name), loc, SOURCE_TAGS.themuse, normalizeText(j.contents), j.refs?.landing_page || '', j.publication_date));
          }
        });
        return out.slice(0, 30);
      }),
      // Adzuna: on-site and hybrid jobs; the country follows the chosen location
      run('Adzuna', async () => {
        if (!ADZUNA_APP_ID || !ADZUNA_API_KEY) throw new Error('not configured (set ADZUNA_APP_ID and ADZUNA_API_KEY)');
        const countries = region === 'india' ? ['in'] : region === 'europe' ? ['gb', 'de'] : region === 'us' ? ['us'] : ['in', 'us'];
        const where = region === 'remote' || region === 'any' ? '' : /^(india|us|europe)$/i.test(searchLocation) ? '' : searchLocation;
        const out: Job[] = [];
        for (const c of countries) {
          const d = await getJson(`https://api.adzuna.com/v1/api/jobs/${c}/search/1?app_id=${ADZUNA_APP_ID}&app_key=${ADZUNA_API_KEY}&results_per_page=15&what=${encodeURIComponent(query)}${where ? `&where=${encodeURIComponent(where)}` : ''}&content-type=application/json`);
          for (const j of d.results || []) out.push(mk(normalizeText(j.title), normalizeText(j.company?.display_name), normalizeText(j.location?.display_name), SOURCE_TAGS.adzuna, normalizeText(j.description), j.redirect_url || '', j.created));
        }
        return out;
      }),
    ]);

    const ts = (j: Job) => { const t = Date.parse(j.postedDate); return isNaN(t) ? 0 : t; };
    const ranked = jobs.filter(j => j.url && j.matchScore >= 20).sort((a, b) => (ts(b) - ts(a)) || (b.matchScore - a.matchScore)).slice(0, 40);

    // Real job-board searches for the same role (we never invent listings: everything in `jobs` came from a live API)
    const where = region === 'remote' ? 'remote' : region === 'india' ? 'India' : region === 'us' ? 'United States' : region === 'europe' ? 'Europe' : (searchLocation || 'remote');
    const q = encodeURIComponent(primaryRole);
    const loc = encodeURIComponent(where);
    const slug = primaryRole.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const searchLinks = [
      { site: 'LinkedIn', url: `https://www.linkedin.com/jobs/search/?keywords=${q}&location=${loc}${where === 'remote' ? '&f_WT=2' : ''}` },
      { site: 'Indeed', url: `https://${region === 'india' ? 'in.indeed.com' : 'www.indeed.com'}/jobs?q=${q}&l=${loc}` },
      { site: 'Naukri', url: `https://www.naukri.com/${slug}-jobs${where === 'remote' ? '?wfhType=2' : region === 'india' || region === 'any' ? '' : `-in-${where.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}` },
      { site: 'Google Jobs', url: `https://www.google.com/search?q=${encodeURIComponent(`${primaryRole} jobs ${where}`)}&ibp=htl;jobs` },
      { site: 'Wellfound', url: `https://wellfound.com/role/${slug}` },
    ];

    const okSources = statuses.filter(s => s.ok);
    const failed = statuses.filter(s => !s.ok);
    const sourceCount = new Set(ranked.map(j => j.source)).size;
    let summary: string;
    if (ranked.length) summary = `Found ${ranked.length} live openings from ${sourceCount} job board${sourceCount === 1 ? '' : 's'}, ranked by how well they match your skills.`;
    else if (okSources.length === 0) summary = 'Could not reach any job board right now. Please try again in a moment, or use the job board searches below.';
    else summary = 'No live openings matched right now. Try a broader role, fewer skills, or another location, or search the job boards below.';
    if (failed.length && ranked.length) summary += ` (${failed.map(f => f.name).join(', ')} unavailable.)`;

    return NextResponse.json({ success: true, data: { jobs: ranked, searchLinks, summary, sources: statuses, region } });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error?.message || 'Failed to fetch jobs.' }, { status: 500 });
  }
}
