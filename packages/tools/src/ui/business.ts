import type { FieldUi } from "@flick/core";
import type { UiEntry, UiFile } from "./types";

type FormField = NonNullable<FieldUi["form"]>["fields"][number];
type Columns = NonNullable<FieldUi["columns"]>;
const item = (label: string, placeholder: string, price = "150.00"): Columns => [{ label, placeholder }, { label: "How many", numeric: true, start: "1" }, { label: "Price each", numeric: true, placeholder: price }];
const from: FormField = { key: "from", label: "Your name or business", placeholder: "Green Studio\n1 High Street", type: "area" };
const to = (label: string, placeholder = "Client Ltd\n22 Elm Street"): FormField => ({ key: "to", label, placeholder, type: "area" });
const no = (label: string, placeholder: string): FormField => ({ key: "number", label, placeholder });
const on: FormField = { key: "date", label: "Date", type: "date" };
const notes = (placeholder = "Thank you"): FormField => ({ key: "notes", label: "Note", placeholder });
const pay: FormField = { key: "payment", label: "How to pay you", placeholder: "Bank name, account number", type: "area" };
const CURRENCY = { label: "Currency sign", placeholder: "$", suggest: ["$", "€", "£", "₹"] };
/** A PDF made from one form: who, what and when first, money settings folded away. */
const paper = (e: { name: string; action: string; description?: string; empty: string; items: string; columns: Columns; form: FormField[]; next: string[]; tax?: boolean; extra?: UiEntry["fields"] }): UiEntry => ({
  layout: "document", action: e.action, working: "Drawing your PDF", live: true, description: e.description, empty: e.empty, next: e.next,
  groups: [{ name: e.name, open: true }, { name: e.tax === false ? "Currency" : "Tax and money" }], start: { details: "date: {today}" }, input: { label: e.name, control: "none" },
  fields: {
    details: { label: e.items, group: e.name, required: true, control: "details", form: { items: e.items, columns: e.columns, fields: e.form } }, ...e.extra,
    currency: { ...CURRENCY, group: e.tax === false ? "Currency" : "Tax and money" },
    ...(e.tax === false ? {} : { taxRate: { label: "Tax", control: "percent" as const, group: "Tax and money", blank: 0, placeholder: "No tax" }, discount: { label: "Discount", group: "Tax and money", placeholder: "10% or 5.00", help: "Comes off before tax is added." } }),
  },
});
const LETTER_CURRENCY = { label: "Currency", control: "select" as const };
const plain = (label: string, help?: string): FieldUi & { label: string } => ({ label, control: "money", help });

export const businessUi: UiFile = {
  "pos-bill-generator": {
    layout: "document", action: "Download bill", working: "Drawing the bill", live: true,
    empty: "A bill sized for 80 mm roll paper, as a PDF.",
    groups: [{ name: "Items", open: true }, { name: "Your shop", open: true }, { name: "Tax and discount" }, { name: "Bill details" }, { name: "UPI QR code and footer" }],
    start: { items: "", shop: "", address: "", billNo: "1", taxMode: "none", footer: "Thank you. Visit again!" },
    next: ["receipt-generator", "invoice-generator"],
    fields: {
      items: { label: "Items sold", group: "Items", required: true, control: "rows", columns: [{ label: "Item", placeholder: "Masala dosa" }, { label: "Qty", placeholder: "1", numeric: true, start: "1" }, { label: "Price each", placeholder: "90", numeric: true }] },
      currency: { label: "Currency", group: "Items", control: "select" },
      shop: { label: "Shop name", group: "Your shop", required: true, placeholder: "Corner Cafe" },
      phone: { label: "Phone", group: "Your shop", placeholder: "98765 43210" },
      address: { label: "Address", group: "Your shop", placeholder: "12 Market Road\nPune 411001" },
      gstin: { label: "GST number (GSTIN)", group: "Your shop", placeholder: "27AAPFU0939F1ZV", help: "Only if your shop is registered for GST." },
      taxMode: { label: "Tax", group: "Tax and discount", choices: { none: "No tax", exclusive: "Add to prices", inclusive: "Already in prices" } },
      taxRate: { label: "Tax rate", group: "Tax and discount", control: "percent", showIf: { key: "taxMode", is: ["exclusive", "inclusive"] } },
      splitGst: { label: "Show tax as CGST and SGST", group: "Tax and discount", showIf: { key: "taxMode", is: ["exclusive", "inclusive"] } },
      discount: { label: "Discount", group: "Tax and discount", placeholder: "50 or 10%", help: "An amount, or a percentage like 10%." },
      roundOff: { label: "Round the total to a whole number", group: "Tax and discount" },
      billNo: { label: "Bill number", group: "Bill details" },
      payment: { label: "Paid by", group: "Bill details" },
      date: { label: "Date", group: "Bill details", control: "date", help: "Leave empty for today." },
      time: { label: "Time", group: "Bill details", control: "time" },
      customer: { label: "Customer name", group: "Bill details", placeholder: "Asha Verma" },
      upi: { label: "Your UPI ID", group: "UPI QR code and footer", placeholder: "shop@upi", showIf: { key: "currency", is: ["INR"] }, help: "Adds a QR code the customer can scan to pay." },
      footer: { label: "Message at the bottom", group: "UPI QR code and footer" },
    },
  },
  "receipt-generator": {
    layout: "document", action: "Download receipt", working: "Drawing your receipt", live: true, groups: [{ name: "Receipt", open: true }, { name: "Tax and money" }],
    start: { details: "date: {today}" }, input: { label: "Receipt", control: "none" },
    empty: "A paid receipt as a PDF.", next: ["simple-bill-generator", "invoice-generator"],
    fields: { details: { label: "What was sold", group: "Receipt", required: true, control: "details", form: { items: "What was sold", columns: [{ label: "Item", placeholder: "Flat white" }, { label: "How many", numeric: true, start: "1" }, { label: "Price each", numeric: true, placeholder: "3.50" }], fields: [{ key: "from", label: "Your name or business", placeholder: "Corner Cafe\n4 Market Square", type: "area" }, { key: "to", label: "Customer", type: "area" }, { key: "number", label: "Receipt number", placeholder: "R-1001" }, { key: "date", label: "Date", type: "date" }, { key: "paidby", label: "Paid by", placeholder: "Card" }, { key: "notes", label: "Note", placeholder: "Thank you!" }] } },
      currency: { label: "Currency sign", group: "Tax and money" }, taxRate: { label: "Tax", unit: "%", group: "Tax and money" }, discount: { label: "Discount", group: "Tax and money", placeholder: "10% or 5.00" } },
  },
  "quote-generator": paper({
    name: "Quote", action: "Download quote", description: "Make a price quote or estimate as a PDF, with a date it is valid until.", empty: "A quote as a PDF.", next: ["invoice-generator", "proforma-invoice-generator"],
    items: "What you are offering", columns: item("Item", "Website design", "1200.00"),
    form: [from, to("Prepared for"), no("Quote number", "Q-042"), on, { key: "terms", label: "Terms", placeholder: "Half is due before work starts", type: "area" }, notes()],
    extra: { validDays: { label: "Valid for", unit: "days", group: "Quote" } },
  }),
  "simple-bill-generator": paper({
    name: "Bill", action: "Download bill", description: "Make a plain bill for goods or work as a PDF.", empty: "A bill as a PDF.", next: ["receipt-generator", "invoice-generator"],
    items: "What you are charging for", columns: item("Item", "Lawn mowing", "30.00"),
    form: [from, to("Billed to"), no("Bill number", "B-17"), on, { key: "duedate", label: "Pay by", type: "date" }, pay, notes()],
  }),
  "expense-report-generator": paper({
    name: "Expense report", action: "Download report", description: "List what you spent for work and get a PDF to claim it back.", empty: "An expense report as a PDF.", next: ["receipt-generator", "timesheet-to-invoice"], tax: false,
    items: "What you spent", columns: [{ label: "Date", placeholder: "2026-01-03" }, { label: "What for", placeholder: "Train to client meeting" }, { label: "Amount", numeric: true, placeholder: "48.20" }],
    form: [{ key: "employee", label: "Your name", placeholder: "Jordan Lee" }, { key: "department", label: "Department", placeholder: "Sales" }, { key: "to", label: "Send to", placeholder: "Finance" }, { key: "period", label: "Period", placeholder: "January 2026" }, no("Report number", "EX-7"), { key: "date", label: "Report date", type: "date" }, notes("Receipts attached")],
  }),
  "packing-slip-generator": paper({
    name: "Packing slip", action: "Download packing slip", description: "List what is in a parcel, without prices, as a PDF to put in the box.", empty: "A packing slip as a PDF.", next: ["purchase-order-generator", "invoice-generator"], tax: false,
    items: "What is in the parcel", columns: [{ label: "Item", placeholder: "Ceramic mug, blue" }, { label: "How many", numeric: true, start: "1" }],
    form: [{ ...from, label: "Your shop" }, to("Ship to", "A. Customer\n5 Oak Lane"), no("Order number", "SO-3301"), on, { key: "carrier", label: "Carrier", placeholder: "Standard post" }, notes("Handle with care")],
  }),
  "timesheet-to-invoice": paper({
    name: "Invoice", action: "Download invoice", description: "Enter your hours and hourly rate and get an invoice as a PDF.", empty: "An invoice for your hours as a PDF.", next: ["invoice-generator", "freelance-rate-calculator"],
    items: "Your hours", columns: [{ label: "Task", placeholder: "Design work" }, { label: "Hours", numeric: true, placeholder: "7.5" }, { label: "Hourly rate", numeric: true, placeholder: "85" }],
    form: [from, to("Bill to"), no("Invoice number", "INV-12"), on, { key: "duedate", label: "Pay by", type: "date" }, pay, notes()],
  }),
  "purchase-order-generator": paper({
    name: "Purchase order", action: "Download purchase order", description: "Make an order for a supplier as a PDF.", empty: "A purchase order as a PDF.", next: ["packing-slip-generator", "invoice-generator"],
    items: "What you are ordering", columns: item("Item", "Office chair", "89.00"),
    form: [{ ...from, label: "Your company (buyer)" }, to("Supplier", "Supplier Inc\n8 Dock Road"), { key: "shipto", label: "Deliver to", placeholder: "Warehouse\n3 Depot Lane", type: "area" }, no("Order number", "PO-2026-5"), on, { key: "deliveryby", label: "Deliver by", type: "date" }, { key: "terms", label: "Terms", placeholder: "Payment within 30 days", type: "area" }, notes("Call before delivery")],
  }),
  "proforma-invoice-generator": paper({
    name: "Proforma invoice", action: "Download proforma", description: "Make an invoice to show the price before a sale is final, as a PDF.", empty: "A proforma invoice as a PDF.", next: ["invoice-generator", "quote-generator"],
    items: "What you are selling", columns: item("Item", "Website design", "1200.00"),
    form: [from, to("Bill to"), no("Proforma number", "PF-009"), on, { key: "validuntil", label: "Valid until", type: "date" }, pay, { key: "terms", label: "Terms", placeholder: "Paid before shipping", type: "area" }, notes()],
  }),
  "credit-note-generator": paper({
    name: "Credit note", action: "Download credit note", description: "Give back money on an earlier invoice with a credit note as a PDF.", empty: "A credit note as a PDF.", next: ["invoice-generator", "receipt-generator"],
    items: "What you are crediting", columns: item("Item", "Returned item", "75.50"),
    form: [from, to("Credit to"), no("Credit note number", "CN-004"), { key: "invoice", label: "For invoice number", placeholder: "INV-001" }, on, notes("Credit for the returned items")],
  }),
  "profit-margin-calculator": {
    layout: "calculator", action: "Work out the margin", working: "Calculating", live: true, key: "Profit margin",
    description: "See how much of a selling price you keep as profit.",
    empty: "Your profit, your margin and your markup.", next: ["markup-calculator", "break-even-calculator"],
    fields: { cost: plain("What it costs you"), revenue: plain("Selling price") },
  },
  "markup-calculator": {
    layout: "calculator", action: "Work out the price", working: "Calculating", live: true, key: "Selling price",
    description: "Add a percentage to your cost and see what to charge.",
    empty: "The price to charge and the profit in it.", next: ["profit-margin-calculator", "discount-calculator"],
    fields: { cost: plain("What it costs you"), markup: { label: "Markup", control: "percent", help: "Added on top of your cost." } },
  },
  "break-even-calculator": {
    layout: "calculator", action: "Work it out", working: "Calculating", live: true, key: "Break-even units",
    description: "Find how many you must sell before you start making money.",
    empty: "How many you need to sell to cover your costs.", next: ["profit-margin-calculator", "revenue-calculator"],
    fields: { fixed: plain("Fixed costs", "Costs that stay the same however much you sell, such as rent."), price: plain("Price of one"), variable: plain("Cost to make one", "Materials, packing, delivery.") },
  },
  "revenue-calculator": {
    layout: "calculator", action: "Work it out", working: "Calculating", live: true, key: "Total over",
    description: "See what your sales add up to if they grow by the same percentage each month.",
    empty: "Your sales month by month, and the total.", next: ["break-even-calculator", "cagr-calculator"],
    fields: { start: plain("Sales this month"), growth: { label: "Growth each month", control: "percent", help: "Use a minus for falling sales." }, months: { label: "How many months?", control: "stepper", help: "Up to 120." } },
  },
  "commission-calculator": {
    layout: "calculator", action: "Work it out", working: "Calculating", live: true, key: "Total commission",
    description: "Work out sales commission, with an optional bonus above a target.",
    empty: "Your commission, and your total with base pay.", next: ["percentage-calculator", "hourly-annual-salary"],
    fields: { sales: plain("Sales made"), rate: { label: "Commission rate", control: "percent" }, base: { label: "Base pay", control: "money", blank: 0, placeholder: "None" }, target: { label: "Bonus starts above", control: "money", blank: 0, placeholder: "No bonus", more: true, help: "Sales above this amount earn extra." }, bonusRate: { label: "Extra rate above the target", control: "percent", more: true, help: "Added on top of the normal rate." } },
  },
  "hourly-annual-salary": {
    layout: "calculator", action: "Convert pay", working: "Calculating", live: true, key: "Annual",
    description: "Turn hourly pay into a yearly salary, or a yearly salary into hourly pay.",
    empty: "Your pay by the hour, week, month and year.", next: ["freelance-rate-calculator", "commission-calculator"],
    fields: { dir: { label: "I know my", choices: { hourly: "Hourly pay", annual: "Yearly salary" } }, value: plain("Amount"), hours: { label: "Hours per week" }, weeks: { label: "Paid weeks per year", help: "Use fewer than 52 for unpaid time off." } },
  },
  "roi-calculator": {
    layout: "calculator", action: "Work out the return", working: "Calculating", live: true, key: "ROI",
    description: "See how much an investment gained, in total and per year.",
    empty: "Your gain as an amount and a percentage.", next: ["cagr-calculator", "compound-interest-calculator"],
    fields: { invested: plain("Amount invested"), final: plain("What it is worth now"), years: { label: "Time held", unit: "years" } },
  },
  "roas-calculator": {
    layout: "calculator", action: "Work it out", working: "Calculating", live: true,
    description: "See how much your ads bring in for what you spend on them (ROAS).",
    empty: "What came back for every 1 you spent.", next: ["cpc-calculator", "conversion-rate-calculator", "roi-calculator"],
    fields: { spend: plain("Spent on ads"), revenue: plain("Sales from those ads") },
  },
  "conversion-rate-calculator": {
    layout: "calculator", action: "Work out the rate", working: "Calculating", live: true,
    description: "See what share of visitors buy, sign up or do what you hoped.",
    empty: "The share of visitors who said yes.", next: ["ctr-calculator", "roas-calculator"],
    fields: { visitors: { label: "Visitors", control: "money" }, conversions: { label: "Conversions", control: "money", help: "Sales, sign-ups or whatever you count." } },
  },
  "ctr-calculator": {
    layout: "calculator", action: "Work out the rate", working: "Calculating", live: true,
    description: "See what share of people who saw a link or ad clicked it (CTR).",
    empty: "Your click-through rate.", next: ["cpc-calculator", "conversion-rate-calculator"],
    fields: { clicks: { label: "Clicks", control: "money" }, impressions: { label: "Times shown", control: "money", help: "Also called impressions." } },
  },
  "cpm-calculator": {
    layout: "calculator", action: "Work out the cost", working: "Calculating", live: true,
    description: "See what an ad costs for every 1,000 times it is shown (CPM).",
    empty: "The cost of 1,000 views.", next: ["cpc-calculator", "ctr-calculator"],
    fields: { spend: plain("Spent on ads"), impressions: { label: "Times shown", control: "money", help: "Also called impressions." } },
  },
  "cpc-calculator": {
    layout: "calculator", action: "Work out the cost", working: "Calculating", live: true,
    description: "See what each click on your ad costs (CPC).",
    empty: "The cost of one click.", next: ["cpm-calculator", "roas-calculator"],
    fields: { spend: plain("Spent on ads"), clicks: { label: "Clicks", control: "money" } },
  },
  "freelance-rate-calculator": {
    layout: "calculator", action: "Work out my rate", working: "Calculating", live: true, key: "Hourly rate needed",
    description: "Find the hourly rate that gives you the income you want.",
    empty: "The hourly and daily rate you need to charge.", next: ["timesheet-to-invoice", "hourly-annual-salary"],
    fields: { income: plain("What you want to take home per year"), expenses: plain("Business costs per year"), tax: { label: "Tax", control: "percent", help: "A rough flat rate." }, hours: { label: "Working hours per week" }, billable: { label: "Hours you can bill", control: "percent", help: "The rest goes on admin and finding work." }, weeksOff: { label: "Weeks off per year", more: true }, profit: { label: "Extra as a buffer", control: "percent", more: true } },
  },
  "pan-validator": {
    layout: "check", action: "Check PAN", working: "Checking", live: true,
    description: "Check that a PAN is written correctly and see what kind of holder it belongs to.",
    input: { label: "PAN", control: "line", placeholder: "ABCPE1234F", help: "Put one per line to check several." },
    empty: "Whether the PAN is well formed, and the type of holder.", next: ["gstin-validator", "rent-receipt-generator"],
  },
  "gstin-validator": {
    layout: "check", action: "Check GST number", working: "Checking", live: true,
    description: "Check a GST number for typing mistakes and see its state and PAN.",
    input: { label: "GST number (GSTIN)", control: "line", placeholder: "27AAPFU0939F1ZV", help: "Put one per line to check several." },
    empty: "Whether the number is well formed, with its state and PAN.", next: ["pan-validator", "gst-calculator"],
  },
  "aadhaar-validator": {
    layout: "check", action: "Check Aadhaar number", working: "Checking", live: true,
    description: "Check an Aadhaar number for typing mistakes. Only the last four digits are shown in the result.",
    input: { label: "Aadhaar number", control: "line", placeholder: "12 digits", help: "Put one per line to check several." },
    empty: "Whether the number is well formed.", next: ["pan-validator", "text-redactor"],
  },
  "iban-validator": {
    layout: "check", action: "Check IBAN", working: "Checking", live: true,
    description: "Check a bank account number in IBAN form for typing mistakes.",
    input: { label: "IBAN", control: "line", placeholder: "GB82 WEST 1234 5698 7654 32", help: "Spaces are fine. Put one per line to check several." },
    empty: "Whether the IBAN is well formed.", next: ["luhn-checker", "invoice-generator"],
  },
  "gst-calculator": {
    layout: "calculator", action: "Work out GST", working: "Calculating", live: true, key: "Total GST",
    description: "Add GST to a price or take it out, with the CGST, SGST or IGST split.",
    empty: "The GST, and the price with and without it.", next: ["gstin-validator", "pos-bill-generator", "invoice-generator"],
    fields: { amount: { label: "Amount", control: "money", unit: "₹" }, mode: { label: "This amount is", choices: { add: "Before GST", remove: "Including GST" } }, rate: { label: "GST rate" }, interstate: { label: "Sold to another state", help: "Shows IGST in place of CGST and SGST." } },
  },
  "hra-calculator": {
    layout: "calculator", action: "Work out my HRA", working: "Calculating", live: true, key: "Tax-free",
    description: "See how much of your House Rent Allowance is tax-free under the old tax regime.",
    empty: "The tax-free part of your HRA, and the part you pay tax on.", next: ["rent-receipt-generator", "salary-slip-generator"],
    fields: { basic: { label: "Basic salary and DA per year", control: "money", unit: "₹" }, hra: { label: "HRA you receive per year", control: "money", unit: "₹" }, rent: { label: "Rent you pay per year", control: "money", unit: "₹" }, metro: { label: "I live in a 50% city", help: "Mumbai, Delhi, Kolkata, Chennai, Bengaluru, Hyderabad, Pune or Ahmedabad. Elsewhere it is 40%." } },
  },
  "late-payment-interest-calculator": {
    layout: "calculator", action: "Work out the interest", working: "Calculating", live: true, key: "Total to collect", start: { due: "{today-30}" },
    description: "Work out the interest and late fee on an invoice that was not paid on time.",
    empty: "The interest so far and the total to collect.", next: ["invoice-generator", "simple-interest-calculator"],
    fields: {
      amount: plain("Amount overdue"), due: { label: "It was due on", control: "date" }, rate: { label: "Interest rate", control: "percent" }, per: { label: "The rate is per" }, currency: { label: "Currency" },
      asOf: { label: "Count up to", control: "date", more: true, help: "Leave empty for today." }, grace: { label: "Days without interest", unit: "days", more: true, blank: 0, placeholder: "None" }, flat: { label: "One-time late fee", control: "money", more: true, blank: 0, placeholder: "None" },
      method: { label: "Interest on interest", more: true, choices: { simple: "No", compound: "Yes, monthly" } }, days: { label: "Days in a year", more: true, choices: { "365": "365", "360": "360, as some banks" } },
    },
  },
  "offer-letter-generator": {
    layout: "document", action: "Download letter", working: "Writing the letter", live: true,
    description: "Fill in a job offer and get the letter as a PDF, with a box for the candidate to sign.",
    empty: "A job offer letter as a PDF.", next: ["experience-letter-generator", "salary-slip-generator"],
    groups: [{ name: "The offer", open: true }, { name: "Your company", open: true }, { name: "Job details" }, { name: "Terms and dates" }],
    fields: {
      candidate: { label: "Candidate's name", group: "The offer", required: true, placeholder: "Asha Verma" }, position: { label: "Job title", group: "The offer", required: true, placeholder: "Senior Designer" },
      startDate: { label: "First day", group: "The offer", required: true, control: "date" }, ctc: { label: "Yearly pay (CTC)", group: "The offer", control: "money" }, currency: { ...LETTER_CURRENCY, group: "The offer" },
      company: { label: "Company name", group: "Your company", required: true, placeholder: "Acme Pvt Ltd" }, address: { label: "Company address", group: "Your company", placeholder: "5 Business Park\nMumbai 400051" },
      signer: { label: "Signed by", group: "Your company", required: true, placeholder: "R. Kumar" }, signerTitle: { label: "Their job title", group: "Your company" },
      department: { label: "Team", group: "Job details", placeholder: "Design" }, reportsTo: { label: "Reports to", group: "Job details", placeholder: "Head of Design" }, location: { label: "Place of work", group: "Job details", placeholder: "Mumbai", help: "Left empty, the letter says \"our office\"." },
      probation: { label: "Probation", unit: "months", group: "Terms and dates", blank: 0, placeholder: "None" }, notice: { label: "Notice period", unit: "days", group: "Terms and dates" }, valid: { label: "Time to accept", unit: "days", group: "Terms and dates" }, date: { label: "Letter date", group: "Terms and dates", control: "date", help: "Leave empty for today." },
    },
  },
  "experience-letter-generator": {
    layout: "document", action: "Download letter", working: "Writing the letter", live: true,
    description: "Make a letter that confirms where, when and how long someone worked, as a PDF.",
    empty: "An experience letter as a PDF.", next: ["offer-letter-generator", "salary-slip-generator"],
    groups: [{ name: "The employee", open: true }, { name: "Your company", open: true }, { name: "Wording and date" }],
    fields: {
      employee: { label: "Employee's name", group: "The employee", required: true, placeholder: "Asha Verma" }, designation: { label: "Job title", group: "The employee", required: true, placeholder: "Senior Designer" },
      from: { label: "First day", group: "The employee", required: true, control: "date" }, to: { label: "Last working day", group: "The employee", required: true, control: "date" }, department: { label: "Department", group: "The employee", placeholder: "Design" },
      company: { label: "Company name", group: "Your company", required: true, placeholder: "Acme Pvt Ltd" }, address: { label: "Company address", group: "Your company", placeholder: "5 Business Park\nMumbai 400051" }, signer: { label: "Signed by", group: "Your company", required: true, placeholder: "R. Kumar" }, signerTitle: { label: "Their job title", group: "Your company" },
      pronoun: { label: "Write about them as", group: "Wording and date" }, conduct: { label: "Your own line about their work", group: "Wording and date", help: "Leave empty for a standard line about good conduct." }, date: { label: "Letter date", group: "Wording and date", control: "date", help: "Leave empty for today." },
    },
  },
  "business-card-maker": {
    layout: "visual", action: "Download PDF", working: "Drawing your card", live: true,
    description: "Type your details and get business cards to print, ten to a page or one on its own.",
    empty: "Type your name to see your card.", next: ["contact-qr-code", "qr-code-generator"],
    start: { name: "Asha Verma", title: "Product Designer", company: "Acme Pvt Ltd", phone: "+91 98765 43210", email: "asha@example.com" },
    fields: {
      name: { label: "Name", required: true, placeholder: "Asha Verma" }, title: { label: "Job title", placeholder: "Product Designer" }, company: { label: "Company", placeholder: "Acme Pvt Ltd" }, phone: { label: "Phone", placeholder: "+91 98765 43210" }, email: { label: "Email", placeholder: "asha@example.com" },
      layout: { label: "Print", more: true, choices: { sheet: "10 on an A4 page", single: "One card" }, help: "Each card is 89 × 51 mm. Print at 100% size." }, website: { label: "Website", more: true, placeholder: "example.com" }, address: { label: "Address", more: true, placeholder: "5 Business Park, Mumbai" }, accent: { label: "Card colour", more: true, control: "color" }, qr: { label: "QR code that saves your contact", more: true },
    },
  },
  "rent-receipt-generator": {
    layout: "document", action: "Download receipts", working: "Drawing the receipts", live: true,
    description: "Make a rent receipt for every month in one PDF, for an HRA claim or your records.",
    empty: "Your rent receipts as one PDF, three to a page.", next: ["hra-calculator", "pan-validator"],
    groups: [{ name: "Rent", open: true }, { name: "Landlord", open: true }, { name: "Receipt details" }],
    fields: {
      tenant: { label: "Tenant's name", group: "Rent", required: true, placeholder: "Asha Verma" }, address: { label: "Address of the home", group: "Rent", required: true, placeholder: "Flat 4B, Lotus Apartments\nBengaluru 560038" },
      rent: { label: "Monthly rent", group: "Rent", control: "money", unit: "₹" }, startMonth: { label: "First month", group: "Rent", control: "month", help: "Leave empty to start in April of this financial year." }, months: { label: "Number of months", group: "Rent", control: "stepper" },
      landlord: { label: "Landlord's name", group: "Landlord", required: true, placeholder: "Ravi Kumar" }, landlordPan: { label: "Landlord's PAN", group: "Landlord", placeholder: "ABCPE1234F", help: "Normally needed when rent is above ₹1 lakh a year." },
      mode: { label: "Paid by", group: "Receipt details" }, payDay: { label: "Date on each receipt", group: "Receipt details" }, prefix: { label: "Receipt numbers start with", group: "Receipt details" }, stampBox: { label: "Leave room for a revenue stamp", group: "Receipt details" },
    },
  },
  "salary-slip-generator": {
    layout: "document", action: "Download payslip", working: "Drawing the payslip", live: true,
    description: "Make a payslip as a PDF, with pay, deductions and the amount paid in words.",
    empty: "A payslip as a PDF.", next: ["offer-letter-generator", "hra-calculator"],
    groups: [{ name: "Pay", open: true }, { name: "Company", open: true }, { name: "Employee details" }, { name: "Payment" }],
    start: { employee: "", earnings: "", deductions: "", company: "", address: "", empId: "", designation: "", department: "", paidDays: "" },
    fields: {
      employee: { label: "Employee's name", group: "Pay", required: true, placeholder: "Asha Verma" }, month: { label: "Pay month", group: "Pay", control: "month", help: "Leave empty for this month." },
      earnings: { label: "Earnings", group: "Pay", required: true, control: "rows", columns: [{ label: "Name", placeholder: "Basic" }, { label: "Amount", numeric: true, placeholder: "50000" }] },
      deductions: { label: "Deductions", group: "Pay", control: "rows", columns: [{ label: "Name", placeholder: "Provident fund" }, { label: "Amount", numeric: true, placeholder: "6000" }], help: "Enter the figures from your payroll. Tax and PF are not worked out here." },
      currency: { ...LETTER_CURRENCY, group: "Pay" },
      company: { label: "Company name", group: "Company", required: true, placeholder: "Acme Pvt Ltd" }, address: { label: "Company address", group: "Company", placeholder: "5 Business Park\nMumbai 400051" },
      empId: { label: "Employee ID", group: "Employee details", placeholder: "E-1042" }, designation: { label: "Job title", group: "Employee details", placeholder: "Senior Designer" }, department: { label: "Department", group: "Employee details", placeholder: "Design" }, pan: { label: "PAN", group: "Employee details", placeholder: "ABCPE1234F" },
      paidDays: { label: "Paid days", group: "Payment", placeholder: "31" }, payDate: { label: "Pay date", group: "Payment", control: "date" }, bank: { label: "Bank account", group: "Payment", placeholder: "1234", help: "The last digits are enough." },
    },
  },
};
