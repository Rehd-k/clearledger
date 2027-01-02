import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer";

export type ReceiptPdfData = {
  orgName: string;
  orgAddress: string | null;
  currency: string;
  paymentNumber: string;
  paymentDate: string;
  contactName: string;
  contactCode: string;
  amount: string;
  whtAmount: string;
  bankAccount: string;
  reference: string | null;
  allocations: Array<{ label: string; amount: string }>;
};

const styles = StyleSheet.create({
  page: { padding: 40, fontSize: 10, fontFamily: "Helvetica" },
  brand: { fontSize: 18, fontWeight: 700, marginBottom: 4 },
  muted: { color: "#555555" },
  section: { marginTop: 16 },
  row: { flexDirection: "row", justifyContent: "space-between", marginBottom: 4 },
});

export function ReceiptDocument({ data }: { data: ReceiptPdfData }) {
  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <Text style={styles.brand}>{data.orgName}</Text>
        {data.orgAddress ? <Text style={styles.muted}>{data.orgAddress}</Text> : null}
        <View style={styles.section}>
          <Text style={{ fontSize: 14, fontWeight: 700 }}>OFFICIAL RECEIPT</Text>
          <Text style={{ marginTop: 8 }}>Receipt: {data.paymentNumber}</Text>
          <Text>Date: {data.paymentDate}</Text>
          <Text>
            Received from: {data.contactCode} · {data.contactName}
          </Text>
          <Text>
            Cash received: {data.currency} {data.amount}
          </Text>
          <Text>
            WHT withheld: {data.currency} {data.whtAmount}
          </Text>
          <Text>Deposited to: {data.bankAccount}</Text>
          {data.reference ? <Text>Reference: {data.reference}</Text> : null}
        </View>
        <View style={styles.section}>
          <Text style={{ fontWeight: 700, marginBottom: 6 }}>Applied to</Text>
          {data.allocations.map((a, i) => (
            <View key={i} style={styles.row}>
              <Text>{a.label}</Text>
              <Text>{a.amount}</Text>
            </View>
          ))}
        </View>
      </Page>
    </Document>
  );
}
