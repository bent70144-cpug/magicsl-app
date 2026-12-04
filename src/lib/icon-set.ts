// Shared SVG icon set for slide decks.
//
// Icons are defined ONCE as a primitive list (circles, rects, lines, polygons,
// ellipses, text) in a 24×24 stroke-space, and rendered three ways:
//
//   1. React <svg>            — editor, thumbnails, present mode (slide-visuals)
//   2. SVG string → sharp PNG — PPTX export embeds a crisp themed raster
//   3. pdfkit primitives      — slides→PDF export draws true vector icons
//
// The same model also powers keyword matching: given a concept label
// ("Global reach"), pickIcon() finds the best-fitting icon for the tile.

export type IconPrimitive =
  | { t: 'circle'; cx: number; cy: number; r: number }
  | { t: 'ellipse'; cx: number; cy: number; rx: number; ry: number }
  | { t: 'rect'; x: number; y: number; w: number; h: number; rx?: number }
  | { t: 'line'; x1: number; y1: number; x2: number; y2: number }
  | { t: 'poly'; pts: number[][]; closed?: boolean }
  | { t: 'text'; x: number; y: number; s: string; size?: number };

export interface IconDef {
  id: string;
  /** words that select this icon for a concept label */
  keywords: string[];
  shapes: IconPrimitive[];
}

const S = 24; // viewBox side

export const ICONS: IconDef[] = [
  {
    id: 'chart',
    keywords: ['chart', 'graph', 'data', 'analytics', 'metric', 'kpi', 'growth', 'insight', 'report', 'performance', 'statistics', 'numbers', 'measurement', 'progress'],
    shapes: [
      { t: 'line', x1: 4, y1: 20, x2: 20, y2: 20 },
      { t: 'rect', x: 5, y: 13, w: 3.4, h: 7 },
      { t: 'rect', x: 10.3, y: 9, w: 3.4, h: 11 },
      { t: 'rect', x: 15.6, y: 4.5, w: 3.4, h: 15.5 },
    ],
  },
  {
    id: 'trend',
    keywords: ['trend', 'trending', 'growth', 'rise', 'rising', 'increase', 'up', 'upward', 'momentum', 'revenue', 'sales', 'profit', 'gain', 'improvement', 'surge'],
    shapes: [
      { t: 'poly', pts: [[3, 18], [9, 12], [13, 15], [21, 6]] },
      { t: 'poly', pts: [[15.5, 6], [21, 6], [21, 11.5]] },
    ],
  },
  {
    id: 'globe',
    keywords: ['global', 'world', 'international', 'region', 'country', 'countries', 'worldwide', 'market', 'markets', 'geo', 'earth', 'cross-border', 'planet', 'expansion', 'presence'],
    shapes: [
      { t: 'circle', cx: 12, cy: 12, r: 8.5 },
      { t: 'ellipse', cx: 12, cy: 12, rx: 4, ry: 8.5 },
      { t: 'line', x1: 3.5, y1: 12, x2: 20.5, y2: 12 },
    ],
  },
  {
    id: 'users',
    keywords: ['user', 'users', 'people', 'team', 'teamwork', 'customer', 'customers', 'client', 'clients', 'audience', 'community', 'staff', 'employee', 'employees', 'talent', 'workforce', 'collaboration', 'partner', 'partners', 'member', 'members'],
    shapes: [
      { t: 'circle', cx: 9, cy: 8.2, r: 3.4 },
      { t: 'rect', x: 2.8, y: 13.4, w: 12.4, h: 7.2, rx: 3.6 },
      { t: 'circle', cx: 17.3, cy: 9.4, r: 2.8 },
      { t: 'rect', x: 15.1, y: 14.4, w: 6.8, h: 6.2, rx: 3.1 },
    ],
  },
  {
    id: 'rocket',
    keywords: ['rocket', 'launch', 'startup', 'start', 'kick', 'ship', 'release', 'innovation', 'innovate', 'fast', 'speed', 'agile', 'agility', 'venture', 'initiative', 'momentum'],
    shapes: [
      { t: 'poly', pts: [[12, 2.5], [16.8, 8.5], [16.8, 15], [7.2, 15], [7.2, 8.5]], closed: true },
      { t: 'circle', cx: 12, cy: 9.5, r: 2.2 },
      { t: 'poly', pts: [[7.2, 11.5], [3.8, 15.5], [7.2, 15]] },
      { t: 'poly', pts: [[16.8, 11.5], [20.2, 15.5], [16.8, 15]] },
      { t: 'poly', pts: [[10.2, 15], [10.2, 18.5], [12, 21], [13.8, 18.5], [13.8, 15]] },
    ],
  },
  {
    id: 'shield',
    keywords: ['security', 'secure', 'safety', 'safe', 'protect', 'protection', 'privacy', 'compliance', 'risk', 'defense', 'defence', 'trust', 'reliability', 'resilience', 'safeguard', 'governance', 'audit', 'control'],
    shapes: [
      { t: 'poly', pts: [[12, 2.5], [19.5, 5.5], [19.5, 11], [12, 21.5], [4.5, 11], [4.5, 5.5]], closed: true },
      { t: 'poly', pts: [[8.5, 11.5], [11, 14], [15.5, 9]] },
    ],
  },
  {
    id: 'bulb',
    keywords: ['idea', 'ideas', 'insight', 'inspiration', 'innovation', 'creative', 'creativity', 'concept', 'think', 'thinking', 'smart', 'intelligence', 'wisdom', 'knowledge', 'learn', 'learning', 'discover', 'discovery', 'research', 'tip', 'hint', 'solution'],
    shapes: [
      { t: 'circle', cx: 12, cy: 9.8, r: 6 },
      { t: 'line', x1: 9.4, y1: 18.2, x2: 14.6, y2: 18.2 },
      { t: 'line', x1: 10.2, y1: 21, x2: 13.8, y2: 21 },
    ],
  },
  {
    id: 'gear',
    keywords: ['process', 'automation', 'automate', 'workflow', 'engine', 'system', 'systems', 'infrastructure', 'integration', 'integrate', 'settings', 'configure', 'configuration', 'service', 'services', 'backend', 'operate', 'operations', 'optimization'],
    shapes: [
      { t: 'circle', cx: 12, cy: 12, r: 4.2 },
      { t: 'circle', cx: 12, cy: 12, r: 1.6 },
      { t: 'line', x1: 12, y1: 2.2, x2: 12, y2: 5.4 },
      { t: 'line', x1: 12, y1: 18.6, x2: 12, y2: 21.8 },
      { t: 'line', x1: 2.2, y1: 12, x2: 5.4, y2: 12 },
      { t: 'line', x1: 18.6, y1: 12, x2: 21.8, y2: 12 },
      { t: 'line', x1: 5.1, y1: 5.1, x2: 7.3, y2: 7.3 },
      { t: 'line', x1: 16.7, y1: 16.7, x2: 18.9, y2: 18.9 },
      { t: 'line', x1: 18.9, y1: 5.1, x2: 16.7, y2: 7.3 },
      { t: 'line', x1: 7.3, y1: 16.7, x2: 5.1, y2: 18.9 },
    ],
  },
  {
    id: 'leaf',
    keywords: ['green', 'sustainable', 'sustainability', 'environment', 'environmental', 'eco', 'esg', 'climate', 'carbon', 'energy', 'renewable', 'nature', 'planet', 'clean', 'recycle', 'circular'],
    shapes: [
      { t: 'poly', pts: [[5, 19], [5, 10], [12, 4], [19, 10], [19, 19]], closed: true },
      { t: 'line', x1: 12, y1: 9, x2: 12, y2: 19 },
      { t: 'line', x1: 12, y1: 13.5, x2: 8.8, y2: 13.5 },
      { t: 'line', x1: 12, y1: 16, x2: 15.2, y2: 16 },
    ],
  },
  {
    id: 'star',
    keywords: ['star', 'quality', 'excellent', 'excellence', 'premium', 'award', 'best', 'top', 'leader', 'leadership', 'rank', 'rating', 'five', 'favorite', 'favourite', 'highlight', 'standout', 'elite'],
    shapes: [
      { t: 'poly', pts: [[12, 2.8], [14.9, 8.7], [21.4, 9.6], [16.7, 14.2], [17.8, 20.7], [12, 17.6], [6.2, 20.7], [7.3, 14.2], [2.6, 9.6], [9.1, 8.7]], closed: true },
    ],
  },
  {
    id: 'target',
    keywords: ['target', 'goal', 'goals', 'objective', 'objectives', 'aim', 'focus', 'strategy', 'strategic', 'priority', 'priorities', 'okr', 'kpi', 'milestone', 'mission', 'vision', 'plan'],
    shapes: [
      { t: 'circle', cx: 12, cy: 12, r: 8.5 },
      { t: 'circle', cx: 12, cy: 12, r: 5 },
      { t: 'circle', cx: 12, cy: 12, r: 1.7 },
    ],
  },
  {
    id: 'clock',
    keywords: ['time', 'timing', 'fast', 'quick', 'speed', 'deadline', 'schedule', 'scheduling', 'hour', 'hours', 'minute', 'minutes', 'day', 'days', 'week', 'weeks', 'month', 'months', 'year', 'annual', 'quarterly', 'duration', 'on-time', 'latency', 'response'],
    shapes: [
      { t: 'circle', cx: 12, cy: 12, r: 8.5 },
      { t: 'line', x1: 12, y1: 12, x2: 12, y2: 7 },
      { t: 'line', x1: 12, y1: 12, x2: 16.2, y2: 13.8 },
    ],
  },
  {
    id: 'money',
    keywords: ['cost', 'costs', 'price', 'pricing', 'revenue', 'profit', 'margin', 'budget', 'budgets', 'spend', 'spending', 'expense', 'expenses', 'financial', 'finance', 'money', 'dollar', 'dollars', 'usd', 'eur', 'investment', 'roi', 'cash', 'fund', 'funding', 'capital', 'valuation', 'savings', 'billing', 'payment', 'monetization', 'earnings'],
    shapes: [
      { t: 'circle', cx: 12, cy: 12, r: 8.5 },
      { t: 'line', x1: 12, y1: 6.8, x2: 12, y2: 17.2 },
      { t: 'poly', pts: [[14.8, 9], [9.2, 9], [9.2, 12], [14.8, 12], [14.8, 15], [9.2, 15]] },
    ],
  },
  {
    id: 'cloud',
    keywords: ['cloud', 'saas', 'platform', 'hosting', 'server', 'servers', 'online', 'web', 'internet', 'api', 'software', 'storage', 'scalable', 'scalability', 'infrastructure', 'digital', 'network', 'connectivity', 'bandwidth', 'deploy', 'deployment'],
    shapes: [
      { t: 'circle', cx: 8.4, cy: 13, r: 4 },
      { t: 'circle', cx: 13.6, cy: 9.6, r: 4.8 },
      { t: 'rect', x: 5.5, y: 12.6, w: 12.6, h: 4.6, rx: 2.3 },
    ],
  },
  {
    id: 'book',
    keywords: ['book', 'documentation', 'docs', 'guide', 'manual', 'documentation', 'training', 'course', 'education', 'tutorial', 'knowledge', 'library', 'reference', 'handbook', 'playbook', 'onboarding', 'curriculum', 'lesson'],
    shapes: [
      { t: 'poly', pts: [[3.5, 5], [3.5, 19], [11, 17], [11, 3]], closed: true },
      { t: 'poly', pts: [[20.5, 5], [20.5, 19], [13, 17], [13, 3]], closed: true },
    ],
  },
  {
    id: 'code',
    keywords: ['code', 'developer', 'developers', 'engineering', 'engineer', 'software', 'technical', 'technology', 'tech', 'api', 'devops', 'programming', 'build', 'built', 'stack', 'architecture', 'open-source', 'integration'],
    shapes: [
      { t: 'poly', pts: [[8.5, 7], [3.5, 12], [8.5, 17]] },
      { t: 'poly', pts: [[15.5, 7], [20.5, 12], [15.5, 17]] },
      { t: 'line', x1: 13.4, y1: 5.5, x2: 10.6, y2: 18.5 },
    ],
  },
  {
    id: 'zap',
    keywords: ['power', 'powerful', 'energy', 'fast', 'performance', 'boost', 'impact', 'ai', 'artificial', 'intelligence', 'machine', 'automation', 'efficiency', 'productivity', 'accelerate', 'amplify', 'dynamic'],
    shapes: [
      { t: 'poly', pts: [[13.5, 2], [5, 13.5], [11, 13.5], [10.5, 22], [19, 10.5], [13, 10.5]], closed: true },
    ],
  },
  {
    id: 'heart',
    keywords: ['love', 'care', 'health', 'wellness', 'wellbeing', 'satisfaction', 'loyalty', 'engagement', 'happy', 'happiness', 'culture', 'mission', 'brand', 'story', 'passion', 'community', 'nps', 'feedback'],
    shapes: [
      { t: 'poly', pts: [[12, 20.5], [3.5, 12], [3.5, 7.5], [8, 4.5], [12, 8], [16, 4.5], [20.5, 7.5], [20.5, 12]], closed: true },
    ],
  },
  {
    id: 'check',
    keywords: ['done', 'complete', 'completed', 'success', 'ready', 'achieved', 'delivered', 'win', 'won', 'feature', 'milestone', 'verified', 'certified', 'quality', 'sla', 'test', 'tested', 'approved'],
    shapes: [
      { t: 'circle', cx: 12, cy: 12, r: 8.5 },
      { t: 'poly', pts: [[7.5, 12.2], [10.6, 15.2], [16.5, 9.2]] },
    ],
  },
  {
    id: 'chat',
    keywords: ['chat', 'message', 'messaging', 'conversation', 'support', 'help', 'service', 'feedback', 'communication', 'social', 'community', 'forum', 'assistant', 'bot', 'chatbot', 'voice', 'survey', 'review', 'reviews'],
    shapes: [
      { t: 'poly', pts: [[3, 4.5], [21, 4.5], [21, 16.5], [10.5, 16.5], [6, 21], [6, 16.5], [3, 16.5]], closed: true },
      { t: 'line', x1: 7.5, y1: 10.5, x2: 7.5, y2: 10.51 },
      { t: 'line', x1: 12, y1: 10.5, x2: 12, y2: 10.51 },
      { t: 'line', x1: 16.5, y1: 10.5, x2: 16.5, y2: 10.51 },
    ],
  },
];

export const ICON_IDS = ICONS.map(i => i.id);

const ICON_BY_ID = new Map(ICONS.map(i => [i.id, i]));

export function iconById(id: string): IconDef | undefined {
  return ICON_BY_ID.get(id);
}

const FALLBACK_ICON = ICON_BY_ID.get('zap') as IconDef;

/**
 * Pick the best icon for a concept label. Matching: keyword hit as a whole
 * word in the label wins (word boundaries, so "setup" never matches "up");
 * otherwise the first letter of the label picks a stable spread across the
 * set so tiles never repeat awkwardly; no match at all falls back to the
 * spark icon.
 */
export function pickIcon(label: string, index = 0): IconDef {
  const text = label.toLowerCase();
  for (const icon of ICONS) {
    for (const kw of icon.keywords) {
      if (new RegExp(`\\b${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(text)) return icon;
    }
  }
  // stable letter-based spread for unmatched labels
  const letter = (text.replace(/[^a-z]/g, '')[0] ?? '').charCodeAt(0);
  if (Number.isFinite(letter) && letter >= 97) {
    return ICONS[(letter - 97 + index) % ICONS.length];
  }
  return FALLBACK_ICON;
}

// ------------------------------------------------------------------
// SVG string serialization (server side — feeds sharp → PNG for PPTX)
// ------------------------------------------------------------------

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * Render an icon as a standalone SVG string with explicit colors.
 * `size` is the pixel width/height of the square output; the drawing uses a
 * 24-unit viewBox with stroke width `sw` (scaled to stay visually balanced).
 */
export function iconSvgString(id: string, color: string, size = 128, sw = 1.9): string {
  const icon = iconById(id) ?? FALLBACK_ICON;
  const parts: string[] = [];
  for (const sh of icon.shapes) {
    switch (sh.t) {
      case 'circle':
        parts.push(`<circle cx="${sh.cx}" cy="${sh.cy}" r="${sh.r}"/>`);
        break;
      case 'ellipse':
        parts.push(`<ellipse cx="${sh.cx}" cy="${sh.cy}" rx="${sh.rx}" ry="${sh.ry}"/>`);
        break;
      case 'rect':
        parts.push(`<rect x="${sh.x}" y="${sh.y}" width="${sh.w}" height="${sh.h}"${sh.rx !== undefined ? ` rx="${sh.rx}"` : ''}/>`);
        break;
      case 'line':
        parts.push(`<line x1="${sh.x1}" y1="${sh.y1}" x2="${sh.x2}" y2="${sh.y2}"/>`);
        break;
      case 'poly': {
        const pts = sh.pts.map(p => p.join(',')).join(' ');
        parts.push(sh.closed ? `<polygon points="${pts}"/>` : `<polyline points="${pts}"/>`);
        break;
      }
      case 'text':
        parts.push(`<text x="${sh.x}" y="${sh.y}" font-size="${sh.size ?? 12}" text-anchor="middle" dominant-baseline="middle" fill="${color}" stroke="none">${esc(sh.s)}</text>`);
        break;
    }
  }
  const body = parts.join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${S} ${S}" width="${size}" height="${size}" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
}

void S;
