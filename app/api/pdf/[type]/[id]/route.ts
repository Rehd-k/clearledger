import { renderToBuffer } from "@react-pdf/renderer";
import { NextResponse } from "next/server";

import { BillDocument } from "@/components/pdf/bill-document";
import { CreditNoteDocument } from "@/components/pdf/credit-note-document";
import { InvoiceDocument } from "@/components/pdf/invoice-document";
import { PayslipDocument } from "@/components/pdf/payslip-document";
import { ReceiptDocument } from "@/components/pdf/receipt-document";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db/prisma";
import { hasAnyPermission, hasPermission } from "@/lib/permissions/check";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getCreditNote } from "@/lib/services/creditNoteService";
import { getInvoice } from "@/lib/services/invoiceService";
import { getPayment } from "@/lib/services/paymentService";
import { getPayRun, getPayslip } from "@/lib/services/payRunService";
import { getVendorBill } from "@/lib/services/vendorBillService";

type PdfType = "invoice" | "bill" | "receipt" | "credit-note" | "payslip";

export async function GET(
  _request: Request,
  context: { params: Promise<{ type: string; id: string }> },
) {
  const session = await auth();
  if (!session?.user?.id || !session.organizationId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { type, id } = await context.params;
  const permissions = session.permissions ?? [];
  const organizationId = session.organizationId;

  const org = await prisma.organization.findUniqueOrThrow({
    where: { id: organizationId },
    select: {
      name: true,
      legalName: true,
      address: true,
      taxRegistrationNo: true,
      baseCurrency: true,
    },
  });

  if (type === "invoice") {
    if (
      !hasPermission(permissions, PERMISSIONS.SALES_VIEW) &&
      !hasPermission(permissions, PERMISSIONS.SALES_INVOICE_AND_RECEIPT)
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const invoice = await getInvoice(organizationId, id);
    if (!invoice) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    const contact = await prisma.contact.findFirst({
      where: { id: invoice.contactId, organizationId },
      select: { billingAddress: true },
    });
    const buffer = await renderToBuffer(
      InvoiceDocument({
        data: {
          orgName: org.name,
          orgLegalName: org.legalName,
          orgAddress: org.address,
          orgTaxNo: org.taxRegistrationNo,
          currency: invoice.currency,
          invoiceNumber: invoice.invoiceNumber,
          issueDate: invoice.issueDate,
          dueDate: invoice.dueDate,
          contactName: invoice.contactName,
          contactCode: invoice.contactCode,
          contactAddress: contact?.billingAddress ?? null,
          notes: invoice.notes,
          subtotal: invoice.subtotal,
          taxTotal: invoice.taxTotal,
          whtTotal: invoice.whtTotal,
          total: invoice.total,
          amountPaid: invoice.amountPaid,
          balanceDue: invoice.balanceDue,
          lines: invoice.lines.map((line) => ({
            description: line.description,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            taxAmount: line.taxAmount,
            lineTotal: line.lineTotal,
          })),
        },
      }),
    );
    return pdfResponse(buffer, `${invoice.invoiceNumber}.pdf`);
  }

  if (type === "bill") {
    if (
      !hasPermission(permissions, PERMISSIONS.PURCHASES_VIEW) &&
      !hasPermission(permissions, PERMISSIONS.PURCHASES_BILLS_AND_PAY)
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const bill = await getVendorBill(organizationId, id);
    if (!bill) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    const buffer = await renderToBuffer(
      BillDocument({
        data: {
          orgName: org.name,
          orgLegalName: org.legalName,
          orgAddress: org.address,
          orgTaxNo: org.taxRegistrationNo,
          currency: bill.currency,
          billNumber: bill.billNumber,
          billDate: bill.billDate,
          dueDate: bill.dueDate,
          contactName: bill.contactName,
          contactCode: bill.contactCode,
          notes: bill.notes,
          subtotal: bill.subtotal,
          taxTotal: bill.taxTotal,
          whtTotal: bill.whtTotal,
          total: bill.total,
          amountPaid: bill.amountPaid,
          balanceDue: bill.balanceDue,
          lines: bill.lines.map((line) => ({
            description: line.description,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            taxAmount: line.taxAmount,
            lineTotal: line.lineTotal,
          })),
        },
      }),
    );
    return pdfResponse(buffer, `${bill.billNumber}.pdf`);
  }

  if (type === "receipt") {
    if (
      !hasPermission(permissions, PERMISSIONS.SALES_VIEW) &&
      !hasPermission(permissions, PERMISSIONS.SALES_INVOICE_AND_RECEIPT)
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const payment = await getPayment(organizationId, id);
    if (!payment || payment.direction !== "RECEIPT") {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    const buffer = await renderToBuffer(
      ReceiptDocument({
        data: {
          orgName: org.name,
          orgAddress: org.address,
          currency: payment.currency,
          paymentNumber: payment.paymentNumber,
          paymentDate: payment.paymentDate,
          contactName: payment.contactName,
          contactCode: payment.contactCode,
          amount: payment.amount,
          whtAmount: payment.whtAmount,
          bankAccount: `${payment.bankAccountCode} · ${payment.bankAccountName}`,
          reference: payment.reference,
          allocations: payment.allocations.map((a) => ({
            label: a.invoiceNumber ?? a.billNumber ?? "Allocation",
            amount: a.amount,
          })),
        },
      }),
    );
    return pdfResponse(buffer, `${payment.paymentNumber}.pdf`);
  }

  if (type === "credit-note") {
    if (
      !hasPermission(permissions, PERMISSIONS.SALES_VIEW) &&
      !hasPermission(permissions, PERMISSIONS.SALES_INVOICE_AND_RECEIPT)
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const cn = await getCreditNote(organizationId, id);
    if (!cn) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    const buffer = await renderToBuffer(
      CreditNoteDocument({
        data: {
          orgName: org.name,
          orgAddress: org.address,
          currency: cn.currency,
          creditNoteNumber: cn.creditNoteNumber,
          issueDate: cn.issueDate,
          contactName: cn.contactName,
          contactCode: cn.contactCode,
          invoiceNumber: cn.invoiceNumber,
          subtotal: cn.subtotal,
          taxTotal: cn.taxTotal,
          whtTotal: cn.whtTotal,
          total: cn.total,
          reason: cn.reason,
        },
      }),
    );
    return pdfResponse(buffer, `${cn.creditNoteNumber}.pdf`);
  }

  if (type === "payslip") {
    if (
      !hasAnyPermission(permissions, [
        PERMISSIONS.PAYROLL_VIEW,
        PERMISSIONS.PAYROLL_VIEW_AND_PROCESS,
      ])
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const slip = await getPayslip(organizationId, id);
    if (!slip) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    const run = await getPayRun(organizationId, slip.payRunId, {
      includePayslips: false,
    });
    if (!run) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    const buffer = await renderToBuffer(
      PayslipDocument({
        data: {
          orgName: org.name,
          orgAddress: org.address,
          currency: run.currency,
          payslipNumber: slip.payslipNumber,
          runNumber: run.runNumber,
          periodStart: run.periodStart,
          periodEnd: run.periodEnd,
          payDate: run.payDate,
          employeeNumber: slip.employeeNumber,
          employeeName: slip.employeeName,
          grossPay: slip.grossPay,
          taxDeduction: slip.taxDeduction,
          pensionDeduction: slip.pensionDeduction,
          employerPension: slip.employerPension,
          netPay: slip.netPay,
          lines: slip.lines.map((line) => ({
            description: line.description,
            kind: line.kind,
            amount: line.amount,
          })),
        },
      }),
    );
    return pdfResponse(buffer, `${slip.payslipNumber}.pdf`);
  }

  void (type as PdfType);
  return NextResponse.json({ error: "Unknown PDF type" }, { status: 400 });
}

function pdfResponse(buffer: Buffer, filename: string) {
  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
