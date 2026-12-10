import { describe, expect, it } from 'vitest';
import { CHESS_EXPERIENCE_LEVELS, isChessExperienceLevel, startingRatingForExperience } from './experience';

describe('starting rating by chess experience', () => {
  it('assigns distinct provisional ratings to the onboarding levels', () => {
    expect(CHESS_EXPERIENCE_LEVELS.map((level) => startingRatingForExperience(level.id))).toEqual([700, 900, 1200, 1500]);
  });

  it('accepts only known experience levels from network input', () => {
    expect(isChessExperienceLevel('beginner')).toBe(true);
    expect(isChessExperienceLevel('competitive')).toBe(true);
    expect(isChessExperienceLevel('master')).toBe(false);
    expect(isChessExperienceLevel(null)).toBe(false);
  });
});

