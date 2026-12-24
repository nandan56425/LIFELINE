import type { Decision, DecisionCriterion, DecisionOption } from '../../shared/types';

export interface RankedOption {
  optionId: string;
  name: string;
  score: number;
  raw: number;
}

export interface DecisionAnalysis {
  ranked: RankedOption[];
  totalWeight: number;
  leader: RankedOption | null;
  runnerUp: RankedOption | null;
  gap: number;
  closeCall: boolean;
  sensitivity: string[];
}

export const WEIGHT_LABELS: Record<number, string> = {
  1: 'Slight',
  2: 'Low',
  3: 'Medium',
  4: 'High',
  5: 'Critical',
};

export const OPTION_TONES = ['accent', 'info', 'violet', 'coral', 'warning', 'success'];
export const MAX_OPTIONS = 8;
export const MAX_CRITERIA = 10;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function rankOptions(
  options: DecisionOption[],
  criteria: DecisionCriterion[],
  scores: Decision['scores'],
  skipCriterionId?: string,
): Array<RankedOption & { index: number }> {
  const active = criteria.filter((c) => c.id !== skipCriterionId);
  const totalWeight = active.reduce((sum, c) => sum + c.weight, 0);
  if (totalWeight <= 0) return [];
  const ranked = options.map((option, index) => {
    let raw = 0;
    for (const criterion of active) {
      const value = Math.max(0, Math.min(10, Number(scores?.[option.id]?.[criterion.id] ?? 0)));
      raw += value * criterion.weight;
    }
    return { optionId: option.id, name: option.name.trim() || 'Untitled option', raw, score: raw / totalWeight, index };
  });
  return ranked.sort((a, b) => b.score - a.score || a.index - b.index);
}

export function analyzeDecision(decision: Pick<Decision, 'options' | 'criteria' | 'scores'>): DecisionAnalysis {
  const totalWeight = decision.criteria.reduce((sum, c) => sum + c.weight, 0);
  const rankedRaw = rankOptions(decision.options, decision.criteria, decision.scores);
  const ranked: RankedOption[] = rankedRaw.map(({ index: _index, ...rest }) => ({ ...rest, score: round2(rest.score) }));
  const leader = ranked[0] ?? null;
  const runnerUp = ranked[1] ?? null;
  const gap = leader && runnerUp ? round2(leader.score - runnerUp.score) : 0;
  const sensitivity: string[] = [];
  if (leader && decision.criteria.length > 1) {
    for (const criterion of decision.criteria) {
      const without = rankOptions(decision.options, decision.criteria, decision.scores, criterion.id);
      if (without[0] && without[0].optionId !== leader.optionId) sensitivity.push(criterion.name.trim() || 'Unnamed criterion');
    }
  }
  return {
    ranked,
    totalWeight,
    leader,
    runnerUp,
    gap,
    closeCall: Boolean(leader && runnerUp && gap < 0.5),
    sensitivity,
  };
}
