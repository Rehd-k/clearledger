import { redirect } from "next/navigation";

import { CreateContactForm } from "@/components/master-data/create-contact-form";
import { ContactsTable } from "@/components/master-data/contacts-table";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { requireTenantContext } from "@/lib/auth/session";
import { hasPermission } from "@/lib/permissions/check";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { listAccountOptions } from "@/lib/services/accountOptions";
import { listContacts } from "@/lib/services/contactService";

/** Session + Prisma reads are request-bound. */
export const instant = false;

export default async function ContactsPage() {
  const ctx = await requireTenantContext();

  const canView =
    hasPermission(ctx.permissions, PERMISSIONS.MASTER_DATA_VIEW) ||
    hasPermission(ctx.permissions, PERMISSIONS.MASTER_DATA_MANAGE);

  if (!canView) {
    redirect("/dashboard");
  }

  const canManage = hasPermission(
    ctx.permissions,
    PERMISSIONS.MASTER_DATA_MANAGE,
  );

  const [contacts, arAccounts, apAccounts] = await Promise.all([
    listContacts(ctx.organizationId),
    listAccountOptions(ctx.organizationId, { categories: ["ASSET"] }),
    listAccountOptions(ctx.organizationId, { categories: ["LIABILITY"] }),
  ]);

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">Contacts</h1>
        <p className="text-muted-foreground">
          Customers and vendors with payment terms, credit limits, and default
          AR/AP accounts. Open a profile drawer for details.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Directory</CardTitle>
          <CardDescription>
            {contacts.length} contact{contacts.length === 1 ? "" : "s"} ·
            searchable · profile drawer for balances
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ContactsTable contacts={contacts} />
        </CardContent>
      </Card>

      {canManage ? (
        <Card>
          <CardHeader>
            <CardTitle>Add contact</CardTitle>
            <CardDescription>
              Defaults AR to 1200 and AP to 2100 when those system accounts
              exist.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <CreateContactForm arAccounts={arAccounts} apAccounts={apAccounts} />
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
