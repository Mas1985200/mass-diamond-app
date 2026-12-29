import { useCallback, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";

import { supabase } from "./lib/supabase";
import { I18nProvider, useI18n } from "./i18n/I18nProvider";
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
  const { language } = useI18n();
  const isFa = language === "fa";
  const [session, setSession] = useState<Session | null>(null);
  const [isLoadingSession, setIsLoadingSession] = useState(true);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false);
  const [hasEntered, setHasEntered] = useState(false);
  const [launch, setLaunch] = useState<HomeLaunch>({});

  const handleLaunch = (next: HomeLaunch) => {
    const path = next.mode === "video" ? "/video" : next.mode === "image" ? "/image" : "/";
    // Push a dedicated history entry so the phone/browser Back button returns
    // to the home screen instead of getting stuck on a blank inner view.
    window.history.pushState({ mdView: true }, "", path);
    setLaunch(next);
    setHasEntered(true);
  };

  const goHome = useCallback(() => {
    setLaunch({});
    setHasEntered(false);
    window.history.replaceState({ mdHome: true }, "", "/");
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [hasEntered, launch]);

  // Phone/browser Back button: once the user pops past the inner-view history
  // entry (back onto the home entry), always restore HomeLanding.
  useEffect(() => {
    const onPopState = (event: PopStateEvent) => {
      const state = event.state as { mdView?: boolean; mdChat?: boolean } | null;
      if (state?.mdView || state?.mdChat) return;
      setLaunch({});
      setHasEntered(false);
      if (window.location.pathname !== "/") {
        window.history.replaceState({ mdHome: true }, "", "/");
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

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
    return (
      <div className="relative">
        <Auth supabase={supabase} />
        <button
          type="button"
          onClick={goHome}
          className="fixed bottom-4 left-4 z-50 rounded-full border border-[#39ff88]/45 bg-[#07150d]/95 px-4 py-2.5 text-xs font-bold text-[#39ff88] shadow-[0_8px_30px_rgba(0,0,0,0.55)] backdrop-blur-md transition hover:bg-[#0e2618]"
        >
          {isFa ? "بازگشت به صفحه اصلی" : "Back to home"}
        </button>
      </div>
    );
  }

  if (launch.mode === "image") {
    return <ImageStudio onBack={goHome} />;
  }

  if (launch.mode === "workspace" && launch.domain) {
    return <WorkspaceModule domain={launch.domain} onBack={goHome} onAskAI={(prompt) => setLaunch({ prompt, autoSend: true })} />;
  }

  return (
    <ChatScreen
      initialPrompt={launch.prompt ?? ""}
      autoSendPrompt={launch.autoSend === true}
      initialVoice={launch.mode === "voice"}
      onBackHome={goHome}
    />
  );
}
