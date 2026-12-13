// Medication lists shared by the My meds specs (collapse, heading counts, pairings).
// The Severity collapse threshold is 5 warnings. OVER_COLLAPSE_THRESHOLD gives more than 5 rows
// (collapsed; each drug yields several warning rows). AT_OR_UNDER_COLLAPSE_THRESHOLD stays at or under 5.
// ONE_DRUG_WITH_PAIRINGS and TWO_DRUGS_ONE_WITH_PAIRINGS feed the Helpful pairings specs.
export const OVER_COLLAPSE_THRESHOLD = ['warfarin', 'levothyroxine', 'ciprofloxacin', 'metformin']
export const AT_OR_UNDER_COLLAPSE_THRESHOLD = ['metformin']
export const ONE_DRUG_WITH_PAIRINGS = ['metformin']
export const TWO_DRUGS_ONE_WITH_PAIRINGS = ['linezolid', 'metformin']
