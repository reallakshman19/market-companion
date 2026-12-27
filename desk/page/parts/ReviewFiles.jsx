import React from 'react';
import { brokerPreview, dailyCoverage, filingReview, paymentReview } from '../../../shared/book/reviewFiles.js';
import { LocalFile, Table } from './ReviewTable.jsx';

export function BrokerPreview() {
  return <><Payments /><details><summary>Preview broker CSV and cash</summary>
    <p>Local review only. Use one statement per file. Blank fees stay unknown. Grouped trades need the settlement summary in the ZIP review. Arithmetic cannot confirm a bank posting.</p>
    <LocalFile label="Broker statement CSV" accept=".csv" parse={async f => brokerPreview(await f.text())}>{d => <>
      <details><summary>Check column mapping</summary>
        <Table name="column mapping" columns={['Field','Input heading']} rows={d.mapping} />
      </details>
      <p>{d.result.length} rows · {d.result.filter(r => r.at(-1) === 'Arithmetic agrees').length} agree · {d.result.filter(r => r.at(-1) === 'Pool only').length} pooled</p>
      <Table name="broker cash" columns={['Classification','Line','Execution','Symbol','ISIN','Trade date','Settlement','Side','Quantity','Price','Signed gross','Charges','Reported','Expected','Gap','Pool','Result']} rows={d.result} />
    </>}</LocalFile>
  </details></>;
}

export function FilingReview() {
  return <details><summary>Compare filing bases</summary>
    <p>Two annual profit rows per company, three years apart. Use company, year, scope, standard, attribution, unit, profit, source and page. Units are INR, INR thousand, INR lakh, INR million or INR crore. The comparison uses the supplied labels.</p>
    <LocalFile label="Filing basis CSV" accept=".csv" parse={async f => filingReview(await f.text())}>{rows =>
      <Table name="filing bases" columns={['Company','Year','Scope','Standard','Attribution','Unit','Profit','INR crore','CAGR %','Result','Page','Source']} rows={rows} />
    }</LocalFile>
  </details>;
}

export function DailyCoverage({ days }) {
  return <details><summary>Inspect each observation date</summary>
    <p>Upload the Observation export. An empty day may still be due. Repeated closes count once. Receipt presence does not establish a decision.</p>
    <LocalFile key={days[0]?.day} label="Daily coverage CSV" accept=".csv" parse={async f => dailyCoverage(await f.text(), days)}>{rows =>
      <Table name="daily coverage" columns={['Date','Day','Rows','Rank date','Status','Receipt','Gap']} rows={rows} />
    }</LocalFile>
  </details>;
}

function Payments() {
  return <details><summary>Match voucher and bank CSVs</summary>
    <p>Use the two redacted excerpt layouts. Each credit must reference one voucher alias. Cash and dates are checked locally. No entries are posted.</p>
    <LocalFile label="Voucher CSV" accept=".csv" parse={f => f.text()}>{vouchers =>
      <LocalFile label="Credit CSV" accept=".csv" parse={async f => paymentReview(vouchers, await f.text())}>{rows =>
        <Table name="payment checks" columns={['Classification','Voucher','Symbol','Credit','Paid','Value date','Gross','Withheld','Other','Expected','Received','Gap','Result']} rows={rows} />
      }</LocalFile>
    }</LocalFile>
  </details>;
}
