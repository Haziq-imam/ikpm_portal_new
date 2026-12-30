// The five roles, as stored in profiles.role. PCOs are not logins: they are rows in employees.
export type AppRole = 'admin' | 'sales' | 'operation' | 'entomologist' | 'client';

export const APP_ROLES: { value: AppRole; label: string }[] = [
  { value: 'admin', label: 'Admin' },
  { value: 'sales', label: 'Sales' },
  { value: 'operation', label: 'Operation' },
  { value: 'entomologist', label: 'Entomologist' },
  { value: 'client', label: 'Client' },
];

export const roleLabel = (role: AppRole) => APP_ROLES.find((r) => r.value === role)?.label ?? role;

export interface ProfileRow {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
  role: AppRole;
  client_id: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}
