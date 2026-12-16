/** Built-in sample ("demo") content labels — shown with a `DemoBadge` wherever sample data renders. */
export const demo = {
  badge: 'Sample data',
  hint: 'Built-in sample content for previewing the workspace. These are not your actual holdings or live market values.',
  about: 'About sample data',
  realDataHint: 'Quotes and portfolio cards switch to real data when their data source returns successfully. Refresh the page data after fixing the connection or permissions.',
  quotesUnavailable: 'The live quote request failed, so this section uses sample prices.',
  portfolioUnavailable: 'The account data request failed, so this section uses a sample portfolio.',
  portfolioPermission: 'The current authorization does not include account-data access. Portfolio access must be authorized before real holdings can be shown.',
  portfolioEmpty: 'The account returned no assets or holdings. The amounts shown here belong to a sample portfolio.',
  eventsUnavailable: 'This page does not currently have a real calendar feed. These events are layout examples; logging in will not turn them into live events.',
  brief: {
    summary: '2 things need your attention today',
    quiet: '2 monitored securities stayed below the materiality bar.',
    riskTitle: 'Kweichow Moutai distributor payments may slow',
    riskMessage:
      'Slower collections could weaken operating cash flow. Check customer receipts and contract liabilities in the quarterly report.',
    rotationTitle: 'Hengrui Pharma outpaces Kweichow Moutai',
    rotationMessage:
      'Both stocks rose. Compare their portfolio weights to see how much each contributed to returns.',
  },
  events: {
    earningsName: 'Kweichow Moutai quarterly report',
    earningsContent: 'Review revenue, distributor payments and operating cash flow.',
    macroName: 'China CPI release',
    macroContent: 'Check monthly and annual changes in consumer prices.',
    fomcName: 'China Loan Prime Rate (LPR) announcement',
    fomcContent: 'Check for changes to the one-year and over-five-year LPRs.',
  },
} as const;
