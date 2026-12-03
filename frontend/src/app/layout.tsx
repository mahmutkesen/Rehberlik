import type { Metadata } from "next";
import { Suspense } from "react";
import "./globals.css";
import { AppDataProvider } from "@/context/AppDataContext";
import { AppShell } from "@/components/AppShell";

export const metadata: Metadata = {
  title: "Dershane Rehberlik & PDF Deneme Analiz Sistemi",
  description:
    "5, 6, 7 ve 8. sınıf öğrenci gelişim, PDF deneme analizi, ödev reçetesi ve A4 veli karnesi sistemi",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="tr">
      <body className="antialiased">
        <AppDataProvider>
          <Suspense fallback={<div className="p-8 text-slate-500">Yükleniyor...</div>}>
            <AppShell>{children}</AppShell>
          </Suspense>
        </AppDataProvider>
      </body>
    </html>
  );
}
