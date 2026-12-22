import type { PatientAllergy } from '../db/types.ts';

export interface AllergyMatch {
  allergyId: string;
  allergen: string;
  severity: 'Mild' | 'Moderate' | 'Severe';
  reaction: string;
  reason: string;
}

/**
 * Pure safety helper that warns when a medicine name matches a recorded allergy
 * (exact substring match or well-known drug class aliases).
 * NOTE: Never suggests alternative medicines or changes doses.
 */
const DRUG_CLASS_ALIASES: Record<string, string[]> = {
  penicillin: ['amoxicillin', 'ampicillin', 'augmentin', 'piperacillin', 'penicillin'],
  sulfa: ['sulfamethoxazole', 'sulfadiazine', 'sulfasalazine', 'bactrim', 'septra', 'sulfa'],
  sulfonamide: ['sulfamethoxazole', 'sulfadiazine', 'sulfasalazine', 'bactrim', 'sulfa'],
  aspirin: ['aspirin', 'ecosprin', 'salicylate', 'bayer'],
  nsaid: ['ibuprofen', 'naproxen', 'diclofenac', 'ketorolac', 'meloxicam', 'celecoxib', 'aspirin'],
  ibuprofen: ['ibuprofen', 'advil', 'motrin', 'brufen'],
  cephalosporin: ['cephalexin', 'ceftriaxone', 'cefuroxime', 'cefixime', 'cefadroxil'],
  statin: ['atorvastatin', 'rosuvastatin', 'simvastatin', 'pravastatin'],
  ace: ['lisinopril', 'enalapril', 'ramipril', 'captopril', 'perindopril'],
  codeine: ['codeine', 'morphine', 'tramadol', 'oxycodone', 'opioid'],
  latex: ['latex'],
  iodine: ['iodine', 'povidone', 'amiodarone'],
  metformin: ['metformin', 'glucophage'],
  insulin: ['insulin', 'glargine', 'lispro', 'aspart'],
};

function tokenize(value: string): string[] {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/[\s-]+/)
    .filter((token) => token.length >= 3);
}

export function checkAllergyMatches(
  medicineName: string,
  allergies: PatientAllergy[]
): AllergyMatch[] {
  const medLower = medicineName.trim().toLowerCase();
  if (!medLower || allergies.length === 0) {
    return [];
  }

  const medTokens = tokenize(medLower);
  const matches: AllergyMatch[] = [];

  for (const allergy of allergies) {
    const allergenLower = allergy.allergen.trim().toLowerCase();
    if (!allergenLower) continue;

    let matchReason: string | null = null;

    // 1. Direct substring match either way
    if (medLower.includes(allergenLower) || (medLower.length >= 4 && allergenLower.includes(medLower))) {
      matchReason = `Medicine name directly matches recorded allergy "${allergy.allergen}".`;
    }

    // 2. Token overlap (ignoring short generic terms)
    if (!matchReason) {
      const allergenTokens = tokenize(allergenLower).filter(
        (t) => !['drug', 'med', 'acid', 'allergy', 'mild', 'severe', 'sodium'].includes(t)
      );
      for (const token of allergenTokens) {
        if (medTokens.some((mt) => mt === token || (mt.length >= 5 && token.length >= 5 && (mt.includes(token) || token.includes(mt))))) {
          matchReason = `Medicine name contains "${token}", matching allergy "${allergy.allergen}".`;
          break;
        }
      }
    }

    // 3. Well-known drug class alias check
    if (!matchReason) {
      for (const [classKey, members] of Object.entries(DRUG_CLASS_ALIASES)) {
        const allergyMatchesClass = allergenLower.includes(classKey) || members.some((m) => allergenLower.includes(m));
        const medMatchesClass = medLower.includes(classKey) || members.some((m) => medLower.includes(m));
        if (allergyMatchesClass && medMatchesClass) {
          matchReason = `Medicine belongs to the "${classKey}" group linked to recorded allergy "${allergy.allergen}".`;
          break;
        }
      }
    }

    if (matchReason) {
      matches.push({
        allergyId: allergy.id,
        allergen: allergy.allergen,
        severity: allergy.severity,
        reaction: allergy.reaction,
        reason: matchReason,
      });
    }
  }

  return matches;
}
