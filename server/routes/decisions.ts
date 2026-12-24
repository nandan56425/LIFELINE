import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { Decision, DecisionCriterion, DecisionOption } from '../../shared/types';
import { isoNow } from '../dates';
import { all, get, mapDecision, mapNote, mapTask, run } from '../db';
import { ApiError, parseWith } from '../errors';
import { decisionSchema, dateString } from '../validation';

export const decisionsRouter = Router();

interface RankedOption {
  optionId: string;
  name: string;
  score: number;
  raw: number;
}

function rankOptions(options: DecisionOption[], criteria: DecisionCriterion[], scores: Decision['scores'], skipCriterionId?: string): RankedOption[] {
  const active = criteria.filter((c) => c.id !== skipCriterionId);
  const totalWeight = active.reduce((s, c) => s + c.weight, 0);
  if (totalWeight <= 0) return [];
  const ranked = options.map((option, index) => {
    let raw = 0;
    for (const criterion of active) {
      const value = Math.max(0, Math.min(10, Number(scores?.[option.id]?.[criterion.id] ?? 0)));
      raw += value * criterion.weight;
    }
    return { optionId: option.id, name: option.name, raw, score: raw / totalWeight, index };
  });
  return ranked.sort((a, b) => b.score - a.score || a.index - b.index).map(({ index: _index, ...rest }) => rest);
}

export function analyzeDecision(decision: Pick<Decision, 'options' | 'criteria' | 'scores'>) {
  const totalWeight = decision.criteria.reduce((s, c) => s + c.weight, 0);
  const ranked = rankOptions(decision.options, decision.criteria, decision.scores);
  const leader = ranked[0];
  const runnerUp = ranked[1];
  const gap = leader && runnerUp ? Math.round((leader.score - runnerUp.score) * 100) / 100 : 0;
  const sensitivity: string[] = [];
  if (leader && decision.criteria.length > 1) {
    for (const criterion of decision.criteria) {
      const without = rankOptions(decision.options, decision.criteria, decision.scores, criterion.id);
      if (without[0] && without[0].optionId !== leader.optionId) sensitivity.push(criterion.name);
    }
  }
  return {
    ranked: ranked.map((r) => ({ ...r, score: Math.round(r.score * 100) / 100 })),
    totalWeight,
    leader: leader ? { ...leader, score: Math.round(leader.score * 100) / 100 } : null,
    runnerUp: runnerUp ? { ...runnerUp, score: Math.round(runnerUp.score * 100) / 100 } : null,
    gap,
    closeCall: Boolean(leader && runnerUp && gap < 0.5),
    sensitivity,
  };
}

function normalizeScores(raw: unknown, options: DecisionOption[], criteria: DecisionCriterion[]): Decision['scores'] {
  const source = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const out: Decision['scores'] = {};
  for (const option of options) {
    out[option.id] = {};
    const optionScores = source[option.id] && typeof source[option.id] === 'object' ? (source[option.id] as Record<string, unknown>) : {};
    for (const criterion of criteria) {
      const value = Number(optionScores[criterion.id]);
      out[option.id][criterion.id] = Number.isFinite(value) ? Math.round(Math.max(0, Math.min(10, value)) * 10) / 10 : 0;
    }
  }
  return out;
}

function validateDecision(data: z.infer<typeof decisionSchema>) {
  const optionIds = data.options.map((o) => o.id);
  const criterionIds = data.criteria.map((c) => c.id);
  if (new Set(optionIds).size !== optionIds.length) throw new ApiError(400, 'VALIDATION_ERROR', 'Each option needs a unique id.');
  if (new Set(criterionIds).size !== criterionIds.length) throw new ApiError(400, 'VALIDATION_ERROR', 'Each criterion needs a unique id.');
}

function getOwnedRow(userId: string, id: string): Record<string, any> {
  const row = get('SELECT * FROM decisions WHERE id = ? AND user_id = ?', id, userId);
  if (!row) throw new ApiError(404, 'NOT_FOUND', 'Decision not found.');
  return row;
}

decisionsRouter.get('/decisions', (req, res) => {
  const rows = all('SELECT * FROM decisions WHERE user_id = ? ORDER BY updated_at DESC', req.user!.id);
  res.json({ decisions: rows.map(mapDecision) });
});

decisionsRouter.post('/decisions', (req, res) => {
  const userId = req.user!.id;
  const data = parseWith(decisionSchema, req.body);
  validateDecision(data);
  const id = randomUUID();
  const now = isoNow();
  const scores = normalizeScores(data.scores, data.options, data.criteria);
  run(
    `INSERT INTO decisions (id, user_id, title, context, options, criteria, scores, status, chosen_option_id, review_date, outcome_notes, decided_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'open', NULL, ?, '', NULL, ?, ?)`,
    id,
    userId,
    data.title,
    data.context ?? '',
    JSON.stringify(data.options),
    JSON.stringify(data.criteria),
    JSON.stringify(scores),
    data.reviewDate ?? null,
    now,
    now,
  );
  res.status(201).json({ decision: mapDecision(getOwnedRow(userId, id)) });
});

decisionsRouter.get('/decisions/:id', (req, res) => {
  res.json({ decision: mapDecision(getOwnedRow(req.user!.id, req.params.id)) });
});

decisionsRouter.put('/decisions/:id', (req, res) => {
  const userId = req.user!.id;
  const existing = getOwnedRow(userId, req.params.id);
  const data = parseWith(decisionSchema, req.body);
  validateDecision(data);
  const scores = normalizeScores(data.scores, data.options, data.criteria);
  const chosenStillExists = existing.chosen_option_id && data.options.some((o: DecisionOption) => o.id === existing.chosen_option_id);
  const status = existing.status === 'decided' && chosenStillExists ? 'decided' : 'open';
  const chosen = status === 'decided' ? existing.chosen_option_id : null;
  run(
    `UPDATE decisions SET title = ?, context = ?, options = ?, criteria = ?, scores = ?, status = ?, chosen_option_id = ?, review_date = ?, decided_at = ?, updated_at = ? WHERE id = ? AND user_id = ?`,
    data.title,
    data.context ?? '',
    JSON.stringify(data.options),
    JSON.stringify(data.criteria),
    JSON.stringify(scores),
    status,
    chosen,
    data.reviewDate !== undefined ? data.reviewDate : existing.review_date,
    status === 'decided' ? existing.decided_at : null,
    isoNow(),
    req.params.id,
    userId,
  );
  res.json({ decision: mapDecision(getOwnedRow(userId, req.params.id)) });
});

decisionsRouter.delete('/decisions/:id', (req, res) => {
  const userId = req.user!.id;
  getOwnedRow(userId, req.params.id);
  run('DELETE FROM decisions WHERE id = ? AND user_id = ?', req.params.id, userId);
  res.json({ ok: true });
});

const decideSchema = z.object({
  chosenOptionId: z.string().min(1, 'Choose an option.'),
  outcomeNotes: z.string().max(5000).optional(),
  reviewDate: dateString.nullable().optional(),
});

decisionsRouter.post('/decisions/:id/decide', (req, res) => {
  const userId = req.user!.id;
  const existing = getOwnedRow(userId, req.params.id);
  const data = parseWith(decideSchema, req.body);
  const options: DecisionOption[] = JSON.parse(existing.options);
  if (!options.some((o) => o.id === data.chosenOptionId)) throw new ApiError(400, 'VALIDATION_ERROR', 'That option is not part of this decision.');
  const now = isoNow();
  run(
    `UPDATE decisions SET status = 'decided', chosen_option_id = ?, outcome_notes = ?, review_date = ?, decided_at = ?, updated_at = ? WHERE id = ? AND user_id = ?`,
    data.chosenOptionId,
    data.outcomeNotes !== undefined ? data.outcomeNotes : existing.outcome_notes,
    data.reviewDate !== undefined ? data.reviewDate : existing.review_date,
    existing.decided_at ?? now,
    now,
    req.params.id,
    userId,
  );
  res.json({ decision: mapDecision(getOwnedRow(userId, req.params.id)) });
});

const reviewSchema = z.object({
  outcomeNotes: z.string().max(5000),
  reviewDate: dateString.nullable().optional(),
});

decisionsRouter.post('/decisions/:id/review', (req, res) => {
  const userId = req.user!.id;
  const existing = getOwnedRow(userId, req.params.id);
  if (existing.status !== 'decided') throw new ApiError(400, 'VALIDATION_ERROR', 'Record a decision before adding a reflection.');
  const data = parseWith(reviewSchema, req.body);
  run(
    'UPDATE decisions SET outcome_notes = ?, review_date = ?, updated_at = ? WHERE id = ? AND user_id = ?',
    data.outcomeNotes,
    data.reviewDate !== undefined ? data.reviewDate : existing.review_date,
    isoNow(),
    req.params.id,
    userId,
  );
  res.json({ decision: mapDecision(getOwnedRow(userId, req.params.id)) });
});

decisionsRouter.post('/decisions/:id/export/note', (req, res) => {
  const userId = req.user!.id;
  const decision = mapDecision(getOwnedRow(userId, req.params.id));
  const analysis = analyzeDecision(decision);
  const lines: string[] = [];
  lines.push(`## Context\n${decision.context || 'No context added.'}`);
  lines.push(`## Options considered\n${decision.options.map((o) => `- **${o.name}**${o.notes ? ` — ${o.notes}` : ''}`).join('\n')}`);
  lines.push(`## Criteria and weights\n${decision.criteria.map((c) => `- ${c.name}: weight ${c.weight}/5`).join('\n')}`);
  lines.push(
    `## Weighted scorecard\n| Option | Score (out of 10) |\n| --- | --- |\n${analysis.ranked
      .map((r, i) => `| ${i + 1}. ${r.name} | ${r.score.toFixed(2)} |`)
      .join('\n')}`,
  );
  if (analysis.leader) {
    let leaderLine = `**Current leader:** ${analysis.leader.name} (${analysis.leader.score.toFixed(2)} / 10).`;
    if (analysis.runnerUp) {
      leaderLine += analysis.closeCall
        ? ` The gap to ${analysis.runnerUp.name} is only ${analysis.gap.toFixed(2)} points, so treat this as a close call.`
        : ` It leads ${analysis.runnerUp.name} by ${analysis.gap.toFixed(2)} points.`;
    }
    lines.push(`## Analysis\n${leaderLine}`);
    if (analysis.sensitivity.length > 0) {
      lines.push(`Sensitivity: removing **${analysis.sensitivity.join('**, **')}** from the criteria would change which option leads. Check whether that criterion really deserves its weight.`);
    } else if (decision.criteria.length > 1) {
      lines.push('Sensitivity: no single criterion changes the leader when removed on its own.');
    }
    lines.push('Scores come only from the weights and ratings entered in LIFELINE. They make your reasoning visible; they do not make the choice for you.');
  }
  const chosen = decision.options.find((o) => o.id === decision.chosenOptionId);
  if (decision.status === 'decided' && chosen) lines.push(`## Decision\nThe chosen option is **${chosen.name}**.`);
  if (decision.outcomeNotes) lines.push(`## Reflections\n${decision.outcomeNotes}`);
  if (decision.reviewDate) lines.push(`## Review date\n${decision.reviewDate}`);
  const content = `# Decision: ${decision.title}\n\n${lines.join('\n\n')}`;
  const id = randomUUID();
  const now = isoNow();
  run(
    `INSERT INTO notes (id, user_id, title, content, category, tags, pinned, task_id, summary, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'Decisions', ?, 0, NULL, NULL, ?, ?)`,
    id,
    userId,
    `Decision: ${decision.title}`.slice(0, 160),
    content,
    JSON.stringify(['decision', 'decision-journal']),
    now,
    now,
  );
  res.status(201).json({ note: mapNote(get('SELECT * FROM notes WHERE id = ?', id)!) });
});

const exportTaskSchema = z.object({ optionId: z.string().optional() });

decisionsRouter.post('/decisions/:id/export/task', (req, res) => {
  const userId = req.user!.id;
  const decision = mapDecision(getOwnedRow(userId, req.params.id));
  const data = parseWith(exportTaskSchema, req.body ?? {});
  const analysis = analyzeDecision(decision);
  const optionId = data.optionId || decision.chosenOptionId || analysis.leader?.optionId;
  const option = decision.options.find((o) => o.id === optionId);
  if (!option) throw new ApiError(400, 'VALIDATION_ERROR', 'Add an option before creating an action task.');
  const id = randomUUID();
  const now = isoNow();
  const title = `Act on: ${decision.title} — ${option.name}`.slice(0, 160);
  const description = [
    decision.context ? `Decision context: ${decision.context}` : 'Created from Decision Studio.',
    `Option: ${option.name}${option.notes ? ` — ${option.notes}` : ''}`,
    `Weighted score: ${(analysis.ranked.find((r) => r.optionId === option.id)?.score ?? 0).toFixed(2)} / 10`,
    'Next step: write down the single action that moves this option forward, then schedule it.',
  ].join('\n\n');
  run(
    `INSERT INTO tasks (id, user_id, title, description, status, priority, due_date, due_time, category, estimated_minutes, energy, recurrence, planned_date, planned_start, source, completed_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'todo', 'medium', NULL, NULL, 'Decisions', 45, 'deep', 'none', NULL, NULL, 'decision', NULL, ?, ?)`,
    id,
    userId,
    title,
    description,
    now,
    now,
  );
  res.status(201).json({ task: mapTask(get('SELECT * FROM tasks WHERE id = ?', id)!) });
});
