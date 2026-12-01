// The wider page tree: about eighty pages one to four levels below the sections, seeded by
// scripts/seed-page-tree.ts. It is the AlloyCms13 demo's PageTreeCatalog fitted to the Mosey
// tree: where Mosey already had the page (Credit Cards, Careers, Pensions, ...) that page is the
// parent here rather than a duplicate. Nothing goes under /help/, whose pages the seed doesn't own.
//
// `parent` is either an existing page's path (no locale prefix, trailing slash) or the `id` of an
// earlier entry, so parents always come first. Every string is English source text that
// scripts/translations-sv.ts translates.

import { stableKey } from "./_shared";

export type TreeKind = "product" | "info" | "article";

export interface TreePage {
  /** Stable identity (stableKey("mb-tree", id)) and, unless `segment` is set, the URL segment. */
  id: string;
  parent: string;
  kind: TreeKind;
  name: string;
  /** The page's subheading and meta description. */
  intro: string;
  sections: Array<[title: string, text: string]>;
  /** The URL segment when it differs from `id`. */
  segment?: string;
  /** Info pages: the call-to-action card's label when the default doesn't fit. */
  cta?: string;
  /** Articles: the AuthorBlock identity and the publish date. */
  author?: "evieMarsh" | "jordanReid" | "priyaShah";
  publishDate?: string;
  category?: "personal-finance" | "business-banking" | "investments" | "market-insights";
}

export const CAREERS_CTA = "Interested? Get in touch with our recruitment team.";

export const PAGE_TREE: TreePage[] = [
  // Personal
  { id: "premier-account", parent: "/personal/current-account/", kind: "product", name: "Premier Account",
    intro: "Our premium current account with worldwide travel insurance, airport lounge passes and a dedicated relationship team, for £15 a month.",
    sections: [
      ["Worldwide travel insurance", "Family cover for trips of up to 31 days, including winter sports."],
      ["Airport lounge access", "Six lounge passes a year at more than 1,000 airports."],
      ["A named relationship team", "Call or message the same small team whenever you need help."],
    ] },
  { id: "student-account", parent: "/personal/current-account/", kind: "product", name: "Student Account",
    intro: "A fee-free account for full-time students, with an interest-free arranged overdraft of up to £2,000 while you study.",
    sections: [
      ["Interest-free overdraft", "Up to £2,000 interest-free, subject to status, for the length of your course."],
      ["Budgeting built in", "Set weekly limits and get a nudge before you go over."],
      ["A railcard on us", "A free 16-25 Railcard when you open the account."],
    ] },
  { id: "joint-account", parent: "/personal/current-account/", kind: "product", name: "Joint Account",
    intro: "Share bills and everyday spending with a partner or housemate. Each of you gets your own card and a full view in the app.",
    sections: [
      ["Two cards, one account", "Each account holder gets their own contactless card."],
      ["Shared spaces", "Put money aside for rent, bills or a holiday where you can both see it."],
      ["Quick to set up", "Open it in the app in minutes if you already bank with us."],
    ] },
  { id: "switch-to-mosey", parent: "/personal/current-account/", kind: "info", name: "Switch to Mosey Bank",
    intro: "Move your current account to Mosey Bank in seven working days. We move your payments and close your old account for you.",
    sections: [
      ["How the switch works", "The Current Account Switch Service moves your salary, direct debits and standing orders across automatically."],
      ["Pick your date", "Choose a switch date that suits you, at least seven working days from today."],
      ["Guaranteed", "If anything goes wrong, the switch guarantee refunds any interest or charges on either account."],
    ] },

  { id: "card-controls", parent: "/personal/current-account/mobile-app/", kind: "info", name: "Card controls",
    intro: "Freeze your card, set spending limits and switch off contactless or online payments in seconds.",
    sections: [
      ["Freeze and unfreeze", "Lost your card? Freeze it instantly, then unfreeze it if it turns up."],
      ["Spending limits", "Set a daily limit for card payments and cash withdrawals."],
      ["Block categories", "Switch off gambling, online or overseas payments whenever you like."],
    ] },
  { id: "spending-insights", parent: "/personal/current-account/mobile-app/", kind: "info", name: "Spending insights",
    intro: "See where your money goes each month, set budgets by category and get a heads-up before a bill is due.",
    sections: [
      ["Automatic categories", "Every payment is sorted into groceries, transport, bills and more."],
      ["Budgets", "Set a monthly budget for any category and track it as you spend."],
      ["Bill reminders", "We tell you a few days before a regular payment leaves your account."],
    ] },
  { id: "apple-pay-and-google-pay", parent: "/personal/current-account/mobile-app/", kind: "info", name: "Apple Pay and Google Pay",
    intro: "Add your Mosey Bank card to your phone or watch and pay contactless wherever you see the symbol.",
    sections: [
      ["Set up in seconds", "Add your card from the app with one tap."],
      ["Secure by design", "Your card number is never shared with the shop."],
      ["No £100 limit", "Payments with your phone aren't capped at the contactless card limit."],
    ] },

  { id: "cash-isa", parent: "/personal/savings/", kind: "product", name: "Cash ISA",
    intro: "Save up to £20,000 a year tax-free in an easy-access Cash ISA paying 4.4% AER variable.",
    sections: [
      ["Tax-free interest", "Nothing you earn in the ISA counts towards your Personal Savings Allowance."],
      ["A flexible ISA", "Take money out and pay it back in the same tax year without using up your allowance."],
      ["Transfer in", "Bring ISAs from other providers across without losing their tax-free status."],
    ] },

  { id: "everyday-credit-card", parent: "/personal/credit-cards/", kind: "product", name: "Everyday Credit Card",
    intro: "A straightforward card with no annual fee and up to 56 days interest-free on purchases. 22.9% APR representative (variable).",
    sections: [
      ["No annual fee", "There is no fee to hold the card, and no fee on spending abroad."],
      ["Up to 56 days interest-free", "Pay your balance in full each month and you won't pay interest on purchases."],
      ["Card controls", "Freeze the card, set limits and block gambling spend in the app."],
    ] },
  { id: "cashback-credit-card", parent: "/personal/credit-cards/", kind: "product", name: "Cashback Credit Card",
    intro: "Earn 1% cashback on everything you buy, paid into your Mosey Bank account every month. 26.9% APR representative (variable).",
    sections: [
      ["1% on everything", "No categories to track and no cap on what you can earn."],
      ["Paid monthly", "Cashback lands in your current account on your statement date."],
      ["£3 a month", "The monthly fee is waived in any month you spend £500 or more."],
    ] },
  { id: "balance-transfer-card", parent: "/personal/credit-cards/", kind: "product", name: "Balance Transfer Card",
    intro: "Move a balance from another card and pay 0% interest on it for up to 24 months. 24.9% APR representative (variable).",
    sections: [
      ["0% for up to 24 months", "On balances you transfer within 60 days of opening the account."],
      ["A 2.9% transfer fee", "A one-off fee on each amount you move across."],
      ["A clear plan", "The app shows how much to pay each month to clear the balance before the offer ends."],
    ] },
  { id: "card-rates-and-charges", parent: "/personal/credit-cards/", kind: "info", name: "Card rates and charges",
    intro: "Interest rates, fees and charges for every Mosey Bank credit card, in one place.",
    sections: [
      ["Purchase rates", "Everyday 22.9%, Cashback 26.9% and Balance Transfer 24.9% APR representative, all variable."],
      ["Fees", "A late or returned payment costs £12. We never charge for going over your limit."],
      ["Cash withdrawals", "Cash is charged at 29.9% from the day you take it, plus a 3% fee."],
    ] },

  { id: "car-loan", parent: "/personal/loans/", kind: "product", name: "Car Loan",
    intro: "Buy a new or used car from a dealer or a private seller and own it from day one. Fixed rates from 6.9% APR representative.",
    sections: [
      ["Own the car outright", "Unlike car finance, the car is yours from the day you buy it."],
      ["Any seller", "Use the loan with a dealer or a private seller."],
      ["Terms up to five years", "Spread the cost over one to five years."],
    ] },
  { id: "home-improvement-loan", parent: "/personal/loans/", kind: "product", name: "Home Improvement Loan",
    intro: "Borrow up to £50,000 for an extension, a new kitchen or energy-saving work, with a lower rate for green improvements.",
    sections: [
      ["A green discount", "0.5% off the rate for solar panels, heat pumps and insulation."],
      ["Up to £50,000", "Borrow what you need over up to seven years."],
      ["Unsecured", "Your home is not used as security for the loan."],
    ] },

  { id: "insurance", parent: "/personal/", kind: "info", name: "Insurance",
    intro: "Home, travel and life cover arranged by Mosey Bank and managed in the app alongside your accounts.",
    sections: [
      ["Who provides your cover", "Mosey Bank arranges insurance as an introducer. Policies are underwritten by our insurance partners, who are named in your policy documents."],
    ] },
  { id: "home-insurance", parent: "insurance", kind: "product", name: "Home Insurance",
    intro: "Buildings and contents cover with new-for-old replacement and a 24-hour claims line. Add accidental damage when you need it.",
    sections: [
      ["New for old", "We replace lost or damaged belongings with new ones."],
      ["Claims in the app", "Start a claim and upload photos from your phone."],
      ["Optional extras", "Add accidental damage, home emergency or legal cover."],
    ] },
  { id: "travel-insurance", parent: "insurance", kind: "product", name: "Travel Insurance",
    intro: "Single-trip and annual multi-trip cover, with medical cover up to £10 million and cancellation cover up to £5,000.",
    sections: [
      ["Annual cover from £49", "One policy for every trip you take in a year."],
      ["Medical cover", "Up to £10 million for emergency medical treatment abroad."],
      ["Free with Premier", "Premier Account customers already have worldwide family cover."],
    ] },
  { id: "life-insurance", parent: "insurance", kind: "product", name: "Life Insurance",
    intro: "Leave the people you love a lump sum if you die during the policy. Cover from £5 a month, with a decision in minutes.",
    sections: [
      ["Level or decreasing cover", "Choose fixed cover, or cover that falls in line with your mortgage."],
      ["Terminal illness cover", "Included at no extra cost on every policy."],
      ["A decision in minutes", "Most people get an answer straight away, with no medical exam."],
    ] },

  { id: "ways-to-bank", parent: "/personal/", kind: "info", name: "Ways to bank",
    intro: "Bank in the app, online, by phone or in one of our branches, whichever suits you.",
    sections: [
      ["Your choice, every time", "Every account works in every channel, so you can start something in the app and finish it in a branch."],
    ] },
  { id: "online-banking", parent: "ways-to-bank", kind: "info", name: "Online banking",
    intro: "Manage your accounts from any browser: make payments, download statements and update your details.",
    sections: [
      ["Statements and documents", "Download up to seven years of statements as PDF or CSV."],
      ["Payments", "Send money, set up standing orders and manage direct debits."],
      ["Secure sign-in", "Approve every sign-in from the app on your phone."],
    ] },
  { id: "telephone-banking", parent: "ways-to-bank", kind: "info", name: "Telephone banking",
    intro: "Talk to us 24 hours a day about anything urgent, and from 7am to 11pm about everything else.",
    sections: [
      ["Lost or stolen cards", "Call us any time, day or night."],
      ["Everyday help", "Our UK-based team answers from 7am to 11pm, seven days a week."],
      ["Accessible support", "Relay UK and British Sign Language video calls are available."],
    ] },

  // Business
  { id: "sole-traders", parent: "/business/business-banking/", kind: "product", name: "Sole Traders",
    intro: "A business account for sole traders, free for 12 months, with tax estimates and receipt capture built into the app.",
    sections: [
      ["Tax estimates", "See how much to set aside for your Self Assessment bill as you get paid."],
      ["Receipt capture", "Snap receipts and match them to transactions."],
      ["Free for 12 months", "Then £5 a month."],
    ] },
  { id: "limited-companies", parent: "/business/business-banking/", kind: "product", name: "Limited Companies",
    intro: "Banking for limited companies, with company cards, approval rules and accounting software sync.",
    sections: [
      ["Approval rules", "Require a second director to approve payments over a set amount."],
      ["Company cards", "Give each director and employee a card with its own limit."],
      ["Accounting software sync", "Transactions flow into Xero, QuickBooks and FreeAgent as they happen."],
    ] },
  { id: "start-ups", parent: "/business/business-banking/", kind: "product", name: "Start-ups",
    intro: "Starting a company? Open a business account in 15 minutes, with 18 months' free banking for companies under a year old.",
    sections: [
      ["18 months free", "No monthly fee for 18 months if your company is less than a year old."],
      ["Company formation", "Register your company with Companies House through us, at no cost."],
      ["Founder support", "Workshops and a start-up adviser to help you through your first year."],
    ] },
  { id: "charities-and-clubs", parent: "/business/business-banking/", kind: "product", name: "Charities and Clubs",
    intro: "A free account for registered charities, clubs and community groups, with two signatories and Gift Aid tools.",
    sections: [
      ["Free banking", "No monthly fee for registered charities and community groups."],
      ["Dual authorisation", "Payments need approval from two trustees or committee members."],
      ["Donations", "Take donations by card or payment link, and claim Gift Aid more easily."],
    ] },

  { id: "business-loan", parent: "/business/business-banking/business-lending/", kind: "product", name: "Business Loan",
    intro: "Borrow £10,000 to £500,000 over one to six years, with a decision in 48 hours and no early repayment fees.",
    sections: [
      ["Fixed or variable", "Choose a fixed rate for certainty, or a variable rate linked to base rate."],
      ["Repayment holidays", "Take up to three months off repayments at the start."],
      ["No arrangement fee under £25,000", "Smaller loans have no arrangement fee."],
    ] },
  { id: "business-overdraft", parent: "/business/business-banking/business-lending/", kind: "product", name: "Business Overdraft",
    intro: "An overdraft of up to £25,000 to smooth out your cash flow. You only pay interest on what you use.",
    sections: [
      ["Pay for what you use", "Interest is charged daily, on the overdrawn balance only."],
      ["An annual review", "We review your limit every year and can raise it as you grow."],
      ["Apply in the app", "Most decisions are instant for existing customers."],
    ] },
  { id: "asset-finance", parent: "/business/business-banking/business-lending/", kind: "product", name: "Asset Finance",
    intro: "Spread the cost of vehicles, machinery and equipment with hire purchase or leasing, from £5,000.",
    sections: [
      ["Hire purchase", "Own the asset at the end of the agreement."],
      ["Leasing", "Use the asset for a fixed term and upgrade at the end."],
      ["Fixed payments", "Budget with fixed monthly payments over two to seven years."],
    ] },
  { id: "invoice-finance", parent: "/business/business-banking/business-lending/", kind: "product", name: "Invoice Finance",
    intro: "Release up to 90% of the value of your unpaid invoices within 24 hours, instead of waiting 30, 60 or 90 days.",
    sections: [
      ["Up to 90% up front", "Get most of an invoice's value as soon as you raise it."],
      ["Confidential", "Your customers keep paying you as usual."],
      ["Grows with you", "The facility rises automatically as your sales grow."],
    ] },

  { id: "card-readers", parent: "/business/merchant-services/", kind: "product", name: "Card Readers",
    intro: "Take contactless, chip and PIN and phone payments with a £29 card reader and a 1.39% fee per transaction.",
    sections: [
      ["Next-day settlement", "Takings arrive in your account the next working day."],
      ["No monthly fee", "Pay only for the transactions you take."],
      ["Tap to Pay", "Take payments on your phone with no extra hardware."],
    ] },
  { id: "online-payments", parent: "/business/merchant-services/", kind: "product", name: "Online Payments",
    intro: "Take payments on your website, by payment link or by invoice, settled into your Mosey Bank account.",
    sections: [
      ["Payment links", "Send a link by email or text and get paid in seconds."],
      ["Website checkout", "Plug-ins for the most popular e-commerce platforms."],
      ["Pay by bank", "Let customers pay straight from their bank account, at a lower cost to you."],
    ] },

  { id: "industries", parent: "/business/", kind: "info", name: "Industries",
    intro: "Banking for the way your industry works. See how we help retailers, hospitality businesses and farmers.",
    sections: [
      ["Specialists by sector", "Our relationship managers specialise by industry, so they understand your seasons, margins and cash flow."],
    ] },
  { id: "retail", parent: "industries", kind: "info", name: "Retail",
    intro: "From a single shop to a regional chain: card payments, cash deposits and stock finance for retailers.",
    sections: [
      ["Card payments", "Card readers and online checkout that settle the next day."],
      ["Cash handling", "Pay your takings in at any branch or Post Office."],
      ["Stock finance", "Fund seasonal stock with a revolving credit facility."],
    ] },
  { id: "hospitality", parent: "industries", kind: "info", name: "Hospitality",
    intro: "Banking for restaurants, cafés, pubs and hotels, with tips management and seasonal overdrafts.",
    sections: [
      ["Tips made simple", "Split card tips fairly across your team."],
      ["Seasonal overdrafts", "Higher limits when you need them, for the quieter months."],
      ["Fast payouts", "Next-day settlement of card takings, seven days a week."],
    ] },
  { id: "agriculture", parent: "industries", kind: "info", name: "Agriculture",
    intro: "Lending and accounts for farms and rural businesses, from specialists who understand subsidy payments and harvest cycles.",
    sections: [
      ["Agricultural mortgages", "Buy land and farm buildings over terms of up to 25 years."],
      ["Machinery finance", "Spread the cost of tractors and equipment."],
      ["Seasonal repayments", "Repayments that follow your harvest income."],
    ] },

  // Mortgages
  { id: "shared-ownership", parent: "/mortgage/first-time-buyers/", kind: "product", name: "Shared Ownership",
    intro: "Buy a share of a home, from 10% to 75%, and pay rent on the rest. Buy more shares later as your income grows.",
    sections: [
      ["A smaller deposit", "Your deposit is based on the share you buy, not the full price."],
      ["Staircasing", "Buy more shares over time, until you own the whole home."],
      ["Specialist advisers", "Our advisers work with housing associations every day."],
    ] },
  { id: "guarantor-mortgages", parent: "/mortgage/first-time-buyers/", kind: "product", name: "Guarantor Mortgages",
    intro: "Buy with no deposit when a family member puts savings into a linked account as security for five years.",
    sections: [
      ["No deposit needed", "Borrow up to 100% of the purchase price."],
      ["Savings returned", "Your family member gets their savings back, with interest, after five years."],
      ["The home is yours", "Your helper isn't named on the deeds."],
    ] },
  { id: "first-home-checklist", parent: "/mortgage/first-time-buyers/", kind: "info", name: "Your first-home checklist",
    intro: "The steps from saving a deposit to collecting your keys, and what to do at each one.",
    sections: [
      ["Before you search", "Check your credit file, work out your budget and get a decision in principle."],
      ["When you find a home", "Make an offer, instruct a solicitor and book a survey."],
      ["Before completion", "Arrange buildings insurance, sign your contract and plan the move."],
    ] },

  { id: "product-transfer", parent: "/mortgage/remortgaging/", kind: "product", name: "Product Transfer",
    intro: "Already have a Mosey Bank mortgage? Move to a new rate in minutes, with no fees, no valuation and no legal work.",
    sections: [
      ["No fees", "No product fee on most product transfer rates."],
      ["Choose early", "Lock in your next rate up to six months before your deal ends."],
      ["In the app", "See your options and switch in a few taps."],
    ] },
  { id: "borrowing-more", parent: "/mortgage/remortgaging/", kind: "product", name: "Borrowing More",
    intro: "Release equity from your home for improvements or a big purchase by borrowing more on your Mosey Bank mortgage.",
    sections: [
      ["Its own rate", "The extra borrowing can have its own rate and term."],
      ["Home improvements", "Fund an extension, a loft conversion or energy-saving work."],
      ["Talk to an adviser", "We check the new amount is affordable for you."],
    ] },

  { id: "moving-home", parent: "/mortgage/", kind: "product", name: "Moving Home",
    intro: "Moving house? Take your current rate with you, borrow more if you need to, and keep the same adviser.",
    sections: [
      ["Port your mortgage", "Move your existing rate to your new home with no early repayment charge."],
      ["Top up for the move", "Borrow more for the new home at today's rates."],
      ["One adviser", "The same adviser handles your sale and your purchase."],
    ] },
  { id: "limited-company-buy-to-let", parent: "/mortgage/buy-to-let/", kind: "product", name: "Limited Company Buy-to-Let",
    intro: "Buy rental property through a limited company, with mortgages for special purpose vehicles and portfolio landlords.",
    sections: [
      ["SPV mortgages", "Lending for limited companies set up to hold property."],
      ["Personal guarantees", "Directors give a personal guarantee instead of using their own home."],
      ["Portfolio landlords", "We lend to landlords with four or more mortgaged properties."],
    ] },

  { id: "mortgage-guides", parent: "/mortgage/", kind: "info", name: "Mortgage guides",
    intro: "Plain-English guides to the numbers behind a mortgage: what you can borrow, what you will pay and the tax involved.",
    sections: [] },
  { id: "how-much-can-i-borrow", parent: "mortgage-guides", kind: "info", name: "How much can I borrow?",
    intro: "Most lenders offer four to four and a half times your income. Here is what else affects the amount.",
    sections: [
      ["Your income", "Salary, bonus, overtime and self-employed profits all count, within limits."],
      ["Your outgoings", "Loans, credit cards and childcare costs reduce what you can borrow."],
      ["Your deposit", "A bigger deposit means a lower loan-to-value and better rates."],
    ] },
  { id: "monthly-repayments", parent: "mortgage-guides", kind: "info", name: "Monthly repayments explained",
    intro: "How the rate, the term and the type of mortgage change what you pay each month.",
    sections: [
      ["Repayment or interest-only", "A repayment mortgage clears the loan by the end of the term; interest-only leaves it to repay."],
      ["The term", "A longer term lowers your monthly payments but costs more interest overall."],
      ["Rate changes", "A 1% rise on a £200,000 mortgage adds about £110 to the monthly payment."],
    ] },
  { id: "stamp-duty", parent: "mortgage-guides", kind: "info", name: "Stamp duty explained",
    intro: "Who pays Stamp Duty Land Tax, how much it is, and the relief first-time buyers can claim.",
    sections: [
      ["The rates", "Stamp duty is charged in bands, on the part of the price above each threshold."],
      ["First-time buyer relief", "First-time buyers pay no stamp duty on the first £300,000."],
      ["When it's paid", "Your solicitor pays it within 14 days of completion."],
    ] },

  // Investments
  { id: "pension-transfers", parent: "/investments/pensions/", kind: "info", name: "Pension Transfers",
    intro: "Bring old workplace and personal pensions together, so they are easier to keep track of and cheaper to run.",
    sections: [
      ["Find lost pensions", "We help you trace pensions from old employers."],
      ["We do the paperwork", "Give us the details and we handle the transfer."],
      ["Check before you move", "Some pensions have valuable guarantees you would lose by transferring."],
    ] },
  { id: "pension-drawdown", parent: "/investments/pensions/", kind: "info", name: "Pension Drawdown",
    intro: "Take an income from your pension while the rest stays invested: 25% tax-free, then whatever you need.",
    sections: [
      ["A flexible income", "Change how much you take, and when, as your needs change."],
      ["Stay invested", "What you don't take has the chance to keep growing."],
      ["Free guidance", "Pension Wise offers free, impartial guidance to over-50s."],
    ] },
  { id: "ready-made-portfolios", parent: "/investments/", kind: "info", name: "Ready-made Portfolios",
    intro: "Three portfolios built and managed by our investment team. Pick the level of risk you are comfortable with.",
    sections: [
      ["Managed for you", "We rebalance each portfolio to keep it on track, so you don't have to."],
    ] },
  { id: "cautious-portfolio", parent: "ready-made-portfolios", kind: "product", name: "Cautious Portfolio",
    intro: "Mostly bonds with some shares, for investors who want steadier returns over five years or more.",
    sections: [
      ["Around 35% in shares", "The rest is in government and corporate bonds."],
      ["Smaller ups and downs", "Expect smaller swings in value than in our other portfolios."],
      ["A 0.18% fund cost", "Charged on top of the platform fee."],
    ] },
  { id: "balanced-portfolio", parent: "ready-made-portfolios", kind: "product", name: "Balanced Portfolio",
    intro: "An even mix of shares and bonds, for investors who can accept some ups and downs for more growth over time.",
    sections: [
      ["Around 60% in shares", "Spread across the UK, the US, Europe and emerging markets."],
      ["Our most popular", "Chosen by more than half of our investors."],
      ["A 0.19% fund cost", "Charged on top of the platform fee."],
    ] },
  { id: "adventurous-portfolio", parent: "ready-made-portfolios", kind: "product", name: "Adventurous Portfolio",
    intro: "Mostly shares, for investors with ten years or more to invest who are comfortable with bigger swings in value.",
    sections: [
      ["Around 85% in shares", "Including smaller companies and emerging markets."],
      ["The most growth potential", "And the biggest falls when markets drop."],
      ["A 0.20% fund cost", "Charged on top of the platform fee."],
    ] },
  { id: "investment-fees", parent: "/investments/", kind: "info", name: "Investment Fees",
    intro: "One platform fee, clear fund costs, and nothing to pay to buy, sell or leave.",
    sections: [
      ["Platform fee", "0.25% a year, capped at £250."],
      ["Fund costs", "Charged by the fund manager, from 0.18% to 0.85% a year."],
      ["No dealing or exit fees", "Buy, sell and transfer out for free."],
    ] },

  // Insights: the articles join the existing articles hub, which lists articles itself
  { id: "how-to-build-an-emergency-fund", parent: "/insights/articles/", kind: "article", name: "How to build an emergency fund",
    author: "evieMarsh", publishDate: "2026-11-19T09:00:00.000Z", category: "personal-finance",
    intro: "Three to six months of essential spending, kept where you can reach it quickly. Here is how to get there.",
    sections: [
      ["How much is enough", "Add up a month of rent or mortgage, bills, food and travel, then multiply by three. If your income varies, aim for six."],
      ["Where to keep it", "An easy-access savings account keeps the money apart from everyday spending but available the same day."],
      ["Make it automatic", "A standing order on payday means you save before you have a chance to spend."],
    ] },
  { id: "the-50-30-20-budget-explained", parent: "/insights/articles/", kind: "article", name: "The 50/30/20 budget, explained",
    author: "evieMarsh", publishDate: "2026-11-06T09:00:00.000Z", category: "personal-finance",
    intro: "A simple way to split your take-home pay between needs, wants and savings.",
    sections: [
      ["50% on needs", "Housing, bills, food and transport: the things you have to pay."],
      ["30% on wants", "Eating out, holidays and subscriptions: the things that make life fun."],
      ["20% on savings and debt", "Build your emergency fund first, then pay down expensive debt."],
    ] },
  { id: "easy-access-or-fixed-rate", parent: "/insights/articles/", kind: "article", name: "Easy access or fixed rate?",
    author: "priyaShah", publishDate: "2026-10-22T09:00:00.000Z", category: "personal-finance",
    intro: "Fixed rates usually pay more, but your money is locked away. How to decide which saver suits you.",
    sections: [
      ["Choose easy access if", "You might need the money at short notice, or you expect rates to rise."],
      ["Choose a fixed rate if", "You won't need the money during the term and want a guaranteed return."],
      ["Or use both", "Keep your emergency fund in easy access and fix the rest."],
    ] },
  { id: "how-big-a-deposit-do-you-need", parent: "/insights/articles/", kind: "article", name: "How big a deposit do you need?",
    author: "priyaShah", publishDate: "2026-11-16T09:00:00.000Z", category: "personal-finance",
    intro: "You can buy with 5%, but a bigger deposit gets you a better rate. What the numbers look like.",
    sections: [
      ["The minimum", "Most lenders need at least 5% of the price. On a £250,000 home, that is £12,500."],
      ["Rate thresholds", "Rates usually improve at deposits of 10%, 15%, 25% and 40%."],
      ["Other costs", "Budget for solicitor's fees, a survey and moving costs too."],
    ] },
  { id: "what-happens-on-completion-day", parent: "/insights/articles/", kind: "article", name: "What happens on completion day",
    author: "evieMarsh", publishDate: "2026-10-29T09:00:00.000Z", category: "personal-finance",
    intro: "The day the money moves and the keys become yours. What to expect, step by step.",
    sections: [
      ["In the morning", "Your lender sends the mortgage money to your solicitor."],
      ["Around midday", "Your solicitor sends the money to the seller's solicitor."],
      ["The keys", "Once the seller's solicitor confirms the money has arrived, the estate agent hands over the keys."],
    ] },
  { id: "fixed-or-tracker-choosing-a-rate", parent: "/insights/articles/", kind: "article", name: "Fixed or tracker: choosing a rate",
    author: "priyaShah", publishDate: "2026-10-14T09:00:00.000Z", category: "market-insights",
    intro: "A fixed rate gives you certainty; a tracker follows base rate. How to tell which is right for you.",
    sections: [
      ["Fixed rates", "Your payments stay the same for two, five or ten years."],
      ["Tracker rates", "Your rate moves with base rate, up or down."],
      ["What to weigh up", "How much a higher payment would hurt, and whether you might move during the deal."],
    ] },
  { id: "getting-paid-on-time", parent: "/insights/articles/", kind: "article", name: "Getting paid on time",
    author: "jordanReid", publishDate: "2026-11-22T09:00:00.000Z", category: "business-banking",
    intro: "Late payment is the biggest cash-flow risk for small firms. The habits that help.",
    sections: [
      ["Agree terms up front", "Put your payment terms in writing before you start the work."],
      ["Invoice straight away", "Send the invoice the day the work is done, with a payment link."],
      ["Follow up early", "A friendly reminder a few days before the due date works better than chasing afterwards."],
    ] },
  { id: "sole-trader-or-limited-company", parent: "/insights/articles/", kind: "article", name: "Sole trader or limited company?",
    author: "jordanReid", publishDate: "2026-11-10T09:00:00.000Z", category: "business-banking",
    intro: "How the two structures differ on tax, liability and paperwork.",
    sections: [
      ["Sole trader", "Simple to set up. You pay income tax on your profits through Self Assessment."],
      ["Limited company", "The company is separate from you, pays corporation tax and files accounts with Companies House."],
      ["When to switch", "Many people incorporate once profits pass about £50,000. Talk to an accountant first."],
    ] },
  { id: "preparing-for-your-first-vat-return", parent: "/insights/articles/", kind: "article", name: "Preparing for your first VAT return",
    author: "jordanReid", publishDate: "2026-10-25T09:00:00.000Z", category: "business-banking",
    intro: "Registered for VAT? What to keep, what to submit and when.",
    sections: [
      ["When to register", "You must register once your taxable turnover passes £90,000 in any 12 months."],
      ["Keep digital records", "Under Making Tax Digital, VAT records and returns go through compatible software."],
      ["Deadlines", "Returns and payments are due one month and seven days after each quarter ends."],
    ] },
  { id: "how-to-spot-a-scam-text", parent: "/insights/articles/", kind: "article", name: "How to spot a scam text",
    author: "evieMarsh", publishDate: "2026-11-25T09:00:00.000Z", category: "personal-finance",
    intro: "Fraudsters copy banks, delivery firms and the tax office. The signs that give them away.",
    sections: [
      ["Urgency", "Messages that say you must act now are designed to stop you thinking."],
      ["Links", "We will never text you a link to sign in or to move money."],
      ["Check first", "If in doubt, open the app or call the number on the back of your card."],
    ] },
  { id: "authorised-push-payment-fraud", parent: "/insights/articles/", kind: "article", name: "Authorised push payment fraud",
    author: "jordanReid", publishDate: "2026-11-13T09:00:00.000Z", category: "personal-finance",
    intro: "When a fraudster tricks you into sending money yourself: how it works, and how you are protected.",
    sections: [
      ["How it works", "A fraudster poses as your bank, a supplier or a seller and asks you to pay a new account."],
      ["Your protection", "Most victims are reimbursed up to £85,000 under the payment reimbursement rules."],
      ["Stop, check, call", "We will never ask you to move money to a safe account."],
    ] },
  { id: "five-ways-to-keep-your-banking-app-secure", parent: "/insights/articles/", kind: "article", name: "Five ways to keep your banking app secure",
    author: "evieMarsh", publishDate: "2026-11-03T09:00:00.000Z", category: "personal-finance",
    intro: "Simple settings that make it much harder for anyone else to get into your account.",
    sections: [
      ["Use biometrics", "Sign in with your face or fingerprint instead of a passcode."],
      ["Keep your phone updated", "Updates fix security holes as soon as they are found."],
      ["Turn on alerts", "Payment notifications mean you spot anything unusual straight away."],
    ] },

  // About
  { id: "graduate-programme", parent: "/about/careers/", kind: "info", name: "Graduate Programme", cta: CAREERS_CTA,
    intro: "A two-year programme with rotations across technology, product, risk and customer teams. Applications open each September.",
    sections: [
      ["Four rotations", "Six months in each of four different teams."],
      ["A £34,000 starting salary", "Plus a £2,000 joining bonus and a mentor from day one."],
      ["Any degree", "We look for curiosity and care for customers, not a particular subject."],
    ] },
  { id: "technology-at-mosey", parent: "/about/careers/", kind: "info", name: "Technology at Mosey Bank", cta: CAREERS_CTA,
    intro: "Our engineers release to production dozens of times a day, on a cloud platform we build ourselves.",
    sections: [
      ["Small, autonomous teams", "Each team owns a product end to end, from design to support."],
      ["A modern stack", ".NET, TypeScript and a headless CMS, running in the cloud."],
      ["Time to learn", "Ten days a year for learning, conferences and open source."],
    ] },
  { id: "open-roles", parent: "/about/careers/", kind: "info", name: "Open Roles", cta: CAREERS_CTA,
    intro: "Current vacancies across Mosey Bank. We add new roles every week.",
    sections: [] },
  { id: "senior-software-engineer", parent: "open-roles", kind: "info", name: "Senior Software Engineer", cta: CAREERS_CTA,
    intro: "Help build the Mosey Bank app and website. Hybrid, in London or Leeds, £85,000 to £105,000.",
    sections: [
      ["What you'll do", "Design, build and run customer-facing features with a small product team."],
      ["What you'll bring", "Experience with C# or TypeScript, and the habit of testing what you ship."],
      ["Benefits", "A 10% pension contribution, private healthcare and a share scheme."],
    ] },
  { id: "mortgage-adviser-leeds", parent: "open-roles", kind: "info", name: "Mortgage Adviser, Leeds", cta: CAREERS_CTA,
    intro: "Guide first-time buyers and home movers through their mortgage from our Leeds branch. £38,000 plus bonus.",
    sections: [
      ["What you'll do", "Meet customers in the branch and by video, recommend the right mortgage and see each case through to completion."],
      ["What you'll bring", "CeMAP or an equivalent, and experience advising on residential mortgages."],
      ["Benefits", "A discounted mortgage rate, a 10% pension contribution and 30 days' holiday."],
    ] },
  { id: "customer-support-specialist", parent: "open-roles", kind: "info", name: "Customer Support Specialist", cta: CAREERS_CTA,
    intro: "Help customers by chat and phone from our Manchester hub or from home. £27,500, with shift allowances.",
    sections: [
      ["What you'll do", "Answer questions, solve problems and make sure every customer leaves the conversation happier."],
      ["What you'll bring", "Patience, clear writing and a real interest in helping people."],
      ["Benefits", "Shift allowances, a 10% pension contribution and paid volunteering days."],
    ] },

  { id: "mosey-welcomes-its-two-millionth-customer", parent: "/about/press/", kind: "info", name: "Mosey Bank welcomes its two millionth customer",
    intro: "Ten years after opening, Mosey Bank serves two million personal and business customers across the UK.",
    sections: [
      ["A milestone", "The two millionth customer opened a current account in the app in under ten minutes."],
      ["Growing across the UK", "Customer numbers grew by a third last year, led by mortgages and business banking."],
      ["What's next", "The bank plans to open ten more branches in 2027."],
    ] },
  { id: "mosey-launches-a-community-fund", parent: "/about/press/", kind: "info", name: "Mosey Bank launches a £5 million Community Fund",
    intro: "Grants of up to £25,000 for local projects that tackle financial exclusion, chosen with our customers.",
    sections: [
      ["How it works", "Charities and community groups can apply twice a year."],
      ["Customers decide", "Customers vote for the projects in their region."],
      ["Our commitment", "The fund is part of our pledge to give 1% of our profits to communities every year."],
    ] },

  { id: "climate-commitments", parent: "/about/sustainability/", kind: "info", name: "Our climate commitments",
    intro: "Net zero in our own operations by 2030 and across our lending by 2050, with targets for every year in between.",
    sections: [
      ["Our operations", "Every branch and office runs on renewable electricity."],
      ["Our lending", "We are cutting the emissions linked to our mortgages and business lending."],
      ["Green products", "Lower rates for energy-efficient homes and green home improvements."],
    ] },
  { id: "community-fund", parent: "/about/sustainability/", kind: "info", name: "Community Fund",
    intro: "£5 million in grants for local projects that tackle financial exclusion, with customers voting on where the money goes.",
    sections: [
      ["Who can apply", "Registered charities and community groups in the UK."],
      ["Grants up to £25,000", "For projects that help people manage money with confidence."],
      ["The next round", "Applications open in March and September."],
    ] },

  // Legal, at the top level like /locations/
  { id: "legal", parent: "/", kind: "info", name: "Legal",
    intro: "The policies and terms that apply when you use Mosey Bank's website, app and accounts.",
    sections: [] },
  { id: "privacy-notice", parent: "legal", kind: "info", name: "Privacy Notice",
    intro: "How we collect, use and protect your personal data, and the rights you have over it.",
    sections: [
      ["What we collect", "The details you give us, how you use our services, and information from credit reference agencies."],
      ["How we use it", "To run your accounts, prevent fraud, meet our legal duties and improve our services."],
      ["Your rights", "You can ask to see, correct or delete your data, or object to how we use it."],
    ] },
  { id: "cookie-policy", parent: "legal", kind: "info", name: "Cookie Policy",
    intro: "The cookies our website and app use, and what each one does.",
    sections: [
      ["Essential cookies", "Keep you signed in and remember your choices."],
      ["Analytics", "Show us which pages people use, so we can improve them."],
      ["Personalisation and testing", "Let us show content that suits you and try out new designs."],
    ] },
  { id: "terms-and-conditions", parent: "legal", kind: "info", name: "Terms and Conditions",
    intro: "The general terms for Mosey Bank personal and business accounts, and the extra terms for each product.",
    sections: [
      ["General terms", "How we run your account, how we contact you and how we make changes."],
      ["Product terms", "The rates, fees and rules for each account and card."],
      ["Changes", "We give you at least two months' notice of any change that affects you."],
    ] },
  { id: "complaints", parent: "legal", kind: "info", name: "Complaints",
    intro: "We're sorry if we got something wrong. How to complain, what happens next and how long it takes.",
    sections: [
      ["How to complain", "In the app, by phone, in a branch or in writing."],
      ["What happens next", "We aim to resolve complaints within three working days, and always within eight weeks."],
      ["The Financial Ombudsman", "If you're unhappy with our answer, you can take it to the Financial Ombudsman Service for free."],
    ] },
];

/** Labels the seed writes besides the catalog's own copy. */
export const PAGE_TREE_LABELS = {
  keyFeatures: "Key features",
  inThisSection: "In this section",
  infoCta: "Questions? Our team is here to help.",
  productCta: (name: string) => `Ready to get started with ${name}?`,
};

/** The key of a catalog page. */
export const treeKey = (id: string) => stableKey("mb-tree", id);

export function childrenOf(id: string): TreePage[] {
  return PAGE_TREE.filter((p) => p.parent === id);
}

export function isCatalogId(parent: string): boolean {
  return !parent.startsWith("/");
}
