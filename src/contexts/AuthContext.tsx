import React, { createContext, useContext, useState, useEffect } from 'react';
import { supabase, postApi } from '../lib/supabase';
import type { AppRole, ProfileRow } from '../lib/roles';

/** Why a signed-in user can't use the portal. */
export type ProfileIssue = 'no_profile' | 'inactive' | 'load_failed' | null;

interface AuthContextType {
  currentUser: { uid: string; email: string } | null;
  userProfile: ProfileRow | null;
  profileIssue: ProfileIssue;
  /** The role whose pages are shown: the real one, or the one an admin is previewing. */
  role: AppRole | null;
  isAdmin: boolean;
  previewRole: AppRole | null;
  setPreviewRole: (role: AppRole | null) => void;
  isLoading: boolean;
  isInitialized: boolean;
  /** True after the user opened a password-reset link. */
  isRecovering: boolean;
  login: (email: string, password: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  updatePassword: (password: string) => Promise<void>;
  logout: () => Promise<void>;
  setupFirstAdmin: (email: string, password: string, fullName: string, setupKey: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<AuthContextType['currentUser']>(null);
  const [sessionKnown, setSessionKnown] = useState(false);
  const [userProfile, setUserProfile] = useState<ProfileRow | null>(null);
  const [profileIssue, setProfileIssue] = useState<ProfileIssue>(null);
  const [loadedUid, setLoadedUid] = useState<string | null>(null);
  const [previewRole, setPreviewRole] = useState<AppRole | null>(null);
  const [isInitialized, setIsInitialized] = useState(true);
  const [isRecovering, setIsRecovering] = useState(false);
  const uid = currentUser?.uid;

  useEffect(() => {
    supabase.rpc('is_initialized').then(({ data, error }) => {
      if (error) console.warn('Could not check first-admin setup:', error.message);
      else setIsInitialized(Boolean(data));
    });
  }, []);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') setIsRecovering(true);
      const user = session?.user;
      setCurrentUser((prev) => (!user ? null : prev?.uid === user.id ? prev : { uid: user.id, email: user.email || '' }));
      setSessionKnown(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  // Load the profile and keep it live, so a role change or deactivation applies at once
  useEffect(() => {
    if (!uid) {
      setUserProfile(null);
      setProfileIssue(null);
      setPreviewRole(null);
      setLoadedUid(null);
      return;
    }
    let cancelled = false;
    const load = async () => {
      const { data, error } = await supabase.from('profiles').select('*').eq('id', uid).maybeSingle<ProfileRow>();
      if (cancelled) return;
      const issue: ProfileIssue = error ? 'load_failed' : !data ? 'no_profile' : !data.is_active ? 'inactive' : null;
      setProfileIssue(issue);
      setUserProfile(issue ? null : data);
      setLoadedUid(uid);
    };
    void load();
    const channel = supabase
      .channel(`profile-${uid}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles', filter: `id=eq.${uid}` }, () => void load())
      .subscribe();
    return () => {
      cancelled = true;
      void supabase.removeChannel(channel);
    };
  }, [uid]);

  const check = ({ error }: { error: Error | null }) => {
    if (error) throw error;
  };
  const login = async (email: string, password: string) =>
    check(await supabase.auth.signInWithPassword({ email: email.trim(), password }));
  const resetPassword = async (email: string) =>
    check(await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/login` }));
  const updatePassword = async (password: string) => {
    check(await supabase.auth.updateUser({ password }));
    setIsRecovering(false);
  };
  const setupFirstAdmin = async (email: string, password: string, fullName: string, setupKey: string) => {
    await postApi('/api/setup-admin', { email, password, fullName, setupKey });
    setIsInitialized(true);
    await login(email, password);
  };
  const logout = async () => {
    setPreviewRole(null);
    await supabase.auth.signOut();
  };

  const isAdmin = userProfile?.role === 'admin';

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        userProfile,
        profileIssue,
        role: (isAdmin && previewRole) || userProfile?.role || null,
        isAdmin,
        previewRole,
        setPreviewRole,
        isLoading: !sessionKnown || Boolean(uid && loadedUid !== uid),
        isInitialized,
        isRecovering,
        login,
        resetPassword,
        updatePassword,
        logout,
        setupFirstAdmin,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};
