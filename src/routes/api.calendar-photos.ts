import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/calendar-photos")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleCalendarPhotos } = await import("@/server/calendar-photos");
        const { createClient } = await import("@supabase/supabase-js");
        const client = createClient(
          import.meta.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL!,
          import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY!,
          { auth: { persistSession: false, autoRefreshToken: false } },
        );
        return handleCalendarPhotos(request, {
          accessKey: process.env.UNSPLASH_ACCESS_KEY,
          authorize: async (token) => {
            const { data, error } = await client.auth.getUser(token);
            return !error && !!data.user;
          },
        });
      },
    },
  },
});
