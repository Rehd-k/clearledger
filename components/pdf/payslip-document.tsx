import {
  Document,
  Page,
  StyleSheet,
  Text,
  View,
} from "@react-pdf/renderer";

export type PayslipPdfData = {
  orgName: string;
  orgAddress: string | null;
  currency: string;
  payslipNumber: string;
  runNumber: string;
  periodStart: string;
  periodEnd: string;
  payDate: string;
  employeeNumber: string;
  employeeName: string;
  grossPay: string;
  taxDeduction: string;
  pensionDeduction: string;
  employerPension: string;
  netPay: string;
  lines: Array<{
    description: string;
    kind: string;
    amount: string;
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
  colDesc: { width: "50%" },
  colKind: { width: "25%" },
  colAmt: { width: "25%", textAlign: "right" },
  totals: { marginTop: 12, alignItems: "flex-end" },
  totalLine: {
    flexDirection: "row",
    width: 220,
    justifyContent: "space-between",
    marginBottom: 2,
  },
  net: { fontWeight: 700, fontSize: 12, marginTop: 4 },
});

export function PayslipDocument({ data }: { data: PayslipPdfData }) {
  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <Text style={styles.brand}>{data.orgName}</Text>
        {data.orgAddress ? (
          <Text style={styles.muted}>{data.orgAddress}</Text>
        ) : null}

        <View style={styles.section}>
          <Text style={{ fontSize: 14, fontWeight: 700 }}>PAYSLIP</Text>
          <View style={[styles.row, { marginTop: 8 }]}>
            <View>
              <Text>
                Employee: {data.employeeNumber} · {data.employeeName}
              </Text>
              <Text style={styles.muted}>
                Period {data.periodStart} → {data.periodEnd}
              </Text>
              <Text style={styles.muted}>Pay date {data.payDate}</Text>
            </View>
            <View>
              <Text>Payslip {data.payslipNumber}</Text>
              <Text style={styles.muted}>Run {data.runNumber}</Text>
              <Text style={styles.muted}>Currency {data.currency}</Text>
            </View>
          </View>
        </View>

        <View style={styles.tableHeader}>
          <Text style={styles.colDesc}>Description</Text>
          <Text style={styles.colKind}>Type</Text>
          <Text style={styles.colAmt}>Amount</Text>
        </View>
        {data.lines.map((line, index) => (
          <View key={`${line.description}-${index}`} style={styles.tableRow}>
            <Text style={styles.colDesc}>{line.description}</Text>
            <Text style={styles.colKind}>{line.kind}</Text>
            <Text style={styles.colAmt}>
              {data.currency} {line.amount}
            </Text>
          </View>
        ))}

        <View style={styles.totals}>
          <View style={styles.totalLine}>
            <Text>Gross</Text>
            <Text>
              {data.currency} {data.grossPay}
            </Text>
          </View>
          <View style={styles.totalLine}>
            <Text>Tax</Text>
            <Text>
              {data.currency} {data.taxDeduction}
            </Text>
          </View>
          <View style={styles.totalLine}>
            <Text>Pension</Text>
            <Text>
              {data.currency} {data.pensionDeduction}
            </Text>
          </View>
          {data.employerPension !== "0.0000" &&
          data.employerPension !== "0.00" ? (
            <View style={styles.totalLine}>
              <Text>Employer pension</Text>
              <Text>
                {data.currency} {data.employerPension}
              </Text>
            </View>
          ) : null}
          <View style={[styles.totalLine, styles.net]}>
            <Text>Net pay</Text>
            <Text>
              {data.currency} {data.netPay}
            </Text>
          </View>
        </View>
      </Page>
    </Document>
  );
}
