/**
 * The Growth Partner agreements as first written (2026-12-30). These are DRAFTS for Nearest's lawyer to review — the main
 * owner edits and publishes new versions in Admin → Growth Partners → Agreements, and every version is kept forever.
 * key "photo" is optional and never bundled with the required set. "level2" / "level3" are signed only on promotion.
 */
export type DocSeed = { key: string; title: string; required: boolean; body: string };

export const DOCS_VERSION = "2026-12-30";

const P = "Nearest, LLC (\"Nearest\"), 5729 Lebanon Rd #144605, Frisco, Texas 75034";

export const DOC_ORDER = ["agreement", "contractor", "compensation", "attribution", "confidentiality", "privacy", "terms", "indemnification", "liability", "brand", "endorsement", "fraud", "esign", "termination", "tax", "photo"];
export const ADDENDA = ["level2", "level3"];

export const DEFAULT_DOCS: DocSeed[] = [
  { key: "agreement", title: "Growth Partner Agreement", required: true, body: `This Growth Partner Agreement is between ${P} and the person signing below ("Partner").

1. The program. Nearest Founding Growth Partners is a private referral program. Partners introduce beauty, grooming and wellness professionals and customers to Nearest and earn commissions only on genuine completed, paid bookings made by the people they introduce, as described in the Compensation and Commission Agreement.

2. Eligibility. Partner confirms they are at least 18 years old, live in a state Nearest has opened for the program (Texas at launch), and have no other Growth Partner account. The founding program is limited to the number of partners Nearest sets for each state (100 in Texas at launch). Nearest may decline, waitlist or approve any application.

3. No fee, no quota. There is no fee to join, no purchase, no course, no minimum social media following and no required number of referrals. Partner may refer as many genuine professionals and customers as they like.

4. What Partner may do. Share their Nearest referral links and approved materials; describe Nearest honestly; answer basic questions and point people to Nearest's own help pages.

5. What Partner may not do. Make promises about income, clients, bookings, prices or results; collect anyone's payment information, passwords or identification documents; sign people up on their behalf; contact anyone under 18 to recruit them (students under 18 join only through Nearest's own process with a parent or guardian); send bulk, automated or unsolicited messages; or present themselves as an employee, owner or official representative of Nearest.

6. Recruiting other partners. Partner may invite other people to apply with their Growth Partner Invitation Link. No commission or reward of any kind is paid for recruiting partners. Invited people go through the same approval and count toward the state's limit.

7. Other agreements. This Agreement includes the other agreements and policies Partner signs in the Agreement Center. If they conflict, this Agreement controls except for the Compensation and Commission Agreement, which controls on money.

8. Changes. Nearest may update these agreements. A material change to compensation or contract terms is published as a new version, and Partner's new referral activity pauses until Partner reviews and signs it. Earlier signed versions are kept and are not replaced.

9. Governing law. Texas law governs this Agreement. Any dispute will be brought in the state or federal courts serving Collin County, Texas, unless the law requires otherwise.` },

  { key: "contractor", title: "Independent Contractor Agreement", required: true, body: `1. Relationship. Partner is an independent contractor. Nothing in the Growth Partner program makes Partner an employee, agent, joint venturer, franchisee or legal representative of Nearest, LLC.

2. Control. Partner decides when, where and how to share their links, within the rules of the program. Nearest does not set hours, provide equipment or require training.

3. No benefits. Partner is not eligible for wages, overtime, benefits, workers' compensation or unemployment insurance from Nearest.

4. Expenses. Partner pays their own expenses (phone, travel, printing, advertising). Nearest does not reimburse expenses unless it agrees in writing first.

5. Authority. Partner may not sign contracts, make commitments or accept payments for Nearest.

6. Compliance. Partner follows all laws that apply to their activities, including advertising, privacy, anti-spam and endorsement disclosure laws.` },

  { key: "compensation", title: "Compensation and Commission Agreement", required: true, body: `1. Where commissions come from. Commissions are paid from Nearest's booking fee (currently $5 per booking). They are earned only on a booking that is completed and paid, and that includes Nearest's booking fee.

2. Two sides. When a professional Partner referred completes a qualifying booking, Partner earns a professional-side commission. When a customer Partner referred completes a qualifying booking, Partner earns a customer-side commission. If Partner referred both, Partner earns both. A booking may earn one, both, or no commission.

3. Rates. Level 1 — Growth Partner: $0.50 per eligible side ($1.00 maximum per booking). Level 2 — Growth Ambassador: $1.00 per eligible side. Level 3 — Executive Growth Partner: $1.50 per eligible side ($3.00 maximum per booking), the highest level. A referral keeps the rate of the level Partner was at on the day the referral was made; a promotion raises the rate only for referrals made after the promotion date.

4. Earning period. Each referred account earns commissions for 36 months, starting with that account's first qualifying completed paid booking.

5. No commission for: registration alone; recruiting other partners; cancelled, refunded, disputed or charged-back bookings; fraudulent or suspicious activity; self-referrals or referrals of accounts Partner controls; complimentary services or bookings without a booking fee; bookings outside the earning period; or accounts already credited to another person.

6. Pending, available and paid. A commission is pending for 14 days after the booking completes, then becomes available. If the booking is later refunded, disputed or found ineligible, the commission is reversed; if it was already paid, the amount is taken from future commissions.

7. Payouts. Available balances of $25 or more are scheduled for payout on the 15th of each month to Partner's connected payout account. Smaller balances carry forward. Nearest may hold payouts while a payout account is being verified, during a review, or as the Fraud Prevention policy allows.

8. Promotion. Level 2 and Level 3 require the partnership time and monthly results shown in the Partner dashboard, Nearest's approval (and, for Level 3, a profitability review) and a signed updated agreement.

9. No guaranteed income. Commissions depend entirely on genuine bookings. Nearest does not promise any amount of income.` },

  { key: "attribution", title: "Referral Attribution Policy", required: true, body: `1. How credit works. A person is credited to Partner when they open one of Partner's Nearest referral links and then create their Nearest account on the same device within 30 days.

2. First credit stays. Each account can be credited to only one person, once. If someone was already credited to another partner, a Nearest sales ambassador or a Nearest owner's link, that credit stays and Partner's link does not replace it.

3. Locked. Credit is recorded when the account is created and cannot be changed by Partner, the referred person or another partner. Nearest may correct a credit only to fix an error or fraud, and records every change.

4. Self-referrals. Partner's own accounts, accounts Partner controls, and accounts sharing Partner's email or phone number are never credited.

5. Verification. Professionals count as verified after Nearest verifies their identity and approves their profile. Students count as verified after Nearest verifies they are a student. Activated means the professional is live and bookable.

6. Privacy. Partner sees counts and booking reference numbers only — never the referred person's contact details, date of birth, address, school records or identification documents.` },

  { key: "confidentiality", title: "Confidentiality Agreement", required: true, body: `1. Confidential information. Anything Nearest shares with partners that is not public — including commission rates and plans, partner counts, business results, unreleased features, materials marked confidential and any information about users — is confidential.

2. Use. Partner uses confidential information only to take part in the program and does not share it, post it or use it for anyone else.

3. Users' information. If Partner ever learns personal information about a Nearest user, Partner keeps it private, does not copy it and does not use it.

4. After the program. These duties continue for three years after the partnership ends, and forever for users' personal information.` },

  { key: "privacy", title: "Partner Privacy Notice", required: true, body: `1. What Nearest collects from Partner: legal name, display name, email, mobile number, date of birth, city, state and ZIP, profile photo, optional social links and website, agreement signatures with their date, time, internet address and device, link activity and commission records.

2. Why: to verify eligibility, prevent duplicate and fraudulent accounts, track referrals, calculate commissions, make payouts, keep legal records and contact Partner about the program.

3. Payment details. Bank and card details are entered with Stripe, Nearest's payment provider. Nearest never stores full bank account or card numbers. Tax information is collected by Stripe through its secure onboarding.

4. Photo. Partner's photo is private and used to identify Partner. It is shown publicly only if Partner separately agrees in the Photograph and Promotional Usage Consent.

5. Sharing. Nearest shares Partner's information only with service providers that help run the program (for example, payments and email), when the law requires it, or to protect users and Nearest.

6. Nearest's full Privacy Policy at usenearest.com/privacy also applies.` },

  { key: "terms", title: "Growth Partner Program Terms and Conditions", required: true, body: `1. Program rules. Partner follows the Growth Partner Agreement, these Terms and the policies in the Agreement Center, and Nearest's general Terms at usenearest.com/terms.

2. Accounts. One partner account per person. Partner keeps their sign-in private and is responsible for activity on their account.

3. Links. Referral links belong to Nearest and may be turned off if the partnership is suspended or ends, or while an updated agreement waits for Partner's signature.

4. Program changes. Nearest may change, pause or end the program, the materials or the dashboard. Commissions already earned under a signed agreement are honored as that agreement says.

5. Communications. Nearest contacts partners by email and in the Partner dashboard. Nearest does not send text messages.` },

  { key: "indemnification", title: "Indemnification Agreement", required: true, body: `Partner will defend, indemnify and hold harmless Nearest, LLC and its owners, team and service providers from claims, losses, fines and reasonable legal fees that come from: Partner breaking these agreements or the law; statements Partner made about Nearest that Nearest did not approve; Partner's advertising or messages; or Partner's own services, if Partner is also a professional. Nearest will tell Partner about a claim and may choose its own lawyers.` },

  { key: "liability", title: "Limitation of Liability", required: true, body: `1. As is. The program, dashboard, links and materials are provided as is, without promises that they will always be available or error free.

2. Limit. To the fullest extent the law allows, Nearest is not liable for indirect, incidental, special or lost-profit damages, and Nearest's total liability to Partner for any claim about the program is limited to the commissions owed to Partner and not yet paid.

3. Tracking. Nearest uses reasonable care to track referrals, but links can fail to record (for example, when a person clears their browser or uses another device). Nearest's records decide credit, and Partner may ask Nearest to review a specific case.` },

  { key: "brand", title: "Marketing and Brand Usage Agreement", required: true, body: `1. License. Nearest gives Partner a limited, revocable, non-transferable permission to use the Nearest name, logo and approved materials only to share their referral links during the partnership.

2. Rules. Use the materials as provided. Do not change the logo, make your own logos, or create websites, social accounts, apps or ads that look like Nearest's own. Do not buy ads using the Nearest name or bid on "Nearest" search terms without Nearest's written approval.

3. Accuracy. Describe Nearest as a booking platform for verified students and beauty, grooming and wellness professionals. Do not state prices, fees, rewards or availability that Nearest has not published.

4. Ending. When the partnership ends, stop using the Nearest name and materials.` },

  { key: "endorsement", title: "Paid Endorsement Disclosure Policy", required: true, body: `Partner earns commissions, so every post, video, story, message or page where Partner recommends Nearest must clearly say so — for example "#ad", "#NearestPartner" or "I earn a commission when you book through my link." The disclosure must be easy to see (at the start of a caption or on the video itself), not hidden in a list of hashtags. Partner only shares honest opinions and never posts fake reviews, testimonials or results. This follows the U.S. Federal Trade Commission's Endorsement Guides.` },

  { key: "fraud", title: "Fraud Prevention and Prohibited Activities Policy", required: true, body: `Prohibited: creating or encouraging fake, duplicate or self-made accounts; paying or rewarding people to sign up or book (unless Nearest approves the promotion in writing); booking services that don't really happen; using bots, scripts or link-click schemes; spam; misleading claims; using someone else's identity; and trying to change who gets credit for a referral.

Nearest may review any activity. During a review Nearest may hold commissions and payouts. Commissions from prohibited activity are reversed, and Nearest may suspend or end the partnership, keep unpaid commissions connected to the activity, and recover amounts already paid.` },

  { key: "esign", title: "Electronic Signature Consent", required: true, body: `Partner agrees to sign these agreements electronically and to receive them, and any updates, electronically. Partner's drawn signature and typed legal name are their legal signature, the same as signing on paper, under the U.S. E-SIGN Act and the Texas Uniform Electronic Transactions Act. Nearest records the date and time, the version signed, Partner's sign-in, internet address and device for each signature. Partner can open, download and print every signed agreement in the Agreement Center at any time, and may ask for a paper copy at support@usenearest.com. Partner may withdraw consent to electronic records by emailing support@usenearest.com, which ends their participation in the program.` },

  { key: "termination", title: "Partnership Termination Policy", required: true, body: `1. By Partner. Partner may end the partnership at any time from the dashboard or by email.

2. By Nearest. Nearest may suspend or end a partnership for breaking the agreements, fraud, inactivity combined with a program change, or if the program ends.

3. Suspension. While suspended, links are off and payouts are held during the review.

4. After it ends. Links stop crediting new accounts. Commissions already earned from qualifying bookings before the end date are paid as the Compensation Agreement says, except commissions connected to fraud or a serious breach, which may be kept. No new commissions are earned after the end date.` },

  { key: "tax", title: "Payout and Tax Responsibilities", required: true, body: `1. Payout account. Partner connects a payout account through Stripe before any payout. Stripe verifies identity and collects tax information (such as a Social Security or Taxpayer Identification Number). Nearest never sees or stores full bank, card or tax ID numbers.

2. Taxes. Partner is responsible for all taxes on their commissions. Nearest or its payment provider may issue a Form 1099 as the law requires.

3. Accuracy. Partner keeps their payout and tax information correct. Payouts that fail because of wrong information are retried after Partner fixes it; Nearest is not responsible for delays caused by incorrect information.

4. Corrections. Nearest may correct payout errors, including taking back overpayments from future commissions.` },

  { key: "photo", title: "Photograph and Promotional Usage Consent (optional)", required: false, body: `This consent is optional and separate from the partnership agreements. Saying no never affects Partner's application, approval, links or commissions.

By agreeing, Partner allows Nearest to show Partner's profile photo and display name in Nearest's partner promotions, website and social media. Partner may withdraw this consent at any time in the dashboard; Nearest will stop new uses within a reasonable time but does not have to remove content already published.` },

  { key: "level2", title: "Growth Ambassador Compensation Addendum (Level 2)", required: false, body: `This addendum updates Partner's compensation after Nearest approved Partner's promotion to Level 2 — Growth Ambassador.

1. New rate. Referrals made on or after the date Partner signs this addendum earn $1.00 per eligible side.
2. Existing referrals keep their original rate and earning period.
3. Everything else in the Growth Partner agreements stays the same.` },

  { key: "level3", title: "Executive Growth Partner Compensation Addendum (Level 3)", required: false, body: `This addendum updates Partner's compensation after Nearest approved Partner's promotion to Level 3 — Executive Growth Partner, following Nearest's profitability review.

1. New rate. Referrals made on or after the date Partner signs this addendum earn $1.50 per eligible side ($3.00 maximum per booking). Level 3 is the highest level.
2. Existing referrals keep their original rate and earning period.
3. Everything else in the Growth Partner agreements stays the same.` },
];
