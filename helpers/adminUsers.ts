import type { SurveyorProfile } from './surveyorSession';

type AdminProfileRef =
  | string
  | null
  | undefined
  | { username?: string | null; is_admin?: boolean; is_platform_admin?: boolean };

/** Survey audio — platform admin only (`is_platform_admin` from /api/me). */
export function canViewFieldRecordAudio(profile: SurveyorProfile | null | undefined): boolean {
  if (!profile || !isResponsesAdmin(profile)) return false;
  return Boolean(profile.is_platform_admin);
}

export function isResponsesAdmin(profileOrUsername: AdminProfileRef, isAdmin?: boolean): boolean {
  if (typeof profileOrUsername === 'object' && profileOrUsername !== null) {
    return Boolean(profileOrUsername.is_admin);
  }
  if (isAdmin === true) return true;
  return false;
}
