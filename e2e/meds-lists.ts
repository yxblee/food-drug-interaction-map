// Medication lists shared by the My meds specs. The Severity collapse threshold is 5 warnings:
// OVER_COLLAPSE_THRESHOLD gives more than 5 rows (collapsed); AT_OR_UNDER_COLLAPSE_THRESHOLD stays at or under 5.
// METFORMIN_ALONE and LINEZOLID_WITH_METFORMIN feed the Helpful pairings specs.
export const OVER_COLLAPSE_THRESHOLD = ['warfarin', 'levothyroxine', 'ciprofloxacin', 'metformin']
export const AT_OR_UNDER_COLLAPSE_THRESHOLD = ['metformin']
export const METFORMIN_ALONE = ['metformin']
export const LINEZOLID_WITH_METFORMIN = ['linezolid', 'metformin']
