import type { CleanupGoal, GoalKind } from './types';

export interface GoalTemplate {
  kind: GoalKind;
  target: number;
  title: string;
  unit: string;
}

export const GOAL_TEMPLATES: GoalTemplate[] = [
  { kind: 'review', target: 100, title: 'Review 100 photos', unit: 'photos' },
  { kind: 'screenshots', target: 20, title: 'Find 20 screenshots to clean', unit: 'screenshots' },
  { kind: 'session', target: 300, title: 'Complete a 5-minute cleanup session', unit: 'seconds' },
];

export function goalTitle(goal: Pick<CleanupGoal, 'kind' | 'target'>): string {
  switch (goal.kind) {
    case 'review':
      return `Review ${goal.target} photos`;
    case 'screenshots':
      return `Find ${goal.target} screenshots to clean`;
    case 'session':
      return `Complete a ${Math.round(goal.target / 60)}-minute cleanup session`;
  }
}

export interface GoalCounters {
  /** Lifetime swipe decisions. */
  reviewed: number;
  /** Lifetime screenshots marked for deletion. */
  screenshotsMarked: number;
}

/** Counter goals measure growth since the goal was created; session goals track a best run. */
export function goalProgress(goal: CleanupGoal, counters: GoalCounters): number {
  const raw =
    goal.kind === 'review'
      ? counters.reviewed - goal.baseline
      : goal.kind === 'screenshots'
        ? counters.screenshotsMarked - goal.baseline
        : goal.progress;
  return Math.max(0, Math.min(goal.target, raw));
}

export function isGoalComplete(goal: CleanupGoal, counters: GoalCounters): boolean {
  return goalProgress(goal, counters) >= goal.target;
}

export function baselineFor(kind: GoalKind, counters: GoalCounters): number {
  if (kind === 'review') {
    return counters.reviewed;
  }
  if (kind === 'screenshots') {
    return counters.screenshotsMarked;
  }
  return 0;
}
