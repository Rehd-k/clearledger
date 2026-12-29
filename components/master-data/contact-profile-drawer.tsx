"use client";

import { Badge } from "@/components/ui/badge";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import type { ContactDto } from "@/lib/services/contactService";

type Props = {
  contact: ContactDto | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid grid-cols-[8rem_1fr] gap-2 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{value}</dd>
    </div>
  );
}

export function ContactProfileDrawer({ contact, open, onOpenChange }: Props) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-md">
        {contact ? (
          <>
            <SheetHeader>
              <SheetTitle>
                <span className="text-muted-foreground">{contact.code}</span>{" "}
                {contact.name}
              </SheetTitle>
              <SheetDescription>
                Contact profile · open AR/AP from issued invoices and bills
              </SheetDescription>
            </SheetHeader>
            <div className="space-y-4 px-4 pb-6">
              <div className="flex flex-wrap gap-2">
                <Badge variant="secondary">{contact.contactType}</Badge>
                <Badge variant={contact.isActive ? "default" : "outline"}>
                  {contact.isActive ? "Active" : "Inactive"}
                </Badge>
              </div>
              <dl className="space-y-3">
                <Row label="Outstanding" value={contact.balanceOutstanding} />
                <Row label="Credit limit" value={contact.creditLimit} />
                <Row
                  label="Terms"
                  value={`${contact.paymentTermsDays} days`}
                />
                <Row label="Email" value={contact.email || "—"} />
                <Row label="Phone" value={contact.phone || "—"} />
                <Row
                  label="Tax reg."
                  value={contact.taxRegistrationNo || "—"}
                />
                <Row
                  label="Address"
                  value={contact.billingAddress || "—"}
                />
                <Row
                  label="AR account"
                  value={
                    contact.defaultArAccountCode
                      ? `${contact.defaultArAccountCode} · ${contact.defaultArAccountName}`
                      : "—"
                  }
                />
                <Row
                  label="AP account"
                  value={
                    contact.defaultApAccountCode
                      ? `${contact.defaultApAccountCode} · ${contact.defaultApAccountName}`
                      : "—"
                  }
                />
              </dl>
            </div>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
