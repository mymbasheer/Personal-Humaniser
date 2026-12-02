import { describe, expect, it } from 'vitest';
import {
  buildEditPrompt,
  buildRewritePrompt,
  EDIT_SYSTEM,
  EDIT_SYSTEM_COMPACT,
  REWRITE_SYSTEM,
  REWRITE_SYSTEM_COMPACT,
} from '../prompts.js';

describe('prompts', () => {
  it('renders full rewrite prompt without style sample', () => {
    const { system, user } = buildRewritePrompt({
      tone: 'academic',
      strength: 'balanced',
      passage: 'This is a test passage.',
      prevSentence: 'Earlier context.',
    });

    expect(system).toContain('academic');
    expect(system).not.toContain('{tone}');
    expect(REWRITE_SYSTEM).toContain('{tone}');
    expect(user).toContain('Tone: academic');
    expect(user).toContain('Strength: balanced');
    expect(user).toContain('Earlier context.');
    expect(user).toContain('This is a test passage.');
    expect(user).not.toContain('Style reference');
  });

  it('renders compact rewrite prompt with style sample', () => {
    const { system, user } = buildRewritePrompt({
      tone: 'casual',
      strength: 'strong',
      passage: 'Short passage.',
      styleSample: 'Crisp and direct.',
      compact: true,
    });

    expect(system).toContain('casual');
    expect(REWRITE_SYSTEM_COMPACT).toContain('{tone}');
    expect(user).toContain('Style reference (match this voice): Crisp and direct.');
    expect(user).toContain('Context: (none)');
    expect(user).toContain('Short passage.');
  });

  it('renders full and compact edit prompts', () => {
    const full = buildEditPrompt({
      tone: 'professional',
      passage: 'Needs polish.',
    });
    expect(full.system).toContain('professional');
    expect(EDIT_SYSTEM).toContain('{tone}');

    const compact = buildEditPrompt({
      tone: 'neutral',
      passage: 'Needs polish.',
      compact: true,
    });
    expect(compact.system).toContain('neutral');
    expect(EDIT_SYSTEM_COMPACT).toContain('{tone}');
  });
});
