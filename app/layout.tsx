import type { Metadata } from "next";
import { AppProvider } from "@/components/app-provider";
import { Nav } from "@/components/nav";
import { getDb } from "@/lib/db";
import { listCircles, listPeople } from "@/lib/people";
import { isoWeek } from "@/lib/health";
import { listReviews } from "@/lib/review";
import { integrationStatus } from "@/lib/integrations";
import { getCadence, getWhatsApp } from "@/lib/settings";
import "./globals.css";

export const metadata: Metadata = { title: "Network Brain" };
export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const db = getDb();
  const cadence = getCadence(db);
  const reviewDue = listReviews(db, 1)[0]?.week !== isoWeek(new Date());
  return (
    <html lang="en" className="dark">
      <body className="flex h-dvh flex-col overflow-hidden antialiased">
        <AppProvider people={listPeople(db, new Date(), cadence)} circles={listCircles(db)} cadence={cadence} whatsapp={getWhatsApp(db)} integrations={integrationStatus(db)}>
          <Nav reviewDue={reviewDue} />
          <main className="min-h-0 flex-1">{children}</main>
        </AppProvider>
      </body>
    </html>
  );
}
