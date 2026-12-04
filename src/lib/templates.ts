// Document templates — curated blueprints for the four document kinds.
//
// A template is a starting point, not a straitjacket: it pre-fills the
// composer (type, tone, audience, length, starter prompt) and injects a
// structure blueprint into the outline / content prompts so the AI follows
// the canonical section order of that document class (pitch decks open with
// the problem, postmortems open with impact, quotes come last in case
// studies, and so on).
//
// The registry is plain static data — importable from the client (the
// composer renders it instantly) and served verbatim by GET /api/templates.

import { DocType, LENGTH_RANGES, SLIDE_THEMES, VisualsLevel } from './types';

/** Ordered category list shown as filter chips in the gallery. */
export const TEMPLATE_CATEGORIES = [
  'Business', 'Startup', 'Marketing', 'Sales', 'Product', 'Education',
  'Research', 'Technology', 'Finance', 'People', 'Operations', 'Personal',
] as const;

export type TemplateCategory = (typeof TEMPLATE_CATEGORIES)[number];

export interface DocTemplate {
  /** kebab-case unique id */
  id: string;
  name: string;
  type: DocType;
  category: TemplateCategory;
  /** one-line description shown in the gallery card */
  description: string;
  /** starter prompt dropped into the composer textarea */
  prompt: string;
  tone: string;
  audience: string;
  /** suggested target size, one of LENGTH_RANGES[type] */
  length: number;
  /** slides only: visual density */
  visuals?: VisualsLevel;
  /** slides only: starting design system (SLIDE_THEMES id) */
  theme?: string;
  /**
   * Structure blueprint injected into the AI prompts. Slide-by-slide for
   * decks, section-by-section for docs/PDFs, column-by-column for sheets.
   */
  structure: string;
  /** extra search keywords */
  tags: string[];
}

// ------------------------------------------------------------------
// The registry — 52 templates: 22 slides, 13 docs, 9 sheets, 8 PDFs
// ------------------------------------------------------------------

export const TEMPLATES: DocTemplate[] = [

  // ============ SLIDES (22) ============

  {
    id: 'startup-pitch-deck',
    name: 'Startup Pitch Deck',
    type: 'slides',
    category: 'Startup',
    description: 'The classic VC sequence — problem, solution, market, traction, team, ask.',
    prompt: 'A seed-stage pitch deck for an AI note-taking app for doctors',
    tone: 'Bold',
    audience: 'Investors',
    length: 12,
    visuals: 'rich',
    theme: 'inkNight',
    structure: `1. Title — company name + one-line hook
2. Problem — the pain today, with a concrete number
3. Solution — what the product does in one sentence
4. Product — how it works, key screens or flow
5. Market size — TAM / SAM / SOM style numbers
6. Business model — how money is made, pricing
7. Traction — growth, usage or revenue proof points
8. Competition — landscape and the wedge
9. Go-to-market — how customers are reached
10. Team — founders and why them
11. Financials — simple projection story
12. The ask — closing slide with the round and use of funds`,
    tags: ['vc', 'fundraising', 'seed', 'investor', 'pitch'],
  },
  {
    id: 'investor-update',
    name: 'Monthly Investor Update',
    type: 'slides',
    category: 'Startup',
    description: 'Metrics, wins, misses and asks — the update your investors actually read.',
    prompt: 'Monthly investor update for a B2B SaaS startup',
    tone: 'Professional',
    audience: 'Investors',
    length: 8,
    visuals: 'standard',
    theme: 'corporateGraphite',
    structure: `1. Title — "Company update — Month Year"
2. TL;DR — three bullets: the month in a nutshell
3. Metrics — KPI chart (MRR, users or growth) with commentary
4. Wins — what went well
5. Misses — what did not, honestly
6. Product — what shipped or is shipping next
7. Team & hiring — joins and open roles
8. Asks — closing slide with concrete asks for investors`,
    tags: ['investor relations', 'update', 'metrics', 'monthly'],
  },
  {
    id: 'quarterly-business-review',
    name: 'Quarterly Business Review',
    type: 'slides',
    category: 'Business',
    description: 'QBR that lands: results vs targets, what we learned, next quarter plan.',
    prompt: 'Q3 business review for a mid-market SaaS company',
    tone: 'Professional',
    audience: 'Executives',
    length: 12,
    visuals: 'rich',
    theme: 'corporateGraphite',
    structure: `1. Title — quarter and team
2. Executive summary — headline results and one big callout
3. Scorecard — key metrics vs targets (stats row)
4. Revenue — chart of bookings/revenue against plan
5. Customers — logos, retention, NPS or churn
6. What worked — wins worth scaling
7. What did not — misses and honest causes
8. Market — shifts, competition, demand signals
9. Lessons — what changes in how we operate
10. Next quarter plan — top 3 priorities
11. Targets — next quarter goals by number
12. Closing — decision or alignment needed`,
    tags: ['qbr', 'review', 'quarterly', 'results'],
  },
  {
    id: 'all-hands-deck',
    name: 'Company All-Hands',
    type: 'slides',
    category: 'Business',
    description: 'Milestones, metrics, shoutouts and what is next — in a human voice.',
    prompt: 'All-hands deck for a 60-person product company',
    tone: 'Friendly',
    audience: 'General',
    length: 8,
    visuals: 'standard',
    theme: 'studioMist',
    structure: `1. Title — company name + month
2. Agenda — what we will cover
3. Milestones — what we achieved together (stats)
4. By the numbers — one chart that tells the story
5. Customer love — feedback, wins, a quote
6. Team shoutouts — people who went above and beyond
7. What is next — priorities for the coming month
8. Closing — open floor / Q&A invite`,
    tags: ['town hall', 'all hands', 'company', 'team'],
  },
  {
    id: 'board-meeting-deck',
    name: 'Board Meeting Deck',
    type: 'slides',
    category: 'Business',
    description: 'Data-first board narrative: performance, risks, strategy, decisions needed.',
    prompt: 'Board meeting deck for a Series A startup',
    tone: 'Professional',
    audience: 'Executives',
    length: 12,
    visuals: 'text',
    theme: 'corporateGraphite',
    structure: `1. Title — board meeting, company, date
2. Agenda and consent items
3. Performance dashboard — KPIs vs plan (stats)
4. Financials — revenue, burn, runway (chart)
5. Business highlights — the quarter in three stories
6. Deep dive — the one topic that deserves 10 minutes
7. Risks and mitigations — honest top 3
8. Strategy update — where to play next
9. Team — org changes, hiring plan
10. Decisions needed — approvals requested from the board
11. Forward calendar — next milestones
12. Closing — thank you and contact`,
    tags: ['board', 'governance', 'directors'],
  },
  {
    id: 'sales-proposal-deck',
    name: 'Sales Proposal Deck',
    type: 'slides',
    category: 'Sales',
    description: 'Persuasive proposal: their problem, your solution, proof, pricing, next steps.',
    prompt: 'Sales proposal deck for a logistics software prospect',
    tone: 'Persuasive',
    audience: 'Business',
    length: 12,
    visuals: 'rich',
    theme: 'limeSignal',
    structure: `1. Title — "Proposal for <customer>"
2. Their situation — we listened, here is what we heard
3. The cost of the status quo — quantified pain
4. Proposed solution — what we deliver (diagram)
5. How it works — rollout in phases
6. Proof — case study results from a similar customer (stats)
7. Why us — differentiators (icon grid)
8. Investment — pricing options side by side
9. ROI — payback story (chart)
10. Timeline — from signature to value
11. Team — who they will work with
12. Next steps — closing with a clear call to action`,
    tags: ['proposal', 'offer', 'pricing', 'deal'],
  },
  {
    id: 'product-launch-deck',
    name: 'Product Launch Deck',
    type: 'slides',
    category: 'Product',
    description: 'Internal or external launch story: insight, positioning, plan, moment.',
    prompt: 'Launch deck for a new mobile banking app feature',
    tone: 'Bold',
    audience: 'Business',
    length: 12,
    visuals: 'rich',
    theme: 'limeSignal',
    structure: `1. Title — product/feature name + launch date
2. The insight — what customers told us
3. The problem — today broken journey (diagram)
4. Introducing — the launch in one line and one image
5. Key capabilities — hero features (icon grid)
6. How it works — the new experience
7. Positioning — vs the alternatives
8. Launch plan — phases and channels
9. Pricing & packaging
10. Success metrics — what winning looks like (stats)
11. Rollout timeline — from beta to GA
12. Closing — the one thing to remember`,
    tags: ['launch', 'go-to-market', 'announcement'],
  },
  {
    id: 'marketing-plan-deck',
    name: 'Marketing Plan Deck',
    type: 'slides',
    category: 'Marketing',
    description: 'Audience, message, channels, budget and KPIs — a year of marketing on a deck.',
    prompt: 'Annual marketing plan for a B2B software company',
    tone: 'Professional',
    audience: 'Business',
    length: 12,
    visuals: 'standard',
    theme: 'lilacEditorial',
    structure: `1. Title — brand + planning year
2. Where we are — last year in review (stats)
3. Objectives — what marketing must deliver
4. Audience — personas we are targeting
5. Message house — positioning and key claims
6. Channel mix — where we show up (chart)
7. Campaign calendar — the year at a glance (timeline)
8. Content engine — what we publish
9. Budget — allocation by channel (chart)
10. KPIs — targets by quarter
11. Team and dependencies
12. Closing — the one number that matters`,
    tags: ['marketing', 'campaign', 'budget', 'plan'],
  },
  {
    id: 'product-roadmap-deck',
    name: 'Product Roadmap Deck',
    type: 'slides',
    category: 'Product',
    description: 'Now / Next / Later roadmap tied to strategy themes and customer value.',
    prompt: 'Product roadmap for a project management tool, next two quarters',
    tone: 'Professional',
    audience: 'Executives',
    length: 8,
    visuals: 'standard',
    theme: 'studioMist',
    structure: `1. Title — product + time horizon
2. Product vision — one slide, plain words
3. Where we are — adoption and feedback themes
4. Strategy themes — the 3 bets for the horizon
5. Now — shipping this quarter
6. Next — committed themes (timeline)
7. Later — exploring (timeline)
8. Closing — how success will be measured`,
    tags: ['roadmap', 'planning', 'product management'],
  },
  {
    id: 'okr-review-deck',
    name: 'OKR Review & Planning',
    type: 'slides',
    category: 'Business',
    description: 'Score the cycle, extract learnings, set the next set of objectives.',
    prompt: 'OKR review and next-quarter planning for the growth team',
    tone: 'Professional',
    audience: 'Executives',
    length: 8,
    visuals: 'text',
    theme: 'corporateGraphite',
    structure: `1. Title — team + cycle
2. Cycle summary — how the quarter went overall
3. Objectives scorecard — KR progress (stats or chart)
4. Wins — objectives achieved or beaten
5. Misses — what fell short and why, honestly
6. Learnings — what we now know
7. Next cycle OKRs — proposed objectives and KRs
8. Closing — dependencies and asks`,
    tags: ['okr', 'goals', 'planning', 'review'],
  },
  {
    id: 'training-deck',
    name: 'Employee Training Deck',
    type: 'slides',
    category: 'Education',
    description: 'Teach a skill or process: objectives, concepts, practice, check-for-understanding.',
    prompt: 'New-hire training deck on customer support tools and etiquette',
    tone: 'Friendly',
    audience: 'General',
    length: 12,
    visuals: 'standard',
    theme: 'studioMist',
    structure: `1. Title — training name + duration
2. Learning objectives — by the end you will be able to…
3. Agenda — the session flow
4. Why this matters — context and stakes
5. Core concept 1 — explanation + example
6. Core concept 2 — explanation + example
7. Core concept 3 — the process step by step (diagram)
8. Common mistakes — what to avoid
9. Practice — exercise or scenario
10. Quick check — 3 questions to test understanding
11. Resources — where to go deeper
12. Closing — key takeaways and who to ask`,
    tags: ['training', 'onboarding', 'teaching', 'workshop'],
  },
  {
    id: 'workshop-deck',
    name: 'Workshop Facilitation Deck',
    type: 'slides',
    category: 'Education',
    description: 'Run a working session: agenda, icebreaker, timed exercises, synthesis.',
    prompt: 'Half-day strategy workshop for a nonprofit leadership team',
    tone: 'Friendly',
    audience: 'General',
    length: 8,
    visuals: 'standard',
    theme: 'lilacEditorial',
    structure: `1. Title — workshop name
2. Outcomes — what we will walk away with
3. Agenda — timed blocks (timeline)
4. Ground rules — how we work together today
5. Warm-up — short icebreaker
6. Exercise 1 — instructions and timebox
7. Exercise 2 — instructions and timebox
8. Closing — synthesis, decisions, owners`,
    tags: ['workshop', 'facilitation', 'offsite', 'session'],
  },
  {
    id: 'classroom-lesson-deck',
    name: 'Classroom Lesson Deck',
    type: 'slides',
    category: 'Education',
    description: 'Hook, teach, practice, recap — a lesson plan students can follow.',
    prompt: 'A 45-minute lesson on photosynthesis for 8th-grade biology',
    tone: 'Friendly',
    audience: 'Students',
    length: 8,
    visuals: 'rich',
    theme: 'studioMist',
    structure: `1. Title — topic + class
2. Hook — an opening question or surprising fact
3. Learning goals — what students will be able to do
4. Key ideas — the 3-4 concepts, visual
5. How it works — process explained (diagram)
6. Real-world connection — why it matters
7. Practice — problems or discussion prompts
8. Recap — takeaways + what is next`,
    tags: ['lesson', 'classroom', 'teaching', 'school'],
  },
  {
    id: 'conference-talk',
    name: 'Conference Talk',
    type: 'slides',
    category: 'Technology',
    description: 'A talk with a narrative arc — one big idea, evidence, demo, takeaways.',
    prompt: 'A 30-minute conference talk on building reliable AI features',
    tone: 'Bold',
    audience: 'Engineers',
    length: 12,
    visuals: 'rich',
    theme: 'inkNight',
    structure: `1. Title — talk title + speaker
2. The promise — what you will take away
3. The story — why this topic, one personal beat
4. The problem — state of the world today
5. The big idea — the one thesis (quote slide)
6. Evidence 1 — data or case (chart)
7. Evidence 2 — how it works (diagram)
8. Demo walkthrough — the practical part
9. Caveats — where the idea breaks
10. Counter-arguments — the honest view
11. Takeaways — 3 things to remember (icon grid)
12. Closing — thanks + where to find you`,
    tags: ['conference', 'talk', 'speaking', 'keynote'],
  },
  {
    id: 'webinar-deck',
    name: 'Webinar Presentation',
    type: 'slides',
    category: 'Marketing',
    description: 'Teach, then convert: agenda, educational flow, proof, gentle CTA.',
    prompt: 'A 45-minute webinar on reducing cloud costs for engineering teams',
    tone: 'Friendly',
    audience: 'Business',
    length: 8,
    visuals: 'standard',
    theme: 'lilacEditorial',
    structure: `1. Title — webinar title + presenter
2. Agenda — what we will cover
3. About the presenter — quick credibility
4. The challenge — the audience pain, named precisely
5. Framework — the 3-4 part mental model (diagram)
6. Walkthrough — applying it, with a concrete example
7. Proof — results others got (stats)
8. Closing — Q&A + soft call to action`,
    tags: ['webinar', 'online event', 'demand generation'],
  },
  {
    id: 'case-study-deck',
    name: 'Customer Case Study Deck',
    type: 'slides',
    category: 'Sales',
    description: 'Before, after and the numbers in between — proof that converts.',
    prompt: 'Case study deck: how a retailer cut fulfillment time by 40%',
    tone: 'Persuasive',
    audience: 'Business',
    length: 8,
    visuals: 'rich',
    theme: 'studioMist',
    structure: `1. Title — customer + headline result
2. Meet the customer — who they are (context)
3. The challenge — what was broken, with numbers
4. What we did — the solution, in phases (diagram)
5. Results — before/after metrics (stats)
6. Beyond the numbers — quote from the customer
7. What made it work — 3 success factors (icon grid)
8. Closing — how to get the same results`,
    tags: ['case study', 'customer story', 'proof', 'social proof'],
  },
  {
    id: 'competitor-analysis-deck',
    name: 'Competitor Analysis Deck',
    type: 'slides',
    category: 'Marketing',
    description: 'Landscape, feature matrix, positioning map and what we do about it.',
    prompt: 'Competitive analysis of the top 5 project management tools',
    tone: 'Professional',
    audience: 'Executives',
    length: 8,
    visuals: 'text',
    theme: 'corporateGraphite',
    structure: `1. Title — market + date
2. Why now — what changed in the landscape
3. The players — who we track (icon grid)
4. Feature comparison — capability matrix (table)
5. Positioning map — where everyone sits (chart)
6. Their strengths — honest read per competitor
7. Their weaknesses — exploitable gaps
8. Closing — implications for our strategy`,
    tags: ['competitive', 'landscape', 'positioning'],
  },
  {
    id: 'market-research-deck',
    name: 'Market Research Deck',
    type: 'slides',
    category: 'Research',
    description: 'Method, size, segments, trends and what it means for the business.',
    prompt: 'Market research presentation on the home fitness market in Europe',
    tone: 'Academic',
    audience: 'Business',
    length: 12,
    visuals: 'standard',
    theme: 'academicPaper',
    structure: `1. Title — market + geography + date
2. Research questions — what we set out to learn
3. Methodology — sources and approach
4. Market size — TAM and growth (chart)
5. Customer segments — who buys (icon grid)
6. Trends — the forces shaping demand
7. Competitive landscape — key players
8. Pricing benchmarks — what the market pays
9. Risks — what could change the picture
10. Opportunities — white space
11. Recommendations — what we should do
12. Closing — summary and open questions`,
    tags: ['market research', 'market size', 'trends', 'segments'],
  },
  {
    id: 'project-kickoff-deck',
    name: 'Project Kickoff Deck',
    type: 'slides',
    category: 'Operations',
    description: 'Align everyone fast: goals, scope, timeline, team, risks, ways of working.',
    prompt: 'Kickoff deck for a website redesign project',
    tone: 'Professional',
    audience: 'Business',
    length: 8,
    visuals: 'standard',
    theme: 'studioMist',
    structure: `1. Title — project name + kickoff date
2. Why this project — the business reason
3. Goals — what success looks like (stats)
4. Scope — in and, just as important, out
5. Timeline — phases and milestones (timeline)
6. Team — who does what (icon grid)
7. Risks — top 3 and how we mitigate them
8. Closing — next steps and communication rhythm`,
    tags: ['kickoff', 'project', 'alignment', 'launch'],
  },
  {
    id: 'sprint-retro-deck',
    name: 'Sprint Retrospective Deck',
    type: 'slides',
    category: 'Technology',
    description: 'What went well, what did not, what we change — with real actions.',
    prompt: 'Sprint retrospective for a 12-person platform team',
    tone: 'Casual',
    audience: 'Engineers',
    length: 5,
    visuals: 'text',
    theme: 'studioMist',
    structure: `1. Title — team + sprint number
2. Sprint recap — shipped and slipped
3. What went well — keep doing these
4. What did not — honest look, no blame
5. Actions — closing with owners and due dates`,
    tags: ['retrospective', 'agile', 'scrum', 'sprint'],
  },
  {
    id: 'thesis-defense-deck',
    name: 'Thesis Defense Deck',
    type: 'slides',
    category: 'Research',
    description: 'Defend your research: questions, method, results, contribution, limits.',
    prompt: 'Master thesis defense on machine learning for crop disease detection',
    tone: 'Academic',
    audience: 'General',
    length: 12,
    visuals: 'standard',
    theme: 'academicPaper',
    structure: `1. Title — thesis title + candidate
2. Research question — what and why it matters
3. Related work — where the field stands
4. Methodology — approach and data (diagram)
5. Setup — experiments and evaluation design
6. Result 1 — main finding (chart)
7. Result 2 — secondary finding (chart)
8. Discussion — what the results mean
9. Limitations — honest boundaries of validity
10. Contributions — the new knowledge (icon grid)
11. Future work — what follows
12. Closing — thank you + questions`,
    tags: ['thesis', 'defense', 'academic', 'research'],
  },
  {
    id: 'brand-guidelines-deck',
    name: 'Brand Guidelines Deck',
    type: 'slides',
    category: 'Marketing',
    description: 'Logo, color, type, voice and examples — the brand on one deck.',
    prompt: 'Brand guidelines deck for a specialty coffee company',
    tone: 'Professional',
    audience: 'Business',
    length: 8,
    visuals: 'rich',
    theme: 'lilacEditorial',
    structure: `1. Title — brand name + "Brand guidelines"
2. Brand idea — the one-line essence
3. Logo — usage rules and clear space
4. Color palette — primary and support (stats-style swatch row)
5. Typography — typefaces and pairing rules
6. Voice and tone — how the brand speaks, with examples
7. Imagery — photo and illustration direction
8. Closing — do and do not, side by side`,
    tags: ['brand', 'guidelines', 'identity', 'style guide'],
  },

  // ============ DOC (13) ============

  {
    id: 'business-memo',
    name: 'Business Memo',
    type: 'doc',
    category: 'Business',
    description: 'One page that asks for a decision: situation, options, recommendation.',
    prompt: 'A memo recommending that we switch to a four-day work week pilot',
    tone: 'Professional',
    audience: 'Executives',
    length: 600,
    structure: `1. Header block — To / From / Date / Subject
2. Purpose — why this memo exists, in one sentence
3. Background — the context decision-makers need
4. Analysis — the situation, with the key facts
5. Options — 2-3 alternatives considered, with tradeoffs
6. Recommendation — what we should do and why
7. Next steps — who does what by when`,
    tags: ['memo', 'decision', 'internal', 'brief'],
  },
  {
    id: 'product-requirements-doc',
    name: 'Product Requirements Doc (PRD)',
    type: 'doc',
    category: 'Product',
    description: 'Ship-ready PRD: problem, goals, user stories, scope and metrics.',
    prompt: 'A PRD for adding offline mode to a mobile note-taking app',
    tone: 'Professional',
    audience: 'Engineers',
    length: 2000,
    structure: `1. Overview — one-paragraph summary and status
2. Problem — user pain, with evidence
3. Goals and non-goals — what this is and is not
4. User stories — as a <user>, I want <x>, so that <y>
5. Functional requirements — numbered, testable
6. Scope — release 1 vs later phases
7. UX considerations — flows and edge cases
8. Success metrics — how we measure it worked
9. Open questions — what is still undecided`,
    tags: ['prd', 'product', 'requirements', 'spec'],
  },
  {
    id: 'technical-design-doc',
    name: 'Technical Design Doc',
    type: 'doc',
    category: 'Technology',
    description: 'Architecture, data model, APIs and tradeoffs — reviewed by engineers.',
    prompt: 'A technical design for migrating a monolith to event-driven services',
    tone: 'Professional',
    audience: 'Engineers',
    length: 2000,
    structure: `1. Summary — what is proposed in two sentences
2. Context and scope — the system today, what changes
3. Goals and non-goals
4. Architecture — components and data flow
5. Data model — entities, storage, migrations
6. API design — endpoints or contracts
7. Failure modes — what breaks and how we recover
8. Alternatives considered — with tradeoffs
9. Rollout plan — migration and rollback steps
10. Open questions`,
    tags: ['design doc', 'architecture', 'engineering', 'rfc'],
  },
  {
    id: 'meeting-notes',
    name: 'Meeting Notes',
    type: 'doc',
    category: 'Operations',
    description: 'Decisions and action items, not a transcript.',
    prompt: 'Meeting notes from a website redesign kickoff with marketing and design',
    tone: 'Friendly',
    audience: 'General',
    length: 600,
    structure: `1. Meeting header — date, attendees, purpose
2. Agenda — what we planned to cover
3. Discussion summary — key points per topic, grouped
4. Decisions — what was decided, clearly numbered
5. Action items — owner + action + due date (table)
6. Parked topics — discussed later / needs follow-up`,
    tags: ['notes', 'minutes', 'meeting'],
  },
  {
    id: 'project-proposal',
    name: 'Project Proposal',
    type: 'doc',
    category: 'Business',
    description: 'Win approval and budget: summary, objectives, plan, costs, ROI.',
    prompt: 'A proposal to build an internal developer platform team',
    tone: 'Persuasive',
    audience: 'Executives',
    length: 1200,
    structure: `1. Executive summary — the ask and the return, up front
2. Problem statement — what it costs us not to act
3. Proposed solution — what we will build or do
4. Objectives — measurable outcomes
5. Implementation plan — phases with timeline
6. Resource requirements — people, budget, tools (table)
7. Cost-benefit analysis — ROI and payback
8. Risks and mitigation
9. Alternatives considered
10. Recommendation and next steps`,
    tags: ['proposal', 'project', 'budget', 'approval'],
  },
  {
    id: 'standard-operating-procedure',
    name: 'Standard Operating Procedure',
    type: 'doc',
    category: 'Operations',
    description: 'A repeatable process anyone can follow: purpose, steps, troubleshooting.',
    prompt: 'An SOP for onboarding a new supplier in a manufacturing company',
    tone: 'Professional',
    audience: 'General',
    length: 1200,
    structure: `1. Title block — SOP number, version, owner, effective date
2. Purpose — what this procedure achieves
3. Scope — when it applies and when it does not
4. Roles and responsibilities — who does what (table)
5. Prerequisites — access, tools, approvals needed
6. Procedure — numbered steps, one action per step
7. Quality checks — how to verify each phase
8. Troubleshooting — common issues and fixes
9. Exceptions — what to do when this SOP does not fit
10. Revision history (table)`,
    tags: ['sop', 'process', 'procedure', 'operations'],
  },
  {
    id: 'lean-business-plan',
    name: 'Lean Business Plan',
    type: 'doc',
    category: 'Startup',
    description: 'The whole business in one document: market, offer, model, team, numbers.',
    prompt: 'A lean business plan for a subscription meal-kit service in a mid-size city',
    tone: 'Professional',
    audience: 'Investors',
    length: 3000,
    structure: `1. Executive summary — the business in 150 words
2. Problem and opportunity — the market gap
3. Product or service — what we sell
4. Target market — segments and size
5. Competitive landscape — alternatives and our edge
6. Business model — pricing, revenue streams, unit economics
7. Marketing and sales — how we acquire customers
8. Operations — how the business runs day to day
9. Team — who is building this
10. Financial plan — revenue projection and cost structure (tables)
11. Risks — what could kill us and our answers
12. Milestones — the next 12-18 months (table)`,
    tags: ['business plan', 'startup', 'lean'],
  },
  {
    id: 'weekly-status-report',
    name: 'Weekly Status Report',
    type: 'doc',
    category: 'Operations',
    description: 'Progress, wins, blockers, next week — scannable in 60 seconds.',
    prompt: 'Weekly status report for the payments platform team',
    tone: 'Professional',
    audience: 'Executives',
    length: 600,
    structure: `1. Header — team, week, author
2. Summary — overall status in 2-3 sentences (RAG status)
3. Progress — what moved this week, grouped by workstream
4. Key wins — results worth celebrating
5. Blockers — what is stuck, impact, and help needed
6. Next week — planned focus
7. Metrics — the numbers we track weekly (table)`,
    tags: ['status', 'weekly', 'report', 'progress'],
  },
  {
    id: 'press-release',
    name: 'Press Release',
    type: 'doc',
    category: 'Marketing',
    description: 'Announcement ready for the wires: headline, news, quote, boilerplate.',
    prompt: 'A press release announcing a $10M Series A funding round',
    tone: 'Professional',
    audience: 'General',
    length: 600,
    structure: `1. FOR IMMEDIATE RELEASE header
2. Headline — the news in one line
3. Subheadline — the "so what"
4. Dateline and lead — city, date, the news in the first sentence
5. Story paragraphs — why it matters, details, context
6. Customer proof — a customer or partner quote
7. Executive quote — from the CEO or founder
8. About the company — boilerplate paragraph
9. Media contact — name, email, phone
10. End mark — ###`,
    tags: ['press release', 'announcement', 'pr', 'media'],
  },
  {
    id: 'remote-work-policy',
    name: 'Remote Work Policy',
    type: 'doc',
    category: 'People',
    description: 'Eligibility, expectations, equipment and security — fair and clear.',
    prompt: 'A remote and hybrid work policy for a 100-person software company',
    tone: 'Professional',
    audience: 'General',
    length: 1200,
    structure: `1. Purpose — why the company offers remote work
2. Scope — who this policy covers
3. Eligibility — roles, tenure, performance expectations
4. Work arrangements — fully remote, hybrid, office-first definitions
5. Core hours and availability expectations
6. Communication norms — tools, response times
7. Equipment and stipends — what the company provides
8. Security requirements — devices, networks, data handling
9. Expenses — what is reimbursable (table)
10. Performance management — how remote work is evaluated
11. Policy review — how often it changes`,
    tags: ['policy', 'remote work', 'hr', 'handbook'],
  },
  {
    id: 'onboarding-guide',
    name: 'New-Hire Onboarding Guide',
    type: 'doc',
    category: 'People',
    description: 'First day to first month: accounts, people to meet, first wins.',
    prompt: 'An onboarding guide for new engineers joining a scale-up',
    tone: 'Friendly',
    audience: 'General',
    length: 1200,
    structure: `1. Welcome — warm intro and what your first weeks look like
2. Before day one — accounts, hardware, paperwork checklist
3. Day one agenda — schedule and who greets you
4. First week — orientation, trainings, first small task
5. Tools and access — the stack and where things live (table)
6. People to meet — buddy, manager, key partners (table)
7. Your first month — expectations and a first win
8. Ways of working — rituals, communication norms
9. Where to get help — FAQs and support channels`,
    tags: ['onboarding', 'new hire', 'hr', 'orientation'],
  },
  {
    id: 'incident-postmortem',
    name: 'Incident Postmortem',
    type: 'doc',
    category: 'Technology',
    description: 'Blameless analysis: impact, timeline, root cause, prevention.',
    prompt: 'A postmortem for a 2-hour checkout outage caused by a database failover',
    tone: 'Professional',
    audience: 'Engineers',
    length: 1200,
    structure: `1. Summary — what happened, duration, user impact (table of key facts)
2. Impact — affected users, requests, revenue, SLA
3. Timeline — detection to resolution, minute by minute (table)
4. Root cause — the technical explanation, in plain language
5. What went well — detection, mitigation, communication
6. What went poorly — where we were slow or blind
7. Contributing factors — systemic causes beyond the trigger
8. Action items — prevention, with owners and dates (table)
9. Lessons learned — what we will do differently`,
    tags: ['postmortem', 'incident', 'outage', 'reliability'],
  },
  {
    id: 'project-retrospective',
    name: 'Project Retrospective',
    type: 'doc',
    category: 'Operations',
    description: 'What worked, what hurt, what we keep — with real commitments.',
    prompt: 'A retrospective of a 6-month e-commerce replatforming project',
    tone: 'Friendly',
    audience: 'General',
    length: 600,
    structure: `1. Project recap — scope, duration, outcome
2. What went well — keep doing these
3. What did not go well — honest, no blame
4. Root themes — the 3-4 patterns behind the ups and downs
5. What we learned — insights worth keeping
6. Action items — concrete changes for next time, with owners (table)`,
    tags: ['retrospective', 'postmortem', 'project', 'lessons learned'],
  },

  // ============ SHEET (9) ============

  {
    id: 'marketing-budget-sheet',
    name: 'Marketing Budget Tracker',
    type: 'sheet',
    category: 'Marketing',
    description: 'Campaigns by channel with budget, spend, remaining and status.',
    prompt: 'Marketing budget tracker for a small agency, 15 campaigns',
    tone: 'Professional',
    audience: 'Business',
    length: 15,
    structure: `Columns: Campaign | Channel | Owner | Start Date | End Date | Budget (USD) | Spend (USD) | Remaining (USD) | Status
Guidance: one row per campaign across channels (Paid Search, Social, Email, Content, Events); Remaining computed as Budget minus Spend; Status is Planned / Running / Done / Paused; realistic 4-6 figure budgets.`,
    tags: ['budget', 'marketing', 'campaigns', 'spend'],
  },
  {
    id: 'sales-pipeline-sheet',
    name: 'Sales Pipeline Tracker',
    type: 'sheet',
    category: 'Sales',
    description: 'Deals by stage with value, probability, expected close and owner.',
    prompt: 'Sales pipeline tracker for a B2B software team',
    tone: 'Professional',
    audience: 'Business',
    length: 15,
    structure: `Columns: Deal | Company | Contact | Stage | Value (USD) | Probability (%) | Expected Close | Owner | Next Step
Guidance: stages Lead / Qualified / Demo / Proposal / Negotiation / Won / Lost; probabilities aligned to stages (e.g. Won=100, Negotiation=75); company names plausible; values from a few thousand to six figures.`,
    tags: ['pipeline', 'crm', 'deals', 'sales'],
  },
  {
    id: 'personal-budget-sheet',
    name: 'Personal Monthly Budget',
    type: 'sheet',
    category: 'Personal',
    description: 'Income and expenses by category with planned vs actual and difference.',
    prompt: 'A personal monthly budget for a young professional',
    tone: 'Friendly',
    audience: 'General',
    length: 15,
    structure: `Columns: Category | Type | Planned (USD) | Actual (USD) | Difference (USD) | Notes
Guidance: start with income rows (Salary, Side income), then expense categories (Rent, Groceries, Transport, Utilities, Subscriptions, Dining, Health, Savings, Fun); Difference = Planned minus Actual; end with a Total row.`,
    tags: ['personal finance', 'budget', 'monthly', 'expenses'],
  },
  {
    id: 'expense-tracker-sheet',
    name: 'Business Expense Tracker',
    type: 'sheet',
    category: 'Finance',
    description: 'Every expense: date, vendor, category, amount, method and status.',
    prompt: 'Business expense tracker for a 10-person consulting firm',
    tone: 'Professional',
    audience: 'Business',
    length: 25,
    structure: `Columns: Date | Vendor | Category | Description | Amount (USD) | Payment Method | Status | Notes
Guidance: categories Travel / Meals / Software / Office / Marketing / Professional Services; dates spread over recent months; a mix of card, bank transfer and reimbursed expenses.`,
    tags: ['expenses', 'bookkeeping', 'finance', 'receipts'],
  },
  {
    id: 'okr-tracker-sheet',
    name: 'OKR Progress Tracker',
    type: 'sheet',
    category: 'Operations',
    description: 'Objectives and key results with owner, target, current and confidence.',
    prompt: 'OKR tracker for a quarter across four teams',
    tone: 'Professional',
    audience: 'Executives',
    length: 15,
    structure: `Columns: Objective | Key Result | Team | Owner | Start Value | Target | Current | Progress (%) | Status | Confidence
Guidance: 4-5 objectives each with 2-4 measurable key results; Progress computed from Current vs Start and Target; Status On Track / At Risk / Behind; Confidence 0.2-1.0.`,
    tags: ['okr', 'goals', 'tracking', 'performance'],
  },
  {
    id: 'inventory-tracker-sheet',
    name: 'Inventory Tracker',
    type: 'sheet',
    category: 'Operations',
    description: 'Stock levels with reorder points, value and supplier.',
    prompt: 'Inventory tracker for a small electronics retailer',
    tone: 'Professional',
    audience: 'Business',
    length: 25,
    structure: `Columns: SKU | Item | Category | Quantity | Reorder Point | Unit Cost (USD) | Total Value (USD) | Supplier | Status
Guidance: SKUs like ELC-001; Total Value = Quantity times Unit Cost; Status In Stock / Low / Reorder / Out; some rows below reorder point to make the sheet interesting.`,
    tags: ['inventory', 'stock', 'warehouse', 'supply'],
  },
  {
    id: 'project-plan-sheet',
    name: 'Project Plan & Milestones',
    type: 'sheet',
    category: 'Operations',
    description: 'Milestones with owner, dates, completion and dependencies.',
    prompt: 'Project plan for a mobile app launch',
    tone: 'Professional',
    audience: 'Business',
    length: 15,
    structure: `Columns: Milestone | Deliverable | Owner | Start Date | Due Date | Duration (days) | % Complete | Status | Dependencies
Guidance: phases like Discovery, Design, Build, Test, Launch; some milestones complete, some in progress, some not started; Dependencies reference earlier milestone names.`,
    tags: ['project plan', 'milestones', 'gantt', 'planning'],
  },
  {
    id: 'kpi-dashboard-sheet',
    name: 'KPI Summary Sheet',
    type: 'sheet',
    category: 'Business',
    description: 'Company KPIs with target, actual, variance and status at a glance.',
    prompt: 'KPI dashboard for a SaaS company, monthly view',
    tone: 'Professional',
    audience: 'Executives',
    length: 15,
    structure: `Columns: Metric | Category | Unit | Target | Actual | Variance | Status | Owner | Frequency
Guidance: categories Growth / Revenue / Product / Support / Marketing; metrics like MRR, Churn Rate, NPS, CAC, Active Users; Variance = Actual minus Target; Status Above / On Target / Below.`,
    tags: ['kpi', 'dashboard', 'metrics', 'performance'],
  },
  {
    id: 'content-calendar-sheet',
    name: 'Content Calendar',
    type: 'sheet',
    category: 'Marketing',
    description: 'Planned content by channel with author, dates and status.',
    prompt: 'A content calendar for a B2B tech blog and social channels',
    tone: 'Friendly',
    audience: 'General',
    length: 25,
    structure: `Columns: Title | Content Type | Channel | Author | Draft Due | Publish Date | Status | Target Persona | CTA | URL
Guidance: content types Blog Post / Case Study / Video / Newsletter / Social / Webinar; statuses Idea / Drafting / Review / Scheduled / Published; dates spanning the next quarter.`,
    tags: ['content', 'calendar', 'editorial', 'marketing'],
  },

  // ============ PDF (8) ============

  {
    id: 'market-research-report',
    name: 'Market Research Report',
    type: 'pdf',
    category: 'Research',
    description: 'Formatted research report: method, size, segments, trends, outlook.',
    prompt: 'Market research report on electric vehicle charging in Southeast Asia',
    tone: 'Academic',
    audience: 'Business',
    length: 8,
    structure: `1. Title block — report title, subtitle, date
2. Executive summary — key findings in one page
3. Research objectives and methodology
4. Market overview — size and growth (with table)
5. Customer segments — needs and behavior
6. Trends and drivers — the forces at work
7. Competitive landscape — major players (table)
8. Risks and constraints
9. Conclusions and recommendations
10. Appendix — data notes`,
    tags: ['market research', 'report', 'analysis'],
  },
  {
    id: 'quarterly-investor-report',
    name: 'Quarterly Investor Report',
    type: 'pdf',
    category: 'Finance',
    description: 'Letter, performance, portfolio moves, financials and outlook.',
    prompt: 'Quarterly investor report for a fintech startup',
    tone: 'Professional',
    audience: 'Investors',
    length: 8,
    structure: `1. Title block — company, quarter, "Investor report"
2. Letter to investors — honest narrative from the CEO
3. Performance summary — KPIs vs last quarter (table)
4. Highlights — what happened this quarter
5. Product and customers — traction stories
6. Financial summary — revenue, burn, runway (table)
7. Team — growth and key hires
8. Risks and watch items
9. Outlook — next quarter priorities`,
    tags: ['investor', 'quarterly', 'report', 'finance'],
  },
  {
    id: 'white-paper',
    name: 'White Paper',
    type: 'pdf',
    category: 'Technology',
    description: 'Authoritative deep-dive: abstract, problem, approach, evidence.',
    prompt: 'A white paper on zero-trust security for remote-first companies',
    tone: 'Academic',
    audience: 'Engineers',
    length: 8,
    structure: `1. Title block — title, subtitle, date
2. Abstract — the whole paper in 150 words
3. Introduction — context and stakes
4. The problem — current approaches and their limits
5. Proposed approach — concepts and architecture
6. How it works — implementation walkthrough
7. Evidence — case data or benchmarks (table)
8. Discussion — benefits, costs, tradeoffs
9. Conclusion and further reading`,
    tags: ['white paper', 'technical', 'research', 'authority'],
  },
  {
    id: 'onboarding-handbook',
    name: 'Employee Onboarding Handbook',
    type: 'pdf',
    category: 'People',
    description: 'Welcome-to-the-company document: culture, policies, benefits, FAQ.',
    prompt: 'An employee handbook for a design agency',
    tone: 'Friendly',
    audience: 'General',
    length: 8,
    structure: `1. Title block — company name, "Employee handbook", version
2. Welcome — from the founders
3. How we work — culture and values in practice
4. Your first weeks — what to expect
5. Policies that matter — time off, remote, expenses (table)
6. Benefits and perks — health, learning, equipment
7. Tools and rituals — the daily and weekly rhythm
8. Growth — career paths and reviews
9. FAQ — the questions everyone asks`,
    tags: ['handbook', 'onboarding', 'hr', 'culture'],
  },
  {
    id: 'annual-report',
    name: 'Annual Report',
    type: 'pdf',
    category: 'Finance',
    description: 'The year in review: letter, highlights, financials, outlook.',
    prompt: 'An annual report for a regional food bank nonprofit',
    tone: 'Professional',
    audience: 'Investors',
    length: 12,
    structure: `1. Title block — organization, year, "Annual report"
2. Letter from the leadership — the year in their words
3. Year in numbers — headline stats
4. Mission and impact — what we exist to do
5. Highlights — the year in stories
6. Programs and operations — what we ran (table)
7. Beneficiaries and reach — who we served
8. Financial summary — revenue and expenses (table)
9. Partners and supporters — thanks
10. Governance — board and how we are accountable
11. Looking ahead — next year priorities
12. Contact — how to reach us`,
    tags: ['annual report', 'year in review', 'nonprofit', 'finance'],
  },
  {
    id: 'sales-quote-pdf',
    name: 'Sales Quote / Proposal',
    type: 'pdf',
    category: 'Sales',
    description: 'Clean customer-facing quote: scope, pricing table, terms, acceptance.',
    prompt: 'A quote for a 3-month website development engagement',
    tone: 'Professional',
    audience: 'Business',
    length: 4,
    structure: `1. Title block — "Quote / Proposal", number, date, validity
2. Client and provider details block
3. Scope of work — what is included, plainly
4. Pricing — line items with quantities and totals (table)
5. Terms — payment schedule, validity, assumptions
6. Acceptance — signature block for both parties`,
    tags: ['quote', 'proposal', 'pricing', 'contract'],
  },
  {
    id: 'audit-report-pdf',
    name: 'Audit / Compliance Report',
    type: 'pdf',
    category: 'Finance',
    description: 'Findings with risk ratings and remediation — audit-ready format.',
    prompt: 'An internal security audit report for a healthcare SaaS company',
    tone: 'Academic',
    audience: 'Executives',
    length: 6,
    structure: `1. Title block — audit name, scope period, date
2. Executive summary — overall opinion and key findings count
3. Scope and methodology — what was audited and how
4. Findings summary — by severity (table)
5. Detailed findings — observation, criteria, risk rating, recommendation
6. Remediation plan — actions with owners and dates (table)
7. Conclusion — overall assessment
8. Appendix — evidence and standards referenced`,
    tags: ['audit', 'compliance', 'security', 'findings'],
  },
  {
    id: 'case-study-report',
    name: 'Case Study Report',
    type: 'pdf',
    category: 'Sales',
    description: 'Formal written case study: challenge, intervention, measurable results.',
    prompt: 'A case study on reducing hospital readmissions with a follow-up app',
    tone: 'Persuasive',
    audience: 'Business',
    length: 6,
    structure: `1. Title block — customer, headline result
2. Executive summary — the story in 100 words
3. Client background — who they are
4. The challenge — what was wrong, quantified
5. The solution — what was implemented, in phases
6. Results — before/after metrics (table)
7. What we learned — transferable lessons
8. About us — boilerplate and contact`,
    tags: ['case study', 'customer story', 'results'],
  },
];

// ------------------------------------------------------------------
// Helpers
// ------------------------------------------------------------------

/** Look up a template by id; undefined when unknown. */
export function templateById(id: string | undefined | null): DocTemplate | undefined {
  if (!id) return undefined;
  return TEMPLATES.find(t => t.id === id);
}

/** Templates for one document type, registry order. */
export function templatesForType(type: DocType): DocTemplate[] {
  return TEMPLATES.filter(t => t.type === type);
}

/** Count per document type, for UI labels. */
export function templateCountsByType(): Record<DocType, number> {
  const counts = { slides: 0, doc: 0, sheet: 0, pdf: 0 } as Record<DocType, number>;
  for (const t of TEMPLATES) counts[t.type]++;
  return counts;
}

export interface TemplateFilter {
  type?: DocType;
  category?: string;
  q?: string;
}

/** Filter the registry for the gallery: by type, category and free-text search. */
export function filterTemplates(filter: TemplateFilter): DocTemplate[] {
  const q = filter.q?.trim().toLowerCase() ?? '';
  return TEMPLATES.filter(t => {
    if (filter.type && t.type !== filter.type) return false;
    if (filter.category && t.category !== filter.category) return false;
    if (q) {
      const haystack = `${t.name} ${t.description} ${t.category} ${t.tags.join(' ')} ${t.type}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

/**
 * Prompt fragment injected into the outline and content prompts when a
 * template is selected. Empty string when the id is unknown/absent so
 * template-less generation is byte-for-byte unchanged.
 */
export function templatePromptFragment(templateId: string | undefined | null): string {
  const t = templateById(templateId);
  if (!t) return '';
  return [
    `TEMPLATE: ${t.name} (${t.category} template) — the user chose this blueprint.`,
    `TEMPLATE STRUCTURE (follow this order; adapt wording and content to the topic, never skip a step):`,
    t.structure,
  ].join('\n');
}

/**
 * Default starting theme for a template's deck (slides only). Falls back to
 * the app default so unknown ids never break generation.
 */
export function templateTheme(templateId: string | undefined | null): string | undefined {
  const t = templateById(templateId);
  if (!t?.theme) return undefined;
  return SLIDE_THEMES.some(th => th.id === t.theme) ? t.theme : undefined;
}

/** Map a template's suggested length onto the composer's length index. */
export function lengthIndexFor(t: DocTemplate): number {
  const idx = LENGTH_RANGES[t.type].indexOf(t.length);
  return idx >= 0 ? idx : 1;
}
