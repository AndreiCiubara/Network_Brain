import type { Metadata } from "next";
import { AppProvider } from "@/components/app-provider";
import { Nav } from "@/components/nav";
import { getDb } from "@/lib/db";
import { listCircles, listPeople } from "@/lib/people";
import "./globals.css";

export const metadata: Metadata = { title: "Network Brain" };
export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const db = getDb();
  return (
    <html lang="en" className="dark">
      <body className="flex h-dvh flex-col overflow-hidden antialiased">
        <AppProvider people={listPeople(db)} circles={listCircles(db)}>
          <Nav />
          <main className="min-h-0 flex-1">{children}</main>
        </AppProvider>
      </body>
    </html>
  );
}
