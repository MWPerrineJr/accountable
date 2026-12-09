// Shared sample figures for the three mockups, so they can be compared like for like.
// "Today" is Wednesday 9 December 2026; the funnel shows Q4 2026.

window.MOCK = {
  today: "Wednesday 9 December 2026",

  stages: [
    { key: "new", name: "New", color: "#06D6A0", ink: "#073B4C", text: "#047A5C" },
    { key: "qualified", name: "Qualified", color: "#FFC145", ink: "#073B4C", text: "#8A5D00" },
    { key: "proposal", name: "Proposal", color: "#F78C6B", ink: "#073B4C", text: "#A8432A" },
    { key: "negotiation", name: "Negotiation", color: "#118AB2", ink: "#FFFFFF", text: "#0B7FA5" },
    { key: "won", name: "Won", color: "#073B4C", ink: "#FFFFFF", text: "#073B4C" },
    { key: "lost", name: "Lost", color: "#CDD8DB", ink: "#073B4C", text: "#4E6973" },
  ],

  tiles: {
    wonThisMonth: 61000,
    wonLast12: 1891000,
    openPipeline: 1440000,
    expectedRevenue: 533200,
    winRate: 63,
    overdue: 6,
  },

  months: [
    { label: "Jan", revenue: 142000, deals: 5 },
    { label: "Feb", revenue: 98000, deals: 4 },
    { label: "Mar", revenue: 186000, deals: 7 },
    { label: "Apr", revenue: 121000, deals: 5 },
    { label: "May", revenue: 164000, deals: 6 },
    { label: "Jun", revenue: 211000, deals: 8 },
    { label: "Jul", revenue: 133000, deals: 5 },
    { label: "Aug", revenue: 157000, deals: 6 },
    { label: "Sep", revenue: 238000, deals: 9 },
    { label: "Oct", revenue: 176000, deals: 7 },
    { label: "Nov", revenue: 204000, deals: 8 },
    { label: "Dec", revenue: 61000, deals: 2, inProgress: true },
  ],

  openByStage: [
    { key: "new", count: 14, value: 412000, expected: 41200 },
    { key: "qualified", count: 11, value: 386000, expected: 96500 },
    { key: "proposal", count: 8, value: 344000, expected: 172000 },
    { key: "negotiation", count: 6, value: 298000, expected: 223500 },
  ],

  funnel: {
    period: "Quarter",
    range: "1 October – 31 December 2026",
    rows: [
      { key: "new", count: 48, value: 1712000 },
      { key: "qualified", count: 31, value: 1148000 },
      { key: "proposal", count: 19, value: 742000 },
      { key: "negotiation", count: 12, value: 498000 },
      { key: "won", count: 7, value: 284000 },
    ],
    lost: { count: 9, value: 326000 },
  },

  overdue: [
    { text: "Call back about the security review", who: "Priya Raman · Halcyon Logistics", due: "2 Dec", late: "7 days" },
    { text: "Send revised pricing", who: "Brightwave Health platform", due: "4 Dec", late: "5 days" },
    { text: "Check in after the trial", who: "Tomás Ortega · Larkspur Retail", due: "6 Dec", late: "3 days" },
    { text: "Chase the signed order form", who: "Fenwick Insurance claims", due: "7 Dec", late: "2 days" },
    { text: "Book a demo for the finance team", who: "Lena Fischer · Corvid Analytics", due: "8 Dec", late: "1 day" },
    { text: "Answer procurement questions", who: "Atlas Grid Energy", due: "8 Dec", late: "1 day" },
  ],

  upcoming: [
    { text: "Prepare for the negotiation call", who: "Northwind Ledger expansion", due: "Today" },
    { text: "Send the case study", who: "Marcus Bell · Juniper Schools", due: "Thu 10 Dec" },
    { text: "Quarterly business review", who: "Fenwick Insurance", due: "Fri 11 Dec" },
    { text: "Intro call with the new CTO", who: "Sora Bio pilot", due: "Mon 14 Dec" },
    { text: "Renewal kickoff", who: "Ana Costa · Oakhurst Legal", due: "Wed 16 Dec" },
  ],

  recent: [
    { type: "stage", text: "Moved from Proposal to Negotiation", what: "Northwind Ledger expansion", when: "32 min ago" },
    { type: "call", text: "Walked through SSO options with their IT lead", what: "Dana Whitfield · Halcyon Logistics", when: "1 hour ago" },
    { type: "stage", text: "Moved from Negotiation to Won", what: "Meridian Freight renewal", when: "3 hours ago" },
    { type: "email", text: "Sent the order form for a 24-month term", what: "Brightwave Health platform", when: "5 hours ago" },
    { type: "note", text: "Budget confirmed for Q1", what: "Juniper Schools rollout", when: "Yesterday" },
    { type: "call", text: "Discovery call, 40 seats to start", what: "Lena Fischer · Corvid Analytics", when: "Yesterday" },
    { type: "stage", text: "Moved from New to Qualified", what: "Sora Bio pilot", when: "Yesterday" },
  ],

  board: {
    new: {
      count: 14, value: 412000, expected: 41200,
      cards: [
        { name: "Kestrel Aviation fleet", org: "Kestrel Aviation", value: 96000, prob: 10, close: "30 Apr 2027" },
        { name: "Vela Robotics analytics", org: "Vela Robotics", value: 64000, prob: 10, close: "15 Mar 2027" },
        { name: "Pinecrest Dental group", org: "Pinecrest Dental", value: 18000, prob: 10, close: "27 Feb 2027" },
        { name: "Harbor & Pine CRM sync", org: "Harbor & Pine", value: 12000, prob: 10, close: "29 Jan 2027" },
      ],
    },
    qualified: {
      count: 11, value: 386000, expected: 96500,
      cards: [
        { name: "Tidewater Ports platform", org: "Tidewater Ports", value: 128000, prob: 25, close: "31 Mar 2027" },
        { name: "Sora Bio pilot", org: "Sora Bio", value: 42000, prob: 25, close: "19 Feb 2027" },
        { name: "Oakhurst Legal renewal", org: "Oakhurst Legal", value: 36000, prob: 25, close: "29 Jan 2027" },
        { name: "Cobalt Fintech seats", org: "Cobalt Fintech", value: 24000, prob: 25, close: "4 Dec 2026", late: true },
      ],
    },
    proposal: {
      count: 8, value: 344000, expected: 172000,
      cards: [
        { name: "Fenwick Insurance claims", org: "Fenwick Insurance", value: 112000, prob: 50, close: "27 Nov 2026", late: true },
        { name: "Brightwave Health platform", org: "Brightwave Health", value: 88000, prob: 50, close: "15 Jan 2027" },
        { name: "Juniper Schools rollout", org: "Juniper Schools", value: 54000, prob: 50, close: "18 Dec 2026" },
        { name: "Aster Labs expansion", org: "Aster Labs", value: 30000, prob: 60, close: "22 Dec 2026" },
      ],
    },
    negotiation: {
      count: 6, value: 298000, expected: 223500,
      cards: [
        { name: "Halcyon Logistics enterprise", org: "Halcyon Logistics", value: 164000, prob: 75, close: "31 Dec 2026" },
        { name: "Northwind Ledger expansion", org: "Northwind Ledger", value: 72000, prob: 75, close: "18 Dec 2026" },
        { name: "Atlas Grid Energy", org: "Atlas Grid Energy", value: 58000, prob: 75, close: "1 Dec 2026", late: true },
      ],
    },
    won: {
      count: 22, value: 452000, expected: null,
      cards: [
        { name: "Meridian Freight renewal", org: "Meridian Freight", value: 48000, prob: 100, close: "9 Dec 2026" },
        { name: "Larkspur Retail POS", org: "Larkspur Retail", value: 35000, prob: 100, close: "3 Dec 2026" },
        { name: "Corvid Analytics team", org: "Corvid Analytics", value: 26000, prob: 100, close: "28 Nov 2026" },
      ],
    },
    lost: {
      count: 13, value: 398000, expected: null,
      cards: [
        { name: "Bramble Foods ordering", org: "Bramble Foods", value: 40000, prob: 0, close: "1 Dec 2026" },
        { name: "Quill Media licences", org: "Quill Media", value: 22000, prob: 0, close: "14 Nov 2026" },
      ],
    },
  },
};

// Money in US dollars, in full ($48,000) or short ($1.2M) for tiles and axes.
window.usd = (n) => "$" + Math.round(n).toLocaleString("en-US");
window.usdShort = (n) => {
  if (n >= 1e6) return "$" + (n / 1e6).toFixed(n >= 1e7 ? 0 : 2).replace(/\.?0+$/, "") + "M";
  if (n >= 1e3) return "$" + Math.round(n / 1e3) + "K";
  return "$" + n;
};
window.stageOf = (key) => window.MOCK.stages.find((s) => s.key === key);
