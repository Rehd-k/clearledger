import {
  Document,
  Page,
  StyleSheet,
  Text,
  View,
} from "@react-pdf/renderer";

export type InvoicePdfData = {
  orgName: string;
  orgLegalName: string | null;
  orgAddress: string | null;
  orgTaxNo: string | null;
  currency: string;
  invoiceNumber: string;
  issueDate: string;
  dueDate: string;
  contactName: string;
  contactCode: string;
  contactAddress: string | null;
  notes: string | null;
  subtotal: string;
  taxTotal: string;
  whtTotal: string;
  total: string;
  amountPaid: string;
  balanceDue: string;
  lines: Array<{
    description: string;
    quantity: string;
    unitPrice: string;
    taxAmount: string;
    lineTotal: string;
  }>;
};

const styles = StyleSheet.create({
  page: { padding: 40, fontSize: 10, fontFamily: "Helvetica" },
  brand: { fontSize: 18, fontWeight: 700, marginBottom: 4 },
  muted: { color: "#555555", marginBottom: 2 },
  section: { marginTop: 16 },
  row: { flexDirection: "row", justifyContent: "space-between" },
  tableHeader: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: "#222",
    paddingBottom: 4,
    marginTop: 12,
    fontWeight: 700,
  },
  tableRow: {
    flexDirection: "row",
    borderBottomWidth: 0.5,
    borderBottomColor: "#cccccc",
    paddingVertical: 4,
  },
  colDesc: { width: "40%" },
  colQty: { width: "12%", textAlign: "right" },
  colPrice: { width: "16%", textAlign: "right" },
  colTax: { width: "16%", textAlign: "right" },
  colTotal: { width: "16%", textAlign: "right" },
  totals: { marginTop: 12, alignItems: "flex-end" },
  totalLine: { flexDirection: "row", width: 200, justifyContent: "space-between", marginBottom: 2 },
});

export function InvoiceDocument({ data }: { data: InvoicePdfData }) {
  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <Text style={styles.brand}>{data.orgName}</Text>
        {data.orgLegalName ? <Text style={styles.muted}>{data.orgLegalName}</Text> : null}
        {data.orgAddress ? <Text style={styles.muted}>{data.orgAddress}</Text> : null}
        {data.orgTaxNo ? <Text style={styles.muted}>Tax: {data.orgTaxNo}</Text> : null}

        <View style={styles.section}>
          <Text style={{ fontSize: 14, fontWeight: 700 }}>TAX INVOICE</Text>
          <View style={[styles.row, { marginTop: 8 }]}>
            <View>
              <Text>Bill to</Text>
              <Text style={{ fontWeight: 700 }}>
                {data.contactCode} · {data.contactName}
              </Text>
              {data.contactAddress ? <Text>{data.contactAddress}</Text> : null}
            </View>
            <View>
              <Text>Invoice: {data.invoiceNumber}</Text>
              <Text>Issue date: {data.issueDate}</Text>
              <Text>Due date: {data.dueDate}</Text>
              <Text>Currency: {data.currency}</Text>
            </View>
          </View>
        </View>

        <View style={styles.tableHeader}>
          <Text style={styles.colDesc}>Description</Text>
          <Text style={styles.colQty}>Qty</Text>
          <Text style={styles.colPrice}>Unit</Text>
          <Text style={styles.colTax}>Tax</Text>
          <Text style={styles.colTotal}>Total</Text>
        </View>
        {data.lines.map((line, index) => (
          <View key={index} style={styles.tableRow}>
            <Text style={styles.colDesc}>{line.description}</Text>
            <Text style={styles.colQty}>{line.quantity}</Text>
            <Text style={styles.colPrice}>{line.unitPrice}</Text>
            <Text style={styles.colTax}>{line.taxAmount}</Text>
            <Text style={styles.colTotal}>{line.lineTotal}</Text>
          </View>
        ))}

        <View style={styles.totals}>
          <View style={styles.totalLine}>
            <Text>Subtotal</Text>
            <Text>{data.subtotal}</Text>
          </View>
          <View style={styles.totalLine}>
            <Text>VAT</Text>
            <Text>{data.taxTotal}</Text>
          </View>
          <View style={styles.totalLine}>
            <Text>WHT (withheld on receipt)</Text>
            <Text>{data.whtTotal}</Text>
          </View>
          <View style={styles.totalLine}>
            <Text style={{ fontWeight: 700 }}>Total</Text>
            <Text style={{ fontWeight: 700 }}>{data.total}</Text>
          </View>
          <View style={styles.totalLine}>
            <Text>Paid</Text>
            <Text>{data.amountPaid}</Text>
          </View>
          <View style={styles.totalLine}>
            <Text>Balance due</Text>
            <Text>{data.balanceDue}</Text>
          </View>
        </View>

        {data.notes ? (
          <View style={styles.section}>
            <Text style={{ fontWeight: 700 }}>Notes</Text>
            <Text>{data.notes}</Text>
          </View>
        ) : null}
      </Page>
    </Document>
  );
}
