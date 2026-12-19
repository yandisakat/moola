import type { GoalStatus } from '../domain/types';

export type Tone = 'on' | 'slight' | 'behind' | 'na' | 'out' | 'plan';

/** Goal status → chip copy, chip tone and ring colour (spec §5.6). */
export const GOAL_STATUS: Record<GoalStatus, { label: string; tone: Tone; ring: string }> = {
  on_track: { label: 'On track', tone: 'on', ring: '' },
  slightly_behind: { label: 'Slightly behind', tone: 'slight', ring: 'a' },
  behind: { label: 'Behind', tone: 'behind', ring: 'a2' },
  not_affordable: { label: 'Not affordable yet', tone: 'na', ring: 'n' },
};
