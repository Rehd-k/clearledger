import "server-only";

import type { ServiceContext } from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import { seedChartOfAccounts } from "@/lib/services/accountService";
import { auditService } from "@/lib/services/auditService";
import { createCatalogItem } from "@/lib/services/catalogItemService";
import { createContact } from "@/lib/services/contactService";
import { issueInvoice } from "@/lib/services/invoiceService";
import { createAndPost } from "@/lib/services/journalService";
import { recordCustomerReceipt } from "@/lib/services/paymentService";
import { ensureStatutoryAccounts } from "@/lib/services/statutoryAccounts";
import { recordVendorBill } from "@/lib/services/vendorBillService";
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
  depreciationJournalNumber: string | null;
  drawingsJournalNumber: string | null;
  whtInvoiceNumber: string | null;
  whtReceiptNumber: string | null;
  whtBillNumber: string | null;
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
    depreciationJournalNumber: null,
    drawingsJournalNumber: null,
    whtInvoiceNumber: null,
    whtReceiptNumber: null,
    whtBillNumber: null,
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
  await ensureStatutoryAccounts(ctx.organizationId);

  const cashId = await findAccountId(ctx.organizationId, "1102");
  const revenueId = await findAccountId(ctx.organizationId, "4100");
  const rentId = await findAccountId(ctx.organizationId, "5220");
  const taxPayableId = await findAccountId(ctx.organizationId, "2200");
  const taxReceivableId = await findAccountId(ctx.organizationId, "1210");
  const arId = await findAccountId(ctx.organizationId, "1200");
  const ppeId = await findAccountId(ctx.organizationId, "1510");
  const accumDepId = await findAccountId(ctx.organizationId, "1520");
  const drawingsId = await findAccountId(ctx.organizationId, "3300");
  const expenseId =
    (await findAccountId(ctx.organizationId, "5240")) ??
    (await findAccountId(ctx.organizationId, "5220"));
  const depExpense = await prisma.account.findFirst({
    where: {
      organizationId: ctx.organizationId,
      category: "EXPENSE",
      allowDirectPosting: true,
      OR: [
        { name: { contains: "Depreciation", mode: "insensitive" } },
        { code: "5250" },
      ],
    },
    select: { id: true, name: true },
  });
  const equityId =
    (await findAccountId(ctx.organizationId, "3100")) ??
    (await findAccountId(ctx.organizationId, "3200"));

  if (!cashId || !revenueId || !rentId || !taxPayableId || !arId) {
    throw new Error("DEMO_ACCOUNTS_MISSING");
  }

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
    if (!existingTax.receivableAccountId && taxReceivableId) {
      await prisma.taxRate.update({
        where: { id: existingTax.id },
        data: { receivableAccountId: taxReceivableId },
      });
    }
  } else {
    const tax = await createTaxRate(ctx, {
      code: "DEMO-VAT",
      name: "Demo VAT 7.5%",
      taxType: "VAT",
      ratePercent: "7.5",
      payableAccountId: taxPayableId,
      receivableAccountId: taxReceivableId,
    });
    result.taxRateId = tax.id;
  }

  let whtRateId: string | null = null;
  const existingWht = await prisma.taxRate.findUnique({
    where: {
      organizationId_code: {
        organizationId: ctx.organizationId,
        code: "DEMO-WHT",
      },
    },
  });
  if (existingWht) {
    whtRateId = existingWht.id;
  } else {
    const wht = await createTaxRate(ctx, {
      code: "DEMO-WHT",
      name: "Demo WHT 5%",
      taxType: "WHT",
      ratePercent: "5",
    });
    whtRateId = wht.id;
  }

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
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()),
  );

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

  if (ppeId) {
    await createAndPost(ctx, {
      entryDate,
      description: "Demo seed — PPE acquisition",
      idempotencyKey: `demo-seed:ppe:${ctx.organizationId}`,
      lines: [
        {
          accountId: ppeId,
          description: "Equipment",
          baseDebit: "120000.0000",
          baseCredit: 0,
        },
        {
          accountId: cashId,
          description: "Bank payment",
          baseDebit: 0,
          baseCredit: "120000.0000",
        },
      ],
    });
  }

  if (
    accumDepId &&
    depExpense &&
    /depreciation/i.test(depExpense.name)
  ) {
    const dep = await createAndPost(ctx, {
      entryDate,
      description: "Demo seed — accumulated depreciation",
      idempotencyKey: `demo-seed:dep:${ctx.organizationId}`,
      lines: [
        {
          accountId: depExpense.id,
          description: "Depreciation",
          baseDebit: "20000.0000",
          baseCredit: 0,
        },
        {
          accountId: accumDepId,
          description: "Accumulated depreciation",
          baseDebit: 0,
          baseCredit: "20000.0000",
        },
      ],
    });
    result.depreciationJournalNumber = dep.entryNumber;
  }

  if (drawingsId) {
    const drawings = await prisma.account.findUniqueOrThrow({
      where: { id: drawingsId },
    });
    if (drawings.allowDirectPosting) {
      const drawingJe = await createAndPost(ctx, {
        entryDate,
        description: "Demo seed — owner drawings",
        idempotencyKey: `demo-seed:drawings:${ctx.organizationId}`,
        lines: [
          {
            accountId: drawingsId,
            description: "Owner drawings",
            baseDebit: "15000.0000",
            baseCredit: 0,
          },
          {
            accountId: cashId,
            description: "Bank payment",
            baseDebit: 0,
            baseCredit: "15000.0000",
          },
        ],
      });
      result.drawingsJournalNumber = drawingJe.entryNumber;
    }
  }

  if (result.customerId && result.catalogItemId) {
    const existingVatInvoice = await prisma.invoice.findFirst({
      where: {
        organizationId: ctx.organizationId,
        notes: "Demo seed invoice",
      },
      select: { invoiceNumber: true },
    });
    if (existingVatInvoice) {
      result.invoiceNumber = existingVatInvoice.invoiceNumber;
    } else {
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
  }

  if (result.customerId && result.catalogItemId && whtRateId) {
    const existingWhtInvoice = await prisma.invoice.findFirst({
      where: {
        organizationId: ctx.organizationId,
        notes: "Demo seed WHT invoice",
      },
    });
    const invoice =
      existingWhtInvoice ??
      (await issueInvoice(ctx, {
        contactId: result.customerId,
        issueDate: entryDate,
        notes: "Demo seed WHT invoice",
        idempotencyKey: `demo-seed:inv-wht:${ctx.organizationId}`,
        whtTaxRateId: whtRateId,
        lines: [
          {
            catalogItemId: result.catalogItemId,
            description: "Demo consulting with VAT and WHT — 4 hours",
            quantity: "4",
            unitPrice: "25000.0000",
            taxRateId: result.taxRateId,
            taxPercent: "7.5",
            glAccountId: revenueId,
            taxGlAccountId: taxPayableId,
          },
        ],
      }));
    result.whtInvoiceNumber = invoice.invoiceNumber;

    const invoiceId = "id" in invoice ? invoice.id : existingWhtInvoice!.id;
    const openInvoice = await prisma.invoice.findFirst({
      where: { id: invoiceId, organizationId: ctx.organizationId },
    });
    if (
      openInvoice &&
      (openInvoice.status === "ISSUED" || openInvoice.status === "PARTIAL")
    ) {
      const receipt = await recordCustomerReceipt(ctx, {
        contactId: result.customerId,
        paymentDate: entryDate,
        bankAccountId: cashId,
        reference: "Demo WHT receipt",
        idempotencyKey: `demo-seed:rcpt-wht:${ctx.organizationId}`,
        allocations: [
          {
            invoiceId: openInvoice.id,
            amount: openInvoice.balanceDue.toString(),
          },
        ],
      });
      result.whtReceiptNumber = receipt.paymentNumber;
    } else {
      const existingReceipt = await prisma.paymentTransaction.findFirst({
        where: {
          organizationId: ctx.organizationId,
          reference: "Demo WHT receipt",
        },
        select: { paymentNumber: true },
      });
      result.whtReceiptNumber = existingReceipt?.paymentNumber ?? null;
    }
  }

  if (result.vendorId && expenseId && result.taxRateId && whtRateId) {
    const existingBill = await prisma.vendorBill.findFirst({
      where: {
        organizationId: ctx.organizationId,
        notes: "Demo seed WHT bill",
      },
      select: { billNumber: true },
    });
    if (existingBill) {
      result.whtBillNumber = existingBill.billNumber;
    } else {
      const bill = await recordVendorBill(ctx, {
        contactId: result.vendorId,
        billDate: entryDate,
        notes: "Demo seed WHT bill",
        idempotencyKey: `demo-seed:bill-wht:${ctx.organizationId}`,
        whtTaxRateId: whtRateId,
        lines: [
          {
            description: "Demo supplies with VAT and WHT",
            quantity: "1",
            unitPrice: "80000.0000",
            taxRateId: result.taxRateId,
            taxPercent: "7.5",
            glAccountId: expenseId,
          },
        ],
      });
      result.whtBillNumber = bill.billNumber;
    }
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
