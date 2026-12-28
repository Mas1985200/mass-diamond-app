import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";

import { supabase } from "./lib/supabase";
import { I18nProvider } from "./i18n/I18nProvider";
import Auth from "./components/auth/Auth";
import ChatScreen from "./components/chat/ChatScreen";
import HomeLanding, { type HomeLaunch } from "./components/HomeLanding";
import WorkspaceModule from "./features/workspace/WorkspaceModule";
import ImageStudio from "./features/images/ImageStudio";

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
  const [launch, setLaunch] = useState<HomeLaunch>({});

  const handleLaunch = (next: HomeLaunch) => {
    setLaunch(next);
    const path = next.mode === "video" ? "/video" : next.mode === "image" ? "/image" : "/";
    if (window.location.pathname !== path) {
      window.history.replaceState(window.history.state, "", path);
    }
    setHasEntered(true);
  };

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

  if (isPasswordRecovery) {
    return <Auth supabase={supabase} recoveryMode onPasswordUpdated={() => setIsPasswordRecovery(false)} />;
  }

  if (!hasEntered) {
    return <HomeLanding onLaunch={handleLaunch} />;
  }

  if (isLoadingSession) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#050907] text-sm text-white/50" role="status" aria-label="Loading session">
        <span className="h-6 w-6 animate-spin rounded-full border-2 border-[#39ff88]/20 border-t-[#39ff88]" />
      </div>
    );
  }

  if (!session) {
    return <Auth supabase={supabase} />;
  }

  if (launch.mode === "image") {
    return <ImageStudio onBack={() => { setLaunch({}); window.history.replaceState(window.history.state, "", "/"); }} />;
  }

  if (launch.mode === "workspace" && launch.domain) {
    return <WorkspaceModule domain={launch.domain} onBack={() => setLaunch({})} onAskAI={(prompt) => setLaunch({ prompt })} />;
  }

  return <ChatScreen initialPrompt={launch.prompt ?? ""} autoSendPrompt={launch.autoSend === true} initialVoice={launch.mode === "voice"} />;
}
