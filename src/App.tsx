import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";

import { supabase } from "./lib/supabase";
import { I18nProvider } from "./i18n/I18nProvider";
import Auth from "./components/auth/Auth";
import ChatScreen from "./components/chat/ChatScreen";

const SESSION_WAIT_MS = 6000;

export default function App() {
  return (
    <I18nProvider>
      <AppGate />
    </I18nProvider>
  );
}

function AppGate() {
  const [session, setSession] = useState<Session | null>(null);
  const [isLoadingSession, setIsLoadingSession] = useState(true);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false);
  const [hasEntered, setHasEntered] = useState(false);

  useEffect(() => {
    let isMounted = true;

    const finish = (next: Session | null) => {
      if (!isMounted) return;
      // Do not let a late getSession() null result overwrite a newer auth event.
      if (next) setSession(next);
      setIsLoadingSession(false);
    };

    const timer = window.setTimeout(() => finish(null), SESSION_WAIT_MS);

    supabase.auth
      .getSession()
      .then(({ data }) => finish(data.session))
      .catch(() => finish(null))
      .finally(() => window.clearTimeout(timer));

    const { data: authListener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!isMounted) return;

      if (event === "PASSWORD_RECOVERY") {
        setIsPasswordRecovery(true);
      } else if (event === "SIGNED_OUT") {
        setIsPasswordRecovery(false);
      }

      setSession(nextSession);
      setIsLoadingSession(false);
    });

    return () => {
      isMounted = false;
      window.clearTimeout(timer);
      authListener.subscription.unsubscribe();
    };
  }, []);

  if (!hasEntered) {
    return (
      <main className="fixed inset-0 flex min-h-screen w-full items-center justify-center overflow-hidden bg-black">
        <button
          type="button"
          className="flex h-full w-full cursor-pointer items-center justify-center border-0 bg-black p-0"
          onClick={() => setHasEntered(true)}
          aria-label="Enter Mass Diamond"
        >
          <img
            src="/reference.png"
            alt="Mass Diamond"
            className="block h-full w-full object-contain"
            draggable={false}
          />
        </button>
      </main>
    );
  }

  if (isLoadingSession) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#050907] text-sm text-white/50" role="status" aria-label="Loading session">
        <span className="h-6 w-6 animate-spin rounded-full border-2 border-[#39ff88]/20 border-t-[#39ff88]" />
      </div>
    );
  }

  if (isPasswordRecovery) {
    return <Auth supabase={supabase} recoveryMode onPasswordUpdated={() => setIsPasswordRecovery(false)} />;
  }

  if (!session) {
    return <Auth supabase={supabase} />;
  }

  return <ChatScreen />;
}
