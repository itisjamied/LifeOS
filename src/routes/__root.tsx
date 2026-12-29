import { NavigationProvider, AppNavigation } from "@/components/navigation";
import { FeedbackBootstrap } from "@/components/feedback-bootstrap";
import {
  Outlet,
  Link,
  createRootRoute,
  HeadContent,
  Scripts,
  useRouterState,
} from "@tanstack/react-router";
import { useEffect } from "react";
import appCss from "../styles.css?url";
import { AuthProvider, useAuth } from "@/lib/auth-context";
import { Toaster } from "@/components/ui/sonner";
import { BookOpen, CalendarDays, House, ListChecks, Settings, Target } from "lucide-react";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="paper-card max-w-sm p-8 text-center">
        <h1 className="text-6xl text-foreground">404</h1>
        <p className="mt-2 text-muted-foreground">This page wandered off the schedule.</p>
        <Link
          to="/"
          className="mt-6 inline-block rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
        >
          Go home
        </Link>
      </div>
    </div>
  );
}

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { title: "LifeOS" },
      {
        name: "description",
        content: "Mobile-first personal system for routines, goals, and journaling.",
      },
      { name: "theme-color", content: "#eff6fb" },
      { name: "theme-color", content: "#26365f", media: "(prefers-color-scheme: dark)" },
      { name: "color-scheme", content: "light dark" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-title", content: "LifeOS" },
      { name: "apple-mobile-web-app-status-bar-style", content: "default" },
      { property: "og:title", content: "LifeOS" },
      { name: "twitter:title", content: "LifeOS" },
      {
        property: "og:description",
        content: "Mobile-first personal system for routines, goals, and journaling.",
      },
      {
        name: "twitter:description",
        content: "Mobile-first personal system for routines, goals, and journaling.",
      },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:type", content: "website" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "icon", type: "image/png", href: "/favicon.png" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
});

function RootShell({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        <AuthProvider>
          <NavigationProvider>{children}</NavigationProvider>
          <FeedbackBootstrap />
          <Toaster />
        </AuthProvider>
        <Scripts />
      </body>
    </html>
  );
}

function PwaBootstrap() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const isLocalhost = ["localhost", "127.0.0.1", "::1"].includes(window.location.hostname);
    if (window.location.protocol !== "https:" && !isLocalhost) return;

    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Installability should fail quietly rather than interrupting the habit flow.
    });
  }, []);

  return null;
}

function RootComponent() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  return (
    <>
      <PwaBootstrap />
      <main
        className={`mx-auto min-h-screen w-full min-w-0 ${path === "/calendar" ? "" : "max-w-md lg:max-w-6xl"}`}
        style={{ paddingBottom: "calc(6rem + env(safe-area-inset-bottom))" }}
      >
        <Outlet />
      </main>
      <AppNavigation position="bottom" />
    </>
  );
}
