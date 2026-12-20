"use client";

import { MessageCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { fillTemplate, waLink, waNumber } from "@/core/parsers/whatsapp";
import { useApp } from "@/components/shell/app-provider";

/** Opens WhatsApp (wa.me) with the message template prefilled, or `text` if given. */
export function PingButton({
  person,
  text,
  label = "Ping",
  className,
}: {
  person: { displayName: string; waPhone: string | null };
  text?: string;
  label?: string;
  className?: string;
}) {
  const { whatsapp } = useApp();
  const number = person.waPhone ? waNumber(person.waPhone, whatsapp.countryCode) : null;
  const href = number ? waLink(number, text ?? fillTemplate(whatsapp.template, person.displayName)) : undefined;
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      onClick={(e) => {
        e.stopPropagation();
        if (!href) e.preventDefault();
      }}
      aria-disabled={!href}
      title={href ? `WhatsApp ${person.displayName}` : "Add a phone or WhatsApp number to ping"}
      className={cn(
        "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs",
        href ? "text-emerald-400 hover:bg-emerald-400/10" : "cursor-not-allowed text-muted/50",
        className,
      )}
    >
      <MessageCircle className="h-3.5 w-3.5" />
      {label}
    </a>
  );
}
