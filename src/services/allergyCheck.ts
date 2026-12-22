import type { AllergyWarning, PatientAllergy } from '../types';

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
    .filter((t) => t.length >= 3);
}

export function checkAllergyMatchesClient(
  medicineName: string,
  allergies: PatientAllergy[]
): AllergyWarning[] {
  const medLower = medicineName.trim().toLowerCase();
  if (!medLower || allergies.length === 0) return [];
  const medTokens = tokenize(medLower);
  const matches: AllergyWarning[] = [];

  for (const allergy of allergies) {
    const allergenLower = allergy.allergen.trim().toLowerCase();
    if (!allergenLower) continue;

    let reason: string | null = null;
    if (medLower.includes(allergenLower) || (medLower.length >= 4 && allergenLower.includes(medLower))) {
      reason = `Medicine name directly matches recorded allergy "${allergy.allergen}".`;
    }
    if (!reason) {
      const tokens = tokenize(allergenLower).filter(
        (t) => !['drug', 'med', 'acid', 'allergy', 'mild', 'severe', 'sodium'].includes(t)
      );
      for (const token of tokens) {
        if (medTokens.some((mt) => mt === token || (mt.length >= 5 && token.length >= 5 && (mt.includes(token) || token.includes(mt))))) {
          reason = `Medicine name contains "${token}", matching allergy "${allergy.allergen}".`;
          break;
        }
      }
    }
    if (!reason) {
      for (const [classKey, members] of Object.entries(DRUG_CLASS_ALIASES)) {
        const allergyMatchesClass = allergenLower.includes(classKey) || members.some((m) => allergenLower.includes(m));
        const medMatchesClass = medLower.includes(classKey) || members.some((m) => medLower.includes(m));
        if (allergyMatchesClass && medMatchesClass) {
          reason = `Medicine belongs to the "${classKey}" group linked to recorded allergy "${allergy.allergen}".`;
          break;
        }
      }
    }

    if (reason) {
      matches.push({
        allergyId: allergy.id,
        allergen: allergy.allergen,
        severity: allergy.severity,
        reaction: allergy.reaction,
        reason,
      });
    }
  }
  return matches;
}
