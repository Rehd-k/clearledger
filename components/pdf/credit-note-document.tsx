import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer";

export type CreditNotePdfData = {
  orgName: string;
  orgAddress: string | null;
  currency: string;
  creditNoteNumber: string;
  issueDate: string;
  contactName: string;
  contactCode: string;
  invoiceNumber: string | null;
  subtotal: string;
  taxTotal: string;
  whtTotal: string;
  total: string;
  reason: string | null;
};

const styles = StyleSheet.create({
  page: { padding: 40, fontSize: 10, fontFamily: "Helvetica" },
  brand: { fontSize: 18, fontWeight: 700, marginBottom: 4 },
  muted: { color: "#555555" },
  section: { marginTop: 16 },
  row: { flexDirection: "row", justifyContent: "space-between", width: 200, marginBottom: 2 },
});

export function CreditNoteDocument({ data }: { data: CreditNotePdfData }) {
  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <Text style={styles.brand}>{data.orgName}</Text>
        {data.orgAddress ? <Text style={styles.muted}>{data.orgAddress}</Text> : null}
        <View style={styles.section}>
          <Text style={{ fontSize: 14, fontWeight: 700 }}>CREDIT NOTE</Text>
          <Text style={{ marginTop: 8 }}>Number: {data.creditNoteNumber}</Text>
          <Text>Date: {data.issueDate}</Text>
          <Text>
            Customer: {data.contactCode} · {data.contactName}
          </Text>
          {data.invoiceNumber ? <Text>Against invoice: {data.invoiceNumber}</Text> : null}
        </View>
        <View style={styles.section}>
          <View style={styles.row}>
            <Text>Subtotal</Text>
            <Text>{data.subtotal}</Text>
          </View>
          <View style={styles.row}>
            <Text>VAT</Text>
            <Text>{data.taxTotal}</Text>
          </View>
          <View style={styles.row}>
            <Text>WHT</Text>
            <Text>{data.whtTotal}</Text>
          </View>
          <View style={styles.row}>
            <Text style={{ fontWeight: 700 }}>Total credit</Text>
            <Text style={{ fontWeight: 700 }}>
              {data.currency} {data.total}
            </Text>
          </View>
        </View>
        {data.reason ? (
          <View style={styles.section}>
            <Text style={{ fontWeight: 700 }}>Reason</Text>
            <Text>{data.reason}</Text>
          </View>
        ) : null}
      </Page>
    </Document>
  );
}
