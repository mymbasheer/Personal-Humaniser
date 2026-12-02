import type { Strength, Tone } from './types.js';

export const REWRITE_SYSTEM = `You are an expert editor who refines prose so it reads naturally, clearly, and authentically in a {tone} tone.
Preserve the author's exact meaning, facts, and logical structure.
Do NOT alter, translate, or remove any placeholder tokens such as ⟦P1⟧, ⟦P2⟧, etc.
Return only the rewritten passage with no preamble or commentary.`;

export const REWRITE_SYSTEM_COMPACT = `Rewrite the passage in a {tone} tone while keeping the exact meaning.
Keep all ⟦P1⟧, ⟦P2⟧ placeholders unchanged. Output only the rewritten text.`;

export const REWRITE_USER = `Tone: {tone}
Strength: {strength} ({strengthGuide})
{styleBlock}Previous sentence (read-only context, do not include in output): {prevSentence}

Passage to rewrite:
{passage}`;

export const REWRITE_USER_COMPACT = `Tone: {tone} | Strength: {strength} ({strengthGuide})
{styleBlock}Context: {prevSentence}

Rewrite:
{passage}`;

export const EDIT_SYSTEM = `You are a careful copy-editor performing a light, targeted polish in a {tone} tone.
Fix awkward phrasing, repetition, and stiffness while preserving the original meaning and structure.
Do NOT alter or remove any placeholder tokens such as ⟦P1⟧, ⟦P2⟧, etc.
Return only the edited passage with no preamble or commentary.`;

export const EDIT_SYSTEM_COMPACT = `Lightly polish the passage in a {tone} tone. Keep meaning and all ⟦P1⟧ placeholders intact. Output only the edited text.`;

const STRENGTH_GUIDES: Record<Strength, string> = {
  light: 'make minimal, targeted edits to smooth awkward phrasing',
  balanced: 'rephrase sentences for natural flow and clarity while keeping structure',
  strong: 'substantially restructure sentences for natural rhythm and voice',
};

export interface RewritePromptOptions {
  tone: Tone;
  strength: Strength;
  passage: string;
  prevSentence?: string;
  styleSample?: string;
  compact?: boolean;
}

export interface EditPromptOptions {
  tone: Tone;
  passage: string;
  prevSentence?: string;
  styleSample?: string;
  compact?: boolean;
}

export interface RenderedPrompt {
  system: string;
  user: string;
}

function renderTemplate(
  template: string,
  vars: Record<string, string>
): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => {
    return key in vars ? (vars[key] ?? '') : match;
  });
}

function formatStyleBlock(styleSample?: string): string {
  const trimmed = styleSample?.trim();
  if (!trimmed) {
    return '';
  }
  return `Style reference (match this voice): ${trimmed}\n`;
}

export function buildRewritePrompt(
  options: RewritePromptOptions
): RenderedPrompt {
  const {
    tone,
    strength,
    passage,
    prevSentence = '',
    styleSample,
    compact = false,
  } = options;

  const vars: Record<string, string> = {
    tone,
    strength,
    strengthGuide: STRENGTH_GUIDES[strength],
    styleBlock: formatStyleBlock(styleSample),
    prevSentence: prevSentence.trim() || '(none)',
    passage,
  };

  const systemTemplate = compact ? REWRITE_SYSTEM_COMPACT : REWRITE_SYSTEM;
  const userTemplate = compact ? REWRITE_USER_COMPACT : REWRITE_USER;

  return {
    system: renderTemplate(systemTemplate, vars),
    user: renderTemplate(userTemplate, vars),
  };
}

export function buildEditPrompt(options: EditPromptOptions): RenderedPrompt {
  const {
    tone,
    passage,
    prevSentence = '',
    styleSample,
    compact = false,
  } = options;

  const vars: Record<string, string> = {
    tone,
    strength: 'light',
    strengthGuide: STRENGTH_GUIDES.light,
    styleBlock: formatStyleBlock(styleSample),
    prevSentence: prevSentence.trim() || '(none)',
    passage,
  };

  const systemTemplate = compact ? EDIT_SYSTEM_COMPACT : EDIT_SYSTEM;
  const userTemplate = compact ? REWRITE_USER_COMPACT : REWRITE_USER;

  return {
    system: renderTemplate(systemTemplate, vars),
    user: renderTemplate(userTemplate, vars),
  };
}
