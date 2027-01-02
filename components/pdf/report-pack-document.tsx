import {
  Document,
  Page,
  StyleSheet,
  Text,
  View,
} from "@react-pdf/renderer";

import type { ReportPackData } from "@/lib/services/reportExportService";
import type { ComparativeLineDto } from "@/lib/services/statutoryReportService";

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
  note: { marginBottom: 8, lineHeight: 1.35 },
});

function Header({ data, title }: { data: ReportPackData; title: string }) {
  const identity = data.statutory.identity;
  return (
    <View>
      <Text style={styles.brand}>{identity.legalName}</Text>
      <Text style={styles.muted}>{identity.entityScope}</Text>
      <Text style={styles.muted}>{identity.framework}</Text>
      <Text style={styles.muted}>
        {identity.rounding} · Period {data.from} to {data.to}
      </Text>
      <Text style={styles.h2}>{title}</Text>
    </View>
  );
}

function CompHeader({ current, prior }: { current: string; prior: string }) {
  return (
    <View style={styles.th}>
      <Text style={styles.colCode}>Code</Text>
      <Text style={styles.colName}>Line</Text>
      <Text style={styles.colAmt}>{current}</Text>
      <Text style={styles.colAmt}>{prior}</Text>
    </View>
  );
}

function CompRows({ lines }: { lines: ComparativeLineDto[] }) {
  return (
    <>
      {lines.map((line) => (
        <View key={`${line.key}-${line.code}`} style={styles.row}>
          <Text style={styles.colCode}>{line.code}</Text>
          <Text style={styles.colName}>{line.name}</Text>
          <Text style={styles.colAmt}>{line.current}</Text>
          <Text style={styles.colAmt}>{line.prior}</Text>
        </View>
      ))}
    </>
  );
}

export function ReportPackDocument({ data }: { data: ReportPackData }) {
  const sofp = data.statutory.financialPosition;
  const income = data.statutory.incomeStatement;
  const equity = data.statutory.changesInEquity;
  const cash = data.statutory.cashFlow;
  const notes = data.statutory.notes;

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <Header data={data} title="Annual financial statements" />
        <Text style={styles.note}>
          Statement of financial position, income statement, statement of changes
          in equity, statement of cash flows, and notes prepared for an
          individual entity under the IFRS for SMEs Accounting Standard.
        </Text>
        {data.statutory.identity.taxRegistrationNo ? (
          <Text style={styles.muted}>
            TIN: {data.statutory.identity.taxRegistrationNo}
          </Text>
        ) : null}
        {data.statutory.identity.address ? (
          <Text style={styles.muted}>{data.statutory.identity.address}</Text>
        ) : null}
      </Page>

      <Page size="A4" style={styles.page}>
        <Header data={data} title="Statement of financial position" />
        <CompHeader current={sofp.asOf} prior={sofp.priorAsOf} />
        <Text style={styles.total}>Current assets</Text>
        <CompRows lines={sofp.currentAssets} />
        <Text style={styles.total}>
          Total current assets {sofp.totalCurrentAssets.current} /{" "}
          {sofp.totalCurrentAssets.prior}
        </Text>
        <Text style={styles.total}>Non-current assets</Text>
        <CompRows lines={sofp.nonCurrentAssets} />
        <Text style={styles.total}>
          Total assets {sofp.totalAssets.current} / {sofp.totalAssets.prior}
        </Text>
        <Text style={styles.total}>Current liabilities</Text>
        <CompRows lines={sofp.currentLiabilities} />
        <Text style={styles.total}>Non-current liabilities</Text>
        <CompRows lines={sofp.nonCurrentLiabilities} />
        <Text style={styles.total}>Equity</Text>
        <CompRows lines={sofp.equity} />
        <Text style={styles.total}>
          Total liabilities and equity {sofp.totalLiabilitiesAndEquity.current} /{" "}
          {sofp.totalLiabilitiesAndEquity.prior}{" "}
          {sofp.balanced ? "(balanced)" : "(out of balance)"}
        </Text>
      </Page>

      <Page size="A4" style={styles.page}>
        <Header data={data} title="Income statement" />
        <CompHeader
          current={`${income.from} to ${income.to}`}
          prior={`${income.priorFrom} to ${income.priorTo}`}
        />
        <Text style={styles.total}>Revenue</Text>
        <CompRows lines={income.revenue} />
        <Text style={styles.total}>Cost of sales</Text>
        <CompRows lines={income.costOfSales} />
        <Text style={styles.total}>
          Gross profit {income.grossProfit.current} / {income.grossProfit.prior}
        </Text>
        <Text style={styles.total}>Operating expenses</Text>
        <CompRows lines={income.operatingExpenses} />
        <Text style={styles.total}>Other income</Text>
        <CompRows lines={income.otherIncome} />
        <Text style={styles.total}>Finance costs</Text>
        <CompRows lines={income.financeCosts} />
        <Text style={styles.total}>
          Profit before tax {income.profitBeforeTax.current} /{" "}
          {income.profitBeforeTax.prior}
        </Text>
        <Text style={styles.total}>Income tax expense</Text>
        <CompRows lines={income.taxExpense} />
        <Text style={styles.total}>
          Profit for the period {income.profitForPeriod.current} /{" "}
          {income.profitForPeriod.prior}
        </Text>
      </Page>

      <Page size="A4" style={styles.page}>
        <Header data={data} title="Statement of changes in equity" />
        {equity.rows.map((row) => (
          <Text key={row.key} style={styles.note}>
            {row.label}: capital {row.shareCapital.current} · retained{" "}
            {row.retainedEarnings.current} · drawings {row.drawings.current} ·
            total {row.total.current}
          </Text>
        ))}
      </Page>

      <Page size="A4" style={styles.page}>
        <Header data={data} title="Statement of cash flows" />
        <CompHeader current={cash.to} prior={cash.priorTo} />
        {cash.lines.map((line) => (
          <View key={line.key} style={styles.row}>
            <Text style={styles.colCode}>{line.section}</Text>
            <Text style={styles.colName}>{line.label}</Text>
            <Text style={styles.colAmt}>{line.current}</Text>
            <Text style={styles.colAmt}>{line.prior}</Text>
          </View>
        ))}
        <Text style={styles.total}>
          {cash.reconciled
            ? "Cash flow reconciles to cash and cash equivalents."
            : "Cash flow movement differs from the cash roll-forward."}
        </Text>
      </Page>

      <Page size="A4" style={styles.page}>
        <Header data={data} title="Notes to the financial statements" />
        <Text style={styles.note}>{notes.basisOfPreparation}</Text>
        <Text style={styles.note}>{notes.natureOfOperations}</Text>
        <Text style={styles.h2}>Accounting policies</Text>
        <Text style={styles.note}>{notes.accountingPolicies}</Text>
        <Text style={styles.h2}>Going concern</Text>
        <Text style={styles.note}>{notes.goingConcern}</Text>
        <Text style={styles.h2}>Supporting amounts</Text>
        <Text style={styles.note}>
          Cash {notes.cash.current} · Receivables {notes.receivables.current} ·
          Payables {notes.payables.current} · Tax payable {notes.taxPayable.current}
        </Text>
        <Text style={styles.note}>{notes.limitation}</Text>
        <Text style={styles.h2}>Five-year financial summary</Text>
        {data.statutory.fiveYearSummary.years.map((year) => (
          <Text key={year.label} style={styles.note}>
            {year.label}: revenue {year.revenue} · profit {year.profit} · assets{" "}
            {year.totalAssets} · equity {year.equity}
          </Text>
        ))}
        <Text style={styles.h2}>Value-added statement</Text>
        <Text style={styles.note}>
          Value added {data.statutory.valueAdded.valueAdded.current} · employees{" "}
          {data.statutory.valueAdded.employees.current} · government{" "}
          {data.statutory.valueAdded.government.current} · retained{" "}
          {data.statutory.valueAdded.retained.current}
        </Text>
      </Page>
    </Document>
  );
}
