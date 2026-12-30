// Portal logins. Accounts are created by /api/users; everything else goes straight to Supabase,
// where Row Level Security allows it for admins only.
import { supabase, postApi } from '../lib/supabase';
import type { AppRole, ProfileRow } from '../lib/roles';

export const MIN_PASSWORD_LENGTH = 8;

export function passwordProblem(password: string, confirm?: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return 'Password must contain letters and numbers.';
  if (confirm !== undefined && password !== confirm) return 'Passwords do not match.';
  return null;
}

export interface NewUserInput {
  fullName: string;
  email: string;
  password: string;
  phone?: string;
  role: AppRole;
  /** Required when the role is 'client'. */
  clientId?: string;
}

export const staffService = {
  async listUsers(): Promise<ProfileRow[]> {
    const { data, error } = await supabase.from('profiles').select('*').order('full_name');
    if (error) throw new Error(error.message);
    return data as ProfileRow[];
  },

  async listClients(): Promise<{ id: string; name: string }[]> {
    const { data, error } = await supabase.from('clients').select('id, name').order('name');
    if (error) throw new Error(error.message);
    return data;
  },

  async createUser(input: NewUserInput) {
    await postApi('/api/users', input);
  },

  async updateUser(id: string, patch: Partial<Pick<ProfileRow, 'full_name' | 'phone' | 'role' | 'client_id' | 'is_active'>>) {
    const { data, error } = await supabase.from('profiles').update(patch).eq('id', id).select('id');
    if (error) throw new Error(error.message);
    if (!data.length) throw new Error('You are not allowed to change this person.');
  },

  async sendPasswordReset(email: string) {
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/login` });
    if (error) throw new Error(error.message);
  },
};
