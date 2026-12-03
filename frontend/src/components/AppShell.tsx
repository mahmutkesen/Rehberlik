"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  AlertTriangle,
  BookOpen,
  FileUp,
  GraduationCap,
  Layers,
  Lock,
  LogOut,
  Menu,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { useAppData } from "@/context/AppDataContext";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { db, refresh } = useAppData();
  const [mobileOpen, setMobileOpen] = useState(false);

  const [authChecked, setAuthChecked] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  useEffect(() => {
    fetch("/api/auth", { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        setAuthenticated(Boolean(data.authenticated));
      })
      .catch(() => setAuthenticated(false))
      .finally(() => setAuthChecked(true));
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoggingIn(true);
    setLoginError(null);
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (res.ok && data.authenticated) {
        setAuthenticated(true);
        await refresh();
      } else {
        setLoginError(data.error || "Giriş başarısız.");
      }
    } catch {
      setLoginError("Sunucuya bağlanılamadı.");
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth", { method: "DELETE" });
    setAuthenticated(false);
    setUsername("");
    setPassword("");
  };

  const urgentCount =
    db?.students.filter((s) => s.urgentStatus.isUrgent).length ?? 0;

  const navItems = [
    {
      href: "/",
      label: "Acil Görüşme",
      icon: AlertTriangle,
      badge: urgentCount > 0 ? urgentCount : undefined,
    },
    {
      href: "/pdf-upload",
      label: "PDF Yükle",
      icon: FileUp,
    },
    {
      href: "/students",
      label: "Öğrenciler",
      icon: Users,
    },
    {
      href: "/leaderboard",
      label: "Liderlik Tablosu",
      icon: Trophy,
    },
    {
      href: "/management",
      label: "Sınıflar & Kitaplar",
      icon: BookOpen,
    },
    {
      href: "/curriculum",
      label: "Müfredat",
      icon: Layers,
    },
  ];

  if (!authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f7f6f2] text-stone-500 text-sm">
        Oturum kontrol ediliyor...
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f7f6f2] px-4">
        <div className="w-full max-w-md bg-white rounded-2xl border border-[#e7e5e0] shadow-[0_8px_30px_rgb(0,0,0,0.04)] p-8 space-y-6">
          <div className="space-y-2">
            <div className="w-10 h-10 rounded-xl bg-teal-800 flex items-center justify-center text-white">
              <GraduationCap className="w-5 h-5" />
            </div>
            <h1 className="text-xl font-semibold tracking-tight text-stone-900">
              Dershane — Admin Girişi
            </h1>
            <p className="text-xs text-stone-500">
              5, 6, 7 ve 8. sınıf deneme analizi ve öğrenci gelişim yönetim paneli
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1.5">
                Kullanıcı Adı
              </label>
              <input
                type="text"
                required
                autoFocus
                placeholder="admin"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-[#faf9f6] border border-[#e7e5e0] rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1.5">
                Şifre
              </label>
              <input
                type="password"
                required
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-[#faf9f6] border border-[#e7e5e0] rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
            </div>

            {loginError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                {loginError}
              </div>
            )}

            <button
              type="submit"
              disabled={loggingIn}
              className="w-full py-2.5 rounded-lg bg-stone-900 hover:bg-stone-800 disabled:opacity-50 text-white text-sm font-medium flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Lock className="w-4 h-4" />
              {loggingIn ? "Giriş Yapılıyor..." : "Panele Giriş Yap"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#f7f6f2] text-stone-900">
      {/* Top Navigation Bar */}
      <header className="no-print bg-white/90 backdrop-blur-sm border-b border-[#e7e5e0] sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          {/* Left: Mobile Hamburger + Brand */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              onClick={() => setMobileOpen((p) => !p)}
              className="lg:hidden p-2 rounded-lg text-stone-600 hover:bg-stone-100 cursor-pointer"
              aria-label="Menüyü Aç"
            >
              {mobileOpen ? (
                <X className="w-5 h-5" />
              ) : (
                <Menu className="w-5 h-5" />
              )}
            </button>

            <Link href="/" className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-teal-800 flex items-center justify-center text-white">
                <GraduationCap className="w-4 h-4" />
              </div>
              <div className="font-semibold text-sm text-stone-900 tracking-tight">
                Dershane
              </div>
            </Link>
          </div>

          {/* Center: Desktop Horizontal Nav */}
          <nav className="hidden lg:flex items-center gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active =
                item.href === "/"
                  ? pathname === "/"
                  : pathname.startsWith(item.href);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-medium transition-colors ${
                    active
                      ? "bg-stone-900 text-white"
                      : "text-stone-600 hover:bg-stone-100 hover:text-stone-900"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                  {item.badge !== undefined && (
                    <span
                      className={`px-1.5 py-0.5 text-[10px] font-semibold rounded-full tabular-nums ${
                        active
                          ? "bg-rose-500 text-white"
                          : "bg-rose-100 text-rose-700"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>

          {/* Right: Logout */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={handleLogout}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#e7e5e0] bg-white hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 text-stone-700 text-xs font-medium transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Çıkış Yap</span>
            </button>
          </div>
        </div>

        {/* Mobile Dropdown Menu */}
        {mobileOpen && (
          <nav className="lg:hidden border-t border-[#e7e5e0] bg-white px-4 py-3 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active =
                item.href === "/"
                  ? pathname === "/"
                  : pathname.startsWith(item.href);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium ${
                    active
                      ? "bg-stone-900 text-white"
                      : "text-stone-700 hover:bg-stone-100"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                  {item.badge !== undefined && (
                    <span className="px-2 py-0.5 text-xs font-semibold rounded-full bg-rose-500 text-white tabular-nums">
                      {item.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-7xl mx-auto p-4 sm:p-6">
        {children}
      </main>
    </div>
  );
}
