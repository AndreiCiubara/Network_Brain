import type { Metadata } from "next";
import { AppProvider } from "@/components/shell/app-provider";
import { Nav } from "@/components/shell/nav";
import { isoWeek } from "@/core/health";
import { getDb } from "@/server/db";
import { integrationStatus } from "@/server/integrations/status";
import { listCircles, listPeople } from "@/server/repositories/people";
import { listReviews } from "@/server/repositories/review";
import { getCadence, getWhatsApp } from "@/server/repositories/settings";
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
        <AppProvider
          people={listPeople(db, new Date(), cadence)}
          circles={listCircles(db)}
          cadence={cadence}
          whatsapp={getWhatsApp(db)}
          integrations={integrationStatus(db)}
        >
          <Nav reviewDue={reviewDue} />
          <main className="min-h-0 flex-1">{children}</main>
        </AppProvider>
      </body>
    </html>
  );
}
