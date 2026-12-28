import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { auth, googleProvider, testConnection } from '../lib/firebase';
import {
  createOrCompleteUserProfile,
  getUserPrivateInfo,
  getUserProfile,
} from '../lib/firestore-service';
import type { UserPrivateInfo, UserProfile, UserRole } from '../lib/types';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  privateInfo: UserPrivateInfo | null;
  authReady: boolean;
  loadingProfile: boolean;
  refreshProfile: () => Promise<void>;
  signInWithGoogle: () => Promise<UserProfile | null>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (params: {
    fullName: string;
    email: string;
    password: string;
    role: UserRole;
    bio?: string;
    subjects?: string;
    timezone?: string;
  }) => Promise<User>;
  sendResetEmail: (email: string) => Promise<void>;
  resendVerification: () => Promise<void>;
  logout: () => Promise<void>;
  getIdToken: () => Promise<string | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [privateInfo, setPrivateInfo] = useState<UserPrivateInfo | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [loadingProfile, setLoadingProfile] = useState(false);

  const loadUserRecords = useCallback(async (firebaseUser: User | null) => {
    if (!firebaseUser) {
      setProfile(null);
      setPrivateInfo(null);
      return null;
    }
    setLoadingProfile(true);
    try {
      const [p, priv] = await Promise.all([
        getUserProfile(firebaseUser.uid),
        getUserPrivateInfo(firebaseUser.uid),
      ]);
      setProfile(p);
      setPrivateInfo(priv);
      return p;
    } catch (err) {
      console.error('Failed to load profile:', err);
      return null;
    } finally {
      setLoadingProfile(false);
    }
  }, []);

  useEffect(() => {
    void testConnection();
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      await loadUserRecords(firebaseUser);
      setAuthReady(true);
    });
    return unsub;
  }, [loadUserRecords]);

  const refreshProfile = useCallback(async () => {
    await loadUserRecords(auth.currentUser);
  }, [loadUserRecords]);

  const signInWithGoogle = useCallback(async () => {
    const result = await signInWithPopup(auth, googleProvider);
    setUser(result.user);
    return loadUserRecords(result.user);
  }, [loadUserRecords]);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    await signInWithEmailAndPassword(auth, email.trim(), password);
  }, []);

  const registerWithEmail = useCallback(
    async (params: {
      fullName: string;
      email: string;
      password: string;
      role: UserRole;
      bio?: string;
      subjects?: string;
      timezone?: string;
    }) => {
      const cred = await createUserWithEmailAndPassword(auth, params.email.trim(), params.password);
      await updateProfile(cred.user, { displayName: params.fullName.trim() });
      try {
        await sendEmailVerification(cred.user);
      } catch {
        // Non-blocking if rate-limited
      }
      await createOrCompleteUserProfile({
        uid: cred.user.uid,
        email: params.email.trim(),
        emailVerified: cred.user.emailVerified,
        fullName: params.fullName.trim(),
        role: params.role === 'super_admin' ? 'teacher' : params.role,
        bio: params.bio,
        subjects: params.subjects,
        timezone: params.timezone,
        onboarded: true,
      });
      await loadUserRecords(cred.user);
      return cred.user;
    },
    [loadUserRecords]
  );

  const sendResetEmail = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

  const resendVerification = useCallback(async () => {
    if (auth.currentUser) {
      await sendEmailVerification(auth.currentUser);
    }
  }, []);

  const logout = useCallback(async () => {
    await signOut(auth);
    setProfile(null);
    setPrivateInfo(null);
  }, []);

  const getIdToken = useCallback(async () => {
    if (!auth.currentUser) return null;
    return auth.currentUser.getIdToken();
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        privateInfo,
        authReady,
        loadingProfile,
        refreshProfile,
        signInWithGoogle,
        signInWithEmail,
        registerWithEmail,
        sendResetEmail,
        resendVerification,
        logout,
        getIdToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
