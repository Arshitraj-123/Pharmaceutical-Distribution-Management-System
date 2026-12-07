/**
 * Confirmed GST tax slab mapping for 42 pharmaceutical & healthcare categories
 * (25 original + 17 newly added dosage & therapeutic categories)
 * In accordance with latest GST Council recommendations (56th GST Council).
 */

const CATEGORY_GST_RATES = {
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

  // 26-42: Newly added dosage & therapeutic medicinal categories (5%)
  "tablet": 5,
  "tablets": 5,
  "capsule": 5,
  "softgel-capsule": 5,
  "tablet-kit": 5,
  "oral-syrup": 5,
  "oral-syp": 5,
  "oral-dry-syrup": 5,
  "oral-suspension": 5,
  "oral-solution": 5,
  "parenteral-dry-injection": 5,
  "parenteral-liquid-injection": 5,
  "parenteral-injection": 5,
  "topical-spray": 5,
  "topical-solution": 5,
  "oro-dento-mouth-paint": 5,
  "respiratory-nasal-spray": 5,
};

/**
 * Resolves the confirmed GST tax rate (%) for any category and product.
 * Handles product-dependent exceptions for Powder, Baby Products, and Health Drinks.
 *
 * @param {string} category Category slug or display name
 * @param {string} [productName=""] Optional trade or generic product name
 * @returns {number} GST rate (5 or 18)
 */
function getGstRate(category, productName = "") {
  const normCat = (category || "").toLowerCase().trim().replace(/\s+/g, '-');
  const normName = (productName || "").toLowerCase();

  // 11. Powder: Product-dependent
  // ORS and antacids (e.g. Eno, Electral) are qualifying medicinal formulations -> 5%
  // Nutritional/protein powders and sweeteners -> 18%
  if (normCat === "powder" || normCat === "powders") {
    if (normName.includes("ors") || normName.includes("eno") || normName.includes("electral")) {
      return 5;
    }
    return 18;
  }

  // 17. Health Drinks: Product-dependent
  // Malt/food based health drinks (Bournvita, Complan, Horlicks, Boost) -> 18%
  if (normCat === "health-drinks" || normCat === "health-drink") {
    return 18;
  }

  // 19. Baby Products: Product-dependent
  // Baby soaps and shampoos follow 5% slab
  // Creams, lotions, oils, wipes, powders, nursing accessories follow 18% slab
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
    "tablet": 5,
    "tablets": 5,
    "capsule": 5,
    "capsules": 5,
    "softgel capsule": 5,
    "softgel-capsule": 5,
    "tablet kit": 5,
    "tablet-kit": 5,
    "oral syrup": 5,
    "oral-syrup": 5,
    "oral syp": 5,
    "oral-syp": 5,
    "oral dry syrup": 5,
    "oral-dry-syrup": 5,
    "oral suspension": 5,
    "oral-suspension": 5,
    "oral solution": 5,
    "oral-solution": 5,
    "parenteral-dry injection": 5,
    "parenteral-dry-injection": 5,
    "parenteral-liquid injection": 5,
    "parenteral-liquid-injection": 5,
    "parenteral- injection": 5,
    "parenteral-injection": 5,
    "topical spray": 5,
    "topical-spray": 5,
    "topical solution": 5,
    "topical-solution": 5,
    "oro-dento mouth paint": 5,
    "oro-dento-mouth-paint": 5,
    "respiratory- nasal spray": 5,
    "respiratory-nasal-spray": 5,
  };

  const rawClean = (category || "").toLowerCase().trim();
  if (aliases[rawClean] !== undefined) {
    return aliases[rawClean];
  }

  // Default to 5% medicinal rate
  return 5;
}

module.exports = {
  CATEGORY_GST_RATES,
  getGstRate,
};
