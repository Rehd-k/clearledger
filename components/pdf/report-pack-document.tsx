import {
  Document,
  Page,
  StyleSheet,
  Text,
  View,
} from "@react-pdf/renderer";

import type { ReportPackData } from "@/lib/services/reportExportService";

const styles = StyleSheet.create({
  page: { padding: 36, fontSize: 9, fontFamily: "Helvetica" },
  brand: { fontSize: 16, fontWeight: 700, marginBottom: 4 },
  muted: { color: "#555555", marginBottom: 2 },
  h2: { fontSize: 12, fontWeight: 700, marginTop: 14, marginBottom: 6 },
  row: {
    flexDirection: "row",
    borderBottomWidth: 0.5,
    borderBottomColor: "#dddddd",
    paddingVertical: 2,
  },
  th: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: "#222222",
    paddingBottom: 3,
    marginBottom: 2,
    fontWeight: 700,
  },
  colCode: { width: "14%" },
  colName: { width: "46%" },
  colAmt: { width: "20%", textAlign: "right" },
  total: { fontWeight: 700, marginTop: 4 },
});

function MoneyRow({
  code,
  name,
  a,
  b,
}: {
  code: string;
  name: string;
  a: string;
  b?: string;
}) {
  return (
    <View style={styles.row}>
      <Text style={styles.colCode}>{code}</Text>
      <Text style={styles.colName}>{name}</Text>
      <Text style={styles.colAmt}>{a}</Text>
      {b !== undefined ? <Text style={styles.colAmt}>{b}</Text> : null}
    </View>
  );
}

export function ReportPackDocument({ data }: { data: ReportPackData }) {
  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <Text style={styles.brand}>{data.orgName}</Text>
        <Text style={styles.muted}>
          Financial Report Pack · {data.currency}
        </Text>
        <Text style={styles.muted}>
          Period {data.from} → {data.to}
        </Text>

        <Text style={styles.h2}>Trial Balance (Adjusted)</Text>
        <View style={styles.th}>
          <Text style={styles.colCode}>Code</Text>
          <Text style={styles.colName}>Account</Text>
          <Text style={styles.colAmt}>Debit</Text>
          <Text style={styles.colAmt}>Credit</Text>
        </View>
        {data.trialBalance.lines.slice(0, 40).map((line) => (
          <MoneyRow
            key={line.accountId}
            code={line.code}
            name={line.name}
            a={line.debit}
            b={line.credit}
          />
        ))}
        <Text style={styles.total}>
          Totals {data.trialBalance.totalDebit} / {data.trialBalance.totalCredit}{" "}
          {data.trialBalance.balanced ? "✓ balanced" : "✗ out of balance"}
        </Text>

        <Text style={styles.h2}>Profit &amp; Loss</Text>
        <Text>
          Revenue {data.profitAndLoss.totalRevenue} · Expenses{" "}
          {data.profitAndLoss.totalExpenses} · Net Income{" "}
          {data.profitAndLoss.netIncome}
        </Text>

        <Text style={styles.h2}>Balance Sheet</Text>
        <Text>
          Assets {data.balanceSheet.totalAssets} · Liabilities + Equity{" "}
          {data.balanceSheet.liabilitiesAndEquity}{" "}
          {data.balanceSheet.balanced ? "✓" : "✗"}
        </Text>

        <Text style={styles.h2}>Cash Flow (Indirect)</Text>
        {data.cashFlow.lines.map((line) => (
          <MoneyRow
            key={line.key}
            code={line.section}
            name={line.label}
            a={line.amount}
          />
        ))}

        <Text style={styles.h2}>Aging</Text>
        <Text>
          AR total {data.arAging.total} · AP total {data.apAging.total}
        </Text>
      </Page>
    </Document>
  );
}
