import "server-only";

import type { ServiceContext } from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import { seedChartOfAccounts } from "@/lib/services/accountService";
import { auditService } from "@/lib/services/auditService";
import { createCatalogItem } from "@/lib/services/catalogItemService";
import { createContact } from "@/lib/services/contactService";
import { issueInvoice } from "@/lib/services/invoiceService";
import { createAndPost } from "@/lib/services/journalService";
import { ensureFiscalCalendar } from "@/lib/services/periodService";
import { createTaxRate } from "@/lib/services/taxRateService";

export type DemoSeedResult = {
  coaSeeded: boolean;
  templateId: string | null;
  taxRateId: string | null;
  customerId: string | null;
  vendorId: string | null;
  catalogItemId: string | null;
  invoiceNumber: string | null;
  openingJournalNumber: string | null;
  sampleJournalNumber: string | null;
};

async function findAccountId(
  organizationId: string,
  code: string,
): Promise<string | null> {
  const row = await prisma.account.findUnique({
    where: { organizationId_code: { organizationId, code } },
    select: { id: true },
  });
  return row?.id ?? null;
}

/**
 * One-click demo data for the current organization.
 * Reuses CoA templates + journal/AR services — never mutates balances directly.
 * Idempotent for contacts/tax/catalog codes; skips if DEMO_* already present.
 */
export async function seedDemoCompany(
  ctx: ServiceContext,
): Promise<DemoSeedResult> {
  const result: DemoSeedResult = {
    coaSeeded: false,
    templateId: null,
    taxRateId: null,
    customerId: null,
    vendorId: null,
    catalogItemId: null,
    invoiceNumber: null,
    openingJournalNumber: null,
    sampleJournalNumber: null,
  };

  const accountCount = await prisma.account.count({
    where: { organizationId: ctx.organizationId },
  });

  if (accountCount === 0) {
    const seeded = await seedChartOfAccounts(ctx, "STANDARD_SME");
    result.coaSeeded = true;
    result.templateId = seeded.templateId;
  }

  await ensureFiscalCalendar(ctx.organizationId);

  const cashId = await findAccountId(ctx.organizationId, "1102");
  const revenueId = await findAccountId(ctx.organizationId, "4100");
  const rentId = await findAccountId(ctx.organizationId, "5220");
  const taxPayableId = await findAccountId(ctx.organizationId, "2200");
  const arId = await findAccountId(ctx.organizationId, "1200");
  const equityId =
    (await findAccountId(ctx.organizationId, "3100")) ??
    (await findAccountId(ctx.organizationId, "3200"));

  if (!cashId || !revenueId || !rentId || !taxPayableId || !arId) {
    throw new Error("DEMO_ACCOUNTS_MISSING");
  }

  // Tax rate
  const existingTax = await prisma.taxRate.findUnique({
    where: {
      organizationId_code: {
        organizationId: ctx.organizationId,
        code: "DEMO-VAT",
      },
    },
  });
  if (existingTax) {
    result.taxRateId = existingTax.id;
  } else {
    const tax = await createTaxRate(ctx, {
      code: "DEMO-VAT",
      name: "Demo VAT 7.5%",
      taxType: "VAT",
      ratePercent: "7.5",
      payableAccountId: taxPayableId,
    });
    result.taxRateId = tax.id;
  }

  // Customer
  const existingCustomer = await prisma.contact.findUnique({
    where: {
      organizationId_code: {
        organizationId: ctx.organizationId,
        code: "DEMO-CUST",
      },
    },
  });
  if (existingCustomer) {
    result.customerId = existingCustomer.id;
  } else {
    const customer = await createContact(ctx, {
      code: "DEMO-CUST",
      name: "Demo Customer Ltd",
      contactType: "CUSTOMER",
      email: "customer@demo.clearledger.local",
      paymentTermsDays: 30,
      defaultArAccountId: arId,
    });
    result.customerId = customer.id;
  }

  // Vendor
  const existingVendor = await prisma.contact.findUnique({
    where: {
      organizationId_code: {
        organizationId: ctx.organizationId,
        code: "DEMO-VEND",
      },
    },
  });
  if (existingVendor) {
    result.vendorId = existingVendor.id;
  } else {
    const vendor = await createContact(ctx, {
      code: "DEMO-VEND",
      name: "Demo Supplies Co",
      contactType: "VENDOR",
      email: "vendor@demo.clearledger.local",
      paymentTermsDays: 15,
    });
    result.vendorId = vendor.id;
  }

  // Catalog item
  const existingItem = await prisma.catalogItem.findUnique({
    where: {
      organizationId_sku: {
        organizationId: ctx.organizationId,
        sku: "DEMO-SVC-01",
      },
    },
  });
  if (existingItem) {
    result.catalogItemId = existingItem.id;
  } else {
    const item = await createCatalogItem(ctx, {
      sku: "DEMO-SVC-01",
      name: "Demo Consulting Hour",
      itemType: "SERVICE",
      unitPrice: "25000.0000",
      incomeAccountId: revenueId,
      defaultTaxRateId: result.taxRateId,
    });
    result.catalogItemId = item.id;
  }

  const today = new Date();
  const entryDate = new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 15),
  );

  // Opening cash via equity (idempotent via journal key)
  if (equityId) {
    const equity = await prisma.account.findUniqueOrThrow({
      where: { id: equityId },
    });
    if (equity.allowDirectPosting) {
      const opening = await createAndPost(ctx, {
        entryDate,
        description: "Demo seed — opening cash",
        idempotencyKey: `demo-seed:opening:${ctx.organizationId}`,
        lines: [
          {
            accountId: cashId,
            description: "Opening bank balance",
            baseDebit: "500000.0000",
            baseCredit: 0,
          },
          {
            accountId: equityId,
            description: "Owner capital / equity",
            baseDebit: 0,
            baseCredit: "500000.0000",
          },
        ],
      });
      result.openingJournalNumber = opening.entryNumber;
    }
  }

  const sample = await createAndPost(ctx, {
    entryDate,
    description: "Demo seed — office rent",
    idempotencyKey: `demo-seed:rent:${ctx.organizationId}`,
    lines: [
      {
        accountId: rentId,
        description: "Office rent",
        baseDebit: "75000.0000",
        baseCredit: 0,
      },
      {
        accountId: cashId,
        description: "Bank payment",
        baseDebit: 0,
        baseCredit: "75000.0000",
      },
    ],
  });
  result.sampleJournalNumber = sample.entryNumber;

  if (result.customerId && result.catalogItemId) {
    const invoice = await issueInvoice(ctx, {
      contactId: result.customerId,
      issueDate: entryDate,
      notes: "Demo seed invoice",
      idempotencyKey: `demo-seed:inv1:${ctx.organizationId}`,
      lines: [
        {
          catalogItemId: result.catalogItemId,
          description: "Demo consulting — 10 hours",
          quantity: "10",
          unitPrice: "25000.0000",
          taxRateId: result.taxRateId,
          taxPercent: "7.5",
          glAccountId: revenueId,
          taxGlAccountId: taxPayableId,
        },
      ],
    });
    result.invoiceNumber = invoice.invoiceNumber;
  }

  await auditService.log({
    organizationId: ctx.organizationId,
    actorUserId: ctx.userId,
    action: "org.demo_seed",
    entityType: "Organization",
    entityId: ctx.organizationId,
    afterState: result,
  });

  return result;
}
