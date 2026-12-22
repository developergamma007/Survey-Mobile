import type { AdminTab } from '../components/admin/AdminTabBar';
import { isFieldSupervisor, isResponsesAdmin } from './adminUsers';
import type { SurveyorProfile } from './surveyorSession';

export type AdminProfileMenuItem = {
  id: AdminTab | 'dashboard';
  title: string;
  subtitle: string;
  icon: string;
};

const FULL_ADMIN_MENU: AdminProfileMenuItem[] = [
  {
    id: 'dashboard',
    title: 'PulseSync Admin',
    subtitle: 'Open the full admin dashboard',
    icon: 'speedometer-outline',
  },
  {
    id: 'list',
    title: 'Field Records',
    subtitle: 'Submissions, review, column filters, CSV export (role-based)',
    icon: 'list-outline',
  },
  {
    id: 'questions',
    title: 'Survey Flow',
    subtitle: 'Wards, questions, booth Excel import',
    icon: 'settings-outline',
  },
  {
    id: 'fields',
    title: 'Form Fields',
    subtitle: 'Surveyor and voter field visibility',
    icon: 'options-outline',
  },
  {
    id: 'users',
    title: 'Users',
    subtitle: 'Disable, enable, or delete field surveyors',
    icon: 'people-outline',
  },
  {
    id: 'admins',
    title: 'Manage Admins',
    subtitle: 'Add, edit, roles, assemblies, block',
    icon: 'shield-outline',
  },
  {
    id: 'volunteer-analysis',
    title: 'Volunteer Analysis',
    subtitle: 'Activity table, map, CSV (role-based)',
    icon: 'bar-chart-outline',
  },
  {
    id: 'insights',
    title: 'Insights',
    subtitle: 'Demographics and party breakdown charts',
    icon: 'grid-outline',
  },
];

const SUPERVISOR_MENU_IDS = new Set<AdminProfileMenuItem['id']>(['dashboard', 'list', 'volunteer-analysis']);

export function visibleAdminTabs(profile: SurveyorProfile | null | undefined): AdminTab[] {
  if (!isResponsesAdmin(profile)) return [];
  if (isFieldSupervisor(profile)) return ['list', 'volunteer-analysis'];
  return [
    'insights',
    'list',
    'deleted',
    'questions',
    'fields',
    'users',
    'admins',
    'volunteer-analysis',
  ];
}

export function profileAdminMenuItems(profile: SurveyorProfile | null | undefined): AdminProfileMenuItem[] {
  if (!isResponsesAdmin(profile)) return [];
  if (isFieldSupervisor(profile)) {
    return FULL_ADMIN_MENU.filter((item) => SUPERVISOR_MENU_IDS.has(item.id));
  }
  return FULL_ADMIN_MENU;
}

export function adminRoleLabel(profile: SurveyorProfile | null | undefined): string {
  if (!isResponsesAdmin(profile)) return 'Signed in as field surveyor';
  if (profile?.is_platform_admin) return 'Platform admin';
  if (isFieldSupervisor(profile)) return 'Field supervisor';
  return 'Assembly admin';
}