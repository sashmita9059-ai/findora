const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with',
  'by', 'from', 'is', 'was', 'were', 'it', 'its', 'my', 'i', 'lost', 'found', 'near',
  'around', 'this', 'that', 'very', 'some', 'has', 'have', 'had',
]);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP_WORDS.has(w));
}

function getBigrams(str: string): Set<string> {
  const clean = str.toLowerCase().replace(/[^a-z0-9]/g, '');
  const bigrams = new Set<string>();
  for (let i = 0; i < clean.length - 1; i++) {
    bigrams.add(clean.slice(i, i + 2));
  }
  return bigrams;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || !b.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  const sim = dot / (Math.sqrt(normA) * Math.sqrt(normB));
  return Math.max(0, Math.min(1, sim));
}

export function textSemanticSimilarity(textA: string, textB: string): number {
  const tokensA = tokenize(textA);
  const tokensB = tokenize(textB);
  if (tokensA.length === 0 || tokensB.length === 0) return 0;

  const setA = new Set(tokensA);
  const setB = new Set(tokensB);

  let intersection = 0;
  for (const t of setA) {
    if (setB.has(t)) {
      intersection += 1;
    } else {
      // Partial stem / prefix overlap (e.g. earbud vs earbuds, backpack vs backpacks)
      for (const b of setB) {
        if ((t.length >= 4 && b.startsWith(t.slice(0, 4))) || (b.length >= 4 && t.startsWith(b.slice(0, 4)))) {
          intersection += 0.7;
          break;
        }
      }
    }
  }

  const union = setA.size + setB.size - Math.min(intersection, setA.size);
  const tokenJaccard = union > 0 ? intersection / union : 0;

  const biA = getBigrams(tokensA.join(' '));
  const biB = getBigrams(tokensB.join(' '));
  let biInter = 0;
  for (const bg of biA) {
    if (biB.has(bg)) biInter++;
  }
  const biDice = biA.size + biB.size > 0 ? (2 * biInter) / (biA.size + biB.size) : 0;

  return Math.min(1, 0.7 * tokenJaccard + 0.3 * biDice);
}

const CAMPUS_ZONES: Record<string, string[]> = {
  library: ['main library', 'reading room', 'study hall', 'library', 'quiet zone', 'media lab'],
  science: ['science block', 'chemistry lab', 'physics building', 'bio wing', 'lab', 'science'],
  engineering: ['engineering hall', 'cs building', 'computer lab', 'innovation center', 'workshop'],
  cafeteria: ['cafeteria', 'food court', 'dining hall', 'coffee shop', 'canteen', 'student lounge'],
  student_union: ['student union', 'auditorium', 'activity center', 'club room', 'lobby'],
  sports: ['gym', 'sports complex', 'basketball court', 'stadium', 'field', 'pool'],
  hostel: ['dorm', 'hostel', 'residence hall', 'north wing', 'south wing'],
  transit: ['main gate', 'bus stop', 'parking lot', 'shuttle bay', 'quad', 'courtyard'],
};

export function normalizeCampusZone(location: string): string {
  const lower = location.toLowerCase();
  for (const [zone, keywords] of Object.entries(CAMPUS_ZONES)) {
    if (keywords.some((kw) => lower.includes(kw))) {
      return zone;
    }
  }
  return 'general_campus';
}

export function locationProximityScore(locA: string, locB: string): number {
  const cleanA = locA.trim().toLowerCase();
  const cleanB = locB.trim().toLowerCase();
  if (!cleanA || !cleanB) return 0.3;
  if (cleanA === cleanB) return 1.0;
  if (cleanA.includes(cleanB) || cleanB.includes(cleanA)) return 0.92;

  const zoneA = normalizeCampusZone(cleanA);
  const zoneB = normalizeCampusZone(cleanB);
  const tokenSim = textSemanticSimilarity(cleanA, cleanB);

  if (zoneA !== 'general_campus' && zoneA === zoneB) {
    return Math.max(0.82, tokenSim);
  }
  // Adjacent social hubs (library <-> student_union <-> cafeteria)
  const centralHubs = new Set(['library', 'student_union', 'cafeteria']);
  if (centralHubs.has(zoneA) && centralHubs.has(zoneB)) {
    return Math.max(0.55, tokenSim);
  }
  return Math.max(0.15, tokenSim * 0.85);
}

export function timeProximityScore(lostAtIso: string, foundAtIso: string): number {
  const lostMs = Date.parse(lostAtIso);
  const foundMs = Date.parse(foundAtIso);
  if (Number.isNaN(lostMs) || Number.isNaN(foundMs)) return 0.5;

  const diffHours = (foundMs - lostMs) / (1000 * 60 * 60);
  // Found slightly before reported lost (e.g. approximate user time off by up to 4 hours)
  if (diffHours < -24) return 0.08;
  if (diffHours < 0) return Math.max(0.45, 1 + diffHours / 24);

  if (diffHours <= 6) return 1.0;
  if (diffHours <= 24) return 0.9;
  if (diffHours <= 72) return 0.75;
  if (diffHours <= 168) return 0.55; // 1 week
  if (diffHours <= 720) return 0.3; // 30 days
  return 0.15;
}

export function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

export function evaluateVerificationAnswer(
  submitted: string,
  expected: string,
): { score: number; isMatch: boolean; notes: string } {
  const normSub = submitted.trim().toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ');
  const normExp = expected.trim().toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ');

  if (!normSub) {
    return { score: 0, isMatch: false, notes: 'No answer provided.' };
  }
  if (normSub === normExp) {
    return { score: 1.0, isMatch: true, notes: 'Exact match with protected verification clue.' };
  }

  // Exact substring containment for concise clues like serial suffixes or sticker names
  if (normExp.length >= 3 && (normSub.includes(normExp) || normExp.includes(normSub))) {
    const ratio = Math.min(normSub.length, normExp.length) / Math.max(normSub.length, normExp.length);
    const score = Math.max(0.82, ratio);
    return { score, isMatch: true, notes: 'Strong key-detail match.' };
  }

  const semantic = textSemanticSimilarity(normSub, normExp);
  const maxLen = Math.max(normSub.length, normExp.length);
  const editSim = maxLen > 0 ? 1 - levenshteinDistance(normSub, normExp) / maxLen : 0;
  const combined = Math.max(semantic, 0.65 * semantic + 0.35 * editSim);

  if (combined >= 0.65) {
    return {
      score: Number(combined.toFixed(3)),
      isMatch: true,
      notes: 'Semantic verification passed.',
    };
  }
  if (combined >= 0.4) {
    return {
      score: Number(combined.toFixed(3)),
      isMatch: false,
      notes: 'Partial match — flagged for staff/admin review.',
    };
  }
  return {
    score: Number(combined.toFixed(3)),
    isMatch: false,
    notes: 'Did not match protected ownership clue.',
  };
}
