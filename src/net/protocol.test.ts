import { describe, expect, it } from 'vitest';
import { parseClientMessage } from './protocol';

describe('account experience protocol', () => {
  it('requires a valid experience level when registering', () => {
    const account = { username: 'paulo123', password: 'long-enough-password', displayName: 'Paulo', bio: '', avatar: 'preset:knight', sharePublicProfile: false };
    expect(parseClientMessage({ type: 'register', account: { ...account, experienceLevel: 'learning' } })).toMatchObject({
      type: 'register', account: { username: 'paulo123', experienceLevel: 'learning' },
    });
    expect(parseClientMessage({ type: 'register', account })).toBeNull();
    expect(parseClientMessage({ type: 'register', account: { ...account, experienceLevel: 'master' } })).toBeNull();
  });

  it('rejects unknown experience assessments', () => {
    expect(parseClientMessage({ type: 'experience-assessment', experienceLevel: 'beginner' })).toEqual({ type: 'experience-assessment', experienceLevel: 'beginner' });
    expect(parseClientMessage({ type: 'experience-assessment', experienceLevel: 'master' })).toBeNull();
  });
});

