# HunchLabs — User-base Growth & Marketing Strategy (Plan 03)

| | |
|---|---|
| **File** | `docs/plans/03-growth-marketing-strategy.md` |
| **Version** | 1.2 (round 3: joint release policy, joint numbers and dated P scenarios from Plans 01 §13A and 02 §13.3. Rounds 2–3 change log in §17) |
| **Date** | 23 December 2026 |
| **Scope** | Go-to-market and user-base growth for both sides (sellers/makers and buyers) of the pre-order concept |
| **Companion plans** | Plan 01 (Agent 1: users, auth, consent, hosting); Plan 02 (Agent 2: organisations, products, batches, pre-orders, payments, dispatch, moderation) |
| **Status** | Recommendations for founder decision (§14). Numbers are sourced (URL, accessed 2026-12-23) or labelled **estimate**. Not legal advice (§10). |
| **Supersedes for GTM** | The research-platform go-to-market in `docs/product/roadmap.md` / `pricing-model.md`. Those docs are unchanged; §2.3 lists what still transfers. |

---

## 0. Executive summary

**Strategy at a glance.**

- **Beachhead:** HunchLabs wins first with audience-rich, capital-poor makers of **shelf-stable packaged food & beverages in one launch city**. They already sell on Instagram/WhatsApp and are stuck at their first co-packer or packaging MOQ (₹50k–₹5L up front). Apparel drops are a two-slot hedge.
- **Seller-first:** each seller brings their own buyers. In crowdfunding, the creator's network drives early demand, and no buyer will visit an empty platform. We capture every buyer (follow-maker, next-batch alerts, with consent) so the buyer side compounds as a by-product.
- **The offer:** "Pre-sell your first batch before you make it". Free until the batch fills, then a 6% all-in fee on the orders you dispatch. **Cash before cost, bounded:** when the goal is met, a first-time maker can draw up to 30% of it to pay their supplier against a verified order. The rest comes at dispatch (60%) and after delivery (10%). Automatic refund if the batch doesn't fill, plus HunchLabs Buyer Protection on the advanced share. Every number is rendered from the batch's own terms (§3.6).
- **Timeline:** two tracks. Track A (no money: waitlist, interviews, partners, interest lists) starts now. Track B (live money) starts at **P**, the first held-money batch. P is the latest of four dates: a payment provider's written hold approval (by Fri 22 Jan), Plan 02's pilot cut (≈45 engineer-days), Plan 01's phone-OTP cut (27 Jan with E3 + E4) and the lawyer's sign-off (5 Feb). Early **Mon 15 Feb 2027** with two commerce engineers; base **Mon 15 Mar 2027** with one. In the late case, seller-collected reservations (D3(c)) run from 15 Feb and held money waits for escrow or a PA, around April–May (§7.0).
- **Top three channels:**
  1. Founder-led outreach, including flea markets.
  2. Maker/D2C communities plus incubator and government cohorts.
  3. Packaging and co-packer partners, multiplied by seller referrals.
- **North star:** **filled batches per month**, with guardrails on on-time dispatch and refund SLA.
- **Language:** "Assured Batch Capital" is retired. It reads like an assured-return investment product. The public term is "batch goal".

| Item | Answer | Section |
|---|---|---|
| Seller ICP | S1 graduating home kitchens + S2 small brands launching SKU #2, in shelf-stable food & beverage; S3 apparel drops as hedge | §1.3–1.4 |
| Buyer persona | B1 loyal follower (≈80% at launch): supports the maker, early-batch price, first in line; needs to trust the refund | §1.5 |
| Which side first | Seller-first (validated), with an audience-size filter and buyer capture from day 1 | §4.1 |
| First 10 / 50 / 200 sellers | Concierge Founding Makers → assisted beta via referrals, communities, partners → self-serve via SEO and partners | §4.3 |
| Top 3 channels | Founder-led outreach + flea markets; communities + incubators/government cohorts; supplier partners + referrals | §5.1 |
| Pricing | ₹0 to launch; 6% all-in success fee + GST on dispatched value (= Plan 02 D-3); no buyer fee; Founding Makers 0% | §6 |
| North star | Filled batches / month (≥20 buyers, goal ≥₹25k) | §8.1 |
| Targets (est.) | Pre-money, by go/no-go (Fri 12 Feb): 30 interviews, 6–10 Founding Makers signed, a provider decision by 22 Jan. Track B by P+16: 10–14 batches launched, 6–8 filled, ₹4–7L filled GMV, 400–600 buyers, 3 case studies | §7.2.3 |
| Budget | Lean-A ₹30k/month before money; Lean-B ₹50k/month from P−2 to the pilot gate; moderate ₹2.5L/month only after | §11 |
| Kill / pivot review | Pre-money rows at go/no-go (12 Feb) and W13; Track B rows at P+16; all against §12.2 | §12 |
| Founder decisions | 17 items, each with a recommendation; D3, D4, D8, D9, D10 and D17 are joint with Plan 02 | §14 |

**This week (28 Dec 2026 – 3 Jan 2027):**

- Decide D1–D6 and D15. D15 is staffing: hire or contract a second commerce engineer, E3 (identity/platform) and E4 (DevOps, ~3 weeks), all from Mon 4 Jan.
- Start the founder tasks that gate P:
  - DLT Principal Entity on 28 Dec (templates needed ~22 Jan);
  - domain and Workspace;
  - Razorpay Route + PayU + Cashfree applications (decision Fri 22 Jan);
  - engage a lawyer (pilot sign-off by Fri 5 Feb);
  - name the grievance and nodal officers.
- E1 starts the copy rewrite (§3.5, §3.6, §13). The waitlist starts as an interim hosted form; the product version ships around 15 Jan (Plan 01 §13A P0-18).
- F1 builds the 150-maker target list and books the first 15 interviews (§7.5).

---

## 1. Market & ICP

### 1.1 The market in numbers (sourced; accessed 2026-12-23)

| Fact | Value | Source | Confidence |
|---|---|---|---|
| India e-retail GMV, 2025 | US$65–66B, growing 19–21%; 290–300M online shoppers; Tier-2+ ≈ half of new orders | [Bain & Flipkart, How India Shops Online 2026](https://www.bain.com/insights/how-india-shops-online-2026/) | On page |
| D2C market size | Inc42: ~US$65B GMV (2026) → ~US$310B by 2031. Redseer (2023): US$30–35B by 2027. **Definitions differ by 2–6×**; cite with definition. | [Inc42 D2C 3.0](https://inc42.com/features/d2c-3-0-the-new-rules-of-indias-d2c-economy/), [Business Standard/Redseer](https://business-standard.com/companies/news/indian-d2c-market-is-projected-to-grow-to-35-billion-gmv-redseer-123100600905_1.html) | On page / secondary |
| Number of D2C brands | ~9,000 (Redseer 2023) vs ">50K" (Inc42 2025) vs 200–250K projected (Bain via Statista). **No reliable count.** | [ClickPost summary](https://www.clickpost.ai/blog/india-d2c-statistics), [Inc42 FAST42](https://inc42.com/startups/fast42-2025-unveiling-the-list-of-indias-fastest-growing-d2c-brands) | Secondary, conflicting |
| Active online-shipping SME merchants (best proxy for "small brands that ship") | Shiprocket: 2,14,769 active merchants in FY26 | [Groww IPO summary of Shiprocket prospectus](https://groww.in/ipo/shiprocket-ipo) | Secondary |
| Shopify stores in India | ~1.29 lakh live stores (Store Leads, Dec 2026); other trackers 0.9–4.2 lakh | [Store Leads](https://storeleads.app/reports/shopify/IN/top-stores) | On page; storefronts, not merchants |
| MSMEs (Udyam + Udyam Assist) | 10.51 crore registrations; 99.4% micro; ~37.8% women-led | [udyamregistration.gov.in](https://udyamregistration.gov.in/) (live counter), [AngelOne/PIB](https://www.angelone.in/news/economy/msme-registrations-on-udyam-platforms-cross-100-million-women-led-businesses-account-for-37-8) | On page / secondary |
| Food businesses with FSSAI authorisation | 54.01 lakh basic registrations, 11.12 lakh state licences, 78,102 central licences (30 Jun 2025) | FSSAI 47th Food Authority minutes (figures via snippet; PDF not machine-readable) | Secondary — verify |
| Micro food enterprises formalising | PMFME: >2 lakh enterprises with loans sanctioned; 80 common incubation centres approved (32 running) | [News on AIR, Jul 2026](https://newsonair.gov.in/pmfme-scheme-sanctions-loans-to-over-two-lakh-micro-food-processing-enterprises-says-union-minister-chirag-paswan/) | On page |
| Reach of our sharing channels | Instagram ad reach 515M; 87.7% of internet users 16+ use WhatsApp monthly; 1.04B internet users | [DataReportal Digital 2027 India](https://datareportal.com/reports/digital-2027-india) | On page |
| UPI | 24.72B transactions (₹31.13 lakh cr) in Nov 2026 | [Inc42 citing NPCI](https://inc42.com/buzz/upi-transactions-fall-2-9-mom-to-24-72-bn-in-november/) | On page |
| D2C funding squeeze (why first batches are self-funded) | US$1.6B (2022 peak) → US$824M (2024) → US$898M (2025); seed/early = 70% of 2025 value | [Indian Television/Tracxn](https://indiantelevision.com/mam/indias-d2c-sector-draws-nearly-6-billion-as-exits-gather-pace/) | On page; other Tracxn cuts differ slightly |
| MSME credit gap | ~₹30 lakh cr (24% of demand); women-owned firms 35% gap vs 20% male-owned | [Tribune/SIDBI-Crisil, May 2025](https://www.tribuneindia.com/news/business/indias-msmes-face-credit-gap-of-rs-30-lakh-crore-women-owned-businesses-see-highest-shortfall-report) | On page |

### 1.2 Seller pain: first-batch MOQs and cash (vendor-published ranges; estimates where noted)

| Category | Typical first-batch MOQ | Indicative cash needed | Source |
|---|---|---|---|
| Cosmetics / skincare (third-party manufacturing) | 1,000 units most common (500–5,000); e.g. face wash 100 ml ₹70/pc at MOQ 1,000 | ₹0.4–1.5 lakh before packaging (estimate) | [IndiaMART listings](https://dir.indiamart.com/vasai/cosmetic-third-party-manufacturing.html), [IndiaMART private label](https://m.indiamart.com/impcat/private-labeling-services.html) |
| Snacks co-packing | 500–2,000 kg at ₹180–320/kg; + ₹30k–1L packaging design. Some offer 25 kg runs. | ₹1–6 lakh | [Foodsure](https://foodsure.co.in/blog/contract-manufacturing-of-healthy-snacks/) (single vendor), [YourBrandFoods](https://yourbrandfoods-website.pages.dev/ready_to_cook_protein_snacks) |
| Printed pouches | Gravure 5,000–20,000 + ₹8–25k cylinder per design. Digital 500–2,000 at ₹3–5/pc. | Gravure ₹30k–1L upfront; digital ₹1.5–10k | [EzPac](https://ezpac.in/blogs/news/custom-printed-stand-up-ziplock-pouch-india), [IndiaMART pouches](https://m.indiamart.com/impcat/printed-pouches.html) |
| Apparel (private label) | 50–300 pcs per style; ~50 per size at some mills | ₹30k–3 lakh (estimate) | [Fabriclore](https://fabriclore.com/pages/readymade-garments-manufacturers-in-india), [Apparel Resources](https://apparelresources.com/business-news/manufacturing/companies-addressing-smaller-order-quantities-innovative-ways) |

**The pain in one line:** a maker must pay ₹50k–₹5L up front for a run sized by the supplier, not by demand, with funding scarce (D2C seed money is concentrated in a few brands) and credit tight (MSME gap 24%; 35% for women-owned firms). No survey quantifies dead stock for first batches; **treat "dead stock" as an interview hypothesis to confirm** (§7.5).

### 1.3 ICP scoring and the beachhead

Each segment is scored 1–5 per criterion (5 = best for HunchLabs now). Scores are reasoned judgements, not survey results.

| Segment | MOQ/cash pain | Already has an audience | Filled→dispatch speed | Regulatory simplicity | Ticket vs fees | Repeat batches | Low dispute/returns | Reachable in clusters | **Total /40** |
|---|---|---|---|---|---|---|---|---|---|
| **A. Shelf-stable packaged food & beverage** (snacks, millet/makhana, granola, spreads, coffee/tea, sauces, pickles, festive sweets with shelf life) | 4 | 4 | 5 (1–3 wks) | 3 (FSSAI mandatory but verifiable) | 3 (₹300–1,000) | 5 | 4 | 5 | **33** |
| **B. Fashion / streetwear / merch drops** | 4 | 5 | 4 (2–4 wks) | 5 | 4 (₹1,000–3,000) | 4 | 2 (size exchanges) | 4 | **32** |
| C. Fresh home-kitchen food (cakes, meals) | 2 (low MOQ; WhatsApp works fine) | 5 | 5 | 3 | 2 | 5 | 3 | 5 | 30 |
| D. Personal care / cosmetics | 5 | 4 | 2 (4–8 wks + stability) | 2 (Cosmetics Rules, claims risk) | 3 | 4 | 3 | 3 | 26 |
| E. Home goods / artisan | 3 | 3 | 3 | 4 | 4 | 2 | 3 | 3 | 25 |
| F. Hardware / kits; B2B wholesale | 5 | 2 | 1 (months) | 1 (BIS etc.) | 5 | 2 | 2 | 1 | 19 |

**Decision (D2):**

- **Beachhead:** segment A in one launch city. Food must be **shelf-stable packaged food with a declared ambient shelf life of ≥90 days** (Plan 02 §4.1). Chilled products such as most cold brew are out.
This is the joint category answer with Plan 02 (P-10, D-9; D8 here).

- **Pilot slots for B:** up to 2 of the 10 Founding Maker slots go to apparel drops (B), as a hedge. They can launch in wave 1. If HunchLabs' own FSSAI licence question (Plan 02 §13.3) is still open at P, the apparel slots go first.
- **E (home goods, non-electrical):** added at **public beta**, not in the pilot.
- **Personal care (D):** from **Q2 2027 at the earliest**, once Cosmetics licence (COS-8) verification exists.
- **Hardware/kits (F) and B2B wholesale:** not in 2027.
- **Apps/SaaS and consumer services:** out, because there is no physical batch.
- **C is a feeder, not a target.** Home kitchens graduating to packaged products are exactly segment A's pipeline.

Rationale:

- A has the fastest proof cycle: filled → dispatched in ~4–7 weeks, so case studies exist by ~P+10.
- A has dense acquisition clusters: flea markets, home-baker groups, PMFME incubation centres.
- The existing site templates (makhana, millet chips, cold brew) already speak to it.

Rejected alternatives:

- **"All categories at once"**: no density, no repeatable playbook.
- **"Personal care first"** (highest MOQ pain): 4–8 week production plus claims regulation means no case study within the pilot.

### 1.4 Seller personas (who to recruit)

| Persona | Profile | Trigger to use HunchLabs | What wins them |
|---|---|---|---|
| **S1 — Graduating home kitchen** (primary) | 25–45. Sells homemade granola/cookies/pickles via Instagram (1–10k followers) and 2–3 WhatsApp groups. Has FSSAI basic registration. | Moving from hand-packed jars to a co-packer run + printed pouches (₹1–3L) | "Pre-sell the run first." Done-for-you page; packaging partner intro |
| **S2 — Small D2C brand launching SKU #2** (primary) | ₹5–50L/yr revenue; 5–50k followers; customer list; already on Shopify/Instagram | New flavour/SKU with a 1,000-unit MOQ they don't want to risk | Pre-order on their own audience; proof for retailers; no subscription |
| **S3 — Drop-culture apparel label** (pilot hedge) | 5–30k followers; already says "pre-order, ships in 3 weeks" in DMs | Next drop of 100–300 pcs | Size-wise goals; auto-refunds; no DM/UPI reconciliation |
| S4 — Creator launching a product (later) | 50k+ followers, no ops | Merch / food / personal-care launch | Full pre-order + dispatch tooling; brand-safe disclosures |

**Consequence of the joint release policy (round 3).** NEW sellers can draw up to 30% of the batch at goal-met. The draw is capped at the verified supplier PO and paid against it. Then 60% comes at dispatch and 10% after the delivery window (Plan 02 P-4, §6.4; §3.6 here).

Example: a ₹90,000 goal gives up to ₹27,000 toward the co-packer or packaging advance. The maker funds the rest of the run until the dispatch payout. That suits:

- **S1 makers with a real supplier quote** (co-packer, printed pouches). Home kitchens buying raw material at retail have no PO to verify, so they get 0% at fill.
- **S2**, who has revenue;
- **S3**, whose runs are 50–300 pieces.

Interview question Q8 (§7.5) measures how many shortlisted makers can fund the remaining ~70% of production, and §12.2 turns the answer into a decision.

### 1.5 Buyer personas and why they pre-order

| Persona | Share at launch (est.) | Why they pre-order | What stops them | What we must show |
|---|---|---|---|---|
| **B1 — Loyal follower** | ~80% | Supporting a maker they know. 58% of surveyed Indians say they prefer buying mainly from local/small businesses ([Rukam Capital/YouGov 2025](https://india.entrepreneur.com/news-and-trends/majority-of-indians-now-prefer-to-buy-desi-brands-report/497565); VC-commissioned). Also early-batch price, being first. | Waiting weeks; refund doubt (51% of LocalCircles respondents struggled to get refunds in 2025 — [summary](https://lapaasvoice.com/online-refund-problems-double-51-of-indian-shoppers-struggle-with-returns/), secondary) | Refund rule above the fold, automatic refund, verified maker, ships-by date |
| **B2 — Gifting planner** | ~10% | Festive/occasion gifts locked in early at a lower price | Delivery-date risk | Firm dispatch date before the festival; gift option |
| **B3 — Early adopter / foodie** | ~10% → grows with discovery | Novelty, limited first batch, story to share | Unknown maker | Maker story, reviews from earlier batches, track record |

**Prepaid is the hurdle we're asking buyers to clear.**

- Only ~41% of Indian e-commerce orders were prepaid in 2025, up from 32% the year before ([ClickPost via Social Samosa](https://www.socialsamosa.com/report/prepaid-e-commerce-orders-rise-10958917)).
- Prepaid D2C orders return-to-origin ~5% versus ~37.5% for COD ([ClickPost RTO data](https://www.clickpost.ai/blog/ecommerce-rto-statistics-india), vendor data). That's a strong seller-side argument for pre-orders: prepaid, committed demand.
- Our buyer is mostly B1 (warm, trusting the maker). The trust job is **"trust the refund"**, not "trust a stranger".

### 1.6 Size of the opportunity (bottom-up; ESTIMATES)

```text
Serviceable sellers (SAM):
  ~2.1 lakh active online-shipping SME merchants (Shiprocket proxy)
  × ~35% in our four physical categories (estimate)
  ≈ 75,000 small brands, plus graduating home-food makers (not counted)
Batches per seller per year that need an MOQ commitment:  2–3   (estimate)
Average batch value:                                     ₹1–2L (MOQ table, §1.2)
→ Annual "first/next batch" spend in SAM ≈ ₹1,500–4,500 cr   (estimate)
If 10–20% of it were pre-sold through a threshold pre-order ≈ ₹150–900 cr GMV
At a 6–8% take rate → revenue pool ≈ ₹9–70 cr/yr               (estimate)

3-year obtainable (SOM): 3,000 active sellers × 2.5 filled batches × ₹1.2L
  ≈ ₹90 cr filled GMV ≈ ₹5.4–7.2 cr revenue/yr                 (estimate)
```

**Implication:** the core first-batch use case is a solid wedge but not, alone, a venture-scale market. Expansion paths to plan for (not to build now):

- Repeat batches for the same sellers (batch #2–#N)
- Festive hamper and gifting pre-orders
- Creator product launches
- Seller-funded discovery and boosts
- Optional working-capital partnerships once filled-batch data exists (lenders would value it) — only via regulated partners

---

## 2. Competition & alternatives

**Headline finding:** we found no live product that lets an Indian seller take INR/UPI pre-orders, hold them against a goal and auto-refund if the goal is missed:

- Kickstarter and Indiegogo don't serve India-based creators.
- Shopify's charge-later pre-orders exclude Indian local payment methods.
- Razorpay and Instamojo "goal" widgets are display-only.

The gap is real. The risk is that it is a gap because demand is thin (the Wishberry lesson below). Our job in Track A and the first 16 weeks of live money is to prove that it isn't.

### 2.1 Alternatives and how we position against each (sources accessed 2026-12-23)

| Alternative | Facts | Where it beats us | Where we win | Our line |
|---|---|---|---|---|
| **Kickstarter** | Creators must be in 25 supported countries; **India is not one** (workaround: a foreign entity). Backers anywhere with an international card. 5% fee + ~3–5% processing; nothing charged if the goal is missed. ([who can use](https://help.kickstarter.com/en-us/articles/16236650-who-can-use-kickstarter), [fees](https://help.kickstarter.com/en-us/articles/16236674-what-are-the-fees)). All-time success rate ~41–42% (Statista Jan 2025, masked; secondary). | Global audience, brand trust, discovery | INR, UPI, Indian seller entity, Indian buyers without international cards, India-scale ticket sizes (₹300–3,000), dispatch tooling | "Kickstarter's all-or-nothing promise, built for UPI and Indian makers." |
| **Indiegogo** | Acquired by Gamefound (July 2025). Since Oct 2025: fixed (all-or-nothing) funding only, Adyen payments ([platform change](https://help.indiegogo.com/article/645-what-changed-with-the-platform-upgrade)). 5% + 3% + 0.20 per transaction ([fees](https://help.indiegogo.com/article/596-fees)). **No INR payout** ([payout currencies](https://help.indiegogo.com/article/671-standard-payout-currencies)). | Same as Kickstarter | Same as above | — |
| **Indian reward crowdfunding** (Wishberry, Catapooolt, Ignite Intent, BitGiving, Fueladream) | Wishberry raised ₹12 cr+ for 400+ creative projects from 19,000+ contributors by Nov 2017, then moved into film financing ([PR Newswire 2017](https://www.prnewswire.com/in/news-releases/wishberry-forays-into-film-financing-660211303.html)); site unreachable on 2026-12-23. Catapooolt's domain no longer resolves; Ignite Intent's domain is for sale; BitGiving and Fueladream status unclear. Only ~1% of Indian businesses had used crowdfunding (Inc42, 2019) ([Inc42 guide](https://inc42.com/fundraising-101/crowdfunding-guide-for-startups-state-of-crowdfunding-in-indian-market/)). | — | See lessons §2.2 | We are **pre-orders for products**, not crowdfunding for projects. |
| **Donation crowdfunding** (Ketto, Milaap) | Ketto: 0% platform fee since Aug 2020 (gateway fees + optional tips) ([Ketto](https://customerhappiness.ketto.org/portal/en/kb/articles/how-does-ketto-s-zero-platform-fee-model-work-7-8-2021)); 7.2M contributors; "user-generated content is probably 99% of what we do"; "UPI changed the game"; trust "takes a decade" ([afaqs, May 2025](https://www.afaqs.com/news/mktg/with-72-mn-donors-ketto-aims-to-take-crowdfunding-to-tier-2-and-beyond-9315885)). Milaap: 0% platform fee, ₹2,117 cr raised ([Milaap](https://pages.milaap.org/about-us)). | Habit of sharing a fundraising link on WhatsApp; scale | Different job (charity vs. purchase). Their growth loop (creator shares → network gives) is the same as ours. | Borrow the loop, not the language: no "donate/support/fund" CTAs. Buyers **buy**. |
| **Shopify + pre-order apps** | Shopify India Basic ₹1,499/mo (yearly) or ₹1,994/mo, +2% for third-party gateways ([pricing](https://www.shopify.com/in/pricing)). **Charge-later pre-orders work only with Shopify Payments/PayPal/Adyen/Stripe; "Customers can't use local payment methods for … pre-orders"** ([Shopify dev docs](https://shopify.dev/docs/apps/build/purchase-options/deferred)). PreProduct: free + 5% of pre-order revenue, no goal logic ([app](https://apps.shopify.com/preproduct)). Goal apps (Crowdfunder, Fundlify) display goals but don't enforce them; Fundcap (all-or-nothing) is unavailable. | Full store, SEO, apps; brands already on it | Threshold enforcement + auto-refund with UPI; no monthly fee; trust page buyers recognise | "Keep your Shopify store. Use HunchLabs for the batch you haven't made yet" (G25 embed). |
| **Storefront / payment-link tools** (Dukaan, Instamojo, Razorpay Payment Pages, WhatsApp catalog) | Dukaan free plan 4.99%/order, no pre-order feature ([Dukaan](https://mydukaan.io/)). Instamojo store Lite 5% + ₹3; "goal progress indicator" is display-only ([pricing](https://www.instamojo.com/pricing/)). Razorpay standard 2% + GST; Payment Pages +0.2%; goal tracker is display-only, no hold/refund ([pricing](https://razorpay.com/pricing/), [goal tracker](https://razorpay.com/docs/payments/payment-pages/goal-tracker.md)). WhatsApp is adding in-chat UPI ([Meta, May 2026](https://about.fb.com/news/2026/05/introducing-business-ai-on-whatsapp-for-small-businesses-in-india/)). | Cheap and familiar | Goal logic, refunds, batch ops, trust | "Payment links collect money. HunchLabs gives it back if the batch doesn't fill." |
| **Manual WhatsApp + UPI + Google Sheet** | The default for home bakers and small brands (DM/WhatsApp orders; reconciliation pain) ([The News Minute](https://www.thenewsminute.com/article/these-bengalureans-have-turned-their-passion-baking-home-businesses-130738)). Instagram prepay-and-vanish fraud makes buyers wary ([Open](https://openthemagazine.com/india/quick-take-delhi-police-bust-fake-instagram-shopping-and-amazon-delivery-fraud-seven-things-to-know)). | Free; zero setup | Buyer trust (verified maker + auto refund); no reconciliation; real progress bar drives urgency; dispatch list | **Our real competitor.** "Stop chasing UPI screenshots." |
| **Instagram "drops"** | Drop culture works for brands with existing heat (e.g., Comet: 450 pairs in 45 seconds) ([ThePrint](https://theprint.in/health/move-over-)); small runs, no restocks ([Esquire India](https://www.esquireindia.co.in/amp/story/style/just-landed/limited-edition-is-the-new-gold-standard)). | Hype for established labels | Small labels can't risk unsold stock; we make the drop only if it sells | "A drop with a safety net." |
| **Marketplaces & quick commerce** | Amazon: zero referral fee under ₹1,000 from 16 Mar 2026 ([Amazon](https://press.aboutamazon.com/in/2026/3/amazon-announces-zero-referral-fees-on-over-12-5-crore-products-sellers-to-save-up-to-70-in-fees)). Flipkart: zero commission under ₹1,000 and on all fashion ([Flipkart](https://stories.flipkart.com/announcement/flipkart-expands-zero-commission-across-fashion-empowering-sellers-and-accelerating-the-growth-of-india-s-fashion-ecosystem)). Myntra "Rising Stars" zero commission (secondary). Blinkit ~2–18% + reported ₹25k/SKU ad deposit (unverified). **All need stock on hand.** | Massive demand | They need inventory; we come before inventory | "Prove demand on HunchLabs, then list on marketplaces with confidence." Complement, not rival. |
| **Group buying / social commerce** (DealShare, CityMall, Meesho) | DealShare: unicorn in 2022, online sales now "next to zero", seeking a buyer at a 95%+ discount; gross margin ~5–6% ([Inc42, Sep 2026](https://inc42.com/features/dealshare-hunts-for-one-last-deal-will-it-find-any-takers/)). CityMall pivoted to groceries. | — | — | Lesson: don't subsidise buyers to buy discounted goods (§2.2). |
| **Revenue-based financing** (Velocity, GetVantage, Klub) | Needs revenue history, e.g. ≥₹5L/month online revenue (Velocity) ([Inc42](https://inc42.com/startups/how-this-fintech-startup-is-adding-velocity-to-indias-d2c-brands)); GetVantage "400+ D2C brands" ([site](https://getvantage.co/)). | Larger cheques for proven brands | Works before revenue exists; non-dilutive and debt-free because buyers are buying | Future partner: filled-batch history as underwriting data (via regulated partners only). |
| **Friends/family money, personal loans, supplier credit** | The true default for first batches | Familiar | No repayment; demand proven first | "Don't borrow for stock nobody has bought yet." |

### 2.2 Lessons applied

| Lesson | Evidence | What we do |
|---|---|---|
| Generalist reward crowdfunding didn't stick in India | Wishberry drifted to film finance; Catapooolt and Ignite Intent are dead | Stay narrow (physical first batches, two categories). Measure dispatched orders, not campaigns. Avoid the word "crowdfunding" in the product. |
| Creators bring the crowd | Ketto "99% UGC"; Kickstarter says most initial funding comes from creators' networks ([Kickstarter help](https://help.kickstarter.com/en-us/articles/16236651-where-do-backers-come-from)); Indiegogo's 2013 "thirds" rule: own network → friends of network → platform ([TechCrunch](https://techcrunch.com/?p=907684), dated) | Seller-first; launch kit; share loops (§4) |
| Early momentum predicts success | Indiegogo (2013): reaching 25% in week 1 → ~5× more likely to succeed (same source, dated). Mollick: projects "succeed by small margins or fail by large amounts". | Interest list before launch. Aim for 25–30% on day 1–3 from the interest list. At-risk interventions at mid-point. |
| Delivery is where trust breaks | Mollick: >75% of Kickstarter projects delivered late ([JBV 2014](https://econpapers.repec.org/RePEc:eee:jbvent:v:29:y:2014:i:1:p:1-16)) | Only categories with a short, known production time. Dispatch-date discipline. Tranche release (D4). Public on-time track record. |
| Fee pressure is real | Ketto/Milaap 0%; Amazon/Flipkart 0% commission below ₹1,000 | Charge only on success. Keep the fee justifiable against value (refund engine, trust, no unsold stock) (§6). |
| Subsidised demand is a trap | DealShare | Never pay buyers to buy. Discovery spend only when seller-funded or repeat-driven. |
| Emotive ads draw regulators | Impact Guru court case over ads showing a sick child ([India CSR](https://indiacsr.in/show-cause-notice-to-impact-guru-on-crowdfunding-for-ill-children)) | Factual, specific copy; compliance checklist §10 |

### 2.3 What transfers from the old research-platform docs (`docs/product/roadmap.md`, `pricing-model.md`)

| Old asset | Verdict | How it's used here |
|---|---|---|
| BYOA-first affordability ("a founder with a WhatsApp group should be able to start without buying a panel") | **Transfers fully.** It is now the core growth model. | §4 seller-first |
| No mandatory subscription; charge when value is delivered | **Transfers** | Free until filled; success fee (§6) |
| Price transparency, immutable quote snapshot, no dark patterns or artificial urgency | **Transfers.** It is now also a legal requirement (CCPA 2023). | §6, §10 |
| WTP research: idea-stage founders ₹0–₹499; bootstrapped ₹2,999–9,900 for clear outcomes; early D2C ₹5k–25k per decision | **Partly transfers** as willingness to pay *fixed* fees. Re-validate as % fees in interviews (§7.5 Q6). | §6 pricing tests |
| Founder interview script and "ask for a real commitment, not stated intent" | **Transfers** | §7.5 |
| "Don't promise panel supply before supplier terms exist" | **Transfers** as "don't promise a buyer network before buyers exist" | §13 site copy changes |
| Log manual pilot time and cost | **Transfers** | §7.1 |
| Validation / waitlist / interest tests | **Transfers as a feature**: the interest list (G5) is the old "concept test", now with an economic outcome | §4.4, G5 |
| Panel recruitment, per-response pricing, respondent incentives, survey competitors (Hercules, ProdNet, YouGov), MAS north star | **Does not transfer** | — |
| Roadmap non-goal "product pre-orders, deposits or investment solicitation" | **Superseded** for pre-orders. **Still valid for investment solicitation:** never offer returns, equity or profit share. | §3.4, §10 |

---

## 3. Positioning & messaging

### 3.1 Positioning statements

**Seller (primary).** For Indian makers who already have people asking "when can I buy it?" but not the cash or confidence to place a first production order, HunchLabs is the all-or-nothing pre-order page that lets you **pre-sell a batch before you make it**. You set a batch goal, share one link on WhatsApp and Instagram, and start production only when the goal is met. If it isn't met by the cutoff, every buyer is refunded automatically. Compared with WhatsApp + UPI, buyers trust it and refunds take no manual work. Compared with Kickstarter, it works for an Indian seller in INR with UPI. Compared with a Shopify pre-order app, it holds the money and enforces the goal.

**Buyer.** Get new small-batch products first, at the early-batch price, from makers you follow. The batch is made only if enough people pre-order. If it isn't, you get every rupee back.

### 3.2 Message house

| | Seller pillar | Proof point we must be able to show | Buyer pillar | Proof point |
|---|---|---|---|---|
| 1 | **No dead stock.** Make only what is already sold. | The batch goal covers the MOQ (Plan 02 reviewer check: goal ≥ MOQ × unit cost). Production confirmation is logged. | **Early-batch price.** First-batch buyers pay less than the later price. | The pre-order price and MRP are shown. A "later price" or "was ₹X" claim is used only if it meets the 2026 prior-price rule (lowest price in the prior 30 days). For a product with no price history, that needs counsel sign-off (Plan 02 §14.3-3, L-8). Early-bird tiers state their real limit. |
| 2 | **Cash before cost, bounded.** When the goal is met, draw up to 30% of it to pay your supplier against a verified order. Production starts only after the goal is met, so the run is already sold. | The release terms are rendered from the batch's `releasePolicy` (§3.6; Plan 02 §6.4, §14.3-8). Tranche A is capped at the verified PO amount and approved under maker-checker. | **Full refund if it isn't made.** | The exact refund sentence (§3.6; Plan 02 D-11). If the maker fails after the advance, HunchLabs Buyer Protection covers the advanced share, up to ₹5,000 per pre-order (Plan 02 D-5). |
| 3 | **Proof that persuades.** A filled batch shows co-packers, retailers and lenders real demand. | Batch report / "goal met" certificate page. | **Verified maker.** | KYC, bank, GSTIN/FSSAI badges shown only when actually verified. |
| 4 | **Looks professional, works on WhatsApp.** UPI checkout, auto-refunds, dispatch list. | Batch page, OG card, launch kit. | **You'll know when it ships.** | Dispatch date on the page, plus utility updates on WhatsApp/email. |

### 3.3 Trust story (in this order on every buyer-facing surface)

1. **The rule.** "This batch is made only if pre-orders reach the `{goal}` goal by `{cutoff}`." It is followed by the joint refund sentence, verbatim (Plan 02 §6.7, D-11): "If the batch goal isn't met by {cutoff}, we start a full refund to your original payment method within 24 hours. Your bank usually credits it within 5–7 working days."
   - Funding is decided on capital, not units (Plan 02 P-6). "About N packs" is shown only when every tier has the same per-unit price.
   - "Within 7 days" is retired. Seven working days can be 9–11 calendar days.
   - Legally, every refund must start well inside the 15-day window, after which an unrefunded advance can be deemed a deposit (§10.1). Plan 02 enforces initiation ≤24 h, and credit or escalation ≤15 days.
2. **Where the money sits** (template `{holdSentence}`, chosen by payment path, §3.6):
   - **Route, PayU split or Cashfree:** "Your payment is held by our RBI-regulated payment partner. `{releaseSentence}`" This is Plan 02's D-6 wording, with "if the goal isn't met" in place of "isn't funded" (§10.1 bans "funded" in buyer copy).
   - **Trustee escrow** (Plan 02's beta path): "escrow" may be used.
   - **D3(c) seller-collected reservations:** no hold claim and no Buyer Protection claim. The maker-direct variant in §3.6 applies.
3. **Who the maker is:** verification badges, maker story, past batches (dispatched on time X of Y).
4. **When it ships:** "Ships together between `{estDispatchFrom}` and `{estDispatchBy}`. If it hasn't shipped by `{dispatchDeadline}`, you get a full refund." (Plan 02 D-8: `estDispatchBy` ≤ cutoff + 45 days, 7-day grace; §7.4 non-delivery path.)
5. **Real numbers only:**
   - The progress bar is a server counter of paid, non-cancelled pre-orders, excluding risk-held orders (Plan 02 P-14), with an "updated <time>" stamp.
   - Progress is shown only from 10% or 10 buyers (D11).
   - Interest counts are labelled "interested" and never placed next to the bar (Plan 02 §14.3-3/4).

### 3.4 Naming check: "Assured Batch Capital"

**Verdict: retire it from all public copy.** Three problems:

- **"Assured" + "Capital" is investment language.** Regulators use "assured returns" as the hallmark of unregulated deposit and collective-investment schemes. SEBI investor cautions and the BUDS Act 2019 framing are summarised in §10.1. A buyer could reasonably read "Assured Batch Capital" as "my money is capital in this batch and the return is assured". That's the wrong frame for a product purchase, and it invites scrutiny of exactly the type HunchLabs must avoid.
- **"Capital" and "funded" make buyers sound like investors.** Under the law and in fact, buyers are purchasing goods for future delivery (an advance against supply). Copy should reinforce *purchase*, not *funding*.
- **It is jargon.** "Pre-order value", "whole-order dispatch" and "Batch Capital" appear 60+ times on the current site. Nobody searches for these terms. Indian makers say "pre-order", "MOQ", "first batch" and "drop".

| Current term | Replace with (seller-facing) | Replace with (buyer-facing) | Never use |
|---|---|---|---|
| Assured Batch Capital | **Batch goal** (₹, with units as a helper), e.g. "Batch goal: ₹90,000 (about 200 packs)" | "Made when pre-orders reach ₹90,000" | assured, guaranteed returns, capital, invest/investor, returns, yield, fund (as a verb applied to buyers), backer-as-investor, profit share |
| Batch Capital secured / 100% funded | **Goal met** / "Batch confirmed" | "Batch confirmed — it's being made" | "funded by buyers", "your investment" |
| Pre-order value | Pre-order price | Early-batch price | — |
| Whole-order dispatch | Batch dispatch ("ships together") | "Ships together by 10 Mar" | — |
| Escrow (unqualified) | `{holdSentence}` per provider path (§3.3 #2; Plan 02 D-6) | "Held by our RBI-regulated payment partner; refunded automatically if the goal isn't met" | "bank-guaranteed", "insured" (unless literally true) |
| Verified buyer network / buyer hubs | *(remove until it exists)* | — | Any claim about buyers HunchLabs doesn't have |
| Refund guarantee | Refund policy, stated with specifics from the terms (§3.6) | The joint refund sentence (§3.3 #1), verbatim | "100% guaranteed" without conditions; "within 7 days"; "insured" for Buyer Protection |

Internal code and DB names (`batch`, `batch_goal_minor`, etc.) are Agent 2's call. The only requirement is that **no UI string, email, WhatsApp template or OG image** uses the retired terms.

**Recommended category name:** "**all-or-nothing pre-orders**" (explainer) and "**batch pre-orders**" (short form). "Crowdfunding" can appear in SEO explainers ("like Kickstarter, but for Indian makers") but is not our product label: it carries the investment ambiguity and Wishberry-era baggage (§2).

### 3.5 Copy we recommend (ready to use)

- **Home hero H1:** "Pre-sell your first batch before you make it."
- **Sub-head:** "Set a batch goal, share your pre-order page on WhatsApp and Instagram, and start production only when the goal is met. If it isn't, every buyer gets an automatic refund."
- **Primary CTA:** "Plan my first batch". Pre-launch: "Join the Founding Makers waitlist".
- **Secondary CTA:** "See a sample batch page".
- **Buyer page strapline:** "Small-batch. Made only if it fills. Refunded if it doesn't."
- **Meta title:** "HunchLabs — All-or-nothing pre-orders for Indian makers | Pre-sell your first batch"
- **Meta description:** "Pre-sell your product's first production batch in INR with UPI. Make it only when your batch goal is met. Automatic refunds if it isn't. Built for Indian D2C makers."
- **Pricing line:** "Free until your batch fills. Then 6% all-in, only on the orders you dispatch."
- **Cash-before-cost line** (seller pages; the default row of §3.6): "Up to 30% of your goal, as soon as it's met, to pay your supplier." Footnote: "Against a verified supplier order. The rest is paid when you ship."

### 3.6 Claims rendered from batch terms (rounds 2–3)

The numbers are now joint with Plan 02 (round 3). They are still **templates**, because they live in each batch's immutable terms and differ by tier and payment path. Two rules apply:

1. **Generic surfaces use the generic copy.** These are marketing pages, ads, creator briefs and generic emails.
2. **Batch surfaces fill the fields from that batch's terms** (Plan 02 §5.3, §14.3-8). These are the batch page, OG card, receipt and batch-specific messages.

No growth surface types a number that the terms own. `releasePolicy` = `{advanceBps, advanceRequiresPo, dispatchBps, holdbackBps, buyerProtectionCapMinor}` (Plan 02 §6.4 copy contract).

| Claim | Joint value (Plan 02 round 2) | Batch-surface template | Generic copy |
|---|---|---|---|
| "Cash before cost" | NEW ≤30% at goal-met, ≤ verified supplier PO, maker-checker; then 60% at dispatch, 10% after the delivery window. ESTABLISHED ≤50/40/10 (P-4, D-2, D-4) | `{releaseSentence}` (variants below) | "When your goal is met, draw up to 30% to pay your supplier against a verified order. The rest comes when you ship." |
| Refund | Start ≤24 h; bank credit usually 5–7 working days; credit or escalation ≤15 days (§6.7, D-11) | The joint sentence, verbatim: "If the batch goal isn't met by {cutoff}, we start a full refund to your original payment method within 24 hours. Your bank usually credits it within 5–7 working days." | "Automatic full refund if the batch goal isn't met." |
| New-seller cap | **₹1,50,000** for every NEW seller; ESTABLISHED ₹5L; TRUSTED admin-set ≤₹15L (D-7) | Seller-side only: "Your current limit is ₹`{tierCap}` per batch." | Never on marketing pages. Batch-#1 sizing advice (§4.4) is separate |
| Dispatch window | `estDispatchBy` ≤ cutoff + **45 days**; `dispatchDeadlineAt` = `estDispatchBy` + 7 days (D-8) | "Ships together between `{estDispatchFrom}` and `{estDispatchBy}`. Not shipped by `{dispatchDeadline}`? Full refund." | "Every batch shows its ships-by date before you pay." |
| Holding bound | First payment → dispatch deadline: **≤90 days planned, ≤120 days hard limit** (P-5, D-8) | Not shown. The dates imply it | Not used. Pilot batches follow the tighter guideline in §4.3 #4 |
| Buyer Protection | HunchLabs refunds the released share if the maker fails after goal-met, **up to ₹5,000 per pre-order**. The reserve is a ₹1L founder seed plus 0.5% of filled GMV on Tranche A batches. Pre-orders ≤₹10,000 on advance batches (D-5, §6.4) | Inside `{releaseSentence}` | "Buyer Protection on every advance, up to ₹5,000 per pre-order." Wording is a capped refund commitment, never "insurance" **[LAWYER]** |

**Release-policy variants for `{releaseSentence}`.** One row is chosen per batch from `releasePolicy` and the payment path. The payout calculator (G20) uses the same row. Buyer and seller sentences for the default and 0% rows are Plan 02 §6.4's templates.

| Variant | When it applies | Buyer-facing sentence | Seller-facing sentence | What "cash before cost" means for a first-time maker |
|---|---|---|---|---|
| **Default: ≤30 / 60 / 10, against a verified PO** | Every NEW seller with a verified supplier PO or proforma; held money on Route (or Cashfree with a holdback) | "When the goal is met, the maker can draw up to `{advancePct}`% to pay their supplier against a verified order. The rest is released only when your order ships (`{dispatchPct}`%) and after delivery (`{holdbackPct}`%). If the maker doesn't ship, you get a full refund: the held amount plus HunchLabs Buyer Protection for the rest (up to ₹5,000 per pre-order)." | "When your goal is met you can draw up to `{advancePct}`% (`{advanceAmount}`) to pay your supplier against a verified order. `{dispatchPct}`% comes when you ship, and the last `{holdbackPct}`% after delivery." | **True, and bounded.** Up to 30% of the goal, never more than the PO, arrives as soon as the goal is met. Example: a ₹90,000 goal gives up to ₹27,000 for the co-packer or pouch advance.<br>The maker must upload the supplier's payment receipt within 5 business days, or Tranche B freezes. They fund the rest of production until dispatch.<br>Headline: "Up to 30% of your goal, as soon as it's met, to pay your supplier." |
| **ESTABLISHED ≤50 / 40 / 10** | ≥1 batch delivered on time, grievance <3% | Same template, with `{advancePct}` up to 50 | Same template | Not a first-time maker. "Up to half your goal at goal-met" is used for batch-#2 marketing only |
| **Fallback: 0% at goal-met** (`advanceBps = 0`) | No verifiable PO (e.g. raw material bought at retail), the seller declines the advance, or a path without partial release (PayU unless it confirms in writing, Plan 02 §6.4) | "The maker is paid only when your order ships." | "You're paid when you ship: 90% at handover and 10% after the delivery window (on PayU without partial release, 100% at dispatch)." | **Not true, so don't say it.** The maker gets locked demand and a guaranteed payout on dispatch, and funds the run. Headline: "Sold before you make it" |
| **Fallback: Cashfree quick-turn** (no holdback) | Plan 02's pilot-only path for batches with a window ≤14 days and dispatch ≤21 days after cutoff; the hold expires after 45 days, so there is no Tranche C | Default sentence without the holdback clause: "…the rest is released only when your order ships." | Same, without the holdback | Same as the default |
| **Fallback: D3(c) seller-collected reservation** | Only if no provider confirms holds in writing by Fri 22 Jan. Time-boxed, ≤10 Founding Makers, not for public beta (Plan 02 D-15, §13.3) | "Reserve free now. If reservations reach the goal by `{cutoff}`, you'll get a link to pay `{makerName}` directly within `{paymentWindowHours}` hours. HunchLabs doesn't hold this payment, and Buyer Protection doesn't apply. If the maker cancels or doesn't ship by `{dispatchDeadline}`, the maker must refund you in full, and we track that refund." **[LAWYER]** | "Buyers pay you directly when the goal is met. You owe full refunds within 24 hours of a cancellation or missed deadline." | Fully true: the maker has 100% at payment. But buyers carry all the risk, so no hold, "protected" or Buyer Protection claim appears anywhere. "Reserved (not paid)" is shown apart from any progress bar |
| 60 / 40 (round 1) | **Retired** by both plans | — | — | — |

**Rules:**

- Case studies quote the release policy that batch actually had.
- The pricing page and generic copy describe the default row.
- Changing a variant needs no growth copy edits, only a terms change by Agent 2.

---

## 4. Cold-start & two-sided strategy

### 4.1 Which side first: seller-first, each seller brings their buyers (validated, with two caveats)

**Why seller-first is right**

| Evidence / reasoning | Implication |
|---|---|
| In reward crowdfunding, the creator's own network is the strongest early driver of success. Mollick's study of ~48,500 Kickstarter projects found the size of the founder's social network positively associated with backer numbers ([SSRN 2088298](https://papers.ssrn.com/abstract=2088298), via secondary summaries; accessed 2026-12-23). | Sellers with an audience are the scarce, valuable side. |
| Even on Kickstarter, with millions of browsing backers, platform-sourced pledges are often a minority and the share is disputed. Practitioner estimates range from ~10% to ~50%, and creators report discovery pages delivering only a few percent ([Stonemaier Games](https://stonemaiergames.com/how-do-you-typically-discover-new-crowdfunding-and-preorder-campaigns/), [creator referral breakdown](https://kevfcomicart.blogspot.com/2020/07/kickstarter-where-pledges-came-from.html); anecdotal, accessed 2026-12-23). | A new platform with zero buyers should plan for **~100% seller-sourced demand** at first. |
| Donation crowdfunding in India (Ketto, Milaap) scaled on the same mechanic: the fundraiser shares on WhatsApp to their own network (see §2). | The BYOA mechanic is proven with Indian users and WhatsApp. |
| Buyers have no reason to visit a platform with no live batches. Sellers get value even with zero platform buyers: the hosted page, UPI checkout, auto-refund and dispatch list (the "single-player mode"). | We can win sellers before we have buyers. |

**Caveat 1: we need audience-rich sellers.** A maker with no audience cannot fill a batch on HunchLabs in 2027. A failed batch costs them credibility and costs us payment fees and trust. The seller ICP (§1) is therefore defined by **audience**, not by "first-time-ness". Makers without an audience go on the waitlist to the free "interest list" mode (Feature G5) until they can show demand.

**Caveat 2: we must capture the buyer side as a by-product from day 1.** Every pre-order creates a HunchLabs buyer account (phone-OTP). Every buyer is offered "follow this maker" and "tell me about new first batches" (separate, unticked consent). Every refund or dispatch moment is a re-engagement moment. That way the buyer graph accumulates while sellers do the acquisition ("come for the tool, stay for the network").

### 4.2 The atomic network

Seller acquisition runs online and nationally, but density is built in **one city × one category first**: shelf-stable food & beverage makers in the launch city (D2). Reasons:

- Offline seller acquisition (flea markets, maker meetups) needs density.
- Cross-seller buyer discovery is strongest locally ("made in Bengaluru").
- Case studies and PR are more credible as a local cluster.
- Founders can visit sellers and inspect samples during the concierge phase.
- GST-unregistered makers can only sell intra-state through an e-commerce operator (§10.7), so many first-time makers' buyers are in their own state anyway.

### 4.3 Getting the first 10, 50 and 200 sellers

| Stage | When | Source of sellers | Offer | What we do for them | Exit gate |
|---|---|---|---|---|---|
| **First 10 — "Founding Makers" (concierge)** | Signed in Track A (W2–W3) and kept warm with interest lists. Live in Track B: wave 1 at P (3–5 makers, food plus up to 2 apparel), wave 2 at ~P+4 (§7.1) | Founders' network; Instagram search of makers already posting "pre-order"/"DM to order"; 2 flea markets in the launch city; home-baker/maker WhatsApp & Facebook groups; 1–2 food incubators | 0% fee on first batch (a `SellerFeeCredit`; it costs HunchLabs ≈2.25% of the batch in gateway fees ex-GST, plus leakage; Plan 02 §6.6a); done-for-you batch page, photos/copy help, launch kit; HunchLabs co-promotion (labelled, §10.3) | Founder-run goal sizing call (audience-fit check, §4.4); weekly check-in; manual QA of sample product | ≥6 of 10 launched batches fill; ≥4 dispatched on time by ~P+12; ≥5 agree to a public case study |
| **Next 40 — to 50 (assisted beta)** | Pilot gate (~P+12) → ~P+26 | Referrals from Founding Makers; case-study content; communities and incubator cohorts; packaging / co-packer / contract-manufacturer partners; "Batch Club" maker WhatsApp community | Fee waived on first ₹50k of dispatched value; group onboarding webinar; templates | Self-serve setup + 20-min onboarding call; launch-kit automation | Fill rate ≥50%; ≥30% of new sellers from referral/partner; first batch-#2s |
| **Next 150 — to 200 (scaled self-serve)** | ~P+26 onward | SEO + programmatic pages; partner channel at scale; second category (fashion/merch drops) and second city; light paid retargeting; seller ambassadors | Standard pricing (§6) with referral credits (granted at the referee's first DISPATCHED batch) | Automated lifecycle (email/WhatsApp), office hours, playbooks | CAC per filled seller within LTV/3 (§8.4); ≥10% of committed GMV from platform-sourced buyers |

**Founding Maker eligibility (concierge filter).** All must be true:

1. **Audience:** ≥1,000 engaged followers on one social account, **or** a WhatsApp list/community of ≥200 people, **or** ≥100 past paying customers.
2. **Product ready:** working sample or recipe, costed BOM, and a supplier/co-packer quote for the MOQ.
3. **Goal sizing:** a batch goal of ₹30,000–₹1,50,000. The joint NEW-seller cap is ₹1,50,000 (Plan 02 D-7; D9 here). Within that, the audience-fit rule (§4.4) sets the goal. On advance-taking batches, each pre-order is ≤₹10,000 (Plan 02 §6.4).
4. **Timeline (pilot guideline, tighter than the platform limits):** live window 14–21 days, and `estDispatchBy` ≤ cutoff + 30 days, so case studies arrive sooner. The joint platform limits are cutoff + 45 days plus 7 days' grace, ≤90 days of holding planned and ≤120 days hard (Plan 02 D-8; D10 here). On the Cashfree quick-turn path: window ≤14 days, dispatch ≤21 days after cutoff.
5. **Paperwork:** PAN, bank account; FSSAI registration/licence for food; GSTIN needed for delivery outside the seller's state (D9).
6. **Founder:** responsive on WhatsApp and agrees to a public case study if the batch fills.
7. **Production cash:** a supplier PO or proforma that Ops can verify: supplier GSTIN, amount, delivery date, and a call to the supplier. That unlocks the ≤30% advance. The maker can fund the rest of the run until the dispatch payout, and agrees to upload the supplier's receipt within 5 business days of the advance (Plan 02 §6.4).
8. **No date promise:** the maker accepts that payments open at P, which we announce with 2 weeks' notice (§7.0). They are free to run the batch elsewhere if they can't wait.

### 4.4 Audience-fit rule (built into onboarding and the batch builder)

Do the arithmetic before a seller sets a goal. The site's current headline example (500 packs × ₹490 = ₹2,45,000) needs **500 buyers**, and it is above the ₹1.5L NEW-seller cap, so it is now an ESTABLISHED-seller example (Plan 02 D-7). Typical list-to-backer conversion is low: **1–5%** for email lists per [BackerKit](https://www.backerkit.com/blog/kickstarter-email), and 20–39% only for paid-deposit "VIP" lists in [LaunchBoom's self-reported cases](https://www.launchboom.com/blog/how-to-build-a-pre-launch-email-list-that-is-30x-more-likely-to-buy/) (accessed 2026-12-23). So the 500-pack batch needs a warm reach of roughly 5,000–25,000 people. Most first-time makers don't have that.

```text
suggested_max_goal_units = engaged_reach × expected_conversion
  engaged_reach        = WhatsApp contacts who have bought before
                         + 10% of Instagram followers (story/reel reach)
                         + interest-list sign-ups
  expected_conversion  = 15% for past buyers / interest list
                         5% for warm followers
                         1% for cold
  (ESTIMATES — recalibrate after the first 10 batches)
```

**Rule:** recommend the **smallest viable batch** (digital-print packaging, smallest co-packer run) for batch #1. Recommend opening an interest list for 7–14 days before going live. Aim for ≥1.5× the units needed in interest sign-ups.

### 4.5 How buyer discovery grows beyond each seller's audience

| Mechanism | Phase | How it works | Requirement |
|---|---|---|---|
| Post-purchase share ("help this batch fill") | MVP | Thank-you page and WhatsApp message with share link and live progress | G3, G4 |
| Follow a maker → next-batch alerts | MVP-P: intent captured as consent (G6 "share with this maker" / "new first batches"). MVP-B: follow record (G13). Later: automated alerts. | Buyer opts in at checkout; notified when the maker's next batch opens | G5, G6, G13 |
| "New first batches" digest (email + WhatsApp Channel) | Beta | Weekly curated list of live, verified batches to opted-in buyers | G14 |
| Discovery page ("Drops") by category/city | Beta (when ≥15 live batches) | Ranking = verified + fill velocity + days left, with the ranking parameters published (2026 rule 5(3)(f)). Paid or featured slots are labelled "Sponsored" (Plan 02 §14.3-7) | G15 |
| Cross-seller recommendations | Scale | "People who pre-ordered X also pre-ordered Y" on thank-you page and emails | G16 |
| Seller collaborations / bundles | Scale | Two makers co-launch (e.g. granola + nut butter); each brings their audience | G17 |
| Creator curation & affiliate links | Scale | Creators curate "first batches I love" lists; disclosed, tracked links | G18 |
| Festive gifting (Holi, Rakhi, Diwali hampers) | Scale | Gift pre-orders with recipient address | G19 |
| SEO (maker & filled-batch pages) | Beta→Scale | Indexable maker profiles and dispatched-batch case pages | G11, G12 |

### 4.6 Liquidity metrics (targets are estimates to be recalibrated at the P+16 review)

| Metric | Definition | Pilot target (P → pilot gate) | Beta target (pilot gate → ~P+26) | Scale target (~P+26 → P+52) |
|---|---|---|---|---|
| **Batch fill rate** | Batches that met goal by cutoff ÷ batches that closed (exclude seller-withdrawn in first 24h) | ≥60% (curated) | ≥50% | ≥50% (Kickstarter's all-category rate is ~40%; see §2) |
| Median time-to-fill | Live → goal met, for filled batches | ≤14 days | ≤14 days | ≤10 days |
| Distinct buyers per filled batch | Unique buyer accounts | ≥40 | ≥60 | ≥80 |
| Platform-sourced GMV share | Committed GMV from buyers whose first touch was not the seller's link (discovery, digest, cross-sell) ÷ total | ~0% (don't optimise) | ≥5% | ≥10% by ~P+26, ≥25% by ~P+52 |
| Buyer multi-batch rate | Buyers with pre-orders in ≥2 batches (any seller) within 180 days | — | measure | ≥15% |
| Seller repeat | Filled sellers who launch batch #2 within 120 days | — | ≥30% | ≥40% |
| On-time dispatch | Filled batches dispatched by the promised date | ≥90% | ≥90% | ≥95% |
| Live-batch depth | Live batches at any time in launch category/city | 3–5 | 15+ | 50+ |

---

## 5. Channels & tactics

Costs are INR per month unless stated. "Est." means our estimate built on the benchmarks cited. KPIs are targets to test, not forecasts.

### 5.1 Top three channels (where 80% of founder time goes before P and through the pilot)

1. **Founder-led direct outreach in the launch city, online and offline.** Instagram/WhatsApp DMs to makers already taking pre-orders, plus walking flea markets, where every stall-holder is an ICP.
2. **Maker/D2C communities and incubator or government cohorts:**
   - D2C Insider, home-baker groups, women-entrepreneur programmes
   - PMFME incubation centres and food incubators
   - Seed Fund incubators
3. **Packaging and contract-manufacturing partners.** Their customers stall at the MOQ, and a filled batch becomes the partner's order, so incentives align. **Seller referrals** multiply this once the first batches fill.

Buyer acquisition is not a HunchLabs channel in this phase. Sellers bring buyers (launch kit G8, share loop G3).

### 5.2 Channel plan

| # | Channel | Side | Phase | Tactics | Cash cost (INR) | Effort | Expected KPI (est.) |
|---|---|---|---|---|---|---|---|
| 1 | **Founder-led outreach** | Seller | 0–2 | 150-maker target list. 20 personalised DMs/day (reference their product, propose the batch maths). WhatsApp voice notes. 20-min call → goal-sizing → Founding Maker offer. | ₹0 | F1 15–20 h/wk | 150 contacted → ~40 replies → ~25 calls → **10 signed** (~7%) |
| 2 | **Flea markets, pop-ups, events** | Seller (+ buyers later) | 0–3 | Walk 2 markets/month as visitors (entry ~₹299–499; Sunday Soul Sante 200+ stalls; Lil Flea 500+ brands). Talk to vendors. Before P, QR codes lead to interest lists (no payment). After P, a shared "First Batch Corner" stall where Founding Makers take QR pre-orders. | Walking ₹500/visit. Shared stall ₹2–15k/day local; pop-up ₹15–40k all-in ([LocalSamosa](https://www.localsamosa.com/business/starting-a-pop-up-store-in-india-10992355)). Stall fees at big markets aren't published; get quotes. | 6–8 h/event | 1 market → 20–40 vendor chats → 3–5 qualified leads |
| 3 | **D2C & maker communities** | Seller | 0–3 | Give before asking: MOQ cost guide, "pre-sell your first batch" playbook, AMAs, member perk (fee waiver). Targets: D2C Insider (~2,500–3,000 brands; curated) ([D2C Insider](https://www.d2cinsider.com/community-values)); Inc42 D2CX (35–50 brands/cohort); Razorpay Rize; Headstart (~50k members); r/StartUpIndia (~360k); Home Bakers Guild FB group (~145k, undated). | ₹0–7k (summit passes ₹4,999–6,999 at D2C Insider FRONTIER ([listing](https://pulse.d2cinsider.com/frontier-2026-indias-first-ai-native-summit-built-for-the-future-of-d2c/))) | F1/F2 4–6 h/wk | 1 AMA/post → 30–50 waitlist; 2–4 qualified sellers/month per active community |
| 4 | **Incubators, accelerators, government programmes** | Seller | 1–3 | Offer a cohort perk (free first batch + "pre-sell your first batch" workshop + demo-day showcase). Food: PMFME common incubation centres (80 approved, 32 running) ([centre list](https://niftem-t.ac.in/olapp/pmfme/web/incubation.php)), NIFTEM incubators. General: Seed Fund incubators (244) ([SISFS](https://seedfund.startupindia.gov.in/)), Atal Incubation Centres, state missions (Karnataka ELEVATE, StartupTN, KSUM, iStart Rajasthan), WE Hub (women), NITI Aayog Women Entrepreneurship Platform (98.5k+ users), ODOP (1,244 products across 773 districts). MSME channels: Udyam (10.5 crore registrations, 99% micro), ZED certification (free for women-owned MSMEs; [ZED](https://zed.msme.gov.in/)), and MSME Development & Facilitation Offices' entrepreneurship programmes (verify local schedules). DPIIT recognised startups: 2.23 lakh (Mar 2026). | ₹0 + travel ₹5–10k | Slow: 4–8 weeks to set up; 2 h/wk per partner | Each partner: 5–15 qualified makers per cohort; target ≥1 agreed by W13 and ≥3 active by P+16 |
| 5 | **Packaging & contract-manufacturing partners** | Seller | 1–3 | Digital-print pouch makers (low MOQ; e.g. Spectalpack reports 40–45% of volume from startups/D2C ([PrintWeek](https://www.printweek.in/features/spectalpacks-vision-for-flexible-packaging-with-a-hp-indigo-25k-—-the-noel-dcunha-sunday-column-61198))), co-packers, cosmetic third-party manufacturers (phase 3), shipping aggregators (Shiprocket: 2.15 lakh active merchants). Deal: the partner refers makers who stall at MOQ; we route filled batches to partner quotes; co-branded "MOQ calculator". **Partner ask (round 3):**<br>• Accept the maker's ≤30% Tranche A as the advance on a PO that Ops can verify by phone.<br>• Give credit on the balance against the filled batch's locked order book, paid from the dispatch payout (§3.6; unverified, test in W2 calls).<br>• Where trustee escrow is used (Plan 02's beta path), the advance can be paid to the partner directly. Optional referral fee to the partner: test 1% of dispatched value for 12 months, paid from HunchLabs' fee revenue at release and never from held funds. | ₹0 upfront; rev-share only on dispatched orders | 1–2 h/wk per partner | Per active partner: 3–10 sellers/quarter |
| 6 | **Referral programme** | Both | Beta → (reward ledger is Plan 02 Phase 2) | **Seller→seller:**<br>• The referee pays no fee on the first ₹50k of dispatched value.<br>• The referrer gets the same fee credit only when the referee's first batch reaches **DISPATCHED** (Plan 02 §14.1). That way self-funded fake sellers earn nothing. Cap 10/yr.<br>• Fee credits only: no cash, no wallet.<br>• Benchmarks: Meesho ₹100 each side after first delivered order ([Meesho](https://www.meesho.io/blog/reducing-cac-and-increasing-seller-conversion-in-6-months-supplier-referral)); Shiprocket up to ₹5,000 wallet credit ([terms](https://www.shiprocket.in/refer-and-earn-terms)).<br>**Buyer→buyer:**<br>• The main loop is the non-monetary "help this batch fill" share.<br>• Optional later (G26): a seller-funded ₹50 off a *later* batch, earned only when the referee's pre-order reaches `preorder.completed` (delivered, past the return window).<br>• **No reward of any kind for placing a pre-order before the batch is funded** (Plan 02 §14.3-1). | Foregone fees ≈ ₹3,000 per referred dispatched seller (at 6%) | Low after build | ≥30% of new sellers via referral by ~P+26; ≥10% of buyers share |
| 7 | **WhatsApp community & Channel** (owned) | Both | 1 → | "Batch Club" WhatsApp Community for makers (playbooks, office hours, peer wins). HunchLabs WhatsApp Channel for buyers ("new first batches this week") once ≥5 live batches. | BSP ₹1,500–2,800/mo ([AiSensy](https://aisensy.com/pricing), [Interakt](https://www.interakt.shop/pricing/?currency=INR)); Meta India rates: marketing ₹0.8631, utility ₹0.115, authentication ₹0.115 per message ([Meta](https://developers.facebook.com/docs/whatsapp/pricing); rates via [Interakt](https://www.interakt.shop/whatsapp-business-api/whatsapp-business-api-pricing/)) | F2 3–5 h/wk | 200 makers in community by P+8; 1,000 Channel followers by ~P+26 |
| 8 | **Instagram & Reels** (owned) | Both | 1 → | 3 reels/wk: maker stories, "what an MOQ really costs", live-batch countdowns (real dates only), collab posts with makers (shared audience). Repost every maker launch. | ₹0–20k (freelance editor) | 5–8 h/wk | Credibility and retargeting pool; 1–3% of profile visitors → waitlist |
| 9 | **Creator / influencer partnerships** | Both | Beta → | (a) **Seller-side:** small-business/"start a food brand" creators explaining pre-selling. (b) **Buyer-side:** food creators featuring live batches, paid by flat fee or barter (a sample of the product, never a free pre-order). Rules under Plan 02 §14.3:<br>• No per-pre-order commission while a batch is live.<br>• Creator commissions (G18, later) accrue only on `preorder.completed` and come from HunchLabs' fee revenue.<br>• Gifted units never count toward a goal.<br>Every post is disclosed per ASCI (§10.3). Rates: nano ₹500–12k/reel, micro ₹2.5k–80k, mid ₹50k–3.5L ([Kofluence](https://www.kofluence.com/?p=63320), [Grynow](https://www.grynow.in/blog/influencer-marketing-cost-in-india.html)). | ₹10–50k/mo | 3–4 h/wk | Seller-side CPL ≤₹200; buyer-side cost per pre-order ≤₹150 (test, then decide) |
| 10 | **LinkedIn** (founder-led, organic) | Partners, press, incubators | 0 → | F1 build-in-public: data stories ("₹X pre-sold before a single unit was made"), maker spotlights. **No LinkedIn ads.** CPL ₹850–2,500 is too high for our seller ([upGrowth](https://upgrowth.in/linkedin-ads-pricing-by-industry-india-2026/)). | ₹0 | 3 h/wk | Partner and press leads; 1–2 partner conversations/week |
| 11 | **Content & SEO** (incl. programmatic) | Seller first, then buyer | 2 → | Guides: "MOQ for snacks / pouches / cosmetics in India", "FSSAI for home food business", "How to price your first batch", "Find a co-packer". Templates (cost sheet, launch checklist). Programmatic: category × city pages; maker profiles; dispatched-batch case pages (noindex for drafts/failed). Validate volumes in Google Keyword Planner first; no public India volume data was found. | ₹10–30k/mo freelance writer (est.) | 4–6 h/wk | Compounding: 3–6 months to rank; ~2,000 organic visits/mo by ~P+36 (est.) |
| 12 | **PR** | Both | Launch moments | Earned only, until scale: local city press (features on makers), Inc42 startup submission ([form](https://inc42.com/startup-submission/)), YourStory HerStory/SMBStory, data story after the first filled batches (~P+8). **Skip paid wires**: ₹16k–29k + GST via IndiaFilings ([pricing](https://www.indiafilings.com/press-release/pricing)), and paid ANI items carry a "provided by" disclaimer. **Skip retainers** (₹50k–1.2L/mo, often 6-month minimums) until scale. | ₹0–10k | F1 3 h/wk around moments | 3 earned mentions by P+16 |
| 13 | **Paid ads** | See §5.3 | Beta → | Small, staged tests only | §5.3 | — | §5.3 |

### 5.3 Paid-ads scenarios (estimates; run only after ≥3 public case studies exist)

Benchmarks:

- Meta India median CPC ~US$0.15 (≈₹13), CTR 2.16%, CPM ~US$3.29 (≈₹280) across all objectives ([Superads CPC](https://www.superads.ai/facebook-ads-costs/cpc-cost-per-click/india), [CTR](https://www.superads.ai/facebook-ads-costs/ctr-click-through-rate/india), [CPM](https://www.superads.ai/facebook-ads-costs/cpm-cost-per-mille/india); currency inferred).
- Google Search India CPC ₹8–25 across industries, B2B SaaS ~₹20 ([OwlClaw](https://owlclaw.com/benchmarks/ppc-benchmarks-india)). Other agencies quote 5–10× higher, so test before trusting either.

| Scenario | Budget | Funnel assumptions (est.) | Result per filled seller / per pre-order | Verdict |
|---|---|---|---|---|
| **A. Click-to-WhatsApp ads → founder chat** (sellers, launch city, interests: home baking, small business, food entrepreneurship) | ₹15k test | CPC ₹10–25; 15–25% start a chat → ₹50–150/conversation; 30% qualified; 25% launch; 55% fill | **₹1,200–3,600 per filled seller** | **Best paid bet.** Inside the ₹5k planning ceiling (§8.4). Run in beta. |
| B. Meta lead form → waitlist (sellers) | ₹15k test | CPL ₹100–400; 3–5% lead → filled | ₹2,000–13,000 per filled seller | Test small. Keep only if CPL <₹200. |
| C. Google Search on seller intent ("third party manufacturing MOQ", "co-packer for snacks", "pre-order platform India") | ₹10k test | CPC ₹8–40; low volume; 5–10% to waitlist | ₹3,000–10,000 per filled seller | Test for keyword learning; small always-on if it holds. |
| D. Buyer retargeting of batch-page visitors, during the last 20% of a batch | ₹500–2,000 per batch | CPM ~₹280; CTR 1–2%; 5–10% convert | **₹140–560 per pre-order** vs HunchLabs revenue ₹30–60 | Only as a **seller-funded boost** (G27) or a capped learning subsidy in the pilot. The ad itself offers no discount, cashback or credit (Plan 02 §14.3-1/2). Urgency claims only from real `closeAt` and capacity. |
| E. Cold buyer prospecting | — | 1.5–3% convert at ~₹13–25 CPC | ₹400–1,600 per pre-order | **Don't.** Uneconomic. |
| F. LinkedIn ads | — | CPL ₹850–2,500 | — | **Don't.** |

---

## 6. Pricing & monetisation hypothesis

### 6.1 Recommended launch pricing (D5)

| Item | Price | Notes |
|---|---|---|
| Account, product, batch draft, preview, interest list | **₹0** | Unlimited drafts. Abuse controls per Agent 1 (one org per verified PAN). |
| Launching a batch | **₹0** | "Free until your batch fills" |
| **Success fee** (batch meets its goal) | **6% of dispatched pre-order value (GST-inclusive) + 18% GST on our fee**, inclusive of payment processing | Taken at release by partial reversal, so nothing reaches HunchLabs before the supply happens (Plan 02 D-3, §6.3). Pre-orders that never ship are refunded and carry no fee. One number, no per-transaction add-ons. |
| Batch misses its goal | **₹0** to the seller; buyers refunded in full | HunchLabs absorbs payment-gateway leakage (§6.3) |
| Buyer fee | **₹0** | Shipping (if any) is set by the seller and shown in the first price the buyer sees |
| Founding Makers (first 10) | 0% on their first batch | In exchange for case-study rights and weekly feedback. Granted as a `SellerFeeCredit` (Plan 02 MVP). It costs HunchLabs the gateway fee, ≈2.25% of the batch ex-GST (≈₹1,575 on a ₹70k pilot batch; Plan 02 §6.6: ₹5,512.50 on ₹2.45L), plus failed-batch leakage |
| Founding 50 (next 40) | 0% on first ₹50k of dispatched value | A real, countable limit (not fake scarcity) |
| Launch Desk (optional, from beta) | Test ₹2,999 / ₹4,999 one-time | Page setup, copy, photo direction. Replaces the current "Managed Batch Launch ₹9,900". |
| Boosts / featured slots (later) | Seller-funded ad spend + management fee (test) | Always labelled "Sponsored" (§10.3) |

Per-unit cost for a buyer: none.

Per-order economics for a seller follow Plan 02 §6.6's ratios (registered seller, 5% GST product). On a ₹500 pre-order the seller receives ≈₹461.74, or 92.3% of gross:

- ₹500 − ₹30 fee − ₹5.40 GST on the fee (creditable if GST-registered)
- − ₹2.38 TCS (0.5% of taxable value)
- − ₹0.48 TDS (0.1%)

The seller then pays its own GST on the goods, net of ITC. Under the default release policy (§3.6) this money arrives in three parts:

- up to 30% at goal-met, against the supplier PO, with no deductions;
- 60% at dispatch, where the fee, GST on fee, TCS and TDS are deducted;
- 10% after the delivery window.

Per ₹1L the seller nets ₹92,349 (Plan 02 §6.6a).

### 6.2 Why this shape (decisions and rejected alternatives)

| Decision | Rationale | Alternatives rejected |
|---|---|---|
| Free until filled | Removes the seller's downside, which is what we sell. Matches the old doc's "charge when value is delivered". Aligns our incentive ("we only earn if your batch fills"), which is itself trust copy. | **Per-batch setup fee ₹499/₹999 (current site):** friction before value, and the old research shows idea-stage makers are price-sensitive (₹0–499). Kept only as a test variant (§6.5). |
| 6% all-in | Inside the market band: Instamojo store 5% + ₹3; Dukaan free plan 4.99%; PreProduct 5% + Shopify fees; Kickstarter 5% + 3–5% processing (≈8–10% all-in) with global discovery we don't have. Marketplaces show 0% commission below ₹1,000 but require inventory. | **≥8%:** hard to justify without discovery. **≤4%:** negative contribution at standard gateway rates (§6.3). |
| No buyer fee | Conversion; CCPA drip-pricing risk; sellers object to fees on their own customers | Buyer "protection fee" ₹19–29 |
| No subscription | One-off and seasonal sellers (old pricing research transfers) | Monthly plans; revisit for high-frequency sellers in 2028 |
| Remove "Network Pre-order Quote ₹149+/slot" | We have no buyer network; advertising one is a misleading claim (§10.3) | Keeping it as "coming soon" pricing |

### 6.3 Unit economics per ₹1,00,000 of filled GMV (round 3: the joint table is Plan 02 §6.6a)

The joint numbers are **Plan 02 §6.6a**, and this plan cites them. Our round-2 figure (≈₹1,530, 1.5%) reconciles to the joint figure (Plan 02 §6.6a reconciliation table):

- add back the GST on gateway fees, which is input credit for HunchLabs as a GST-registered ECO: +₹567;
- subtract the costs we had left out: KYC, OTP SMS and utility messages, −₹346;
- subtract the Buyer Protection accrual, −₹500.

That gives **≈₹1,254**. Failed-batch gateway cost is now 2.25% ex-GST of refunded volume, not 2.655%, which settles our round-2 point (Plan 02 D-3).

| Contribution per ₹1L filled, 6% fee (Plan 02 §6.6a; estimates) | Fill 50% | Fill 70% |
|---|---:|---:|
| **Standard rates** (2% + Route 0.25%, ex-GST), with Buyer Protection accrual (Tranche A batches) | **+₹1,254 (1.25%)** | **+₹1,825 (1.8%)** |
| Standard rates, batches without Tranche A (no accrual) | +₹1,754 (1.75%) | +₹2,325 (2.3%) |
| Upside: UPI ≤₹2,000 at zero charge **[UNVERIFIED]**, with accrual | +₹3,494 (3.5%) | +₹3,700 (3.7%) |
| *Derived here: a 7% fee at standard rates, with accrual* | *+₹2,254* | *+₹2,825* |

The table's lines are fee +₹6,000, gateway −₹2,250, failed-batch leakage (−₹900 at 50% fill, −₹386 at 70%), KYC, OTP SMS, utility messages, ops −₹750 and the reserve accrual −₹500. Seller net payout per ₹1L at 6% is **₹92,349** (₹99,429 for a Founding Maker at 0%). GST on the fee is P&L-neutral for HunchLabs. For an unregistered seller, who has no ITC, the effective fee is 7.08% (Plan 02 §6.6a).

**What it means for growth (Plan 02 §6.6a implications, adopted):**

1. 6% covers variable cost only thinly. Break-even fee ≈4.75% at 50% fill, so the 5% arm of the fee test (§6.5) runs only if UPI zero-charge is confirmed.
2. Fixed platform cost (≈₹15–19k/month, Plan 01 §10.8) needs ≈₹12–15L of filled GMV per month at standard rates, or ≈₹5L in the UPI upside case. The pilot is a validation phase, not break-even.
3. The biggest levers are negotiated gateway rates and the UPI ≤₹2,000 position, both to confirm with the PA (D-1). Fill rate is worth only ≈₹570 between 50% and 70% fill. Its real value is trust and referrals.
4. Founding Makers at 0% cost ≈₹2,250 plus leakage per ₹1L. We budget it as a marketing cost (§11.1).

**UPI Reserve Pay** blocks funds in the buyer's account, so failure leakage is ≈0. Limits: ₹10,000 per block, up to 90 days, limited app support ([Razorpay](https://razorpay.com/docs/payments/recurring-payments/upi-reserve-pay.md), [Cashfree](https://www.cashfree.com/docs/payments/upi-reserve-pay/reserve-pay)). **Joint decision: public beta, not the pilot.** It sits behind `upi_reserve_pay_enabled`, for tickets ≤₹10,000, if the PA supports Route transfers on the debit (Plan 02 D-15).

**Conclusions:**

1. **Before public beta, confirm the UPI ≤₹2,000 position and negotiate rates with the PA** (§10.7, V3). The provider may be PayU, Cashfree or a trustee escrow, whose rates aren't public.
2. If neither upside materialises, the fee test (§6.5) defaults to 7% (+₹2,254 per ₹1L at 50% fill). Plan 02 D-3 keeps a refundable batch deposit as the lever if >30% of pilot batches fail. Never go below ≈3% all-in.

### 6.4 How pricing supports growth

- **Zero-risk activation:** a seller can draft, run an interest list and launch without paying, so activation is limited by readiness, not price.
- **Trust copy that is literally true:** "We only get paid if your batch fills."
- **Referral currency is cheap to give:** a fee waiver on ₹50k costs us ~₹3,000 of revenue, and only after the referee's first batch is dispatched.
- **Founding Maker perks create honest urgency** (a real count of 10/50).
- **A transparent payout calculator** on the pricing page shows fee, GST on fee and statutory withholding, plus *when* each part is paid under the release policy (§3.6). This prevents "hidden charges" complaints and satisfies the old doc's price-transparency rule.

### 6.5 Pricing tests (run as sequential cohorts from public beta; never change a live batch's terms)

| Test | Variants | Primary metric | Decision rule |
|---|---|---|---|
| Fee level | 5% vs 7% (all-in) | Draft → launch conversion; contribution per batch | Choose 7% unless launch conversion falls >20% (relative) |
| Launch fee as a quality filter | ₹0 vs ₹499 credited on fill | Fill rate; draft → launch | Adopt ₹499 only if fill rate rises ≥10 pp without cutting launches >25% |
| Launch Desk | ₹2,999 vs ₹4,999 | Attach rate; labour minutes per batch | Keep the price with positive contribution after labour |

Also ask in every interview and post-batch survey: "At what fee would this feel expensive? Too expensive to use?" (adapted from the old doc's Van Westendorp-style questions).

---

## 7. Launch plan

### 7.0 The planning variable P, the gate to live money, and staffing (rounds 2–3)

**P = the first held-money batch.** It is the first day a real buyer pays for a HunchLabs batch with the money held by a provider that has confirmed holds in writing. P is the start of Plan 02's M7. Track A has fixed dates; Track B is scheduled relative to P.

Round 3 replaces our round-2 placeholder (Plan 02 at 60–90 engineer-days, P ≈ W19–W22) with the sibling plans' own critical-path estimates. The placeholder assumed the full Plan 02, but the pilot cut is much smaller because the pilot runs on admin-created batches and manual operations:

- **Plan 02 §13.3:** pilot cut ≈45 engineer-days including 20% contingency (the full plan is ≈97).
- **Plan 01 §13A.2:** pilot cut P0 = 35 engineer-days (E4 15, E3 16.5, E1 3.5).

**P is the latest of four dates:**

| # | Constraint | Earliest date | Source |
|---|---|---|---|
| 1 | Commerce code-complete and the ₹1 payment gate passed (fill → refund → reconcile) | **Mon 15 Feb 2027** with two engineers on commerce; **≈ Mon 15 Mar** with E2 alone | Plan 02 §13.3 scenarios A/B |
| 2 | Phone-OTP checkout in production, including DLT templates approved ≈22 Jan | **Wed 27 Jan** with E3 + E4; **≈ Wed 17 Feb** with E3 alone; email-OTP fallback if DLT is late | Plan 01 §13A.4 |
| 3 | A provider confirms in writing: holds ≥120 days, separate tranche transfers, reversal-backed refunds | Decision **Fri 22 Jan**. If none → D3(c) | Plan 02 D-1, D-15, §6.2a |
| 4 | Lawyer sign-off on the pilot subset: buyer terms, seller agreement, release and Buyer Protection wording, refund sentence, PA settlement clause, FSSAI question. Then grievance and nodal officers, and the dark-pattern self-audit | **Fri 5 Feb** sign-off; **Fri 12 Feb** officers + self-audit | Plan 02 §13.3 |

**Gate to P: all must hold.**

| # | Condition | Owner | Source |
|---|---|---|---|
| P1 | Constraint 3 met in writing (Route, PayU or Cashfree; trustee escrow is the beta path) | F1 + Agent 2 | Plan 02 P-3, D-1 |
| P2 | Plan 02 pilot cut code-complete; ₹1 payment gate passed | E2 (+ E2b) | Plan 02 §13.3, M7 |
| P3 | Plan 01 P0 in production: phone-OTP checkout, consent, attribution, staff admin with TOTP, DLT receipt/refund/dispatch templates (or the email-OTP fallback) | E3 + E4 + F1 | Plan 01 §13A |
| P4 | Constraint 4 met.<br>HunchLabs' own FSSAI position known (if a Central licence is needed and there's no interim view, open with the apparel slots).<br>Buyer Protection reserve seeded with ₹1L before the first Tranche A release.<br>GST ECO registration and TAN before the first Tranche B payout (~P+4) | F1 + counsel/CA | Plan 02 §13.3, D-5, §17 |
| P5 | Growth minimum live (E1):<br>• copy rewrite and §3.6 rendering;<br>• G2/G6 (Plan 01 P0-19/20);<br>• G3 share links and OG;<br>• the interest-list "now open" message;<br>• DLT template text for receipt, refund and dispatch | E1 | §9.1 |
| P6 | Go/no-go on the Friday before P (Fri 12 Feb for the early date) | F1 + Agents 1/2 | Plan 02 §13.3 |

**Staffing assumptions (round 3).**

| Role | Who | Builds / does |
|---|---|---|
| F1 | Founder | Growth, sales, partners, PR.<br>DLT PE on 28 Dec; domain; Workspace.<br>Route, PayU and Cashfree applications.<br>Lawyer and CA; officers; GST ECO + TAN |
| F2 | Co-founder or ops hire | Seller success, PO collection and supplier calls (with Ops), content, buyer support |
| E1 | Engineer, web + growth | §13 copy, metadata, G-items; Plan 01 P0-18…P0-21 (3.5 days, weeks 1–5). **Not lent to commerce.** Plan 02 suggests lending E1 for ~20 days as an alternative to E2b. That keeps the copy rewrite but pushes G3/G10 to manual |
| E2 | Engineer, commerce | Plan 02 pilot cut |
| **E2b** | Second commerce engineer, hire or contract from Mon 4 Jan | Plan 02 pilot cut with E2 (Plan 02 D-16). Needed for the early date |
| **E3** | Identity + platform engineer, full-time from Mon 4 Jan | Plan 01 P0 (16.5 days), then P1 by beta (17.5) |
| **E4** | DevOps contractor, ~3 weeks from Mon 4 Jan | Plan 01 P0 (15 days) |
| Counsel, CA | Fractional | Plan 02 §18; D14 |

**Engineering load before P:**

| Work | Engineer-days | Source |
|---|---:|---|
| Plan 02 pilot cut | ≈45 (incl. 20% contingency) | Plan 02 §13.3 |
| Plan 01 P0 cut | 35 (P1 by beta 20.5; P2 by 13 May 6.5) | Plan 01 §13A.2 |
| Plan 03 E1 items beyond Plan 01's P0 | ≈14: copy, metadata, SEO basics ~6; G3 ~3; §3.6 rendering ~2; message text ~1; G10 dashboard v0 ~2. The G20 calculator runs as a concierge spreadsheet in the pilot | §9.1 |
| **Total to P** | **≈94** across E1, E2, E2b, E3, E4 | — |

**P scenarios (recomputed):**

| Scenario | Assumptions | P | Sources |
|---|---|---|---|
| Early | E2 + E2b on commerce and E3 + E4 on platform from 4 Jan; written hold by Fri 22 Jan; lawyer by 5 Feb; officers + self-audit by 12 Feb | **Mon 15 Feb 2027 (W7)** | Plan 02 scenario A; Plan 01 §13A.4 |
| **Base (plan on this)** | Written hold by 22 Jan, but only E2 on commerce. E3 alone or with E4 is enough, because phone OTP (≈17 Feb at worst) is not then the binding constraint | **Mon 15 Mar 2027 (W11)** | Plan 02 scenario B |
| Late | No written hold by Fri 22 Jan. This is likely for a new entity on Route, and PayU's partial release is undocumented | **D3(c) seller-collected reservations** open Mon 15 Feb (≈22 Feb with E2 alone). Held money at **≈W14–W18 (Apr – early May)**, via trustee escrow (3–6 weeks, [UNVERIFIED]) or a late PA approval | Plan 02 scenarios C/D, D-15 |

- **Why base is not the early date:** the early date needs five independent things to land in the first three weeks of January, holiday week included, and hiring E2b is the least controllable of them.
- **Is May still realistic?** Only as the late case. It now needs both a provider refusal and a slow trustee setup, because the engineering pilot cuts (≈45 + 35 engineer-days) fit before mid-March.

### 7.1 Two tracks and their phases

| Phase | Track | Timing | Sellers | What's true | Gate to next phase |
|---|---|---|---|---|---|
| **0 — Prep & discovery** | A (no money) | W0–W3 (28 Dec – 24 Jan) | 0 live | • Copy rewrite live (§3.5, §3.6, §13)<br>• Interim waitlist form, then Plan 01's endpoint ~15 Jan<br>• 30 maker interviews, with supplier quotes collected<br>• DLT, provider and lawyer clocks started in W0 | ≥12 shortlisted (≥5 verbal yes); D1–D6 and D15 made; **provider decision Fri 22 Jan** |
| **1A — Interest lists** | A | W3 → P | 6–10 Founding Makers | Each Founding Maker has an interest list (G5): contact plus intended quantity, with consent. No money and no commitment. The count shows as "interested", never as a progress bar (Plan 02 §14.3-4). Lists open ≤8 weeks before P | At P: ≥3 makers with interest ≥1.5× their goal units; P1–P6 met |
| **1A′ — D3(c) reservations** (late case only) | A′ (seller-collected money) | From Mon 15 Feb until held money | ≤10 Founding Makers | Free reservation; when the goal is met, the buyer pays the maker directly within a payment window (Plan 02 D-15). Maker-direct copy (§3.6). **No Buyer Protection.** HunchLabs tracks refund obligations. Time-boxed; never used for public beta | Held money confirmed → convert to Phase 1B |
| **1B — Live-money pilot** (Plan 02 M7) | B | P → pilot gate (~P+12) | **Wave 1:** 3–5 makers at P (food, plus up to 2 apparel). **Wave 2:** the rest at ~P+4 | Concierge setup, PO-gated Tranche A, every manual minute logged | **Pilot gate:** ≥6 filled, ≥4 dispatched on time, zero unexplained ledger diffs, every refund started within 24 h, every Tranche A backed by a supplier receipt, 0 unresolved complaints |
| **2 — Public beta** | B | Pilot gate → ~P+26 | 20–50 | Self-serve; home goods added; UPI Reserve Pay if the PA supports it; trustee escrow for direct supplier payment (Plan 02's beta path); invite cohorts; referral codes | Fill rate ≥50% across ≥20 closed batches; ≥30% of new sellers from referral/partner |
| **3 — Scale** | B | ~P+26 onward | 50 → 200+ | Discovery, digest, SEO; second city; personal care no earlier than Q2 2027 | §8.4; §12 |

**Wave 2 timing is a joint point with Agent 2.** Plan 02's M7 acceptance is "3 batches closed, ≥1 funded and delivered". We open wave 2 at ~P+4, once wave-1 batches have **closed and reconciled** with zero ledger diff and every refund started. If Agent 2 requires a delivery first, wave 2 moves to ~P+8 and the pilot gate to ~P+14.

**Interest lists versus D3(c) reservations.**

- An **interest list** (Phase 1A) is "notify me" plus an intended quantity. No money, no commitment, no reservation terms. Buyer-facing name: "Join the list, no payment now".
- A **D3(c) reservation** (Phase 1A′) is Plan 02's fallback:
  - The buyer accepts non-binding reservation terms, then pays the **maker directly** after the goal is met.
  - The maker is the merchant of record, so HunchLabs never collects (Plan 02 §13.3, 13(f) [S-P1]).
  - Expect only 50–70% of reservations to pay (estimate, unsourced), so a batch needs ≈1.4–2.0× its goal in reservations.
- Round 2 rejected maker-collected payment. Round 3 accepts it as Plan 02's time-boxed fallback, because the maker-direct copy (§3.6) makes no hold or Buyer Protection claim.
- Both kinds of page carry the same seller and grievance disclosures as live batches (V18).

**What each track can prove.**

- Track A proves maker demand, audience-fit maths, how many makers have a verifiable PO and can fund the rest of the run (Q8), page copy, and partner interest.
- Track A′ adds a weak prepay signal, weakened further by the maker-direct trust story.
- Track B proves held-money prepay conversion, Tranche A discipline and delivery.

### 7.2 Week by week

#### 7.2.1 Track A (fixed dates)

| Wk | Dates | F1 | F2 | Engineering | Exit KPI |
|---|---|---|---|---|---|
| 0 | 28 Dec – 3 Jan | • Decide D1–D6 and D15 (E2b, E3 and E4 from 4 Jan).<br>• **DLT PE on 28 Dec.**<br>• Domain, Workspace.<br>• Apply to Route, PayU and Cashfree.<br>• Engage lawyer and CA.<br>• 150-maker target list | WhatsApp Business app; Canva kit with new terms; interim hosted waitlist form (same consent text as Plan 01) | E1: copy rewrite (§3.5, §3.6, §13 #1–#5) | Decisions logged; DLT and PA applications in |
| 1 | 4–10 Jan | 15 interviews (incl. Q8); DM 50 makers | Founding Maker one-pager: 0% fee, ≤30% PO-gated advance, case-study consent, 2 weeks' notice of P | E1: metadata/sitemap/robots; attribution (P0-19). E2/E2b: Plan 02 M0. E3/E4: Plan 01 P0 | 15 interviews; waitlist form live |
| 2 | 11–17 Jan | • 15 more interviews.<br>• 1 flea market; 2 incubators.<br>• 5 packaging/co-packer calls: will they accept a phone-verified PO and Tranche A as the advance, and give credit on the balance? | Shortlist 12; samples; collect supplier quotes | E1: waitlist endpoint (P0-18, prod ~15 Jan); interest-list page; G3 | 30 interviews; 100 waitlist |
| 3 | 18–24 Jan | Sign 6–10 Founding Makers; goal sizing (§4.4, ≤₹1.5L). **Fri 22 Jan: provider decision**, held money or D3(c) | Photograph products; open wave-1 interest lists (early case) | E1: consent UI (P0-20); §3.6 rendering | ≥6 signed; provider path decided in writing |
| 4–5 | 25 Jan – 7 Feb (26 Jan holiday) | **Fri 5 Feb: lawyer sign-off** on the pilot subset and §3.6 templates; officers named; self-audit started | Interest-list pushes; wave-1 terms drafted (dates, goal ≤₹1.5L, PO evidence) | E3/E4: phone-OTP checkout in prod **27 Jan**. E1: analytics transport (P0-21), G10 v0. E2/E2b: code-complete ~8 Feb (early) | Wave-1 terms ready (early) |
| 6 | 8–14 Feb | **Fri 12 Feb: go/no-go** for the early P (₹1 gate 9–11 Feb; officers + self-audit done) | Launch kits; Buyer Protection reserve seeded (₹1L) | E2: ₹1 gate | Go/no-go recorded |
| 7–10 | 15 Feb – 14 Mar | **Early:** Track B (§7.2.2). **Base:** partners (10 conversations), incubator perk, Women's Day spotlight (8 Mar). **Late:** D3(c) reservations from 15 Feb | Batch Club community; MOQ guide | **Base:** E2 completes commerce; ₹1 gate 9–11 Mar | **Base:** go/no-go Fri 12 Mar |
| 11–13 | 15 Mar – 4 Apr | **Base:** Track B from Mon 15 Mar. **W13 review** of the pre-money rows (§12.2) in every scenario | — | — | §7.2.3 |

#### 7.2.2 Track B (relative to P)

| Week | Growth (F1) | Seller success (F2) | Engineering | Exit KPI |
|---|---|---|---|---|
| P−4 | Pick 3–5 wave-1 makers (food, plus up to 2 apparel) | Draft wave-1 terms: goal ≤₹1.5L, dates within the §4.3 #4 guideline, release policy, PO evidence collected | Staging rehearsal | Wave-1 terms ready |
| P−2 | 2 weeks' notice to Founding Makers. DLT receipt, refund and dispatch templates live (WhatsApp optional in the pilot) | Launch kits | ₹1 payment gate | P1–P6 met → go/no-go |
| P | Convert wave-1 interest lists: "Now open for payment" to opted-in members | Daily live-batch stand-up | On call | First 50 paid pre-orders |
| P+1 – P+3 | At-risk interventions (<40% at mid-point) | Tranche A: Ops verifies the PO and calls the supplier; Finance approves; receipt within 5 business days | Fixes | ≥1 filled; refunds started ≤24 h |
| ~P+4 | **Wave 2 opens**, once wave-1 batches have closed and reconciled (joint point, §7.1) | Wave-2 terms; first Tranche B payouts need GST ECO + TAN | — | Zero unexplained ledger diff |
| P+4 – P+8 | First dispatch; case study #1; M7 acceptance with Agent 2 | Batch-#2 conversations | Self-serve polish; G9 codes (Plan 01 P1) | ≥1 delivered |
| P+8 – P+12 | Case studies #2–#3; beta cohort 1 invited (P+10) | — | Plan 01 P1 done | **Pilot gate** (§7.1) |
| ~P+12 | **Public beta launch moment** (§7.6) | Batch Club opens to beta | G11/G12 | Beta cohort 1 live |
| P+16 | **Track B review** (§12.2); budget and next category/city | Content calendar | Backlog with Agents 1/2 | Review signed off |

**Dates by scenario:**

| Milestone | Early (P = Mon 15 Feb) | Base (P = Mon 15 Mar) | Late (held money ≈ Apr–early May) |
|---|---|---|---|
| Wave 2 opens (~P+4) | ~15 Mar | ~12 Apr | ~May–Jun (D3(c) reservations from 15 Feb meanwhile) |
| Pilot gate (~P+12) | ~10 May | ~7 Jun | ~Jul–Aug |
| Public beta moment | mid-May (summer) | June; Rakhi (Aug) is the first festive moment | Aug; Diwali (~29 Oct) is the main moment |
| Track B review (P+16) | ~7 Jun | ~5 Jul | ~Aug–Sep |

#### 7.2.3 Targets (estimates)

| Target | Pre-money, by go/no-go (Fri 12 Feb) | Track B by P+16 |
|---|---|---|
| Maker interviews | ≥30 | — |
| Seller waitlist | 150 | 400 |
| Founding Makers signed | 6–10 | — |
| Shortlisted makers with a verifiable supplier PO/proforma | measure; ≥50% | — |
| Shortlisted makers able to fund the rest of the run after a ≤30% advance (Q8) | measure; ≥50% | — |
| Interest lists with interest ≥1.5× goal units | ≥3 | — |
| Provider path in writing (D-1) | decided Fri 22 Jan | — |
| Lawyer pilot sign-off | Fri 5 Feb | — |
| Partners | ≥3 in conversation | ≥3 active |
| Batches launched | 0 (D3(c) reservations in the late case) | 10–14 |
| Batches filled | — | 6–8 |
| Filled GMV | — | ₹4–7 lakh |
| Distinct buyers (including refunded) | — | 400–600 |
| Case studies published | — | ≥3 |
| On-time dispatch | — | ≥90% |
| Refunds started within 24 h | — | 100% |
| Tranche A releases with the supplier receipt within 5 business days | — | 100% |
| Buyer Protection claims | — | 0 expected; any claim triggers a review of D4/D-4 |

#### 7.2.4 Slip plan

| Trigger | Action |
|---|---|
| No written hold by Fri 22 Jan | Plan 02 D-15: the remaining M4 work switches to D3(c).<br>• Reservations open 15 Feb (≈22 Feb with E2 alone), ≤10 Founding Makers.<br>• Maker-direct copy (§3.6); no Buyer Protection.<br>• Held money comes at public beta via trustee escrow or the first PA to confirm |
| Only Cashfree confirms | Pilot batches must be quick-turn: window ≤14 days, dispatch ≤21 days after cutoff. Copy drops the holdback clause (§3.6) |
| PayU confirms but not partial release | No Tranche A: the 0% variant (§3.6). If Q8 shows that most makers need the advance, wait for Route or escrow for those makers |
| DLT not approved by 27 Jan | Email-OTP checkout fallback (Plan 01 §13A.4). Hand-picked sellers and low per-buyer caps only |
| Lawyer sign-off later than Fri 5 Feb | P moves by the same amount. No live page without it |
| HunchLabs needs a Central FSSAI licence and has no interim view | Open the pilot with the 2 apparel slots; food waits |
| Engineering >1 week behind at any review | Add a contractor before cutting scope. Compliance items are never cut |
| Agent 2 requires a delivery before wave 2 | Wave 2 at ~P+8; pilot gate ~P+14 |
| Held money later than W18 (early May) | D3(c) continues, time-boxed, or the pilot pauses. Founder + Agents 1/2 review |
| No provider path in writing by W26 | §12.2 stop signal: redesign with Agent 2 (pivot (a)) |
| An interest list is older than 8 weeks | Refresh message; drop non-responders from counts. A list is never re-used without consent |

The budget follows the track (§11): Lean-A before P−2, Lean-B from P−2 to the pilot gate, moderate after it.

### 7.3 Waitlist mechanics

- **Seller waitlist form:**
  - Name, brand, category, city.
  - Public Instagram handle (optional).
  - Audience-size bucket.
  - Planned batch month.
  - WhatsApp number, with a separate opt-in tickbox for updates.
  - "How did you hear about us?"
- **Week 1:** an interim hosted form with the same consent text as Plan 01, privacy notice and unticked opt-ins. From ~15 Jan, the production endpoint (Plan 01 §13A P0-18). Interim entries are imported with their consent evidence kept.
- **Scoring and invites:** an auto-score (audience × readiness × category fit) sets the order of weekly invite cohorts. High scorers get a founder call.
- **Moving up the list (honest mechanics only):**
  - Inviting another maker who joins moves you up, and booking an onboarding call moves you to the next cohort.
  - The reward is an earlier onboarding slot only. Never a fee credit, cash or anything linked to pre-orders (Plan 02 §14.3-1).
  - Show the real position. No fake counters, and no "only 3 spots left" unless literally true (CCPA false urgency, §10.3).
- **Founding Maker badge:** the first 50 sellers who fill a batch get a permanent profile badge and the fee perk in §6.
- **Buyer waitlist ("first-batch alerts"):** category + city interest, with consent per channel. This list seeds the weekly digest (G14) once there are ≥5 live batches.

### 7.4 Case-study production (one per filled batch, consent-based)

| Element | Content | Source of truth |
|---|---|---|
| Story | Maker, product, why the first batch was hard (MOQ, cost, stock risk) | Interview |
| Numbers | Goal, days to fill, buyers, % via WhatsApp/Instagram/QR, refund count, dispatch vs promise | Ledger + analytics. Never rounded up. |
| What worked | Interest list, launch-day posts, reminders | Maker + analytics |
| Proof | 2–3 buyer reviews | Only with publish consent from G21 |

Formats per case study:

- ~600-word SEO page
- 30–60s maker reel
- LinkedIn carousel
- WhatsApp-forwardable image
- One-page PDF for partner pitches

The maker gives written consent and approves the text before publishing. Paid or perk-linked testimonials carry a disclosure (ASCI, §10.3).

### 7.5 Interview script (adapted from `docs/product/pricing-model.md` §7.1, which transfers almost unchanged)

1. Tell me about the last time you made a batch. What did the supplier require (MOQ, advance)?
2. How did you pay for it? What happened to unsold stock?
3. Have you taken pre-orders before? How (WhatsApp/UPI/Google Form)? What went wrong?
4. How many people would you message on launch day? How many bought last time?
5. If the batch hadn't filled, how would you have refunded people?
6. What would you pay for this: a % when the goal is met, a flat fee, or nothing until it works? At what % would it feel expensive?
7. **Commitment ask:** "Will you open an interest list with us now, and run the batch when payments open?" Record yes, no, or a signed LOI.
8. **(Rounds 2–3) Production cash:** "Can your supplier give you a written PO or proforma with their GSTIN? What advance do they ask for (%)? When your goal is met you could draw up to 30% of it against that order. Could you pay the rest of the run yourself, or get supplier credit, until you're paid at dispatch?" Record the answers as buckets. They feed the §12.2 rows on PO coverage and production cash.

### 7.6 Launch moments (2027)

| Date | Moment | Angle |
|---|---|---|
Rounds 2–3: a Track B moment applies only when the P scenario (§7.2.2) puts live batches before it. Festival batches need cutoff + production + delivery to land before the date, so plan the cutoff at least 5 weeks before the festival.

| Date | Moment | Track / scenario | Angle |
|---|---|---|---|
| 8 Mar | Women's Day | Early: live pilot spotlight. Base/Late: Track A | Women-led makers spotlight; partner with women-entrepreneur programmes (§5) |
| ~9–10 Mar, 22–23 Mar | Eid al-Fitr, Holi (dates approximate) | Content only in every scenario (no pilot batch can meet a 5-week pre-festival cutoff) | MOQ and first-batch stories |
| Apr–Jun | Summer | Early: wave 2 and public beta (mid-May). Base: pilot | Shelf-stable beverage mixes and syrups (≥90-day ambient shelf life; no chilled cold brew) |
| 15 Aug; Aug | Independence Day; Rakhi | Early: first festive beta moment. Base: first festive moment after the June beta. Late: public beta | "Made in India first batches"; gift hampers (cutoffs by early July) |
| ~29 Oct | Diwali (date approximate) | Main seasonal moment in all scenarios | Hamper pre-orders; cutoffs by mid-September |
| Any | First filled batch, first dispatch | Track B | Case studies and LinkedIn data story ("₹X pre-sold before a unit was made") |

Festival dates follow the lunar calendar. Sources disagree for 2027, so confirm against an official calendar ([Calendarific 2027](https://calendarific.com/holidays/2027/IN), [AirAsia planner](https://www.airasia.com/blog/india/public-holidays-long-weekends/); accessed 2026-12-23).

---

## 8. Metrics

### 8.1 North-star metric

**Filled batches per month.** A batch counts if it met its goal by the cutoff, has ≥20 distinct buyers and a goal ≥₹25,000 (thresholds stop trivial batches gaming the count).

Guardrails, reported beside it every week:

- On-time dispatch ≥90% (dispatched by `estDispatchBy` in the terms)
- Refunds:
  - 100% **started within 24 h** of the trigger, as the joint refund sentence promises; any miss is logged as an incident;
  - 100% credited, or escalated to manual handling, within 15 days (Plan 02 §6.7; legal backstop, §10.1);
  - median days to bank credit is tracked.
- Buyer complaint rate <2% of pre-orders

| Why this metric | Alternatives rejected |
|---|---|
| It is the moment both sides get value: the seller can produce and the buyer will get the product. It drives case studies and referrals, which are our growth engine. It is hard to fake. | **Committed GMV:** dominated by a few large batches and blind to fill rate; tracked as the #1 secondary metric. **Sign-ups/waitlist:** vanity. **Dispatched batches:** right outcome, but it lags 2–6 weeks and is slow to steer by; kept as a guardrail. |

**Secondary metrics:**

- Filled GMV (₹)
- Fee revenue and contribution per filled batch
- Batch fill rate
- Platform-sourced GMV share (§4.6)

### 8.2 Driver tree

```text
Filled batches / month
= Launched batches × Fill rate
  Launched batches = (New sellers activated + Returning sellers) × batches per seller
    New sellers activated = Seller waitlist/sign-ups × activation (sign-up → batch live)
    Returning sellers     = Filled sellers × batch-#2 rate
  Fill rate = f( goal sized to audience, interest-list size, launch-day shares,
                 batch-page conversion, reminder cadence, platform-sourced demand )
```

### 8.3 Full funnels with target conversion (ESTIMATES for the pilot; recalibrate at the P+16 review)

**Seller funnel**

| Step | Event | Target step conversion |
|---|---|---|
| Landing visit → waitlist / sign-up | `page.viewed` → `waitlist.joined` / `auth.signup_completed` | 8–15% (warm referral traffic higher) |
| Sign-up → organisation created | `organisation.created` | 70% |
| Org → verified (KYC/bank; FSSAI for food) | `organisation.verified` | 80% |
| Verified → product listed | `product.created` | 85% |
| Product → batch draft | `batch.draft_created` | 85% |
| Draft → batch live | `batch.launched` | 55% (pilot: 90%, concierge) |
| Live → first external pre-order | `preorder.checkout_succeeded` | 95% |
| Live → 50% of goal | `batch.milestone_reached` (50) | 70% |
| Live → goal met | `batch.goal_met` | 50–60% |
| Goal met → dispatched on time | `batch.dispatched` (daysVsPromise ≤0) | ≥90% |
| Filled → batch #2 within 120 days | second `batch.launched` | 30–40% |

**Buyer funnel**

| Step | Target (warm: seller share / WhatsApp) | Target (cold: discovery/ads) |
|---|---|---|
| Batch page view → checkout started | 12–20% | 3–5% |
| Checkout started → paid | 60–75% (UPI-first, OTP-only) | 50–60% |
| **Page view → pre-order** | **7–12%** | **1.5–3%** |
| Pre-order → follow maker / marketing opt-in | 30% / 20% | 25% / 15% |
| Pre-order → shares the batch | 10% | 5% |
| Pre-order → second pre-order (any seller) within 180 days | 15% | 10% |

These conversion targets assume the page is trustworthy and fast. The examples page currently illustrates **30%** (440/1,480), which is unrealistically high even for warm traffic. See §13.

### 8.4 CAC / LTV assumptions (ESTIMATES — update monthly from real data)

| Assumption | Value | Basis |
|---|---|---|
| Avg filled GMV per batch | ₹60–80k (pilot); ₹1–1.5L (beta) | Goal-sizing rule §4.4 and MOQ table §1.2 |
| Filled batches per active seller per year | 2–3 | Food SKUs/festive cycles; to be measured |
| Take rate (success fee) | 6–7% of filled GMV (D5) | §6 |
| Variable cost per filled batch | Per Plan 02 §6.6a, per ₹1L filled: gateway 2.25% ex-GST (0.65% in the UPI upside); leakage ₹900 (50% fill) or ₹386 (70%); KYC, SMS and messages ≈₹350; ops ₹750; Buyer Protection accrual 0.5% on Tranche A batches | §6.3 |
| **Contribution per filled ₹1L** | **+₹1,254 (50% fill) / +₹1,825 (70%)** at standard rates; +₹3,494 / +₹3,700 in the UPI upside | Plan 02 §6.6a |
| **Contribution per active seller per year** | **₹2,000–16,650** | Low: 2 batches × ₹0.8L × 1.25%. High: 3 × ₹1.5L × 3.7% (UPI upside, 70% fill). Batch #1 is capped at ₹1.5L |
| Seller LTV (24 months, 50% annual retention ⇒ 1.5 years of contribution) | ₹3,000–25,000 | — |
| **Allowable CAC per *filled* seller (LTV/3)** | **₹1,000–8,300.** Planning ceiling **₹5,000**; hard stop **₹7,000**. | At the base-rate low end, the ceiling is above LTV/3. So paid seller acquisition waits for the UPI position (§6.3) |
| Buyer: revenue per pre-order | ₹30–60 (AOV ₹500–900 × 6–7%) | — |
| Buyer: contribution per pre-order | ₹6–33 | 1.25–3.7% (Plan 02 §6.6a) × AOV ₹500–900 |
| **Allowable HunchLabs-paid buyer CAC** | **≈ ₹0 at launch** | Buyers must come via sellers (BYOA). Paid buyer acquisition is only a seller-funded boost (G27). |

**Consequences:**

1. Seller acquisition must be founder-led, partner-led and referral-led. Paid seller acquisition is viable only below ~₹200 per qualified lead, with ≥5% lead → filled conversion (§5.3).
2. Platform-sourced buyers pay off only through repeat (a buyer who pre-orders 3+ times) or seller-funded boosts.

### 8.5 Success-rate targets

See §4.6 for liquidity targets.

| Measure | Pilot (to the pilot gate) | Beta (to ~P+26) | Scale |
|---|---|---|---|
| Fill rate | ≥60% | ≥50% | ≥50% |
| On-time dispatch | ≥90% | ≥90% | ≥95% |
| Refund started within the terms' SLA (24 h) | 100% | ≥98% | ≥98% |
| Buyer review avg | ≥4.3/5 | ≥4.3 | ≥4.4 |
| Seller NPS (post-batch) | ≥50 | ≥40 | ≥40 |
| Seller payment willingness (would pay standard fee next time) | ≥60% | — | — |

### 8.6 Growth dashboard spec (built on §9.2 events + read-only DB views; tool choice is Agent 1's)

| Panel | Contents | Cadence / owner |
|---|---|---|
| 1. North star | Filled batches (week/month/cumulative), filled GMV, fee revenue, contribution per batch, guardrails (on-time %, refund SLA %, complaint rate) | Weekly, F1 |
| 2. Live-batch board | Each live batch: % filled, days left, pre-orders/day (7-day avg), projected fill, **at-risk flag** (<40% of goal at 50% of duration), share-link clicks by channel | Daily, F2 |
| 3. Seller funnel | §8.3 steps by weekly sign-up cohort and acquisition source; time between steps | Weekly |
| 4. Buyer funnel | Views → checkout → paid by `refType`/`channel`; opt-in rates; share rate; repeat rate | Weekly |
| 5. Acquisition & CAC | Sellers by source (self-reported + UTM), spend per channel (manual input), CAC per launched and per filled seller, referral share | Monthly |
| 6. Liquidity | Fill rate, time-to-fill, platform-sourced GMV share, buyer multi-batch rate, seller batch-#2 rate | Monthly |
| 7. Trust & compliance | Refunds (count, days), late dispatches, complaints/disputes, moderation rejections (by reason), review ratings, consent opt-in/opt-out by channel, WhatsApp quality rating | Weekly |
| 8. Messaging cost | Messages by category/channel, cost, opt-out rate per template | Monthly |

---

## 9. Growth product requirements (for Agents 1 and 2)

These are **requirements**, not designs. Entity names reference Agent 1 (users, sessions, consent, roles, hosting) and Agent 2 (organisations, products, batches, pre-orders, payments, refunds, dispatch, moderation). "New" means growth needs a record that neither core plan may otherwise include; the owning agent decides the schema.

### 9.1 Feature requirements

**Priority key (round 2):**

- **MVP-A** = Track A, before money. No-code is acceptable.
- **MVP-P** = needed by P, the live-money pilot (gate P5, §7.0).
- **MVP-B** = needed by public beta (~P+12–14).
- **Later** = phase 3.

Where Plan 02 §13.2 phases an item differently, the Plan 02 phase is stated and wins for the build.

IDs G11–G19 and G25–G27 are "Later" items, listed after the MVP block; G28–G29 are MVP-B additions. IDs are stable references used throughout this doc, not a sequence.

**Rules from Plan 02 §14.3 that every G-item respects:**

1. No incentive for placing a pre-order before the batch is funded. Referral rewards only on `preorder.completed` (buyers) or the referee's first batch reaching DISPATCHED (sellers), and never from held funds.
2. Discounts and coupons are seller-funded only, snapshotted in the price paid.
3. Progress, countdowns and "left" counts come from real server counters only.
4. Interest lists and D3(c) reservations are never shown as paid pre-orders or next to the funding bar.
5. Attribution uses the allow-listed keys.
6. Marketing sends honour suppression and quiet hours; transactional sends are mandatory.
7. Sponsored or featured placement is labelled "Sponsored", with the ranking parameters published.
8. Release-policy copy renders from `releasePolicy`.

| ID | Feature | Priority | Owner | Entities / data needed | Analytics events (§9.2) |
|---|---|---|---|---|---|
| G1 | **Waitlist & invite codes** (seller + buyer), scored cohorts, invite redemption | MVP-A as an interim hosted form (week 1); in product from ~15 Jan (Plan 01 §13A P0-18) | Agent 1 | New `waitlist_entries` (role, category, city, audience bucket, source, referrer code, invite status); invite code → `users` on sign-up | `waitlist.joined`, `waitlist.invited`, `auth.signup_completed` |
| G2 | **Attribution capture**: `utm_*`, `ref`, `ch`, landing path; first- and last-touch on the anonymous session; persisted to `users` at sign-up and snapshotted on each pre-order and organisation; self-reported "how did you hear" | MVP-P | Agent 1 (session/user); Agent 2 (snapshot on `preorders`, `organisations`) | **Allow-list on the pre-order (Plan 02 §14.3-5, ≤1 KB, no PII):**<br>• `channel` ∈ {`wa`,`ig`,`qr`,`em`,`li`,`other`}<br>• `shareCode` (batch share code)<br>• `referralCode`<br>• `utmSource`/`utmMedium`/`utmCampaign` (≤64 chars each)<br>The user/session also keeps `refType` and `firstSeenAt`. 90-day cookie window | Context properties on all events |
| G3 | **Batch share links + dynamic OG image + QR poster**: canonical `/b/{batchSlug}`; channel-tagged variants (`?ch=` one of `wa`, `ig`, `qr`, `em`, plus `&ref={code}`); OG card shows product photo, early-batch price, goal in units, dispatch-by date and progress bucket with an "as of" date; printable A5 QR poster | MVP-P | Agent 2 (public batch data); Agent 1 (OG render route/hosting, cache ≤10 min) | `batches.slug`, public-safe batch summary; OG cache invalidation on milestone | `batch.share_link_copied`, `page.viewed` (pageType=batch) |
| G4 | **Public batch page social proof and terms**:<br>• **Real counters only:** progress = server committed capital of paid, non-cancelled, non-risk-held pre-orders; buyer count. Both shown only from 10% or 10 buyers (D11).<br>• Countdown to the real `closeAt`. "N left" only when `maxUnits − committed − reserved` is truly N. "₹X to go" = goal − committed.<br>• Verification badges (KYB, bank, GSTIN, FSSAI) only when VERIFIED; maker story.<br>• **Templated claims (§3.6):** refund rule above the fold, ships-by dates, and the `{releaseSentence}` rendered from `releasePolicy`.<br>• Early-bird tiers state their real limit. No "was ₹X" unless the prior-price rule is met.<br>• Optional "recent pre-orders" ticker: first initial + city, only with buyer display consent, only after progress is public, never synthetic.<br>• Interest counts labelled "interested", away from the bar | MVP-P | Agent 2 | Batch progress aggregate; org verification flags; buyer display-consent flag on `preorders`; release-policy sentence in the public DTO (Plan 02 §14.1) | `page.viewed`, `preorder.checkout_started` |
| G5 | **Interest list ("Notify me when it opens")** before a batch goes live, and "notify me about the next batch" after it fills or misses. Pre-money version: an interest list with an intended quantity ("no payment now"; §7.1 Phase 1A). Distinct from D3(c) reservations (Plan 02 `RESERVED` state). Neither is counted toward progress (Plan 02 §14.3-4) | MVP-A (no-code batch list); MVP-P in product (Plan 02 M3 `BatchInterest`) | Agent 2 (`BatchInterest`); Agent 1 (contact + consent) | batchId or organisationId, contact ref, channel, consent ref, converted preorderId | `batch.interest_registered`, `batch.interest_notified`, `batch.interest_converted` |
| G6 | **Marketing consent capture**, unbundled from pre-order T&Cs; per purpose (HunchLabs marketing; share contact with this maker for future batches; WhatsApp updates) and per channel; withdraw in ≤2 taps; append-only records | MVP-P | Agent 1 | `consent_records` (purpose, channel, notice version, surface, timestamp, withdrawn at) | `consent.granted`, `consent.withdrawn` |
| G7 | **Lifecycle messaging** (email + WhatsApp; SMS only for OTP/transactional over DLT): templates tagged utility/marketing/authentication; frequency caps; quiet hours 9pm–9am; suppression; per-template send log. Transactional messages (refund, delay, dispatch) can't be suppressed by marketing opt-out (Plan 02 §14.3-6). Triggers: see §9.3. | MVP-P: email + DLT SMS utility (Plan 02 MVP). WhatsApp: growth-owned, target P with fallback to Plan 02 Phase 2. MVP-B: marketing | Worker + `packages/email`; Agent 1 (consent/suppression); Agent 2 (domain events via outbox) | `message_log` (template, channel, category, recipient ref, status) | `message.sent`, `message.clicked`, `message.opted_out` |
| G8 | **Seller launch kit**: auto-generated WhatsApp broadcast text (Hindi/English), 1080×1920 story image with live progress, QR poster, caption suggestions, launch-day checklist | MVP-P (manual Canva) → MVP-B (auto) | Web (E1) using Agent 2 batch data | none new | `batch.launch_kit_downloaded` |
| G9 | **Seller-refers-seller codes**: a code per organisation. The referee gets the fee waiver on the first ₹50k of dispatched value. The referrer gets the same credit only when the referee's first batch reaches **DISPATCHED** (Plan 02 §14.1). Fee credits only: no cash or wallet | Codes + attribution MVP-B (Plan 01 T17). The reward ledger is Plan 02 Phase 2 (`SellerFeeCredit`), and the reward isn't advertised until it can be granted | Agent 1 (code on user/org, attribution at sign-up); Agent 2 (fee-credit ledger, applied at fee calculation) | New `referral_codes`, `referral_attributions`; fee credits as promotional credits, separate from cash (rule from old pricing doc §9) | `referral.code_shared`, `referral.attributed`, `referral.reward_granted` |
| G10 | **Analytics events + growth dashboard** (§8.6) | MVP-P | All; `packages/analytics` | Event taxonomy §9.2; read replica or warehouse for dashboard | — |
| G20 | **Goal calculator / audience-fit check** in the batch builder, plus a public page "How big should my first batch be?". Outputs:<br>• a suggested goal range (§4.4), bounded below by MOQ × unit cost (Plan 02 reviewer check) and above by `{tierCap}`;<br>• net proceeds after fee, GST on fee, TCS and TDS (Plan 02 §5.2 preview);<br>• **when each part is paid**: Tranche A ≤30% of goal and ≤ PO, then 60% and 10%. Also **the production cash gap the maker must fund** after Tranche A, under their release policy (§3.6).<br>It never promises that a batch will fill, and the public page shows the default release policy only | MVP-P in the builder (needed for honest sizing); MVP-B for the public page | Agent 2 (builder); web (public) | Inputs only (not stored beyond buckets) | `batch.goal_calculator_used` |
| G21 | **Review & testimonial capture** after delivery: rating, short text, optional photo, separate "publish my review" consent | Plan 02 Phase 2. Before then, manual consented collection for case studies | Agent 2 (`reviews` linked to `preorders`); moderation queue | Review + publish consent + moderation status | `review.submitted` |
| G22 | **Seller onboarding questionnaire** at organisation creation: category, audience size bucket, main channels, planned batch month, source | MVP-P | Agent 2 (`organisations` profile fields); Agent 1 (sign-up) | Buckets only | `organisation.created` |
| G23 | **Low-friction buyer checkout**: phone-OTP only, no password, account auto-created, ≤3 screens, UPI first; total price incl. shipping shown before payment (no drip pricing) | MVP-P | Agent 1 (phone OTP); Agent 2 (checkout) | — | `preorder.checkout_started/succeeded/failed` |
| G24 | **Admin growth ops**: tag sellers (cohort, founding maker), mark at-risk, export aggregated (non-PII) batch stats. Feature a batch, always labelled "Sponsored" (`isSponsored`, `featuredUntil`; Plan 02 §14.3-7) | Tags and at-risk at MVP-B; featuring in Plan 02 Phase 2 | Agent 2 admin | Tags on `organisations`/`batches` | `batch.featured` |
| G11 | **Public maker profile** (organisation page): story, verification, batch history (filled X, dispatched on time Y of Z), follow button | Later (early). Plan 02 builds the track-record view at MVP | Agent 2 | Track-record aggregate on `organisations` | `page.viewed` (pageType=maker), `maker.followed` |
| G12 | **SEO & programmatic pages**: per-page metadata; `sitemap.xml`; `robots.txt`; guide pages; category×city pages; indexable pages for dispatched batches (noindex for drafts/failed) | MVP-B (basics) → Later (programmatic) | Web; Agent 1 (hosting/SSR, caching) | Public batch/org data | `page.viewed` (pageType=guide/category_city) |
| G13 | **Follow maker + next-batch alerts** | Later (capture at MVP-B) | Agent 2 (new `follows`); G7 | buyer ↔ organisation | `maker.followed`, `batch.interest_notified` |
| G14 | **Weekly "new first batches" digest** (email + WhatsApp Channel) | Later | G7 + ops | Opt-in list | `message.sent` |
| G15 | **Discovery page ("Drops")**: filters (category, city, closing soon), ranking (verified + fill velocity) with the ranking parameters published, "Sponsored" label support | Later (≥15 live batches) | Agent 2 | Ranking fields | `page.viewed` (pageType=discover), `preorder.checkout_started` (refType=discovery) |
| G16 | **Cross-seller recommendations** on thank-you page/emails | Later | Agent 2 / analytics | Co-purchase aggregates | `recommendation.clicked` |
| G17 | **Collab batches** (two makers, one bundle) | Later | Agent 2 | Multi-org batch | — |
| G18 | **Creator/affiliate links** with enforced ad disclosure. Commission accrues only on `preorder.completed`, paid from HunchLabs' fee revenue. Gifted units never count toward a goal | Later | Agent 1 (creator role); Agent 2 (commission payout) | Affiliate code → preorder | `referral.attributed` (programme=creator) |
| G19 | **Gift pre-orders** (recipient address, gift note) | Later (before Rakhi) | Agent 2 | Recipient on preorder | `preorder.checkout_succeeded` (isGift) |
| G25 | **Embeddable progress widget / pre-order button** for maker website, Linktree, Shopify | Later | Web | Public batch summary | `page.viewed` (refType=embed) |
| G26 | **Buyer-refers-buyer** reward: a seller-funded price reduction (e.g. ₹50 off) on a *later* batch, granted only when the referee's pre-order reaches `preorder.completed`. Applied server-side and snapshotted in the price paid; never cash, wallet or platform-funded (Plan 02 §14.3-1/2) | Later (Plan 02 Phase 2 coupons) | Agent 2 (coupons) | Coupon ledger | `referral.reward_granted` |
| G27 | **Seller-funded boosts / featured slots**, labelled "Sponsored", with ranking parameters published | Later | Agent 2 (billing) | Boost orders | `billing.fee_charged` (feeType=boost) |
| G28 | **Experiment flags** for pricing and copy tests (extend `packages/feature-flags`) | MVP-B | Agent 1 (platform) | Flag + variant assignment logged | `experiment.exposed` |
| G29 | **Seller-facing source report**: per batch, pre-orders and page views by channel (WhatsApp / Instagram / QR / direct / HunchLabs discovery) from G2 tags. Helps makers learn what works, feeds case studies, and makes platform-sourced demand visible to the seller (retention lever, R7). | MVP-B | Agent 2 (seller dashboard) using G2 data | Aggregates only | `page.viewed` (seller dashboard) |

Existing flags (`panel_recruitment_enabled`, `ai_question_drafting_enabled`, `multi_campaign_packs_enabled`) belong to the old concept. Suggested new flags:

- `discovery_page_enabled`
- `seller_referrals_enabled`
- `upi_reserve_pay_enabled`
- `pricing_variant`
- `buyer_digest_enabled`

### 9.2 Analytics event taxonomy

Conventions follow `packages/analytics/src/index.ts`:

- Event names are `domain.action_in_snake_case`, past tense.
- Properties are camelCase.
- **IDs and buckets only.** No names, phone numbers, emails, addresses, pincodes (state or city tier at most), free text, or document numbers (GSTIN/FSSAI/PAN).

The old events map to new names:

| Old event | New event |
|---|---|
| `workspace.created` | `organisation.created` |
| `campaign.*` | `batch.*` |
| `response.submitted` | `preorder.checkout_succeeded` |
| `report.ready` | `batch.report_ready` |

`billing.checkout_succeeded` stays for seller fees.

**Plan 02 outbox events → analytics events (round 2).** Plan 02 §14.2 emits domain events. The worker maps them to analytics names, and Agent 3 owns those names (Plan 02 A3-1).

| Plan 02 outbox event | Analytics event |
|---|---|
| `batch.progress_milestone` (25/50/75/90/100) | `batch.milestone_reached` |
| `batch.funded` / `batch.failed` | `batch.goal_met` / `batch.goal_missed` |
| `batch.dispatched` | `batch.dispatched` |
| `preorder.confirmed` | `preorder.checkout_succeeded` |
| `preorder.refunded` | `preorder.refund_issued` |
| `preorder.delivered` / `preorder.completed` | `preorder.delivered` / `preorder.completed` (triggers G26 and G18 rewards) |
| `payout.released` | `payout.released` (amount bucket only) |

**Context properties** (attached by the tracker to every event, not per call):

- `anonymousId`, `userId` (internal UUID), `sessionId`
- `actorRole` (`seller` | `buyer` | `admin` | `anonymous`)
- `refType` (`seller_share` | `buyer_share` | `discovery` | `digest` | `search` | `ad` | `partner` | `embed` | `direct` | `unknown`)
- `channel` (`whatsapp` | `instagram` | `qr` | `email` | `linkedin` | `other`)
- `utmSource` / `utmMedium` / `utmCampaign` (first- and last-touch)
- `deviceType`, `appVersion`

**Buckets:**

- `amountBucket`: `<5k`, `5k-25k`, `25k-1L`, `1L-3L`, `>3L`
- `unitsBucket`: `<50`, `50-200`, `200-500`, `>500`
- `audienceSizeBucket`: `<500`, `500-2k`, `2k-10k`, `10k-50k`, `>50k`

```ts
// Proposed additions to AnalyticsEvent (names + properties only; Agent 1/2 own the implementation)
| { name: 'page.viewed'; properties: { pageType: 'home'|'pricing'|'batch'|'maker'|'guide'|'category_city'|'discover'; pageId?: string } }
| { name: 'waitlist.joined'; properties: { role: 'seller'|'buyer'; categoryHint?: string; audienceSizeBucket?: string; hasReferralCode: boolean } }
| { name: 'waitlist.invited'; properties: { role: 'seller'|'buyer'; cohort: string } }
| { name: 'auth.signup_started'; properties: { method: 'phone_otp'|'email'|'google'; role: 'seller'|'buyer' } }
| { name: 'auth.signup_completed'; properties: { method: 'phone_otp'|'email'|'google'; role: 'seller'|'buyer' } }
| { name: 'consent.granted'; properties: { purpose: 'hunchlabs_marketing'|'share_with_seller'|'whatsapp_updates'|'review_publish'; channel: 'email'|'whatsapp'|'sms'|'web'; surface: string; noticeVersion: string } }
| { name: 'consent.withdrawn'; properties: { purpose: string; channel: string } }
| { name: 'organisation.created'; properties: { organisationId: string; source: string; categoryHint: string; audienceSizeBucket: string } }
| { name: 'organisation.verification_submitted'; properties: { organisationId: string; docTypes: string[] } }
| { name: 'organisation.verified'; properties: { organisationId: string; badges: string[] } }
| { name: 'product.created'; properties: { organisationId: string; productId: string; category: string } }
| { name: 'batch.draft_created'; properties: { organisationId: string; batchId: string; productId: string; goalAmountBucket: string; goalUnitsBucket: string } }
| { name: 'batch.goal_calculator_used'; properties: { surface: 'builder'|'public'; suggestedUnitsBucket: string; chosenUnitsBucket?: string } }
| { name: 'batch.submitted'; properties: { batchId: string } }
| { name: 'batch.approved'; properties: { batchId: string } }
| { name: 'batch.rejected'; properties: { batchId: string; reasonCode: string } }
| { name: 'batch.interest_registered'; properties: { batchId?: string; organisationId: string } }
| { name: 'batch.interest_notified'; properties: { batchId: string; recipientsBucket: string } }
| { name: 'batch.interest_converted'; properties: { batchId: string } }
| { name: 'batch.launched'; properties: { batchId: string; durationDays: number; goalAmountBucket: string; hadInterestList: boolean; interestCountBucket: string } }
| { name: 'batch.share_link_copied'; properties: { batchId: string } }            // channel via context
| { name: 'batch.launch_kit_downloaded'; properties: { batchId: string; assetType: 'story_image'|'qr_poster'|'whatsapp_text'|'caption' } }
| { name: 'batch.milestone_reached'; properties: { batchId: string; milestonePct: 25|50|75|90|100; daysSinceLaunch: number } }
| { name: 'batch.goal_met'; properties: { batchId: string; daysToFill: number; buyerCountBucket: string; platformSourcedShareBucket: string } }
| { name: 'batch.extended'; properties: { batchId: string; extraDays: number } }
| { name: 'batch.goal_missed'; properties: { batchId: string; finalPctBucket: string } }
| { name: 'batch.production_confirmed'; properties: { batchId: string } }
| { name: 'batch.dispatched'; properties: { batchId: string; daysVsPromise: number } }
| { name: 'batch.featured'; properties: { batchId: string; surface: string } }
| { name: 'preorder.checkout_started'; properties: { batchId: string } }
| { name: 'preorder.checkout_succeeded'; properties: { batchId: string; preorderId: string; amountBucket: string; unitsBucket: string; paymentMethodType: 'upi'|'upi_reserve'|'card'|'netbanking'|'wallet'; isRepeatBuyer: boolean; isGift: boolean } }
| { name: 'preorder.checkout_failed'; properties: { batchId: string; failureCode: string } }
| { name: 'preorder.cancelled'; properties: { batchId: string; preorderId: string; by: 'buyer'|'system'|'admin'; reasonCode: string } }
| { name: 'preorder.refund_issued'; properties: { batchId: string; preorderId: string; reason: 'goal_missed'|'late_dispatch'|'cancelled'|'dispute'; hoursToInitiateBucket: string; daysToRefundBucket: string } }
| { name: 'preorder.delivered'; properties: { batchId: string; preorderId: string; daysLateBucket: string } }
| { name: 'preorder.completed'; properties: { batchId: string; preorderId: string } }   // delivered + return window passed
| { name: 'payout.released'; properties: { batchId: string; tranche: 'advance'|'main'|'holdback'; amountBucket: string } }
| { name: 'review.submitted'; properties: { batchId: string; organisationId: string; rating: 1|2|3|4|5; hasPhoto: boolean; publishConsent: boolean } }
| { name: 'maker.followed'; properties: { organisationId: string; surface: string } }
| { name: 'recommendation.clicked'; properties: { fromBatchId: string; toBatchId: string } }
| { name: 'referral.code_shared'; properties: { programme: 'seller_to_seller'|'buyer_to_buyer'|'creator' } }
| { name: 'referral.attributed'; properties: { programme: 'seller_to_seller'|'buyer_to_buyer'|'creator'; refereeRole: 'seller'|'buyer' } }
| { name: 'referral.reward_granted'; properties: { programme: string; rewardType: 'fee_credit'|'coupon'; amountBucket: string } }
| { name: 'message.sent'; properties: { channel: 'email'|'whatsapp'|'sms'; templateKey: string; category: 'utility'|'marketing'|'authentication'; audienceRole: 'seller'|'buyer' } }
| { name: 'message.clicked'; properties: { channel: string; templateKey: string } }
| { name: 'message.opted_out'; properties: { channel: string } }
| { name: 'billing.fee_charged'; properties: { organisationId: string; batchId: string; feeType: 'success_fee'|'launch_fee'|'boost'; amountBucket: string } }
| { name: 'experiment.exposed'; properties: { flag: string; variant: string } }
```

### 9.3 Lifecycle message map (G7)

Template categories follow WhatsApp Business Platform categories (§10.5). Every marketing message needs a recorded opt-in for that channel (G6).

| Trigger (domain event) | Seller message | Buyer message | Category |
|---|---|---|---|
| Waitlist joined | Welcome + "prepare your first batch" checklist | First-batch alerts confirmation | Utility (confirming their request) |
| Draft idle 3 days | Nudge + goal calculator | — | Marketing (email only unless WA opt-in) |
| Interest list opened | Launch-kit link | "You'll hear first when it opens" | Utility |
| Interest list (pre-money) older than 8 weeks | — | "Still interested? Reply YES to stay on the list" | Marketing (opted-in only) |
| Payments open (at P, interest list → live batch) | "Your batch is open for payment" | "Now open for payment. No payment was taken before today" | Marketing (opted-in only) |
| D3(c) only: goal met on reservations | "Reservations met the goal; payment window open" | Payment link to `/r/{code}` (pay the maker directly), at most 2 reminders, within quiet hours | **Transactional** (the buyer asked for it). DLT template with a whitelisted URL (Plan 01 §13A.5) |
| Tranche A released (seller) | "Advance of `{advanceAmount}` released; upload the supplier receipt by `{receiptDueAt}`" | — | Utility |
| Batch live | Launch-day checklist | Interest-list notification: "It's open" | Treat as **marketing** (product-availability alerts are likely marketing under Meta's rules; verify). The interest-list sign-up must capture WhatsApp opt-in. |
| Pre-order paid | Running tally (daily digest, not per order) | Receipt + rule + dispatch date. Share link in email or on the thank-you page only; keep the WhatsApp utility template free of promotional asks. | Utility |
| 25/50/75% | Milestone + suggested next post | "Your batch is 75% there" (with share ask) | Seller: utility. Buyer: **marketing** if it contains a share ask; otherwise utility. |
| Mid-point at <40% | At-risk playbook + call offer | — | Utility |
| 48h before cutoff | Final push script | Opted-in buyers only | Marketing |
| Goal met | Production checklist; how to request Tranche A against the PO; payout timing rendered from `releasePolicy` | "Confirmed: it's being made, ships between `{estDispatchFrom}` and `{estDispatchBy}`" | Utility |
| Goal missed | Options (extend once, relaunch smaller), learning summary | "Your refund has started." It follows the joint refund promise (§3.6): started within 24 h; your bank usually credits it in 5–7 working days. Separate opt-in ask for "notify me if it relaunches" | Utility (the relaunch ask is marketing) |
| Delay amendment (Plan 02 §5.6) | Buyer responses summary | "New ships-by date; choose continue or refund by `{dueAt}`" | Utility (mandatory) |
| Dispatched / delivered | Review prompt for buyers; batch #2 prompt | Tracking; then review request (+2 days) | Utility; review request is likely marketing (verify against Meta's category rules) |
| 30 days after delivery | Batch-#2 planning prompt | — | Marketing |
| Next batch opens | — | Followers/opted-in past buyers | Marketing |

---

## 10. Marketing compliance in India

**Not legal advice.** This section tells growth what to do. Items marked **(verify)** rest on secondary sources, or on primary URLs we could not read this session. All sources were accessed 2026-12-23. D14 calls for counsel review before public beta.

### 10.1 No investment, returns or deposit framing

| Rule | What it says | Growth implication |
|---|---|---|
| SEBI and crowdfunding | SEBI's 2014 crowdfunding consultation paper ([SEBI](https://www.sebi.gov.in/sebi_data/attachdocs/1403005615257.pdf)) was never turned into regulation. In 2016 SEBI cautioned that online platforms raising funds "similar to the platforms of stock exchanges" are unauthorised ([SEBI PR 137/2016](https://www.sebi.gov.in/media/press-releases/aug-2016/sebi-cautions-investors_33094.html)). On 21 Dec 2026 SEBI cautioned against unregulated platforms promising "capital appreciation alongside regular income" ([News on AIR](https://newsonair.gov.in/sebi-issues-cautionary-notice-to-public-regarding-unregulated-technology-platforms/), secondary). | Reward/pre-order sales issue no securities. Keep it that way: no equity, profit share, "ownership of the batch", or returns, in any copy, creator brief or pitch to buyers. |
| Collective Investment Scheme (SEBI Act s.11AA) | A CIS needs all of: pooled contributions, an expectation of "profits, income, produce or property", management on behalf of investors, and no day-to-day control by investors ([Indian Kanoon](https://indiankanoon.org/doc/97568346/)) | A fixed-price purchase of a unit, refunded if not made, has no expected return. Copy must never imply that buyers share in sales, inventory or upside. |
| BUDS Act 2019, s.2(4)(l)(i) | An advance for goods is excluded from "deposit" only if repayable when the goods aren't supplied. It is **deemed a deposit 15 days after the refund falls due** ([Taxmann summary](https://taxmann.com/post/blog/banning-of-unregulated-deposits-definitions-relevant-for-the-purposes-of-the-banning-of-unregulated-deposit-schemes-act); official text timed out; verify). | Refunds on a missed goal must be automatic and **well within 15 days**. Plan 02 enforces initiation ≤24 h and never later than 15 days (§6.7, P-5). Copy states the start time from the terms, not a landing day count (§3.6). "Deposit" must never be used for buyer payments. |
| Companies (Acceptance of Deposits) Rules 2014, r.2(1)(c)(xii)(a) | A company's advance for goods is excluded if appropriated against supply **within 365 days** ([summary](https://ca2013.com/?p=7065)) | Plan 02 bounds first payment → dispatch deadline at **≤90 days planned, ≤120 days hard** (P-5, D-8), well inside 365. Sellers must hold licences (FSSAI etc.) *before* taking pre-orders. |

**Banned words in all public copy, templates, ads and creator briefs:**

- assured / guaranteed (as an unconditional promise)
- returns, yield, invest / investor / investment
- capital (buyer-facing)
- fund / funding / funded (buyer-facing)
- deposit, pool, stake, share in, profit
- escrow (unless §10.2 applies)

Use instead: **pre-order, reserve, batch goal, minimum batch, goal met, full refund if the batch doesn't go ahead, ships by.**

### 10.2 Payments and the word "escrow"

- **RBI Payment Aggregator rules:**
  - PAs keep collections in an escrow account at a scheduled commercial bank.
  - The 2020 guidelines allowed settlement at Tr+1 where the merchant agreement lets the PA hold funds until a refund period ends ([RBI 2020](https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=11822)).
  - The 2025 PA Directions (updated Nov 2026) say settlement follows the PA–merchant agreement. A marketplace counts as a merchant and may not take payments for sellers it hasn't onboarded. Funds due to a merchant go only to that merchant's bank account ([RBI Directions](https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=12896&Mode=0)).
- **Hold products exist:**
  - Razorpay Route `on_hold` / `on_hold_until`, at +0.25% over the platform fee ([docs](https://razorpay.com/docs/api/payments/route/modify-settlement-hold), [Route](https://razorpay.com/route/))
  - Cashfree Easy Split delayed settlement ([docs](https://www.cashfree.com/docs/payments/split/settlements/delay/overview.md))
  - A true trustee escrow: RazorpayX Escrow+ ([docs](https://razorpay.com/docs/x/account-types/escrow/))
- **Growth implications:**
  - HunchLabs must not pool buyer money in its own account. That is Agent 2's design, but it bounds what marketing may claim.
  - Say **"escrow"** only if a trustee escrow (e.g. Escrow+) is used.
  - Otherwise say: **"Your payment is held by our RBI-regulated payment partner. `{releaseSentence}`"** (Plan 02 D-6 wording; release variants in §3.6). Never a fixed release description on generic pages.
  - In D3(c) seller-collected mode, HunchLabs holds nothing, so no hold, escrow or Buyer Protection wording appears (§3.6).
  - An inaccurate escrow claim is a misleading-advertisement risk under §10.3.
  - Nuance: RBI rules do call a PA's collection account an "escrow account". But in consumer copy, "escrow" suggests a neutral third party protecting *this buyer's* money. Use it only with a trustee escrow or with counsel sign-off (D14).

### 10.3 Advertising, influencers and dark patterns

| Rule | Key requirements | Applied to HunchLabs |
|---|---|---|
| **ASCI Influencer Guidelines** (2021; addenda Jul 2021 and 6 Mar 2025) ([ASCI codes](https://www.ascionline.in/the-asci-code-guidelines/)) | Upfront label ("Ad", "Sponsored", "Collaboration", "Partnership", "Free gift", "Affiliate", or the platform's paid-partnership tool), not in the bio or behind "more"; free product = material connection; influencers must check claims; health/finance influencers need stated qualifications | Every seeded or paid creator post (seller- or buyer-side) carries a label. Creator brief template includes the label rule and banned words (§10.1). No "invest in this maker" angle, which would pull in the finfluencer rules. **Founding Makers posting about HunchLabs in exchange for 0% fees is a material connection and needs a label.** |
| **ASCI deceptive design patterns guideline** (May 2023, applicable 1 Sep 2023) | Covers drip pricing, bait-and-switch, false urgency (may require showing the real stock position), disguised ads | Same controls as the CCPA table below |
| **ASCI synthetic-content labelling** (17 Sep 2026; effective ~3 months later, i.e. about now — verify) | Label AI-generated/synthetic content in ads | **Directly relevant.** Pre-order products often don't exist yet. Any AI render or mock-up on a batch page, ad or OG image must be labelled ("Illustrative render — final product may vary"). Real sample photos are preferred. |
| **CCPA Dark Patterns Guidelines 2023** ([CCPA guidelines page](https://ccpa.doca.gov.in/guidelines.php)); June 2025 self-audit advisory for e-commerce platforms; enforcement example: SpiceJet fined ₹1 lakh (Jul 2026, [press release](https://consumeraffairs.gov.in/pages/press-release)) | 13 specified patterns (list per text; verify): false urgency, basket sneaking, confirm shaming, forced action, subscription trap, interface interference, bait and switch, drip pricing, disguised advertisement, nagging, trick question, SaaS billing, rogue malware | See the mapping table below. **Run and file the self-audit before public beta.** |
| **CCPA Misleading Ads & Endorsements Guidelines 2022** (same page; content per text, verify) | Endorsements must be genuine, current, experience-based; disclose material connections; disclaimers can't contradict the claim. CPA s.21 penalties up to ₹10 lakh (₹50 lakh repeat); endorser bans 1–3 years. | Case studies use real ledger numbers only. Buyer reviews are never edited to change meaning. No "verified buyer network" claim (§13 #2). |
| **Consumer Protection (E-Commerce) Rules 2020** (verify) + **E-Commerce Amendment Rules 2026** (11 Sep 2026; [PDF](https://consumeraffairs.gov.in/public/upload/admin/cmsfiles/whatsnews/E_Commerce_Amendment_Rules_2026_2026-09-11_18-12-39.pdf), **not read: must be reviewed**) | Marketplace shows seller name/address/contact, return/refund/delivery terms, country of origin. Grievance officer acknowledges within 48h and resolves within a month. Sellers can't refuse a refund for late delivery against the stated schedule. | Every batch page shows the maker's legal details, the ships-by date, and the late-delivery refund right. Grievance contact sits in the footer of every page and message. |

**Dark-pattern controls mapped to our growth features (all MVP):**

| Pattern | How it could creep into HunchLabs | Control |
|---|---|---|
| False urgency | Countdown not matching the close; "only 12 left" when untrue; stale progress in cached OG images/stories; interest counts dressed as orders | Countdown reads the real `closeAt`, which an early close changes, with 24 h buyer notice (Plan 02 §5.4). "N left" only when `maxUnits − committed − reserved` = N (capacity); "₹X to go" = goal − committed capital. OG/story images carry an "as of" timestamp and cache ≤10 min (G3). Interest counts are labelled "interested" and kept away from the bar (Plan 02 §14.3-3/4). |
| Basket sneaking | Pre-ticked gift wrap, tip, "buyer protection" | No pre-ticked paid add-ons, ever |
| Confirm shaming | "No thanks, I don't support small makers" | Neutral decline wording |
| Forced action | Requiring WhatsApp opt-in or a share to complete a pre-order; forcing app/account | Marketing opt-in optional and unticked. OTP only for verification. Share is never a condition. |
| Interface interference | Hiding the refund rule or the cancel option | Refund rule above the fold; cancel path ≤2 taps (Agent 2 policy) |
| Bait and switch | Early-batch price differs at checkout; render ≠ product | Price snapshot on the page = price at checkout; render labels (ASCI 2026) |
| Drip pricing | Shipping or fees revealed at the last step | All-in price (incl. shipping, GST) on the first price shown (G23) |
| Disguised advertisement | Featured/sponsored batches unlabelled; creator posts unlabelled; Founding Maker co-promotion unlabelled | Every featured or sponsored slot is labelled "Sponsored", with ranking parameters published (Plan 02 §14.3-7; G15/G24/G27). ASCI labels on creator and perk-linked posts |
| Nagging | Repeated nudges | Frequency caps and quiet hours in G7: max 1 buyer marketing message per batch per 72h, max 4/month |
| Trick question | Confusing double-negative consent text | Plain, positive consent statements, tested with 5 users |

### 10.4 DPDP Act 2023 and Rules 2025: consent for marketing data

- **Timeline:**
  - Rules notified 13 Nov 2025 (G.S.R. 843(E)) ([eGazette](https://egazette.gov.in/WriteReadData/2025/267647.pdf)).
  - Consent-manager provisions from 13 Nov 2026.
  - **Notice, consent, children's data and data-principal rights from 13 May 2027** ([summary](https://en.wikipedia.org/wiki/Digital_Personal_Data_Protection_Act,_2023); verify against the gazette).
  - Our scale phase begins under the full regime, so **build to it from day 1**. Retrofitting consent on an existing buyer list is costly, and old consents may not qualify.
- **Requirements that shape growth:**
  - Consent must be free, specific, informed, unconditional and unambiguous.
  - Notice must stand alone and itemise data and purposes.
  - Withdrawal must be as easy as giving consent.
  - "Voluntarily provided" data covers only the stated purpose ([PRS summary](https://prsindia.org/billtrack/digital-personal-data-protection-bill-2023)).
  - **Pre-order data can't be reused for HunchLabs or seller marketing without separate consent.**
  - Under-18s need verifiable parental consent, and no tracking or targeted ads.
  - Penalties up to ₹250 cr (security), ₹200 cr (breach notice / children), ₹50 cr (other) (verify).
- **Our design:** G6 provides three separate, unticked opt-ins:
  1. HunchLabs updates about new first batches.
  2. Share my contact with {maker} for their future batches.
  3. WhatsApp updates for this order. Utility messages tied to the order are covered by the transaction; the opt-in is captured for WhatsApp policy.
- **Data handling:**
  - Analytics stays PII-free (§9.2).
  - Buyers confirm age (18+ declaration) at checkout. Products aimed at children aren't promoted with targeted ads.
  - Retention: delete marketing data on withdrawal, and keep consent logs append-only (Agent 1).

### 10.5 WhatsApp Business Platform

- **Opt-in:** needs the person's number plus an opt-in confirming they want messages from the business. Opt-outs made on or off WhatsApp must be honoured. Best practice is a separate opt-in per message type ([WhatsApp Business Policy](https://whatsappbusiness.com/policy/)).
- **Templates:**
  - Business-initiated messages need approved templates in marketing, utility or authentication categories.
  - Miscategorisation has consequences.
  - Per-user marketing-message limits apply across all businesses ([template docs](https://developers.facebook.com/docs/whatsapp/business-management-api/message-templates/)).
  - Implication: classify per §9.3 and don't disguise a share-ask as utility.
- **Pricing:**
  - Per message since 1 Jul 2025.
  - India marketing rate rose 1 Jan 2026.
  - Utility inside the service window is charged from 1 Oct 2026, with 1,000 free service messages per number per month.
  - **India accounts must be on INR billing by 31 Dec 2026**, so set the BSP account up in INR from the start ([Meta pricing](https://developers.facebook.com/docs/whatsapp/pricing/)).
  - Reference rates: marketing ≈ ₹0.86–0.97, utility ≈ ₹0.12–0.16, authentication ≈ ₹0.12–0.13 per message (Meta rate card as quoted by BSP Interakt; BSP markups vary).
- **Commerce policy:** prohibits medical/healthcare products, drugs and misleading business models; food and cosmetics aren't named ([Commerce Policy](https://www.facebook.com/policies_center/commerce)). Consistent with D8 exclusions.
- **TRAI:** WhatsApp, as an OTT service, isn't covered by TCCCPR (verify). DPDP and Meta policy govern it.

### 10.6 TRAI TCCCPR: promotional SMS and DLT

- **Regulations:** TCCCPR 2018 and amendments (Feb 2025; further amendments 18 Sep 2026 and 4 Nov 2026 are listed but their contents are unverified) ([TRAI regulations](https://www.trai.gov.in/release-publication/regulations)).
- **Feb 2025 amendment (verify):**
  - 140-series numbers for promotional calls; 1600-series for service/transactional.
  - Header suffixes (-P/-S/-T/-G).
  - Mandatory opt-out in promotional messages.
  - Digital consent acquisition on DLT.
  - Complaint thresholds leading to sender suspension.
- **Growth implications:**
  - **Use SMS only for OTP and order-critical transactional messages.** These are service/transactional templates over DLT (A1.8).
  - **No promotional SMS in 2027.** Marketing goes by email and WhatsApp with opt-in.
  - DLT Principal Entity registration ≈ ₹5,900 incl. GST on one operator portal ([SMSGatewayHub](https://crm.smsgatewayhub.com/knowledge-base/article/what-are-the-dlt-registration-charges)). Header and template registration usually go through the SMS aggregator.
  - Never cold-call or cold-message sellers from scraped numbers. Outreach is Instagram DMs and replies to public business contacts, and stops at the first "no".

### 10.7 Category and tax rules that affect growth

| Topic | Rule (status) | Growth implication |
|---|---|---|
| FSSAI for online food sellers | E-commerce food businesses must display a valid FSSAI number. Reported rule that food reach the buyer with ≥30% shelf life or ≥45 days before expiry (verify). Basic-registration turnover limit: ₹12 lakh historically; a March 2026 FSSAI reform release reports a higher threshold (₹1.5 cr) (verify the effective date) ([FoSCoS](https://foscos.fssai.gov.in/)). | FSSAI number mandatory for food sellers (D9) and shown as a badge. Pre-order lead time + shelf life means **shelf-stable products only** (D8). |
| Legal Metrology (Packaged Commodities) Rules, r.6(10) (verify) | E-commerce listings must declare manufacturer/packer, origin, net quantity, MRP, unit sale price, best-before, consumer-care contact | Batch builder (Agent 2) requires these fields for packaged goods before a batch can go live |
| Cosmetics Rules 2020 | Manufacture needs a State licence (COS-8); no misleading claims (r.36) ([CDSCO](https://cdsco.gov.in/opencms/opencms/en/Cosmetics/cosmetics/)) | Personal care deferred to phase 3; claims checklist at listing |
| GST for small sellers via e-commerce operators | From 1 Oct 2023, unregistered/composition suppliers may make **intra-state supplies of goods only** via ECOs, with conditions; **inter-state requires GST registration** (Notification 34/2023-CT; verify) | **Unregistered makers can sell only within their own state on HunchLabs.** This reinforces the one-city/one-state atomic network (§4.2). Batch pages restrict delivery pin codes accordingly (Agent 2). Nudge growing sellers to register. |
| TCS under GST s.52 | 0.5% from 10 Jul 2024 (Notification 15/2024-CT; verify) | Withheld from seller payouts. Show on the payout calculator (§6.4) so it isn't seen as a hidden fee. |
| TDS on e-commerce (former s.194-O) | 0.1%; now in s.393 of the Income-tax Act 2025 from 1 Apr 2026, per Plan 02 §6.5 (secondary; **CA**) | Same as above |
| UPI MDR | PSS Act s.10A amended Aug 2026. Gazette of 14 Sep 2026 reportedly bars charges on UPI/RuPay-debit payments ≤₹2,000 ([YourStory](https://yourstory.com/2026/09/no-charges-on-upi-transactions-up-to-rs-2000)). A reported 0.4% above ₹2,000 is **unverified**. | If confirmed, most pre-orders (₹300–1,000 via UPI) carry no gateway fee. That is an upside to §6.3 economics. Confirm with the PA before pricing is final. |

### 10.8 Pre-publish compliance checklist (every ad, post, template, OG image, case study)

1. No banned words (§10.1); "escrow" only if §10.2 holds.
2. Every number shown is live or dated ("as of"), from the ledger, never rounded up.
2a. Refund timing, ships-by dates, caps and "when the maker is paid" come from the batch terms (§3.6). They are never typed into generic copy.
2b. No incentive tied to placing a pre-order before funding: no cashback, credit, coupon or creator per-order fee (Plan 02 §14.3-1).
3. Countdown = real cutoff; "left" = real remainder.
4. All-in price shown first; no pre-ticked add-ons.
5. Renders or mock-ups labelled as illustrative or synthetic.
6. Paid, gifted or perk-linked endorsements carry an ASCI label.
7. Maker's legal details, ships-by date, refund rule and grievance contact are reachable from the page.
8. Recipient has opt-in for this channel and purpose; frequency caps respected; unsubscribe present.
9. Food listings: FSSAI number and Legal Metrology declarations present; no health or therapeutic claims.
10. A second person (F2 or counsel for templates) reviews before first use; approved templates are versioned.

---

## 11. Budget scenarios

Founder and engineer time is the real budget in both scenarios. Cash amounts exclude salaries and engineering/infra (Agent 1).

### 11.1 Lean, in two stages (round 2: the spend follows the track)

**Lean-A (~₹30,000/month): Track A, from W0 to P−2.** There are no live batches, so there's no paid, creator or BSP spend. The WhatsApp Business app (free) covers maker chats.

| Line | ₹/month | Notes |
|---|---:|---|
| Maker interviews and meetups (coffee, sample purchases) | 4,000 | ~15 interviews/month |
| Flea markets & community events | 8,000 | Visits; 1 summit pass/quarter amortised |
| No-code tools (forms, Canva, scheduling) | 3,000 | — |
| Founding Maker prep (product photos for interest-list pages; collecting supplier POs) | 8,000 | ~₹4k × 2 makers/month |
| Content (MOQ guide design, templates) | 3,000 | — |
| Local travel (incubators, makers, co-packers) | 4,000 | — |
| **Total** | **30,000** | — |

**Lean-B (~₹50,000/month): from P−2 to the pilot gate.**

| Line | ₹/month | Notes |
|---|---:|---|
| WhatsApp BSP + messages | 5,000 | AiSensy ₹1,500 or Interakt Growth ₹2,799, plus ~2,000 marketing messages at ~₹0.86–1.09, plus utility at ~₹0.12–0.16. INR billing. Optional in the pilot: receipts go by DLT SMS (Plan 01 §13A.1) |
| Email + small tools (Resend free tier → US$20; Canva; forms) | 3,000 | — |
| Flea markets & community events | 10,000 | — |
| Founding Maker launch support (photos, sample couriers) | 10,000 | — |
| **Platform cost of 0% Founding Maker batches** | 7,000 | ≈₹2,250 + leakage per ₹1L (Plan 02 §6.6a) × ~3 pilot batches × ~₹75k. Not marketing spend, but real cash |
| Creator tests (nano, flat fee or barter, disclosed) | 5,000 | — |
| Paid tests (Click-to-WhatsApp) | 6,000 | Scenario A, §5.3. Only once ≥3 case studies are live (~P+10 or later). Unspent amounts before then go to launch support |
| Local travel | 4,000 | — |
| **Total** | **50,000** | — |

**Expected (estimate):** the §7.2.3 targets.

- Pre-money, by go/no-go: 30 interviews, 6–10 Founding Makers signed, the provider decided on 22 Jan.
- Track B by P+16: 10–14 launched, 6–8 filled, ₹4–7L filled GMV, 400–600 buyers, 3 case studies, 1–3 active partners.

Outside the growth budget:

- one-off founder costs: DLT ≈₹5,900, counsel, CA, GST/TAN, and the **₹1,00,000 Buyer Protection seed** (Plan 02 D-5, a HunchLabs ledger reserve funded before the first Tranche A release);
- platform costs (Plan 01 §10.8).

### 11.2 Moderate (~₹2.5 lakh/month; range ₹2–3L) — **only after the pilot gate** (≥6 filled, ≥4 dispatched on time; ~P+12)

| Line | ₹/month | Notes |
|---|---:|---|
| Part-time community & content manager | 50,000 | Batch Club, Instagram, case studies |
| Freelance designer / video editor | 30,000 | Reels, launch kits, case-study assets |
| SEO writer (≈4 guides/month) | 20,000 | — |
| Creator partnerships | 45,000 | 2 seller-side micro + ~5 buyer-side nano, all disclosed |
| Paid seller acquisition | 40,000 | Click-to-WhatsApp ₹30k + Google intent ₹10k |
| Buyer retargeting subsidy for at-risk batches | 15,000 | ≤₹2k per batch, capped, logged as a learning cost. Ads carry no discount, cashback or credit (Plan 02 §14.3-1/2) |
| Events | 25,000 | Monthly shared "First Batch Corner" stall + 1 summit |
| PR freelance (no retainer) + launch-moment assets | 10,000 | — |
| Seller launch support | 10,000 | — |
| Tools | 5,000 | — |
| **Total** | **2,50,000** | — |

**Expected per quarter (estimate):** 50–70 batches launched; 25–40 filled; ₹25–45L filled GMV; 800–1,200 seller waitlist; 3,000–5,000 buyers; a second category or second city opened.

**Honest economics:** fee revenue at 6% is ~₹1.5–2.7L per quarter against ~₹7.5L spend, so blended CAC per filled seller (~₹20–30k) is far above the ₹5k planning ceiling (§8.4). This is an investment in density, content and community assets.

- Judge **paid lines by marginal CAC** against the ceiling.
- Judge **people lines by owned-channel growth**: waitlist from SEO/community, referral share.

### 11.3 Switching rules

| Move | Condition |
|---|---|
| Lean-A → Lean-B | P−2: gates P1 and P2 are met and P is set for two weeks out |
| Lean → moderate | Pilot gate passed **and** fill rate ≥50% **and** ≥2 seller referrals already happened organically |
| Moderate → lean | Fill rate <40% for 4 consecutive weeks, **or** marginal paid CAC above the ₹7k hard stop per filled seller for 2 months, **or** on-time dispatch <85% |
| Cut a paid line | It misses its KPI in §5.2/§5.3 for 2 consecutive test cycles (each ≥₹10k spend) |

---

## 12. Risks & kill criteria

### 12.1 Risk register

| # | Risk | Early signal | Mitigation | Owner |
|---|---|---|---|---|
| R1 | **Thin demand.** Buyers won't prepay and wait; makers prefer the WhatsApp status quo. | Warm page → pre-order <3%; Founding Maker sign rate <5% | Trust-first page (§3.3); UPI-first checkout; interest lists; interview evidence before building more | F1 |
| R2 | **Seller audiences too small**, so batches fail and refund storms follow | Fill rate <40%; median final % of failed batches <30% | Audience-fit rule (§4.4); smallest viable batch; interest list ≥1.5× goal; at-risk playbook | F2 |
| R3 | **Delivery failure after fill** (production problems, quality, lateness). The Kickstarter-style trust break. | Production-confirmation delays; buyer complaints | Short-cycle categories only; sample checks in pilot; tranche release (D4); public on-time record; late-dispatch refund policy (Agent 2) | F2 + Agent 2 |
| R4 | **No provider approves holds in time.** Route needs >₹40L turnover (Plan 02 P-3), and PayU/escrow are sales-led. "Escrow" claims may also be inaccurate | No written answer by Fri 22 Jan; refusal | Apply to Route, PayU and Cashfree in W0; trustee-escrow quotes in parallel. If there's no written hold by 22 Jan, D3(c) seller-collected reservations (§7.2.4); held money at beta via trustee escrow. Templated hold wording (§3.6) | F1 + Agent 2 |
| R5 | **Regulatory misread** (investment/deposit framing, e-commerce rules, DPDP consent, influencer disclosure) | Any notice or complaint; counsel review findings | §3.4 language rules; §10 checklist; counsel review before P (gate P4) and again before public beta | F1 |
| R6 | **Fee resistance** (zero-commission marketplaces, free WhatsApp) | <60% of sellers would pay the standard fee | Free until filled; fee tests §6.5; value proof in case studies | F1 |
| R7 | **Disintermediation.** After one batch, the seller runs the next on WhatsApp. | Batch-#2 rate <30% | Buyer follow graph and next-batch alerts (with consent); track-record badges; dispatch tooling; fee perks for batch #2 | F1 |
| R8 | **Progress manipulation.** A seller self-orders to fake momentum; fake buyers. | Same device/phone/payment instrument as the seller | Exclude seller-linked orders from public counts; policy ban; moderation (Agent 2) | Agent 2 |
| R9 | **Fraudulent seller** collects and disappears | KYC mismatches; unusual goal vs audience; a PO that can't be verified | KYC + bank verification. NEW sellers get ≤30% at goal-met, only against a phone-verified supplier PO under maker-checker; the rest comes at dispatch. ₹1.5L NEW cap; pre-orders ≤₹10,000 on advance batches. Buyer Protection backs the advanced share (Plan 02 §6.4, D-5, D-7) | Agent 2 |
| R10 | **Concierge doesn't scale**; founder bandwidth | Manual minutes per batch >180 at beta | Log minutes; automate launch kit (G8) and lifecycle (G7) by the pilot gate | F2 + E1 |
| R11 | **Category compliance burden** (FSSAI labelling, health claims) | Moderation rejections >20% | Category exclusions (D8); claims checklist in listing flow | Agent 2 |
| R12 | **Small wedge** (§1.6) | Growth flattens below ~1,000 active sellers | Expansion paths (§1.6) evaluated at ~P+36; not before | F1 |
| R13 | **The PO-gated advance misses home makers** who buy raw material at retail without a formal PO, part of the S1 core. Even with 30%, some makers can't fund the remaining ~70% | <50% of shortlisted makers have a verifiable PO, or can fund the rest after 30% (Q8) | Help makers get proformas from packaging and ingredient suppliers (channel #5); smallest viable runs; supplier credit against the locked order book; ESTABLISHED 50% after batch #1. If the signal persists, a joint review of D4 with Agent 2 | F1 + Agent 2 |
| R14 | **P slips and the maker pipeline goes stale.** Founding Makers run their batch elsewhere; interest lists decay | P estimate moves >4 weeks; interest-list refresh response <50% | Open lists only ≤8 weeks before P; 2 weeks' notice; Batch Club community; no date promises; §7.2.4 | F1 + F2 |
| R15 | **Engineering capacity.** The pilot cuts (Plan 02 ≈45, Plan 01 P0 35 engineer-days) need E2b, E3 and E4 from 4 Jan | D15 undecided by Mon 4 Jan | Hire or contract E2b, E3 and E4 (D15). Without E2b → base P (15 Mar). Without E3 → phone OTP slips past week 9 (Plan 01 §13A.4) | F1 |
| R16 | **A Tranche A default or fraud drains the Buyer Protection reserve.** A maker takes up to 30% and fails to ship. Worst case at the NEW cap: ₹45,000 per batch, against a ₹1L seed | A supplier receipt not uploaded within 5 business days; a supplier call fails; the reserve below 2× the largest open Tranche A | Maker-checker plus a supplier call before release; `riskHold` freezes Tranche B; pre-orders ≤₹10,000. Accrue 0.5% of filled GMV and re-base the rate at week 13 (Plan 02 D-5). Stop new Tranche A releases (the 0% variant) if the reserve falls below 2× the largest open Tranche A | Agent 2 + F1 |

### 12.2 Kill criteria (pre-money rows at go/no-go, Fri 12 Feb, and again at W13 if P is later; Track B rows at the P+16 review; any two "stop" signals in demand rows force a strategy rethink)

| Evidence | Working → continue / scale | Change a lever | Stop → rethink |
|---|---|---|---|
| **[A]** Founding Makers signed (of ~150 contacted) | ≥8 | 5–7 → widen ICP (apparel drops, creators) | <5 after 4 weeks of outreach (pain or offer is wrong) |
| **[A]** Shortlisted makers with a verifiable supplier PO/proforma | ≥50% | 30–50% → help with proformas via packaging partners; the 0% variant for the rest | <30% → the PO-gated advance doesn't reach the ICP. Joint review of D4 with Agent 2 |
| **[A]** Shortlisted makers able to fund the rest of the run after a ≤30% advance (Q8) | ≥50% | 30–50% → supplier-credit partners; smallest runs | <30% → the release policy blocks the ICP. Joint review of D4 with Agent 2 |
| **[A]** Interest-list interest (lists open ≥3 weeks) | ≥1.5× goal units for ≥3 makers | 1–1.5× → smaller goals, longer lists | <1× for most makers (audience-fit or offer is wrong) |
| **[B, P+16]** Fill rate across closed batches | ≥50% | 30–50% → smaller goals, longer interest lists | <30% across ≥10 closed batches |
| **[B]** Warm batch-page → pre-order | ≥7% | 3–7% → fix trust/checkout | <3% (buyers don't want prepaid pre-orders) |
| **[B]** Interest list → paid pre-order (first 72 h after opening) | ≥15% | 8–15% | <8% (lists are not intent) |
| **[A′, late case only]** D3(c) reservations → paid to the maker within the payment window | ≥60% | 40–60% → shorter windows, more reminders (≤2) | <40% (reservations aren't intent; wait for held money) |
| **[B]** On-time dispatch | ≥90% | 75–90% → tighten category/timeline rules | <75%, or any filled batch never delivered → pause new launches |
| **[A+B]** Seller willingness to pay the standard fee | ≥60% | 40–60% → test fee/launch-fee variants | <40% (move monetisation: Launch Desk, boosts, B2B) |
| **[B]** Seller referrals (organic) | ≥3 | 1–2 | 0 and seller NPS <20 |
| **[B]** Batch-#2 intent among filled sellers | ≥60% | 30–60% | <30% (one-off tool; LTV assumptions fail) |
| **[B]** Refunds & complaints | All refunds started within the terms' SLA; complaints <2% | 2–5% | >5%, or any consumer-commission or regulator notice |
| **[A]** Payment hold capability (provider path in writing, D-1) | By Fri 22 Jan | Later → D3(c) seller-collected reservations from 15 Feb; trustee escrow by public beta (§7.2.4) | No held-money path by W26 → product redesign with Agent 2 (pivot (a)) |

**If demand signals say stop, the pivot options are:**

- (a) "Interest list + reserve-now-pay-later" as a pure demand-validation product. This is closest to the old research concept.
- (b) B2B / corporate-gifting batch pre-orders.
- (c) Creator merch launches.
- (d) Festive hamper pre-orders only.

Choose using the interview evidence in §7.5.

---

## 13. Current site copy: what should change

Checked against `apps/web/src/app/layout.tsx`, the `(marketing)` pages, `components/marketing-shell.tsx` and `packages/email/src/index.ts`. Copy changes are for whoever owns the web app (E1). This plan doesn't edit them.

| # | Where | Issue | Change |
|---|---|---|---|
| 1 | Everywhere (layout metadata, home hero/badge/controls, FAQ, legal, methodology, email templates) | "Assured Batch Capital" / "Batch Capital" / "funded": investment-sounding jargon (§3.4) | Use "batch goal", "goal met", "pre-order price", "ships together" (§3.4 table). Rename nav "Batch Capital" → "How refunds work". |
| 2 | Home "How it works" intro and Step 2; how-it-works stage 3; pricing "Network Pre-order Quote ₹149+" and estimator option "HunchLabs Buyer Network"; "verified Indian buyers by city, state, and dispatch zone" | Advertises a buyer network that doesn't exist: misleading-ad risk (§10.3) and a promise we can't keep | Remove until G15 + real buyer base. Say "Share your pre-order page with your customers." |
| 3 | Pricing page offers (Free Draft, ₹499 Lite, ₹999 Plus, ₹149+ network, ₹9,900 managed) + estimator (`computeCampaignEstimateInr` with panel/incentive lines from the old research model) | Conflicts with free-until-filled; caps like "up to 100 commitments" make no sense for pre-orders | Replace with §6.1 and a payout calculator (fee, GST on fee, statutory withholding) |
| 4 | Home "Pre-Order Value Pricing … 18% GST tax breakdowns"; FAQ "18% GST tax invoices"; legal "quoted in INR with applicable 18% GST" | Product GST depends on HSN code. Many packaged foods and lower-priced apparel are taxed below 18% (verify with a CA after the 2025 GST rate rationalisation). 18% applies to HunchLabs' fee. | "GST as applicable to the product (set by the seller); 18% GST on HunchLabs' fee." |
| 5 | "Guarantee supplier MOQ coverage", "assured receivables", "refund guarantee", "never hidden fees", "fund first-batch PCB … instead of personal debt" | Absolute or financial claims | Specific, verifiable statements in the generic form of §3.6 (e.g. "Automatic refund to your original payment method if the goal isn't met"). Day counts appear only on batch pages, from the terms |
| 6 | Home/use-cases categories: Hardware & Kits, Wholesale & B2B (internal ids `apps`, `services`; images `cat_apps_saas.jpg`, `cat_consumer_services.jpg`) | Not MVP categories (Plan 02 P-10, C-3; joint decision D8) | Show the joint categories (D8): shelf-stable packaged food (snacks, spreads, shelf-stable beverages) and fashion & apparel at the pilot; home & lifestyle (non-electrical) as "coming at beta"; personal care "coming later" (no earlier than Q2 2027). Remove Hardware and B2B (not in 2027). Rename the ids and images, and drop apps/SaaS and consumer services |
| 7 | Header "Buyer Pre-orders" and footer "Buyer Pre-order Portal" → `/studies` (old respondent portal) | Dead-end for buyers | Point to a buyer explainer ("How pre-orders work for buyers") until G15 exists |
| 8 | FAQ contact form: "Work email", `name@company.in`, inquiry values `study`/`enterprise` | Home makers don't have work email | "Email", plus optional WhatsApp number with a separate opt-in tick (§10.4) |
| 9 | Examples page funnel: 1,480 views → 440 pre-orders (~30%) | Unrealistic even as an illustration | e.g. 6,000 views → 440 (7%), keep the "Illustrative" badge |
| 10 | Headline example: hero ₹2,50,000 vs ₹2,45,000 elsewhere; 500-pack batch; mock data "200 cartons" at ₹490 (Plan 02 C-4) | Inconsistent; too big for a typical first batch (§4.4) | Marketing hero: a realistic first batch, within the ₹1.5L NEW cap, e.g. 200 packs × ₹450 = ₹90,000, labelled "Example". Plan 02 keeps 500 × ₹490 = ₹2,45,000 as an ESTABLISHED-seller worked example (D-7). Both are fine as long as each is internally consistent |
| 11 | "Escrow", "escrow-backed", "Batch Vault" | May overstate the legal arrangement (§10.2; Plan 02 C-8) | Plan 02 D-6 wording via `{holdSentence}` (§3.3 #2). "Escrow" only on the trustee-escrow path |
| 12 | All `(marketing)` pages are `'use client'` | They can't export `metadata`, so every page shares the root title. No `sitemap`, `robots` or OG image. | Move interactivity into child client components. Add per-page metadata, `sitemap.ts`, `robots.ts`, `opengraph-image` (G12). |
| 13 | Footer links to `/design-system` and `/states` | Internal pages exposed and indexable | Remove from the public footer; `noindex` |
| 14 | Visuals: 3D "validation cube/prism" renders | Read as a fintech/research product; no makers or products | Real maker and product photography from Founding Makers (with consent) |
| 15 | No buyer value proposition anywhere | Buyers land on seller-jargon pages | Add the buyer strapline and a trust strip (§3.5) to every public batch page |
| 16 | Hard-coded payout, refund and timing claims anywhere in marketing copy ("Assured Batch Capital released", "refund in N days", "dispatch within N days", "cash before production") | The numbers belong to Plan 02's batch terms and are still changing (§3.6) | Generic copy on marketing pages; batch pages render from the terms. "Cash before cost" stays only in the bounded form: "Up to 30% of your goal, as soon as it's met, to pay your supplier" (§3.5, §3.6). Remove "fund first-batch PCB" and any unbounded version |

---

## 14. Decisions needed from the founder

D3, D4, D8, D9, D10 and D17 are **joint with Plan 02** (its D-15, D-2/D-4, D-9, D-7/D-10, D-8/D-11 and D-5). Round 3 records the values both plans now recommend. Copy stays templated (§3.6), so a later change needs no growth edits.

| # | Decision | Options | **Recommendation** |
|---|---|---|---|
| D1 | Public name for the funding target | Keep "Assured Batch Capital" / "Batch goal" / other | **Retire ABC; use "Batch goal"**; category label "all-or-nothing pre-orders" (§3.4) |
| D2 | Beachhead ICP and launch city | Food A / apparel B / all categories; city | **Shelf-stable food & beverage (≥90-day ambient shelf life), plus up to 2 apparel-drop slots in the pilot (wave 1, first if HunchLabs' FSSAI position is open), in the founder's home metro.** Default **Bengaluru** if indifferent: maker density, flea markets such as Sunday Soul Sante, and the site's sample zones already include BLR. |
| D3 | Pilot payment mode, and what runs before money (**joint with Plan 02 D-15**) | (a) Pay now, held by a provider: Route → PayU split → Cashfree quick-turn, with trustee escrow for beta (§6.2a); (b) UPI Reserve Pay; (c) seller-collected reservations (the maker is merchant of record) | **Interest lists (no money) from W3 in every case.** (a) at P, targeting Mon 15 Feb, via whichever path confirms holds in writing by Fri 22 Jan. (b) at public beta, not the pilot. (c) only if no hold is confirmed by 22 Jan: ≤10 Founding Makers, ₹1.5L cap, a 72-h payment window, no Buyer Protection, never for beta. Expect 15–40% of interest-list members to pay when lists open, and 50–70% of D3(c) reservations (estimates; measured in §12.2) |
| D4 | Release of buyer money after the goal is met (**joint with Plan 02 D-2, D-4**) | (i) NEW 0/90/10; (ii) NEW ≤30/60/10 against a verified supplier PO, ESTABLISHED ≤50/40/10, backed by Buyer Protection; (iii) round-1 60/40 | **(ii), the joint policy.** Tranche A ≤30% of the goal and ≤ the PO, under maker-checker with a supplier call; spend proof within 5 business days or Tranche B freezes. (i) remains the fallback where there's no PO or no partial release (§3.6). 60/40 retired. Review if <50% of shortlisted makers have a verifiable PO (§12.2) |
| D5 | Pricing (= Plan 02 D-3) | §6 | **Free until filled; 6% all-in success fee + GST on dispatched value; no buyer fee; 0% for the first 10 Founding Makers; test 5% vs 7% from public beta** |
| D6 | Remove the buyer-network offer and the ₹149/slot, ₹499 and ₹999 plans from the site now | Yes / keep as "coming soon" | **Yes, remove now** (§13 #2–3) |
| D7 | Budget level | Lean / moderate | **Lean until the pilot gate; moderate only on the §11.3 conditions** |
| D8 | Categories (**joint with Plan 02 D-9 / P-10**) | — | **Joint answer (round 3):**<br>• Pilot: shelf-stable packaged food & beverage plus up to 2 apparel slots.<br>• Public beta: adds non-electrical home goods.<br>• Personal care: no earlier than Q2 2027, once Plan 02's licence checks ship.<br>• Hardware and B2B: not in 2027.<br>• Apps/SaaS and services: out.<br>Indian origin only; Plan 02's prohibited list (cold-chain perishables, supplements/nutraceuticals, infant food, imports) |
| D9 | Seller eligibility and caps (**joint with Plan 02 D-7, D-10**) | Flat ₹1.5L for every NEW seller / higher NEW caps | **₹1,50,000 for every NEW seller (joint); ESTABLISHED ₹5L; TRUSTED admin-set ≤₹15L.** Shown seller-side as `{tierCap}`. Within the cap, batch-#1 sizing is audience-fit advice (§4.3 #3, §4.4). PAN + bank KYC mandatory; FSSAI mandatory for food. GST-unregistered makers may list with intra-state delivery only (§10.7; Plan 02 D-10) |
| D10 | Batch time limits and refund promise (**joint with Plan 02 D-8, D-11, P-5**) | — | **Joint values:**<br>• `estDispatchBy` ≤ cutoff + 45 days, 7-day grace.<br>• Holding ≤90 days planned, ≤120 days hard.<br>• Live window ≤30 days plus one ≤14-day extension.<br>• Refund: the exact sentence in §3.6.<br>Growth guideline for pilot batches: live 14–21 days, `estDispatchBy` ≤ cutoff + 30 days |
| D11 | When public progress shows | Always / after a threshold | **Show from 10% or 10 buyers; never inflated; can't be hidden again once shown** (adopted in Plan 02 §14.1) |
| D12 | Buyer-facing brand | Keep HunchLabs / sub-brand | **Keep HunchLabs in 2027.** Batch pages lead with the maker's brand, with "Pre-orders on HunchLabs". "Buyer Protection" (Plan 02 D-5: a capped refund commitment of up to ₹5,000 per pre-order) is used only on held-money batches with a Tranche A, in counsel-approved wording, never "insured". Never in D3(c) mode |
| D13 | Merchant-of-record and buyer-data ownership (with Agent 2) | HunchLabs marketplace / seller as merchant | **HunchLabs operates the marketplace.** Buyer contact goes to the seller for fulfilment only; sharing for the seller's marketing needs separate buyer consent (G6). |
| D14 | Counsel review | Before P / before public beta | **Pilot subset by Fri 5 Feb (gate P4):**<br>• buyer terms, refund sentence, the §3.4 language and §3.6 templates;<br>• release and Buyer Protection wording;<br>• D3(c) maker-direct copy;<br>• DPDP notices, e-commerce rule disclosures, interest-list pages.<br>Again before public beta for growth surfaces added since |
| D15 | Engineering staffing for the pilot cuts (**= Plan 02 D-16; Plan 01 §13A**) | (a) E2 alone on commerce; (b) add E2b, or lend E1 for ~20 days; (c) E3 and E4 for Plan 01's P0 | **(b) + (c), all from Mon 4 Jan:** E2b (a second commerce engineer), E3 full-time, E4 as a ~3-week DevOps contractor. E1 stays on web and growth. Without E2b, P is the base (≈15 Mar). Without E3, phone OTP comes ≈17 Feb at best (§7.0) |
| D16 | P and public dates | Publish a launch date / P-relative only | **Plan Track B on the base (P ≈ Mon 15 Mar), staffed for the early date (Mon 15 Feb).** No public launch date until P1 (hold in writing) and P2 (the ₹1 gate) are met. Founding Makers get 2 weeks' notice |
| D17 | Buyer Protection reserve (**joint with Plan 02 D-5**) | Fund it / no advance | **Fund it:** a ₹1,00,000 founder seed before the first Tranche A, plus 0.5% of filled GMV on Tranche A batches. Re-base at week 13. Counsel approves the wording by 5 Feb |

---

## 15. Assumptions about other modules (what growth needs Agents 1 and 2 to build)

### Agent 1 (users, auth, sessions, roles, consent, hosting)

| # | Assumption / requirement | Needed for |
|---|---|---|
| A1.1 | Inline checkout is **phone OTP only**; no password; account auto-created. Buyers may also sign in with Google or email OTP on `/auth/signin`, but need a verified phone before any pre-order. Sellers can use email, phone or Google. (Accepted as in Plan 01 X-13; funnels segment by `signupMethod`.) | G23, conversion targets §8.3 |
| A1.2 | An **anonymous session ID** persists (first-party cookie) and merges into the user at sign-up. First- and last-touch attribution is stored on the user. | G2 |
| A1.3 | Roles include `buyer`, seller `owner`/`member`, platform admin roles; one user can be both buyer and seller | Funnels, referrals |
| A1.4 | **Consent records** are per purpose and per channel, versioned to the notice shown, append-only, withdrawable in ≤2 taps; a suppression list is honoured by the worker | G6, G7, §10.4 |
| A1.5 | The waitlist endpoint and UI (P0-18, ~15 Jan) and attribution (P0-19) ship in Plan 01's P0 cut. Cohorts, invite codes and referral codes (G1, G9) ship in its P1 cut by Fri 5 Mar. Rewards are paid by Agent 2's fee-credit ledger (Plan 01 X-10). The week-1 interim form is imported only where its consent text allows | G1, G9 |
| A1.6 | Hosting supports SSR/ISR for public batch, maker and SEO pages; an OG-image route; `sitemap`/`robots`; short-link redirects; ≤10-minute cache on progress data | G3, G12 |
| A1.7 | Analytics transport (client + server) enforcing the §9.2 PII rules; feature flags with exposure logging | G10, G28 |
| A1.8 | OTP and transactional SMS over DLT-registered templates (§10.6): receipts, refunds, dispatch, and the D3(c) payment link. DLT Principal Entity on 28 Dec; templates ready ~22 Jan. If DLT is late, the email-OTP fallback (Plan 01 §13A.4). Agent 3 owns the text of non-OTP templates; Agent 1 registers them | G23, gate P3 |
| A1.9 | Rate limiting / bot protection on waitlist, interest-list and OTP endpoints | G1, G5 |
| A1.10 | Plan 01's cuts have owners (D15): P0 35 engineer-days (E3, E4, E1) by Wed 27 Jan; P1 20.5 by beta; P2 6.5 before 13 May 2027. Plan 01's P0 is gate P3 | §7.0 |

### Agent 2 (organisations, products, batches, pre-orders, payments, refunds, dispatch, moderation)

| # | Assumption / requirement | Needed for |
|---|---|---|
| A2.1 | Organisation verification states (KYC, bank, GSTIN, FSSAI) can be exposed publicly as badges. A track-record aggregate exists (filled count, on-time dispatch). | G4, G11 |
| A2.2 | Products carry story and media fields and a category taxonomy matching §1.3 (food sub-categories, apparel) | G4, G12 |
| A2.3 | `BatchInterest` before LIVE, and the states in §9.2. Each batch has a `publicCode`, a capital goal (`targetCapitalMinor`; units informational), `closeAt`, ships-by dates, and a public progress aggregate counting only paid, non-cancelled, non-risk-held pre-orders (Plan 02 P-6, P-14, §14.1) | G3, G4, G5, R8 |
| A2.4 | Checkout is UPI-first, shows the total (incl. shipping) on the first price screen, snapshots attribution, and stores buyer display consent | G2, G4, G23, §10.3 |
| A2.5 | Payment hold and refund per Plan 02 §6.2a and §6.7: refunds started ≤24 h; credited, or escalated to manual, ≤15 days. UPI Reserve Pay at public beta | §3.3, §3.6, §6.3 |
| A2.6 | Payout per `releasePolicy` (D4 = Plan 02 D-2/D-4: NEW ≤30/60/10 against a verified PO, ESTABLISHED ≤50/40/10; Buyer Protection reserve, D17). The fee engine supports a % success fee on dispatched value, `SellerFeeCredit` (Founding Makers at MVP, referral credits in Phase 2) kept separate from cash, a GST invoice on the fee, and statutory TCS/TDS | §6, G9 |
| A2.7 | Every state change emits a domain event via the outbox (worker consumes for lifecycle messaging and analytics) | G7, G10 |
| A2.8 | Moderation covers listing claims (FSSAI/label rules, prohibited items), reviews, "Sponsored" labelling, seller self-order detection | §10, G21, G27, R8 |
| A2.9 | Reviews linked to delivered pre-orders with a separate publish consent | G21 |
| A2.10 | Interest lists, follows and (later) discovery ranking fields | G5, G13, G15 |
| A2.11 | Admin tags, featuring and at-risk flags | G24 |
| A2.12 | Batch time limits (D10 = Plan 02 D-8) and a late-dispatch buyer remedy are enforced and shown on the batch page | §3.3, R3 |
| A2.13 | The public batch DTO carries everything §3.6 renders: `releasePolicy` (`advanceBps`, `advanceRequiresPo`, `dispatchBps`, `holdbackBps`, `buyerProtectionCapMinor`), the payment path (held, Cashfree quick-turn or D3(c)), `estDispatchFrom`/`estDispatchBy`/`dispatchDeadlineAt`, and the seller's tier cap (seller-side only) | §3.6, G4, G20 |
| A2.14 | `Batch.isSponsored` and `featuredUntil` exist and drive the "Sponsored" label; ranking parameters are publishable (Plan 02 §14.3-7) | G15, G24, G27 |
| A2.15 | Outbox events in Plan 02 §14.2, including `preorder.completed`, reach the worker for analytics mapping (§9.2) and reward triggers (G9, G18, G26) | G9, G10, G26 |

---

## 16. Sources, verification status and open research items

All sources were accessed **2026-12-23**. Sources are cited inline next to each claim. This section lists what is **not yet verified** and must be checked before the claim goes into public copy, pricing or legal text.

### 16.1 To verify before public beta (owner F1, with counsel where noted)

| # | Item | Why it matters | Current status |
|---|---|---|---|
| V1 | Content of the **Consumer Protection (E-Commerce) Amendment Rules 2026** (11 Sep 2026) | May add marketplace duties relevant to pre-orders | PDF located, not read ([link](https://consumeraffairs.gov.in/public/upload/admin/cmsfiles/whatsnews/E_Commerce_Amendment_Rules_2026_2026-09-11_18-12-39.pdf)). **Counsel.** |
| V2 | Provider eligibility and terms: Route's >₹40L turnover gate and use-case approval; PayU hold limits; trustee-escrow cost; whether gateway fees are returned on refunds | Gate P1, D3, §6.3 economics | Plan 02 D-1 and §6.2a. Nothing confirmed in writing yet. **Agent 2 + F1** |
| V3 | UPI ≤₹2,000 zero-charge rule (Sep 2026 gazette) and any MDR above ₹2,000 | §6.3 upside case | Secondary reports only |
| V4 | UPI Reserve Pay eligibility for a pre-order marketplace; UPI-app coverage (esp. Google Pay/PhonePe) | D3(b), now at public beta | Provider docs: ₹10k cap, 90 days; eligibility "contact support" |
| V5 | BUDS Act s.2(4)(l) and Companies Rules wording on advances (15-day deemed-deposit point; 365 days) | D10 refund SLA and time limits | Law-firm summaries; official text timed out. **Counsel.** |
| V6 | CCPA Dark Patterns Guidelines text (13 patterns) and June 2025 self-audit advisory requirements | §10.3 controls; self-declaration | Listing verified; text not machine-readable |
| V7 | DPDP phase dates (core obligations 13 May 2027) | §10.4 design timeline | Secondary summary + gazette link |
| V8 | FSSAI: e-commerce shelf-life-at-delivery rule; basic-registration turnover threshold (₹12 lakh vs reported ₹1.5 cr) | D8/D9 | Conflicting/unverified |
| V9 | GST: intra-state-only rule for unregistered sellers via ECOs (Notification 34/2023-CT); TCS 0.5%; e-commerce TDS 0.1% (now s.393 of the Income-tax Act 2025, per Plan 02 §6.5) | D9, payout calculator | Unverified by this plan; Plan 02 cites the notifications (CA-1, CA-4). **CA.** |
| V10 | Product GST rates after the 2025 rationalisation (for site copy §13 #4) | Copy accuracy | Not verified this session; seller sets per HSN. **CA.** |
| V11 | TRAI TCCCPR amendments of Sep and Nov 2026 | SMS/OTP templates | Listed, contents unverified |
| V12 | ASCI synthetic-content labelling guideline (17 Sep 2026) exact effective date and label wording | Render labels on batch pages | Listed on ASCI codes page |
| V13 | Meta's own India WhatsApp INR rate card | Messaging budget | Rates via BSP pages; Meta's table is dynamic |
| V14 | India search volumes for target keywords (Keyword Planner) | SEO plan §5.2 #11 | Not public; run in week 2 |
| V15 | Flea-market stall fees in the launch city | §5.2 #2 budget | Not published; ask organisers |
| V16 | 2027 festival dates (Eid, Holi, Rakhi, Diwali) | §7.6 | Sources disagree; use the official calendar |
| V17 | Typical co-packer/supplier advance (%), and whether suppliers give credit against a locked order book | D4, R13, §3.6 advance variant | **Unverified assumption** (30–50% advance). Test in interviews (Q8) and W2 partner calls; no new web research this round |
| V18 | Whether interest-list pages and D3(c) reservation pages attract the CP E-Com Rules seller disclosures and the 2026 amendment duties | §7.1 Phases 1A/1A′ | Assumed yes and built to it. **Counsel** (Plan 02 L-4, L-8) |
| V19 | Pilot engineer-days | §7.0 P scenarios | **Resolved in round 3:** Plan 02 §13.3 (≈45) and Plan 01 §13A (P0 35) |
| V20 | Whether Route (or Cashfree) allows separate transfers per tranche from one payment, each with its own hold and release. Whether PayU supports partial release | §3.6 variants, gate P1 | Plan 02 §6.4 lists them as open. **Agent 2 + F1, in writing** |
| V21 | The 50–70% share of D3(c) reservations that pay | §7.1, §12.2 | Estimate, unsourced. Measure if D3(c) runs |

### 16.2 Source quality notes

- **Market sizes conflict by definition:** D2C GMV estimates range from US$10B to US$87B, and brand counts from 9k to 250k. We use bottom-up proxies instead (Shiprocket active merchants, FSSAI registrations) and label the SAM as an estimate (§1.6).
- **Some numbers come from vendors or agencies** (ClickPost RTO data, Superads/OwlClaw ad benchmarks, influencer rate cards, IndiaMART MOQs) and are used as ranges. Treat them as directional and replace them with our own test data by the P+16 review.
- **Crowdfunding benchmarks are global and partly dated** (Indiegogo 2013; Mollick 2014; LaunchBoom self-reported). They inform the shape of the plan, not its targets. The targets in §4.6 and §8 are our estimates, recalibrated at the P+16 review.
- **Research gaps** (budget-limited this session):
  - Indian-origin Kickstarter projects
  - BackerKit/Gamefound/Pozible/Ulule pre-order modes
  - Nykaa/Zepto/Instamart onboarding terms
  - Home-baker/cloud-kitchen counts
  - Dead-stock surveys

  None of these changes a recommendation. Dead stock is tested in interviews (§7.5).

---

## 17. Change log, rounds 2–3 (reconciliation with Plans 01 and 02)

Neither round used new web research. Unverified items are marked in §16 (V17–V19 added in round 2; V19 resolved and V20–V21 added in round 3).

### 17.1 Round 2

| # | Change | Where | Driven by |
|---|---|---|---|
| 1 | **Incentives.**<br>• Seller referral credit now fires at the referee's first DISPATCHED batch, not at fill.<br>• Buyer referral (G26) fires at `preorder.completed`, and is seller-funded, on a later batch only.<br>• Creator commissions accrue only at `preorder.completed`, with no per-pre-order fees on live batches; gifted units don't count.<br>• Waitlist move-ups give an earlier slot only.<br>• Partner referral fees come from fee revenue on dispatched value.<br>• Ads carry no discount or cashback | §5.2 #5, #6, #9; §5.3; §7.3; G9, G18, G26; §10.8 | Plan 02 §14.3-1/2, §14.1 |
| 2 | **Real counters only.** Progress counts exclude risk-held orders; countdown on `closeAt`; "N left" uses capacity (`maxUnits − committed − reserved`), not goal − count; interest counts labelled and kept off the bar; prior-price rule for "was ₹X" and early-bird claims | §3.2, §3.3, G4, §10.3 | Plan 02 §14.3-3/4 |
| 3 | **"Sponsored" labels** on every featured or sponsored slot, including admin featuring, with ranking parameters published | §4.5, G15, G24, G27, §10.3 | Plan 02 §14.3-7 |
| 4 | **Templated claims (new §3.6).**<br>• "Cash before cost", "refund within 7 days", the ₹1.5L cap, the 45-day dispatch window and the ~90-day bound now render from the batch terms.<br>• Release-policy copy variants: 0/90/10, ≤30% PO-gated advance, 60/40, and the slip-path 100% at goal.<br>• "Cash before cost" is withdrawn while 0/90/10 is the default. The headline is now "sold before you make it" | §0, §3.2–§3.6, §9.3, §10.1–§10.2, §13 #5/#16 | Plan 02 §6.4, §6.7, §5.1, P-5, §14.3-8, C-14–C-16 |
| 5 | **Launch plan rebuilt** around P (the pilot live-money date) instead of a hard-coded week 5:<br>• Track A runs before money, including a D3(c) reservation-only pilot.<br>• Track B is scheduled relative to P.<br>• Six-part gate to P, P scenarios (Base W19–W22), a slip plan, staffing with E3 for Plan 01, and DLT lead time.<br>• Pilot wave 1 is 3–5 food makers (M7). Targets, budget, kill criteria and launch moments are re-timed | §7.0–§7.2, §7.6, §11, §12, D3, D15, D16 | Plan 01 §13 (T1–T19, F-0); Plan 02 §13 (M0–M7), D-1, P-3 |
| 6 | **Unit economics aligned.** Fee on dispatched value. Plan 02 §6.6 figures cited: 2.655% gateway, 3.3% before ops, the Founding Maker cost, and seller net ≈92.3%. The ITC upside is shown. Contribution and LTV lows were corrected (₹2,400 / ₹3,600 / ₹1,200). Plan 02's "1.6% of collected" failure cost is flagged as 2.655% of collected (= 1.6% of target) | §6.1, §6.3, §6.4, §8.4 | Plan 02 §6.6, D-3 |
| 7 | **Categories aligned** to Plan 02 P-10: food with ≥90-day ambient shelf life (no chilled cold brew), apparel, home non-electrical, Indian origin. Apparel moves to pilot wave 2. One joint decision remains (beauty/hardware timing, D8). Site categories fixed (§13 #6) | §1.3, §7.6, D2, D8, §13 | Plan 02 P-10, D-9, §4.1, C-3, M7 |
| 8 | **Joint decisions** D4/D8/D9/D10 now recommend adopting Plan 02's values: tiered release, D-7 caps, D-8 windows, the 150-day bound. Growth guidelines for pilot batches are kept separate from the platform limits | §4.3, §14 | Plan 02 A3-5, §17 |
| 9 | **Smaller alignments.** WhatsApp is growth-owned with a Plan 02 Phase-2 fallback. Reviews (G21) and featuring (G24) move to Plan 02 Phase 2. Attribution allow-list keys are defined. An outbox → analytics event map is added, with `preorder.completed` and `payout.released`. TDS is cited as s.393. Plan 01 X-13 checkout behaviour is accepted. D12 drops "protected by" until D-5 | §9, §10.7, §15 | Plan 02 §13.2, §14.2, §14.3-5, §6.5; Plan 01 X-10, X-13 |

Some round-2 rows above (4, 5, 6, 7 and 8) are superseded by round 3 below.

### 17.2 Round 3 (sync with Plan 02 round 2 and Plan 01 §13A)

| # | Change | Where | Driven by |
|---|---|---|---|
| 1 | **Joint release policy is the default copy.**<br>• NEW sellers: ≤30% at goal-met against a verified supplier PO under maker-checker, then 60% at dispatch and 10% after the delivery window.<br>• ESTABLISHED sellers: ≤50/40/10.<br>• Buyer Protection (₹1L seed + 0.5% of filled GMV, up to ₹5,000 per pre-order) is a new D17.<br>• A bounded "cash before cost" claim is restored: "Up to 30% of your goal, as soon as it's met, to pay your supplier."<br>• Fallback variants: 0% (no PO, or PayU without partial release), Cashfree quick-turn, D3(c) maker-direct. 60/40 is retired.<br>• New risk R16 (the reserve depleting); R9 and R13 rewritten | §0, §1.4, §3.2–§3.6, §4.3, §5.2 #5, §6.1, §7.5 Q8, §9.1 G20, §9.3, §12, §13 #16, D4, D12, D17, A2.6, A2.13 | Plan 02 §6.4, D-2, D-4, D-5 |
| 2 | **Joint numbers adopted everywhere:**<br>• NEW cap ₹1.5L (ESTABLISHED ₹5L, TRUSTED ≤₹15L);<br>• dispatch ≤ cutoff + 45 days with 7-day grace;<br>• holding 90 days planned, 120 hard (replacing 150);<br>• the exact refund sentence (`{refundStartHours}` and "within 7 days" retired);<br>• UPI Reserve Pay at public beta;<br>• categories: pilot food + 2 apparel slots (wave 1), home goods at beta, personal care from Q2 2027, no hardware/B2B in 2027.<br>₹2,45,000 is now an ESTABLISHED example | §1.3, §3.3, §3.6, §4.3–§4.4, §6.3, §10.1, §13 #6/#10, D2, D3, D8–D10, A2.5, V4 | Plan 02 D-7, D-8, D-9, D-11, D-15, P-5, P-10 |
| 3 | **P re-dated** from Plan 02 §13.3 and Plan 01 §13A.4, replacing the round-2 placeholder (Plan 02 60–90 engineer-days, base W19–W22):<br>• early Mon 15 Feb (W7), with two commerce engineers;<br>• base Mon 15 Mar (W11), with E2 alone;<br>• late: D3(c) reservations from 15 Feb, held money ≈ Apr – early May.<br>Track A dated around Fri 22 Jan (provider), Fri 5 Feb (lawyer) and Fri 12 Feb (go/no-go). Track B, launch moments, targets, budget, kill rows, D15, D16, staffing (E2b, E3, E4) and the slip plan (DLT late → email OTP; FSSAI → apparel first) re-timed. Pilot gate ~P+12, wave 2 ~P+4 (a joint point). **May is now only the late case** | §0, §7.0–§7.2, §7.6, §11, §12, D15, D16, A1.5, A1.8, A1.10, V19 | Plan 02 §13.3, D-16; Plan 01 §13A |
| 4 | **Unit economics cite Plan 02 §6.6a:** +₹1,254 / +₹1,825 per ₹1L at 50% / 70% fill (standard rates), and the upside and no-Tranche-A rows. Our ₹1,530 is reconciled. Gateway cost 2.25% ex-GST, which settles our 2.655% point. Break-even ≈4.75%; ₹12–15L filled GMV/month for fixed costs. Contribution, LTV and CAC lows recomputed (₹2,000 / ₹3,000 / ₹1,000). Founding Maker budget line re-costed; the ₹1L Buyer Protection seed sits outside the growth budget | §4.3, §6.1, §6.3, §8.4, §11.1 | Plan 02 §6.6, §6.6a, D-3 |
| 5 | **Pre-money terms disambiguated.** Our "batch list / reservation-only pilot" is renamed **interest list** (Phase 1A, no money). **D3(c)** now means Plan 02's seller-collected reservation fallback (Phase 1A′), with its own copy, the payment-link transactional message (Plan 01 §13A.5) and a kill row. The round-2 rejection of maker-collected payment is withdrawn for this time-boxed case | §3.3, §3.6, §7.1, §9.1, §9.3, §10.2, §12.2, D3, V18, V21 | Plan 02 D-15, §13.3; Plan 01 §13A.5 |
| 6 | **Residual inconsistency, flagged for Agent 2:** Plan 02 §13.1 M7 still says "food category only", but P-10 and the joint category decision allow up to 2 apparel slots in the pilot. We follow the joint decision | §7.1, D2, D8 | Plan 02 §13.1 vs P-10 |
