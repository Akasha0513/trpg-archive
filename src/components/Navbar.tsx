"use client";

import { BookOpen, LogIn, LogOut, Search, Shield, Wrench } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import type { AuthUser } from "@/lib/types";
import { ThemeToggle } from "./ThemeToggle";

interface NavbarProps {
  siteName: string;
  user: AuthUser | null;
  discordConfigured: boolean;
  devLoginAllowed: boolean;
}

export function Navbar({
  siteName,
  user,
  discordConfigured,
  devLoginAllowed,
}: NavbarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function handleLogout() {
    setBusy(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleDevLogin() {
    setBusy(true);
    try {
      const res = await fetch("/api/auth/dev-login", { method: "POST" });
      if (res.ok) {
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  const avatarUrl =
    user?.avatar && user.discordId !== "dev-admin"
      ? `https://cdn.discordapp.com/avatars/${user.discordId}/${user.avatar}.png?size=64`
      : null;

  return (
    <header className="sticky top-0 z-40 border-b border-zinc-200/80 dark:border-zinc-800/80 bg-white/85 dark:bg-[#0d0f14]/85 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4">
        <div className="flex items-center gap-5 min-w-0">
          <Link
            href="/"
            className="flex items-center gap-2 font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 hover:opacity-85 transition-opacity truncate"
          >
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-sm shrink-0">
              <BookOpen className="h-4 w-4" />
            </span>
            <span className="truncate text-base">{siteName}</span>
          </Link>

          <nav className="hidden sm:flex items-center gap-1 text-sm">
            <Link
              href="/"
              className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${
                pathname === "/"
                  ? "bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-white"
                  : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
              }`}
            >
              아카이브
            </Link>
            <Link
              href="/search"
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition-colors ${
                pathname === "/search"
                  ? "bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-white"
                  : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
              }`}
            >
              <Search className="h-3.5 w-3.5" />
              검색
            </Link>
            {user?.isAdmin && (
              <Link
                href="/admin"
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition-colors ${
                  pathname.startsWith("/admin")
                    ? "bg-indigo-600/15 text-indigo-700 dark:text-indigo-300"
                    : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
                }`}
              >
                <Shield className="h-3.5 w-3.5" />
                관리
              </Link>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Link
            href="/search"
            className="sm:hidden inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300"
            aria-label="검색"
          >
            <Search className="h-4 w-4" />
          </Link>

          {user?.isAdmin && (
            <Link
              href="/admin"
              className="sm:hidden inline-flex h-9 w-9 items-center justify-center rounded-lg border border-indigo-500/30 bg-indigo-500/10 text-indigo-600 dark:text-indigo-300"
              aria-label="관리"
            >
              <Shield className="h-4 w-4" />
            </Link>
          )}

          <ThemeToggle />

          {user ? (
            <div className="flex items-center gap-2 pl-1">
              <div className="hidden md:flex items-center gap-2 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/70 px-2.5 py-1 text-xs">
                {avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={avatarUrl}
                    alt={user.globalName || user.username}
                    className="h-5 w-5 rounded-full"
                  />
                ) : (
                  <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600/20 text-indigo-600 dark:text-indigo-300 font-bold text-[10px]">
                    {(user.globalName || user.username).slice(0, 1).toUpperCase()}
                  </span>
                )}
                <span className="font-medium text-zinc-800 dark:text-zinc-200 max-w-[120px] truncate">
                  {user.globalName || user.username}
                </span>
                {user.isAdmin && (
                  <span className="rounded bg-indigo-600/15 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 dark:text-indigo-300">
                    ADMIN
                  </span>
                )}
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleLogout}
                title="로그아웃"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 px-2.5 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">로그아웃</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              {discordConfigured && (
                <a
                  href={`/api/auth/discord?next=${encodeURIComponent(pathname || "/")}`}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#5865F2] px-3 text-xs font-semibold text-white hover:bg-[#4752C4] transition-colors shadow-sm"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  <span>Discord 로그인</span>
                </a>
              )}
              {devLoginAllowed && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleDevLogin}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 text-xs font-semibold text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 transition-colors"
                >
                  <Wrench className="h-3.5 w-3.5" />
                  <span>로컬 관리자</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
