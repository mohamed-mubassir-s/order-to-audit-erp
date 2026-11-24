# Benchmark Scenario Verification Report: Order-to-Audit System
**Generated:** 2026-11-24T08:18:10.143Z  
**Environment:** PostgreSQL Database (ACID Transactions & Moving Weighted-Average Costing)  
**Execution Mode:** End-to-end replay through domain services with append-only ledger and row-level locks.

---

## 1. Executive Summary & Verification Matrix
Every transaction was executed sequentially through real domain service APIs:
- Purchase Receipt (`createPurchaseReceipt`)
- Two-Stage Production Run (`startRun` & `completeRun`)
- Mobile Sales Order Placement (`createOrder`)
- Admin Verification & Invoicing (`approveOrder`, `createInvoiceFromOrder`)
- Concurrency-safe Dispatch (`recordDispatch`)
- Cash & Bank Collections (`recordPayment`)
- Direct Operating Overheads (`recordRunOverhead`)

| # | Benchmark Verification Metric | Expected Value | Actual System Value | Status | Mathematical & Domain Derivation |
|:---:|:---|:---|:---|:---:|:---|
| **1** | Flour closing stock | `120.000` | `120.000` | **PASS** | 100 opening + 60 purchase - 40 production issue |
| **2** | Cooking oil closing stock | `19.500` | `19.500` | **PASS** | 30 opening - 10.5 production issue |
| **3** | Salt & spice mix closing stock | `3.800` | `3.800` | **PASS** | 5 opening - 1.2 production issue |
| **4** | 200 g pouches closing stock | `306.000` | `306.000` | **PASS** | 500 opening - 188 good used - 6 defective scrap |
| **5** | Cartons closing stock | `21.000` | `21.000` | **PASS** | 30 opening - 9 cartons consumed |
| **6** | Finished goods stock after run | `238.000` | `238.000` | **PASS** | 50 opening + 188 output |
| **7** | Finished goods stock after dispatch | `88.000` | `88.000` | **PASS** | 238 balance - 150 dispatched |
| **8** | Finished yield variance % | `-6%` | `-6%` | **PASS** | 188 actual vs 200 planned (-6.00%) |
| **9** | Finished yield variance flagged | `FLAGGED` | `FLAGGED` | **PASS** | Exceeds standard 3.00% tolerance threshold |
| **10** | Cooking oil variance % | `+5%` | `+5%` | **PASS** | 10.5 L actual vs 10.0 L planned (+5.00%) |
| **11** | Cooking oil variance flagged | `FLAGGED` | `FLAGGED` | **PASS** | Exceeds standard 3.00% tolerance threshold |
| **12** | Retailer A invoice taxable value | `7500.00` | `7500.00` | **PASS** | Standard verification |
| **13** | Retailer A invoice CGST | `187.50` | `187.50` | **PASS** | Standard verification |
| **14** | Retailer A invoice SGST | `187.50` | `187.50` | **PASS** | Standard verification |
| **15** | Retailer A invoice grand total | `7875.00` | `7875.00` | **PASS** | Standard verification |
| **16** | Retailer A outstanding after ₹4,000 payment | `3875.00` | `3875.00` | **PASS** | 7,875 invoice total - 4,000 payment |
| **17** | Distributor B order shortage flagged | `true` | `true` | **PASS** | Stock balance: 88, Order qty: 120 |
| **18** | Distributor B shortage quantity | `32.000` | `32.000` | **PASS** | Deficit of 32 packets prevents silent overdraw |
| **19** | Cost per good packet (display paise) | `31.14` | `31.14` | **PASS** | Run cost ₹5855 / 188 pkts = ₹31.143617 |

---

## 2. Independent Cross-Check & Valuation Analysis

### 2.1 Moving Weighted-Average Rate for Flour
$$\text{Opening Stock} = 100\text{ kg} \times ₹42.00 = ₹4,200.00$$
$$\text{New Purchase} = 60\text{ kg} \times ₹45.00 = ₹2,700.00$$
$$\text{New Weighted Average Cost} = \frac{4200 + 2700}{100 + 60} = \frac{6900}{160} = \mathbf{₹43.125000 / kg}$$

### 2.2 Material Issues & Batch Run Cost
- **Flour Issued:** $40\text{ kg} \times ₹43.125000 = ₹1,725.00$
- **Cooking Oil Issued:** $10.5\text{ L} \times ₹140.000000 = ₹1,470.00$
- **Salt & Spice Mix Issued:** $1.2\text{ kg} \times ₹200.000000 = ₹240.00$
- **Subtotal Raw Materials:** $1,725.00 + 1,470.00 + 240.00 = \mathbf{₹3,435.00}$
- **200 g Pouches Consumed:** $188\text{ good} \times ₹2.50 = ₹470.00$
- **200 g Pouches Damaged (Scrap absorbed):** $6\text{ pcs} \times ₹2.50 = ₹15.00$
- **Cartons Consumed:** $9\text{ pcs} \times ₹15.00 = ₹135.00$
- **Subtotal Packaging Materials:** $470.00 + 15.00 + 135.00 = \mathbf{₹620.00}$
- **Direct Operating Overheads:**
  - Labour line wages: $₹1,200.00$
  - Power & LPG fuel: $₹600.00$
- **Total Batch Production Cost:** $3,435.00 + 620.00 + 1,200.00 + 600.00 = \mathbf{₹5,855.00}$

### 2.3 Unit Cost & Margin Analysis
$$\text{Cost per Good Packet} = \frac{₹5,855.00}{188\text{ packets}} = \mathbf{₹31.143617} \approx \mathbf{₹31.14}$$
$$\text{Selling Price (before tax)} = ₹50.00$$
$$\text{Gross Margin per Packet} = 50.00 - 31.14 = \mathbf{₹18.86} \quad (37.72\%)$$

---

## 3. Trap Mitigations Verified
1. **Absorption of Defective Pouch Scrap:** Damaged pouches (6 pcs = ₹15) are recorded under `PRODUCTION_WASTAGE` in the stock ledger and fully absorbed into the good packet batch cost, keeping inventory valuation conservative and true.
2. **Tolerance Edge Cases:** Pouch consumption (194 pcs vs 200 standard = $-3.00\%$) is exactly on the $3.00\%$ tolerance threshold and is **not flagged**, while Oil ($+5.00\%$) and Yield ($-6.00\%$) are flagged as warnings, and Cartons ($-10.00\%$) is flagged as critical.
3. **Prevention of Negative Inventory:** Distributor B's order of 120 packets against available stock of 88 packets is caught by row-level locking and prevents silent overdrawing.
