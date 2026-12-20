// Shapes from the Google Calendar API, shared by client-safe code.

export interface GCalEvent {
  id: string;
  status?: string;
  summary?: string;
  start?: { date?: string; dateTime?: string };
  attendees?: { email?: string; self?: boolean; responseStatus?: string }[];
}
