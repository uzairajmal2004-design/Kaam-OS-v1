export type SearchItem = {
  title: string;
  url: string;
  snippet: string;
};

export type WebSearchResult =
  | {
      ok: true;
      provider: 'tavily' | 'duckduckgo' | 'mwmbl';
      query: string;
      results: SearchItem[];
    }
  | { ok: false; error: string };

const MAX_RESULTS = 5;
const SEARCH_CACHE_TTL_MS = 5 * 60 * 1000;
const SEARCH_CACHE_MAX_ENTRIES = 50;
const TAVILY_TIMEOUT_MS = 8000;
const FREE_SEARCH_TIMEOUT_MS = 7000;

type SearchCacheEntry = {
  expiresAt: number;
  result: Extract<WebSearchResult, { ok: true }>;
};

const searchCache = new Map<string, SearchCacheEntry>();

const BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function cleanText(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

function decodeEntities(value: string): string {
  return value
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#x27;|&#39;|&apos;/gi, "'")
    .replace(/&quot;|&#34;/gi, '"')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#x([0-9a-f]+);/gi, (match, hex: string) => {
      try {
        return String.fromCodePoint(parseInt(hex, 16));
      } catch {
        return match;
      }
    })
    .replace(/&#(\d+);/g, (match, dec: string) => {
      try {
        return String.fromCodePoint(Number(dec));
      } catch {
        return match;
      }
    })
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function unwrapDuckDuckGoUrl(href: string): string {
  const decoded = decodeEntities(href);
  try {
    const parsed = new URL(decoded.startsWith('//') ? `https:${decoded}` : decoded, 'https://duckduckgo.com');
    const target = parsed.searchParams.get('uddg');
    if (target) {
      const inner = new URL(target);
      return inner.protocol === 'http:' || inner.protocol === 'https:' ? inner.toString() : '';
    }
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : '';
  } catch {
    return '';
  }
}

async function searchWithTavily(apiKey: string, query: string): Promise<SearchItem[]> {
  const response = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      query,
      search_depth: 'basic',
      max_results: MAX_RESULTS,
      include_answer: false,
    }),
    signal: AbortSignal.timeout(TAVILY_TIMEOUT_MS),
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new Error(`Tavily HTTP ${response.status}`);
  }

  const data = (await response.json()) as {
    results?: { title?: string; url?: string; content?: string }[];
  };

  return (data.results ?? [])
    .map((item) => ({
      title: cleanText(item.title, 160),
      url: typeof item.url === 'string' && /^https?:\/\//i.test(item.url) ? item.url : '',
      snippet: cleanText(item.content, 400),
    }))
    .filter((item) => item.title && item.url)
    .slice(0, MAX_RESULTS);
}

async function searchWithDuckDuckGo(query: string): Promise<SearchItem[]> {
  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
  const response = await fetch(url, {
    headers: {
      'User-Agent': BROWSER_USER_AGENT,
      Accept: 'text/html,application/xhtml+xml',
      'Accept-Language': 'en-US,en;q=0.9',
    },
    signal: AbortSignal.timeout(FREE_SEARCH_TIMEOUT_MS),
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new Error(`DuckDuckGo HTTP ${response.status}`);
  }
  if (response.status === 202) {
    throw new Error('DuckDuckGo blocked the request (202)');
  }

  const html = await response.text();
  const linkPattern = /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  const snippetPattern = /<a[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>/gi;

  const links: { url: string; title: string }[] = [];
  let linkMatch: RegExpExecArray | null;
  while ((linkMatch = linkPattern.exec(html)) !== null) {
    const resultUrl = unwrapDuckDuckGoUrl(linkMatch[1]);
    const title = cleanText(decodeEntities(linkMatch[2]), 160);
    if (resultUrl && title) links.push({ url: resultUrl, title });
  }

  if (links.length === 0) {
    throw new Error('DuckDuckGo returned no results');
  }

  const snippets: string[] = [];
  let snippetMatch: RegExpExecArray | null;
  while ((snippetMatch = snippetPattern.exec(html)) !== null) {
    snippets.push(cleanText(decodeEntities(snippetMatch[1]), 400));
  }

  return links.slice(0, MAX_RESULTS).map((item, index) => ({
    ...item,
    snippet: snippets[index] ?? '',
  }));
}

function joinRichText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (!Array.isArray(value)) return '';
  return value
    .map((part) => {
      if (typeof part === 'string') return part;
      if (part && typeof part === 'object') {
        const text = (part as { value?: unknown }).value;
        if (typeof text === 'string') return text;
      }
      return '';
    })
    .join('');
}

async function searchWithMwmbl(query: string): Promise<SearchItem[]> {
  const url = `https://api.mwmbl.org/search?s=${encodeURIComponent(query)}`;
  const response = await fetch(url, {
    headers: {
      'User-Agent': BROWSER_USER_AGENT,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(FREE_SEARCH_TIMEOUT_MS),
    cache: 'no-store',
  });

  if (!response.ok) {
    throw new Error(`Mwmbl HTTP ${response.status}`);
  }

  const data = (await response.json()) as unknown;
  if (!Array.isArray(data)) {
    throw new Error('Mwmbl returned an unexpected response');
  }

  const seen = new Set<string>();
  const results: SearchItem[] = [];
  for (const raw of data) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as { url?: unknown; title?: unknown; extract?: unknown };
    const resultUrl = typeof item.url === 'string' ? item.url.trim() : '';
    if (!/^https?:\/\//i.test(resultUrl) || seen.has(resultUrl)) continue;

    const title = cleanText(decodeEntities(joinRichText(item.title)), 160);
    const snippet = cleanText(decodeEntities(joinRichText(item.extract)), 400);
    if (!title) continue;

    seen.add(resultUrl);
    results.push({ title, url: resultUrl, snippet });
    if (results.length >= MAX_RESULTS) break;
  }

  if (results.length === 0) {
    throw new Error('Mwmbl returned no results');
  }

  return results;
}

async function searchFreeProviders(
  query: string,
): Promise<Extract<WebSearchResult, { ok: true }>> {
  const providers: {
    name: 'duckduckgo' | 'mwmbl';
    run: () => Promise<SearchItem[]>;
  }[] = [
    { name: 'duckduckgo', run: () => searchWithDuckDuckGo(query) },
    { name: 'mwmbl', run: () => searchWithMwmbl(query) },
  ];

  return Promise.any(
    providers.map(async ({ name, run }) => {
      const results = await run();
      if (results.length === 0) throw new Error(`${name} returned no results`);
      return { ok: true as const, provider: name, query, results };
    }),
  );
}

export async function webSearch(query: string): Promise<WebSearchResult> {
  const cleanQuery = cleanText(query, 300);
  if (!cleanQuery) {
    return { ok: false, error: 'Search ke liye sawal ya topic batayein.' };
  }

  const cacheKey = cleanQuery.toLowerCase();
  const cached = searchCache.get(cacheKey);
  if (cached) {
    if (cached.expiresAt > Date.now()) return cached.result;
    searchCache.delete(cacheKey);
  }

  let result: WebSearchResult | null = null;
  const tavilyKey = (process.env.TAVILY_API_KEY ?? '').trim();

  if (tavilyKey) {
    try {
      const results = await searchWithTavily(tavilyKey, cleanQuery);
      result = { ok: true, provider: 'tavily', query: cleanQuery, results };
    } catch (error) {
      console.error(
        'Tavily search failed, trying free keyless fallback:',
        error instanceof Error ? error.message : 'unknown error',
      );
    }
  }

  if (!result) {
    try {
      result = await searchFreeProviders(cleanQuery);
    } catch (error) {
      const failures =
        error instanceof AggregateError && Array.isArray(error.errors)
          ? error.errors
          : [error];
      for (const failure of failures) {
        console.error(
          'Free search provider failed:',
          failure instanceof Error ? failure.message : 'unknown error',
        );
      }
    }
  }

  if (!result) {
    return {
      ok: false,
      error:
        'Web search abhi kaam nahi kar raha. Free TAVILY_API_KEY add karein ya thori der baad try karein.',
    };
  }

  if (searchCache.size >= SEARCH_CACHE_MAX_ENTRIES) {
    const oldestKey = searchCache.keys().next().value;
    if (typeof oldestKey === 'string') searchCache.delete(oldestKey);
  }
  searchCache.set(cacheKey, { expiresAt: Date.now() + SEARCH_CACHE_TTL_MS, result });
  return result;
}
