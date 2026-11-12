/**
 * Confirmed GST tax slab mapping for 25 pharmaceutical & healthcare categories
 * In accordance with latest GST Council recommendations (56th GST Council).
 */

export const CATEGORY_GST_RATES = {
  // 1. Drops: 5% — medicinal drops
  "drops": 5,

  // 2. Gel: 5% — medicinal or cosmetic use
  "gel": 5,

  // 3. Cream: 18% — medicated or cosmetic
  "cream": 18,

  // 4. Dusting Powder: 5% — medicinal dusting powder
  "dusting-powder": 5,

  // 5. Inhaler: 5% — medicinal inhalers
  "inhaler": 5,

  // 6. Respules: 5% — medicinal formulations
  "respules": 5,

  // 7. IV Fluids: 5% — qualifying medicinal formulations
  "iv-fluids": 5,

  // 8. Gargles: 5% — medicinal formulations
  "gargles": 5,

  // 9. Mouth Wash: 18% — ordinary mouthwash
  "mouth-wash": 18,

  // 10. Soap: 5% — toilet soap bars
  "soap": 5,

  // 11. Powder: Product-dependent (ORS/Eno: 5%, Nutritional/Protein: 18%)
  "powder": 18,

  // 12. Baby Drops: 5% — medicinal drops
  "baby-drops": 5,

  // 13. Face Wash: 18% — generally 18%
  "face-wash": 18,

  // 14. Shampoo: 5%
  "shampoo": 5,

  // 15. Counter Products: 5% — OTC medicinal products
  "counter-products": 5,

  // 16. Surgical Products: 5% — qualifying medical and surgical products
  "surgical-products": 5,

  // 17. Health Drinks: 18% — product-dependent (Bournvita, Horlicks, Complan, Boost)
  "health-drinks": 18,

  // 18. Laxative Powders: 5% — medicinal formulations
  "laxative-powders": 5,

  // 19. Baby Products: Product-dependent (Baby soap/shampoo: 5%, skincare/lotions/creams: 18%)
  "baby-products": 18,

  // 20. Balms & Pain Killers: 5% — medicinal products
  "balms-and-pain-killers": 5,

  // 21. Medical Devices: 5% — unless specifically exempted
  "medical-devices": 5,

  // 22. Toothpaste: 5%
  "toothpaste": 5,

  // 23. Cosmetics & Others: 18% — generally 18%
  "cosmetics-and-others": 18,

  // 24. Ointment: 5% — medicinal ointments
  "ointment": 5,

  // 25. Lotion: 18% — generally 18%
  "lotion": 18,
};

export const CATEGORIES_LIST = [
  { id: 1, name: "Drops", slug: "drops", rate: "5%", rateNum: 5, notes: "Medicinal drops" },
  { id: 2, name: "Gel", slug: "gel", rate: "5%", rateNum: 5, notes: "Medicinal & pain-relief gel" },
  { id: 3, name: "Cream", slug: "cream", rate: "18%", rateNum: 18, notes: "Medicated or cosmetic creams" },
  { id: 4, name: "Dusting Powder", slug: "dusting-powder", rate: "5%", rateNum: 5, notes: "Medicinal dusting powder" },
  { id: 5, name: "Inhaler", slug: "inhaler", rate: "5%", rateNum: 5, notes: "Medicinal inhalers" },
  { id: 6, name: "Respules", slug: "respules", rate: "5%", rateNum: 5, notes: "Medicinal respiratory formulations" },
  { id: 7, name: "IV Fluids", slug: "iv-fluids", rate: "5%", rateNum: 5, notes: "Qualifying medicinal formulations" },
  { id: 8, name: "Gargles", slug: "gargles", rate: "5%", rateNum: 5, notes: "Medicinal formulations" },
  { id: 9, name: "Mouth Wash", slug: "mouth-wash", rate: "18%", rateNum: 18, notes: "Oral hygiene & antiseptic" },
  { id: 10, name: "Soap", slug: "soap", rate: "5%", rateNum: 5, notes: "Toilet soap bars" },
  { id: 11, name: "Powder", slug: "powder", rate: "Product-dependent", rateNum: 18, notes: "ORS/Eno: 5%, Protein/Supplements: 18%" },
  { id: 12, name: "Baby Drops", slug: "baby-drops", rate: "5%", rateNum: 5, notes: "Paediatric medicinal drops" },
  { id: 13, name: "Face Wash", slug: "face-wash", rate: "18%", rateNum: 18, notes: "Skincare cleansing formulations" },
  { id: 14, name: "Shampoo", slug: "shampoo", rate: "5%", rateNum: 5, notes: "Hair care & medicated shampoos" },
  { id: 15, name: "Counter Products", slug: "counter-products", rate: "5%", rateNum: 5, notes: "Over-the-counter medicines" },
  { id: 16, name: "Surgical Products", slug: "surgical-products", rate: "5%", rateNum: 5, notes: "Medical and surgical consumables" },
  { id: 17, name: "Health Drinks", slug: "health-drinks", rate: "18%", rateNum: 18, notes: "Bournvita, Horlicks, Complan, Boost" },
  { id: 18, name: "Laxative Powders", slug: "laxative-powders", rate: "5%", rateNum: 5, notes: "Medicinal formulations (Isabgol, Pet Saffa)" },
  { id: 19, name: "Baby Products", slug: "baby-products", rate: "Product-dependent", rateNum: 18, notes: "Baby soap/shampoo: 5%, Lotions/creams/wipes: 18%" },
  { id: 20, name: "Balms & Pain Killers", slug: "balms-and-pain-killers", rate: "5%", rateNum: 5, notes: "Medicinal products (Zandu, Moov, Iodex)" },
  { id: 21, name: "Medical Devices", slug: "medical-devices", rate: "5%", rateNum: 5, notes: "BP monitor, Glucometer, Oximeter, Nebulizer" },
  { id: 22, name: "Toothpaste", slug: "toothpaste", rate: "5%", rateNum: 5, notes: "Oral care pastes" },
  { id: 23, name: "Cosmetics & Others", slug: "cosmetics-and-others", rate: "18%", rateNum: 18, notes: "General cosmetics & specified products" },
  { id: 24, name: "Ointment", slug: "ointment", rate: "5%", rateNum: 5, notes: "Medicinal ointments" },
  { id: 25, name: "Lotion", slug: "lotion", rate: "18%", rateNum: 18, notes: "Topical lotions & skincare" },
];

/**
 * Resolves the confirmed GST tax slab rate (%) for any category and product.
 * Handles product-dependent exceptions for Powder, Baby Products, and Health Drinks.
 *
 * @param {string} [category] Category slug or display name
 * @param {string} [productName=""] Optional trade or generic product name
 * @returns {number} GST rate (5 or 18)
 */
export function getCategoryGstRate(category, productName = "") {
  const normCat = (category || "").toLowerCase().trim().replace(/\s+/g, '-');
  const normName = (productName || "").toLowerCase();

  // 11. Powder: Product-dependent
  if (normCat === "powder" || normCat === "powders") {
    if (normName.includes("ors") || normName.includes("eno") || normName.includes("electral")) {
      return 5;
    }
    return 18;
  }

  // 17. Health Drinks: Product-dependent (Bournvita, Horlicks, Complan, Boost etc. = 18%)
  if (normCat === "health-drinks" || normCat === "health-drink") {
    return 18;
  }

  // 19. Baby Products: Product-dependent
  if (normCat === "baby-products" || normCat === "baby-care") {
    if (normName.includes("soap") || normName.includes("shampoo")) {
      return 5;
    }
    return 18;
  }

  // Direct slug lookup
  if (CATEGORY_GST_RATES[normCat] !== undefined) {
    return CATEGORY_GST_RATES[normCat];
  }

  // Common aliases & human-readable label lookup
  const aliases = {
    "drops": 5,
    "gel": 5,
    "cream": 18,
    "creams": 18,
    "dusting powder": 5,
    "dusting-powder": 5,
    "inhaler": 5,
    "inhalers": 5,
    "respules": 5,
    "respule": 5,
    "iv fluids": 5,
    "iv-fluids": 5,
    "gargles": 5,
    "gargle": 5,
    "mouth wash": 18,
    "mouth-wash": 18,
    "mouthwash": 18,
    "soap": 5,
    "soaps": 5,
    "baby drops": 5,
    "baby-drops": 5,
    "face wash": 18,
    "face-wash": 18,
    "facewash": 18,
    "shampoo": 5,
    "shampoos": 5,
    "counter products": 5,
    "counter-products": 5,
    "surgical products": 5,
    "surgical-products": 5,
    "laxative powders": 5,
    "laxative-powders": 5,
    "laxatives": 5,
    "balms & pain killers": 5,
    "balms and pain killers": 5,
    "balms-and-pain-killers": 5,
    "medical devices": 5,
    "medical-devices": 5,
    "toothpaste": 5,
    "toothpastes": 5,
    "cosmetics & others": 18,
    "cosmetics and others": 18,
    "cosmetics-and-others": 18,
    "ointment": 5,
    "ointments": 5,
    "lotion": 18,
    "lotions": 18,
  };

  const rawClean = (category || "").toLowerCase().trim();
  if (aliases[rawClean] !== undefined) {
    return aliases[rawClean];
  }

  // Default to 5% medicinal rate
  return 5;
}
