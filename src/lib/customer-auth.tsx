import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { getCustomerSession, onCustomerAuthChange } from "./supabase-client";
import { LoginSheet } from "@/components/site/LoginSheet";

/**
 * Mobile-OTP login before checkout. Switched OFF until an SMS provider is connected in Supabase
 * (Authentication -> Providers -> Phone). Set to true to bring the login step back.
 */
export const CUSTOMER_LOGIN_REQUIRED = false;

interface Ctx {
  session: Session | null;
  ready: boolean;
  phone: string | null;
  /** Runs `after` immediately if signed in, otherwise opens the OTP login sheet and runs it after success. */
  requireLogin: (after?: () => void) => void;
  loginOpen: boolean;
  setLoginOpen: (open: boolean) => void;
  onLoggedIn: () => void;
}

const AuthContext = createContext<Ctx | null>(null);

export function CustomerAuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const pending = useRef<(() => void) | undefined>(undefined);
  const sessionRef = useRef<Session | null>(null);

  useEffect(() => {
    let alive = true;
    getCustomerSession()
      .then((s) => {
        if (alive) {
          sessionRef.current = s;
          setSession(s);
        }
      })
      .finally(() => {
        if (alive) setReady(true);
      });
    const off = onCustomerAuthChange((s) => {
      sessionRef.current = s;
      setSession(s);
    });
    return () => {
      alive = false;
      off();
    };
  }, []);

  const requireLogin = useCallback((after?: () => void) => {
    if (!CUSTOMER_LOGIN_REQUIRED || sessionRef.current) {
      after?.();
      return;
    }
    pending.current = after;
    setLoginOpen(true);
  }, []);

  const onLoggedIn = useCallback(() => {
    setLoginOpen(false);
    const fn = pending.current;
    pending.current = undefined;
    fn?.();
  }, []);

  const rawPhone = session?.user.phone;
  const phone = rawPhone ? (rawPhone.startsWith("+") ? rawPhone : `+${rawPhone}`) : null;

  return (
    <AuthContext.Provider value={{ session, ready, phone, requireLogin, loginOpen, setLoginOpen, onLoggedIn }}>
      {children}
      <LoginSheet />
    </AuthContext.Provider>
  );
}

export function useCustomerAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useCustomerAuth must be used inside CustomerAuthProvider");
  return ctx;
}
