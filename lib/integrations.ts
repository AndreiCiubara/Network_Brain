import type { DB } from "./db";
import { googleStatus, type GoogleStatus } from "./google";

export interface Integrations {
  google: GoogleStatus;
  /** True when ANTHROPIC_API_KEY is set; Claude features stay hidden otherwise. */
  claude: boolean;
}

export function integrationStatus(db: DB): Integrations {
  return { google: googleStatus(db), claude: !!process.env.ANTHROPIC_API_KEY };
}
