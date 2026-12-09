import type { Metadata } from "next";
import { Navbar } from "@/components/Navbar";
import { getCurrentUser } from "@/lib/auth";
import {
  getSiteDescription,
  getSiteName,
  isDevLoginAllowed,
  isDiscordOAuthConfigured,
} from "@/lib/config";
import "./globals.css";

export const metadata: Metadata = {
  title: getSiteName(),
  description: getSiteDescription(),
};

const THEME_INIT_SCRIPT = `
(function() {
  try {
    var saved = localStorage.getItem('trpg-archive-theme');
    if (saved === 'light') {
      document.documentElement.classList.remove('dark');
    } else {
      document.documentElement.classList.add('dark');
    }
  } catch (e) {
    document.documentElement.classList.add('dark');
  }
})();
`;

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getCurrentUser();
  const siteName = getSiteName();

  return (
    <html lang="ko" className="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen flex flex-col">
        <Navbar
          siteName={siteName}
          user={user}
          discordConfigured={isDiscordOAuthConfigured()}
          devLoginAllowed={isDevLoginAllowed()}
        />
        <main className="flex-1">{children}</main>
        <footer className="border-t border-zinc-200/70 dark:border-zinc-800/70 py-6 text-center text-xs text-zinc-500 dark:text-zinc-500">
          {siteName} · Self-hosted TRPG Log Archive
        </footer>
      </body>
    </html>
  );
}
