import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { addDays, addMonths, isoNow, parseISODate, todayISO } from './dates';
import {
  DEMO_EMAIL,
  DEMO_USER_ID,
  UPLOADS_DIR,
  get,
  insertDefaultSettings,
  run,
  transaction,
} from './db';
import { hashPassword } from './security';

function tsOn(day: string, hour: number, minute = 0): string {
  const date = parseISODate(day);
  date.setHours(hour, minute, 0, 0);
  return date.toISOString();
}

function seedDemoContent(): void {
  const today = todayISO();
  const d = (n: number) => addDays(today, n);
  const now = isoNow();

  type SeedTask = {
    id: string;
    title: string;
    description?: string;
    status?: string;
    priority?: string;
    dueDate?: string | null;
    dueTime?: string | null;
    category?: string;
    minutes?: number;
    energy?: string;
    recurrence?: string;
    plannedDate?: string | null;
    plannedStart?: string | null;
    completedAt?: string | null;
    createdAt?: string;
  };

  const tasks: SeedTask[] = [
    {
      id: 'demo-task-pitch',
      title: 'Prepare slides for Client Pitch',
      description: 'Tighten the story to five slides: problem, insight, proposal, timeline and next step. Rehearse the opening once.',
      status: 'in_progress',
      priority: 'urgent',
      dueDate: d(0),
      dueTime: '17:00',
      category: 'Work',
      minutes: 90,
      energy: 'deep',
      plannedDate: d(0),
      plannedStart: '09:00',
      createdAt: tsOn(d(-2), 10),
    },
    {
      id: 'demo-task-mentor',
      title: 'Send project status update to mentor',
      description: 'Three bullets: progress, blocker, ask.',
      priority: 'high',
      dueDate: d(0),
      category: 'Work',
      minutes: 30,
      energy: 'admin',
      createdAt: tsOn(d(-1), 14),
    },
    {
      id: 'demo-task-stats',
      title: 'Review statistics problem set',
      description: 'Focus on questions 4 to 7: confidence intervals and hypothesis testing.',
      priority: 'medium',
      dueDate: d(0),
      category: 'Study',
      minutes: 50,
      energy: 'deep',
      createdAt: tsOn(d(-1), 18),
    },
    {
      id: 'demo-task-electricity',
      title: 'Pay electricity bill',
      description: 'Use the saved reference number in the household folder.',
      priority: 'high',
      dueDate: d(-2),
      category: 'Finance',
      minutes: 15,
      energy: 'admin',
      createdAt: tsOn(d(-6), 9),
    },
    {
      id: 'demo-task-dentist',
      title: 'Book dentist appointment',
      priority: 'medium',
      dueDate: d(-1),
      category: 'Health',
      minutes: 10,
      energy: 'admin',
      createdAt: tsOn(d(-5), 11),
    },
    {
      id: 'demo-task-essay',
      title: 'Draft scholarship application essay',
      description: 'Start with the personal statement prompt. Write a rough first draft before editing.',
      priority: 'high',
      dueDate: d(2),
      category: 'Study',
      minutes: 120,
      energy: 'deep',
      createdAt: tsOn(d(-1), 9),
    },
    {
      id: 'demo-task-standup',
      title: 'Prepare team standup notes',
      priority: 'medium',
      dueDate: d(1),
      category: 'Work',
      minutes: 20,
      energy: 'light',
      createdAt: tsOn(d(-1), 16),
    },
    {
      id: 'demo-task-case',
      title: 'Portfolio case study write-up',
      description: 'Outline the problem, process, decisions and measured result.',
      priority: 'medium',
      dueDate: d(4),
      category: 'Work',
      minutes: 90,
      energy: 'deep',
      createdAt: tsOn(d(-3), 13),
    },
    {
      id: 'demo-task-hike',
      title: 'Plan weekend hike',
      priority: 'low',
      dueDate: d(5),
      category: 'Personal',
      minutes: 30,
      energy: 'light',
      createdAt: tsOn(d(-1), 20),
    },
    {
      id: 'demo-task-reading',
      title: "Read 'Deep Work' chapter 5",
      priority: 'low',
      dueDate: d(6),
      category: 'Personal',
      minutes: 45,
      energy: 'light',
      createdAt: tsOn(d(-2), 21),
    },
    {
      id: 'demo-task-review',
      title: 'Weekly review and inbox zero',
      description: 'Clear the inbox, review the week and choose next week’s three priorities.',
      priority: 'medium',
      dueDate: d(3),
      category: 'Admin',
      minutes: 45,
      energy: 'admin',
      recurrence: 'weekly',
      createdAt: tsOn(d(-4), 17),
    },
    {
      id: 'demo-task-internships',
      title: 'Research internship applications',
      priority: 'medium',
      dueDate: null,
      category: 'Career',
      minutes: 60,
      energy: 'light',
      createdAt: tsOn(d(-2), 12),
    },
    {
      id: 'demo-task-inbox',
      title: 'Check inbox and calendar',
      status: 'done',
      priority: 'medium',
      dueDate: d(0),
      category: 'Admin',
      minutes: 15,
      energy: 'admin',
      completedAt: tsOn(d(0), 8, 20),
      createdAt: tsOn(d(-1), 9),
    },
  ];

  const completedHistory: Array<[string, string, string, number, number, number, string]> = [
    ['history-1', 'Finalize research outline', d(-1), 60, 16, 40, 'Study'],
    ['history-2', 'Reply to advisor email', d(-1), 20, 11, 15, 'Admin'],
    ['history-3', 'Review lecture notes', d(-2), 40, 15, 10, 'Study'],
    ['history-4', 'Update portfolio homepage', d(-3), 45, 17, 0, 'Work'],
    ['history-5', 'Grocery run', d(-3), 30, 18, 20, 'Personal'],
    ['history-6', 'Submit lab report', d(-4), 90, 14, 30, 'Study'],
    ['history-7', 'Plan next week', d(-5), 45, 19, 0, 'Admin'],
    ['history-8', 'Read chapter 4', d(-5), 40, 21, 0, 'Study'],
    ['history-9', 'Practice presentation run-through', d(-6), 30, 16, 0, 'Work'],
  ];
  for (const [id, title, day, minutes, hh, mm, category] of completedHistory) {
    tasks.push({
      id: `demo-task-${id}`,
      title,
      status: 'done',
      priority: 'medium',
      dueDate: day,
      category,
      minutes,
      energy: category === 'Study' ? 'deep' : 'light',
      completedAt: tsOn(day, hh, mm),
      createdAt: tsOn(day, 9),
    });
  }

  for (const t of tasks) {
    run(
      `INSERT INTO tasks (id, user_id, title, description, status, priority, due_date, due_time, category, estimated_minutes, energy, recurrence, planned_date, planned_start, source, completed_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'demo', ?, ?, ?)`,
      t.id,
      DEMO_USER_ID,
      t.title,
      t.description ?? '',
      t.status ?? 'todo',
      t.priority ?? 'medium',
      t.dueDate ?? null,
      t.dueTime ?? null,
      t.category ?? 'General',
      t.minutes ?? 30,
      t.energy ?? 'light',
      t.recurrence ?? 'none',
      t.plannedDate ?? null,
      t.plannedStart ?? null,
      t.completedAt ?? null,
      t.createdAt ?? now,
      t.createdAt ?? now,
    );
  }

  const notes = [
    {
      id: 'demo-note-pitch',
      title: 'Client pitch — narrative outline',
      category: 'Work',
      tags: ['pitch', 'clients', 'slides'],
      pinned: 1,
      taskId: 'demo-task-pitch',
      content: `## The story in one line\nWe help busy teams turn scattered updates into one clear weekly picture.\n\n## Slide flow\n1. **The problem** — status lives in five places and nobody trusts the summary.\n2. **The insight** — teams do not need more data; they need a shared next step.\n3. **The proposal** — a lightweight weekly brief with owners and risks.\n4. **The rollout** — one pilot team, four weeks, three success measures.\n5. **The ask** — approval to start the pilot on the first Monday of next month.\n\n## Opening line\n> "Last week your team spent six hours compiling updates. This week, imagine opening one page instead."\n\n## Checklist\n- [ ] Tighten slide 3 to two visuals\n- [ ] Add the pilot timeline\n- [ ] Rehearse the opening out loud`,
    },
    {
      id: 'demo-note-stats',
      title: 'Statistics — confidence intervals cheat sheet',
      category: 'Study',
      tags: ['statistics', 'exam'],
      pinned: 1,
      taskId: 'demo-task-stats',
      content: `## Confidence interval for a mean\nWhen the population standard deviation is known:\n\n**CI = x̄ ± z × (σ / √n)**\n\nWhen it is unknown, use the t-distribution with **n − 1** degrees of freedom.\n\n## What the interval means\nA 95% confidence interval does **not** mean there is a 95% chance the true value sits inside this one interval. It means that if we repeated the sampling process many times, about 95% of the intervals we built would contain the true value.\n\n## Quick checks\n- Larger sample → narrower interval.\n- Higher confidence → wider interval.\n- Margin of error is half the width.\n\n## Practice\nReview questions 4–7 and write out the assumptions before calculating.`,
    },
    {
      id: 'demo-note-ideas',
      title: 'Ideas worth exploring this quarter',
      category: 'Personal',
      tags: ['ideas', 'growth'],
      pinned: 0,
      taskId: null,
      content: `## Things I want to try\n- A **screen-free Sunday morning** once a month.\n- Teach one short workshop on something I learned this term.\n- Build a tiny portfolio piece every two weeks.\n- Interview three people about the work they actually do all day.\n\n## Why now\nThe next few months are busy, so the ideas need to be small enough to start in under an hour.`,
    },
    {
      id: 'demo-note-mentor',
      title: 'Mentor feedback — 1:1 notes',
      category: 'Career',
      tags: ['mentor', 'feedback'],
      pinned: 0,
      taskId: null,
      content: `## What went well\n- The project update was clear and led with the decision.\n- Asking for the review two days early gave room for feedback.\n\n## What to practice\n- **Say the recommendation first**, then give the reasoning.\n- Bring one specific question to each check-in.\n- Keep a running list of wins and blockers.\n\n## Next step\nRewrite the status update with the ask in the first sentence.`,
    },
    {
      id: 'demo-note-reading',
      title: 'Weekend reading list',
      category: 'Personal',
      tags: ['reading', 'weekend'],
      pinned: 0,
      taskId: 'demo-task-reading',
      content: `## On the shelf\n1. *Deep Work* — Chapter 5 on ritual and routine.\n2. A long essay on how cities plan public space.\n3. Two back issues of a design magazine.\n\n## A question to hold\nWhat would my week look like if I protected two quiet hours before opening messages?`,
    },
  ];
  for (const n of notes) {
    run(
      `INSERT INTO notes (id, user_id, title, content, category, tags, pinned, task_id, summary, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
      n.id,
      DEMO_USER_ID,
      n.title,
      n.content,
      n.category,
      JSON.stringify(n.tags),
      n.pinned,
      n.taskId,
      now,
      now,
    );
  }

  let txCounter = 0;
  const addTx = (type: 'income' | 'expense', amountCents: number, category: string, description: string, date: string) => {
    run(
      'INSERT INTO transactions (id, user_id, type, amount_cents, category, description, date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      `demo-tx-${++txCounter}`,
      DEMO_USER_ID,
      type,
      Math.round(amountCents),
      category,
      description,
      date,
      now,
    );
  };

  const todayDay = Number(today.slice(8, 10));
  for (let offset = -5; offset <= 0; offset += 1) {
    const month = addMonths(today, offset).slice(0, 7);
    const mk = (day: number) => {
      const clamped = offset === 0 ? Math.min(day, todayDay) : day;
      const lastDay = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
      return `${month}-${String(Math.min(clamped, lastDay)).padStart(2, '0')}`;
    };
    const k = Math.abs(offset);
    // Demo amounts are in paise (₹1 = 100 paise) and sized for a monthly rupee budget.
    addTx('income', 4200000 + (offset === -3 ? 150000 : 0), 'Salary', 'Monthly salary', mk(1));
    if (offset !== -2) {
      const freelance = [380000, 220000, 0, 450000, 120000, 300000][k] ?? 0;
      if (freelance > 0) addTx('income', freelance, 'Freelance', 'Design project invoice', mk(10));
    }
    addTx('expense', 1450000, 'Housing', 'Apartment rent', mk(1));
    const foodVariation = 1 + (k % 3 === 0 ? 0.04 : k % 3 === 1 ? -0.03 : 0);
    addTx('expense', 86000 * foodVariation, 'Food', 'Weekly groceries', mk(3));
    addTx('expense', 124000 * foodVariation, 'Food', 'Supermarket run', mk(11));
    addTx('expense', 13000, 'Food', 'Coffee with Sam', mk(14));
    addTx('expense', 21000, 'Food', 'Lunch with team', mk(19));
    addTx('expense', 53000 * foodVariation, 'Food', 'Groceries top-up', mk(24));
    addTx('expense', 45000, 'Transport', 'Metro card top-up', mk(5));
    addTx('expense', 62000 + (k % 2) * 4200, 'Utilities', 'Electricity and internet', mk(8));
    addTx('expense', 18000 + (k % 2) * 3000, 'Entertainment', 'Cinema night', mk(9));
    addTx('expense', 12000, 'Entertainment', 'Music streaming', mk(15));
    addTx('expense', 54000, 'Shopping', 'Running shoes', mk(6));
    addTx('expense', 28000, 'Shopping', 'Desk organizer', mk(17));
    addTx('expense', 35000, 'Health', 'Pharmacy', mk(13));
    addTx('expense', 49000, 'Education', 'Course materials', mk(16));
    addTx('expense', 14990, 'Other', 'Cloud storage', mk(4));
  }

  const budgets: Array<[string, string, number]> = [
    ['food', 'Food', 350000],
    ['transport', 'Transport', 120000],
    ['utilities', 'Utilities', 100000],
    ['entertainment', 'Entertainment', 80000],
    ['shopping', 'Shopping', 60000],
    ['health', 'Health', 80000],
    ['education', 'Education', 100000],
  ];
  for (const [slug, category, cents] of budgets) {
    run(
      'INSERT INTO budgets (id, user_id, category, monthly_limit_cents, created_at) VALUES (?, ?, ?, ?, ?)',
      `demo-budget-${slug}`,
      DEMO_USER_ID,
      category,
      cents,
      now,
    );
  }

  const habits: Array<{ id: string; name: string; icon: string; color: string; target: number; offsets: number[] }> = [
    {
      id: 'demo-habit-move',
      name: 'Morning movement',
      icon: 'Dumbbell',
      color: 'coral',
      target: 5,
      offsets: [0, 1, 2, 3, 4, 5, 6, 7, 8, 12, 13, 14, 15, 16, 17, 18, 19, 20],
    },
    {
      id: 'demo-habit-read',
      name: 'Read 20 minutes',
      icon: 'BookOpen',
      color: 'info',
      target: 6,
      offsets: [0, 1, 2, 3, 6, 7, 9, 12, 13, 14, 15],
    },
    {
      id: 'demo-habit-water',
      name: 'Drink 2L water',
      icon: 'Droplets',
      color: 'info',
      target: 7,
      offsets: [1, 2, 3, 4, 5, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21],
    },
    {
      id: 'demo-habit-meditate',
      name: 'Meditate 10 minutes',
      icon: 'Brain',
      color: 'violet',
      target: 5,
      offsets: [2, 3, 4, 8, 9, 10, 15, 16, 17, 18, 19, 20],
    },
    {
      id: 'demo-habit-plan',
      name: 'Plan tomorrow',
      icon: 'ListChecks',
      color: 'warning',
      target: 5,
      offsets: [0, 1, 2, 6, 7, 8, 12, 13, 14, 15, 16],
    },
  ];
  for (const h of habits) {
    run(
      'INSERT INTO habits (id, user_id, name, icon, color, target_per_week, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      h.id,
      DEMO_USER_ID,
      h.name,
      h.icon,
      h.color,
      h.target,
      tsOn(d(-45), 9),
    );
    for (const off of h.offsets) {
      run(
        'INSERT INTO habit_logs (id, user_id, habit_id, date, created_at) VALUES (?, ?, ?, ?, ?)',
        randomUUID(),
        DEMO_USER_ID,
        h.id,
        d(-off),
        tsOn(d(-off), 8, 30),
      );
    }
  }

  const decisions = [
    {
      id: 'demo-decision-track',
      title: 'Which specialization track should I choose?',
      context:
        'I enjoy turning messy problems into clear recommendations, and I want a track that keeps options open for both product and analytics roles. I can commit about six hours a week outside class.',
      options: [
        { id: 'opt-data', name: 'Data Science', notes: 'Strong demand; builds on my statistics coursework.' },
        { id: 'opt-design', name: 'Product Design', notes: 'Most enjoyable; requires a new portfolio.' },
        { id: 'opt-cyber', name: 'Cybersecurity', notes: 'Stable path; less aligned with my current interests.' },
      ],
      criteria: [
        { id: 'crit-career', name: 'Career fit', weight: 5 },
        { id: 'crit-enjoy', name: 'Enjoyment', weight: 4 },
        { id: 'crit-demand', name: 'Market demand', weight: 4 },
        { id: 'crit-effort', name: 'Ease of switching later', weight: 2 },
      ],
      scores: {
        'opt-data': { 'crit-career': 9, 'crit-enjoy': 7, 'crit-demand': 9, 'crit-effort': 6 },
        'opt-design': { 'crit-career': 7, 'crit-enjoy': 9, 'crit-demand': 7, 'crit-effort': 8 },
        'opt-cyber': { 'crit-career': 8, 'crit-enjoy': 5, 'crit-demand': 8, 'crit-effort': 4 },
      },
      status: 'open',
      chosen_option_id: null,
      review_date: d(20),
      outcome_notes: '',
      decided_at: null,
    },
    {
      id: 'demo-decision-morning',
      title: 'How should I rebuild my morning routine?',
      context:
        'Mornings feel rushed and I skip breakfast before class. I want a routine I can keep on busy weeks, not a perfect one for quiet weeks.',
      options: [
        { id: 'opt-big', name: 'Wake at 6:00 and do a full routine', notes: 'Workout, journal and breakfast before 8:00.' },
        { id: 'opt-small', name: 'Anchor one small habit', notes: 'Wake 20 minutes earlier and eat breakfast first.' },
        { id: 'opt-keep', name: 'Keep the current routine', notes: 'Revisit next term.' },
      ],
      criteria: [
        { id: 'crit-energy', name: 'Energy gained', weight: 5 },
        { id: 'crit-time', name: 'Time cost', weight: 4 },
        { id: 'crit-sustain', name: 'Sustainability', weight: 4 },
        { id: 'crit-enjoy2', name: 'Enjoyment', weight: 3 },
      ],
      scores: {
        'opt-big': { 'crit-energy': 5, 'crit-time': 2, 'crit-sustain': 3, 'crit-enjoy2': 3 },
        'opt-small': { 'crit-energy': 4, 'crit-time': 5, 'crit-sustain': 5, 'crit-enjoy2': 4 },
        'opt-keep': { 'crit-energy': 2, 'crit-time': 5, 'crit-sustain': 4, 'crit-enjoy2': 2 },
      },
      status: 'decided',
      chosen_option_id: 'opt-small',
      review_date: addDays(today, 7),
      outcome_notes:
        'Chosen: anchor one small habit. Kept it for two weeks so far. Breakfast before class is now normal; the earlier wake-up is easier on days with a fixed class.',
      decided_at: tsOn(d(-5), 20),
    },
  ];
  for (const dec of decisions) {
    run(
      `INSERT INTO decisions (id, user_id, title, context, options, criteria, scores, status, chosen_option_id, review_date, outcome_notes, decided_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      dec.id,
      DEMO_USER_ID,
      dec.title,
      dec.context,
      JSON.stringify(dec.options),
      JSON.stringify(dec.criteria),
      JSON.stringify(dec.scores),
      dec.status,
      dec.chosen_option_id,
      dec.review_date,
      dec.outcome_notes,
      dec.decided_at,
      tsOn(d(-8), 10),
      now,
    );
  }

  const docText = `# Project Atlas — Client Brief

## Overview
Project Atlas is a four-week engagement to redesign the client's customer onboarding flow. The goal is to reduce drop-off during account setup and make the first week feel guided.

## Success measures
- Increase onboarding completion from 61% to 75% within one quarter.
- Reduce support tickets tagged "setup" by 20%.
- Publish a reusable onboarding checklist for the client team.

## Scope and constraints
The first phase covers the sign-up flow, welcome email sequence and in-app checklist. The budget range is fixed from the approved statement of work. Brand photography is not part of this phase.

## Timeline
Kickoff is complete. Discovery notes are due by Friday. The concept review is scheduled for next Wednesday, and the final handoff happens four weeks after kickoff.

## Action items
- [ ] Send revised timeline to the client by Friday
- [ ] Confirm the budget range with finance
- [ ] Draft three homepage concepts for the concept review
- [ ] Interview two recent customers about their first-week experience
- [ ] Share the onboarding checklist outline with the client team

## Open questions
Should the welcome email sequence mention the mobile app? Who signs off on final copy?`;
  const docId = 'demo-doc-atlas';
  const docFileName = `${docId}.md`;
  try {
    fs.writeFileSync(path.join(UPLOADS_DIR, docFileName), docText, 'utf8');
  } catch {
    // The record is still useful even if the demo file cannot be written.
  }
  run(
    `INSERT INTO documents (id, user_id, file_path, original_name, mime_type, size, text_content, summary, key_points, action_items, analysis_mode, status, extraction_note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, 'local', 'processed', NULL, ?)`,
    docId,
    DEMO_USER_ID,
    docFileName,
    'Project Atlas - Client Brief.md',
    'text/markdown',
    Buffer.byteLength(docText, 'utf8'),
    docText,
    JSON.stringify([
      'Project Atlas is a four-week engagement to redesign customer onboarding and reduce setup drop-off.',
      'Target: raise onboarding completion from 61% to 75% and cut setup support tickets by 20%.',
      'Scope covers the sign-up flow, welcome emails and in-app checklist; concept review is next Wednesday.',
    ]),
    JSON.stringify([
      'Send revised timeline to the client by Friday',
      'Confirm the budget range with finance',
      'Draft three homepage concepts for the concept review',
      'Interview two recent customers about their first-week experience',
      'Share the onboarding checklist outline with the client team',
    ]),
    tsOn(d(-1), 10, 15),
  );
}

let demoReady = false;

export function ensureDemoUser(): void {
  if (demoReady) return;
  const existing = get('SELECT id FROM users WHERE id = ?', DEMO_USER_ID);
  if (!existing) {
    transaction(() => {
      run(
        'INSERT INTO users (id, name, email, password_hash, is_demo, created_at) VALUES (?, ?, ?, ?, 1, ?)',
        DEMO_USER_ID,
        'Maya Chen',
        DEMO_EMAIL,
        hashPassword(randomUUID()),
        isoNow(),
      );
      insertDefaultSettings(DEMO_USER_ID);
      run(
        `UPDATE settings SET work_start = '08:30', work_end = '17:30', energy_morning = 5, energy_afternoon = 4, energy_evening = 2, daily_focus_minutes = 300, currency = 'INR' WHERE user_id = ?`,
        DEMO_USER_ID,
      );
      seedDemoContent();
    });
  } else {
    insertDefaultSettings(DEMO_USER_ID);
  }
  demoReady = true;
}
