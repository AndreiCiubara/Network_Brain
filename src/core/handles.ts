// Deep links for contact handles. Client-safe.
import type { HandleKind } from "@/core/constants";
import { waLink, waNumber } from "@/core/parsers/whatsapp";

const stripAt = (v: string) => v.trim().replace(/^@/, "");
const lastPathPart = (v: string) =>
  v
    .replace(/[?#].*$/, "")
    .replace(/\/+$/, "")
    .split("/")
    .pop() ?? v;

/** A URL that opens this handle (profile, chat, mail, call), or null if it can't be linked. */
export function handleUrl(kind: HandleKind, value: string, defaultCountryCode = "39"): string | null {
  const v = value.trim();
  if (!v) return null;
  const isUrl = /^https?:\/\//i.test(v);
  switch (kind) {
    case "phone":
      return v.replace(/[^\d+]/g, "").length >= 6 ? `tel:${v.replace(/[^\d+]/g, "")}` : null;
    case "whatsapp": {
      const n = waNumber(v, defaultCountryCode);
      return n ? waLink(n) : null;
    }
    case "instagram":
      return `https://instagram.com/${encodeURIComponent(stripAt(isUrl ? lastPathPart(v) : v))}`;
    case "linkedin":
      return isUrl ? v : `https://www.linkedin.com/in/${encodeURIComponent(stripAt(v))}`;
    case "email":
      return v.includes("@") ? `mailto:${v}` : null;
    case "telegram":
      return `https://t.me/${encodeURIComponent(stripAt(isUrl ? lastPathPart(v) : v))}`;
    default:
      return isUrl ? v : null;
  }
}
