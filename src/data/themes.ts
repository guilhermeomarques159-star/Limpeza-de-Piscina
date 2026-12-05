import type { VisualThemeId } from '../types';

export interface VisualTheme {
  id: VisualThemeId;
  name: string;
  description: string;
  bgStart: string;
  bgEnd: string;
  surface: string;
  surfaceBorder: string;
  ink: string;
  inkMuted: string;
  accent: string;
  accentSoft: string;
  accentText: string;
  secondaryAccent: string;
  positive: string;
  warning: string;
  pattern: 'caustics' | 'grid' | 'beams' | 'editorial' | 'rings';
  swatch: [string, string, string];
}

export const VISUAL_THEMES: Record<VisualThemeId, VisualTheme> = {
  aqua: {
    id: 'aqua',
    name: 'Aqua Editorial',
    description: 'Deep marine slate with sunlit pool-aqua highlights',
    bgStart: '#071B26',
    bgEnd: '#0B3142',
    surface: 'rgba(13, 41, 56, 0.88)',
    surfaceBorder: 'rgba(125, 197, 221, 0.24)',
    ink: '#F2F9FC',
    inkMuted: '#9EC5D4',
    accent: '#38BDF8',
    accentSoft: 'rgba(56, 189, 248, 0.16)',
    accentText: '#05202E',
    secondaryAccent: '#0A7396',
    positive: '#34D399',
    warning: '#FBBF24',
    pattern: 'caustics',
    swatch: ['#071B26', '#0A7396', '#38BDF8'],
  },
  obsidian: {
    id: 'obsidian',
    name: 'Obsidian Tech',
    description: 'Carbon studio backdrop with precision tungsten blue',
    bgStart: '#090B0F',
    bgEnd: '#141923',
    surface: 'rgba(20, 25, 35, 0.92)',
    surfaceBorder: 'rgba(255, 255, 255, 0.12)',
    ink: '#F8FAFC',
    inkMuted: '#94A3B8',
    accent: '#60A5FA',
    accentSoft: 'rgba(96, 165, 250, 0.16)',
    accentText: '#06111F',
    secondaryAccent: '#1D4ED8',
    positive: '#4ADE80',
    warning: '#F59E0B',
    pattern: 'grid',
    swatch: ['#090B0F', '#1E293B', '#60A5FA'],
  },
  solar: {
    id: 'solar',
    name: 'Solar Studio',
    description: 'Warm espresso graphite with amber cinema rim light',
    bgStart: '#14110E',
    bgEnd: '#261D15',
    surface: 'rgba(34, 27, 21, 0.90)',
    surfaceBorder: 'rgba(251, 191, 36, 0.22)',
    ink: '#FAF6F0',
    inkMuted: '#C4B5A5',
    accent: '#F59E0B',
    accentSoft: 'rgba(245, 158, 11, 0.16)',
    accentText: '#1F1304',
    secondaryAccent: '#B45309',
    positive: '#34D399',
    warning: '#FB923C',
    pattern: 'beams',
    swatch: ['#14110E', '#452A14', '#F59E0B'],
  },
  swiss: {
    id: 'swiss',
    name: 'Swiss Paper',
    description: 'Crisp matte gallery white with stark ink and cobalt',
    bgStart: '#F5F7FA',
    bgEnd: '#E8EDF3',
    surface: 'rgba(255, 255, 255, 0.96)',
    surfaceBorder: 'rgba(15, 23, 42, 0.10)',
    ink: '#0F172A',
    inkMuted: '#475569',
    accent: '#0A7396',
    accentSoft: 'rgba(10, 115, 150, 0.10)',
    accentText: '#FFFFFF',
    secondaryAccent: '#084B63',
    positive: '#059669',
    warning: '#D97706',
    pattern: 'editorial',
    swatch: ['#F5F7FA', '#CBD5E1', '#0A7396'],
  },
  emerald: {
    id: 'emerald',
    name: 'Emerald Pulse',
    description: 'Deep pine studio slate with crisp mint accent',
    bgStart: '#071713',
    bgEnd: '#0D2B23',
    surface: 'rgba(13, 38, 31, 0.90)',
    surfaceBorder: 'rgba(52, 211, 153, 0.22)',
    ink: '#ECFDF5',
    inkMuted: '#99C7B7',
    accent: '#10B981',
    accentSoft: 'rgba(16, 185, 129, 0.16)',
    accentText: '#032016',
    secondaryAccent: '#047857',
    positive: '#34D399',
    warning: '#FBBF24',
    pattern: 'rings',
    swatch: ['#071713', '#065F46', '#10B981'],
  },
};

export const THEME_LIST: VisualTheme[] = Object.values(VISUAL_THEMES);
