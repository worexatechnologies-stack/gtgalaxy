"use client";

import { create } from "zustand";
import type { AuthUser, MemberKycStatus } from "@/types";

interface AuthResult { success: boolean; user?: AuthUser; error?: string; }
interface AuthState {
  user: AuthUser | null;
  hasHydrated: boolean;
  initializeSession: () => Promise<void>;
  loginWithCredentials: (params: { identifier: string; password: string }) => Promise<AuthResult>;
  requestMobileOtp: (mobileNumber: string) => Promise<AuthResult & { demoOtp?: string }>;
  verifyMobileOtp: (params: { mobileNumber: string; otp: string }) => Promise<AuthResult>;
  loginWithGoogle: () => Promise<AuthResult>;
  updateMemberKycStatus: (status: MemberKycStatus, profile?: { fullName: string; email: string }) => void;
  logout: () => Promise<AuthResult>;
}

async function readResponse<T>(response: Response): Promise<T> {
  const isJson = response.headers.get("content-type")?.includes("application/json") ?? false;
  const data = (isJson ? await response.json().catch(() => ({})) : {}) as T & { error?: string };
  if (!response.ok) {
    const message = data.error || (response.status >= 500
      ? "The club API is unavailable. Start the Nest backend and verify its PostgreSQL connection."
      : `Request failed (${response.status}). Please check your details and try again.`);
    throw new Error(message);
  }
  return data;
}

let sessionInitialization: Promise<void> | null = null;

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  hasHydrated: false,
  initializeSession: () => {
    if (get().hasHydrated) return Promise.resolve();
    if (sessionInitialization) return sessionInitialization;
    sessionInitialization = fetch("/api/auth/me", { credentials: "same-origin", cache: "no-store" })
      .then(async (response) => {
        if (response.status === 401) { set({ user: null, hasHydrated: true }); return; }
        const data = await readResponse<{ user: AuthUser }>(response);
        set({ user: data.user, hasHydrated: true });
      })
      .catch((error: unknown) => {
        if (process.env.NODE_ENV !== "production") {
          console.error("Could not restore the signed-in session.", error);
        }
        set({ user: null, hasHydrated: true });
      })
      .finally(() => { sessionInitialization = null; });
    return sessionInitialization;
  },
  loginWithCredentials: async ({ identifier, password }) => {
    try {
      const response = await fetch("/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ identifier, password }) });
      const data = await readResponse<{ user: AuthUser }>(response);
      set({ user: data.user, hasHydrated: true });
      if (typeof window !== "undefined") window.dispatchEvent(new Event("pokerclub:auth-changed"));
      return { success: true, user: data.user };
    } catch (error) { return { success: false, error: error instanceof Error ? error.message : "Staff sign-in failed." }; }
  },
  requestMobileOtp: async (mobileNumber) => {
    try {
      const response = await fetch("/api/auth/otp/request", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ mobileNumber }) });
      const data = await readResponse<{ success: true; demoOtp?: string }>(response);
      return { success: true, demoOtp: data.demoOtp };
    } catch (error) { return { success: false, error: error instanceof Error ? error.message : "Could not send OTP." }; }
  },
  verifyMobileOtp: async ({ mobileNumber, otp }) => {
    try {
      const response = await fetch("/api/auth/otp/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ mobileNumber, otp }) });
      const data = await readResponse<{ user: AuthUser }>(response);
      set({ user: data.user, hasHydrated: true });
      if (typeof window !== "undefined") window.dispatchEvent(new Event("pokerclub:auth-changed"));
      return { success: true, user: data.user };
    } catch (error) { return { success: false, error: error instanceof Error ? error.message : "OTP verification failed." }; }
  },
  loginWithGoogle: async () => {
    try {
      const response = await fetch("/api/auth/google", { method: "POST" });
      const data = await readResponse<{ redirectUrl: string }>(response);
      window.location.assign(data.redirectUrl);
      return { success: true };
    } catch (error) { return { success: false, error: error instanceof Error ? error.message : "Google sign-in could not start." }; }
  },
  updateMemberKycStatus: (status, profile) => set((state) => {
    if (state.user?.role !== "PLAYER") return state;
    return { user: { ...state.user, memberKycStatus: status, ...(profile ? { name: profile.fullName, email: profile.email, avatarInitials: profile.fullName.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "M" } : {}) } };
  }),
  logout: async () => {
    try {
      await readResponse<{ success: true }>(await fetch("/api/auth/logout", { method: "POST" }));
      set({ user: null, hasHydrated: true });
      if (typeof window !== "undefined") window.dispatchEvent(new Event("pokerclub:auth-changed"));
      return { success: true };
    } catch (error) { return { success: false, error: error instanceof Error ? error.message : "Sign out failed." }; }
  },
}));
