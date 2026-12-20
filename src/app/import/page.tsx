import { GooglePanel } from "@/components/import/google-panel";
import { ImportTabs } from "@/components/import/import-tabs";
import { LinkedInImport } from "@/components/import/linkedin-import";
import { WhatsAppImport } from "@/components/import/whatsapp-import";
import { getDb } from "@/server/db";
import { lastCalendarSync, pendingCandidates } from "@/server/integrations/calendar";

export default async function ImportPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; google?: string }>;
}) {
  const { tab, google } = await searchParams;
  const db = getDb();
  return (
    <ImportTabs
      initial={tab}
      tabs={[
        { id: "whatsapp", label: "WhatsApp", content: <WhatsAppImport /> },
        { id: "linkedin", label: "LinkedIn", content: <LinkedInImport /> },
        {
          id: "google",
          label: "Google",
          content: (
            <GooglePanel candidates={pendingCandidates(db)} lastSync={lastCalendarSync(db)} message={google ?? null} />
          ),
        },
      ]}
    />
  );
}
