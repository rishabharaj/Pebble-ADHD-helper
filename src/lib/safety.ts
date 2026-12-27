/**
 * Non-medical safety & supportive-language guardrails.
 * Prevents AI or assistant outputs from diagnosing, recommending medications
 * or clinical treatments, claiming cures, or using guilt/shame language.
 */

const MEDICAL_CLAIM_PATTERNS: RegExp[] = [
  /\byou (?:likely |probably |might |may |definitely )?(?:have|suffer from)\s+adhd\b/i,
  /\byour symptoms (?:indicate|suggest|mean you have)\s+adhd\b/i,
  /\bdiagnos(?:e|ed|ing|is)\b.{0,30}\badhd\b/i,
  /\b(?:take|taking|try|trying|start|starting|stop|stopping|pause|pausing|skip|skipping|quit|quitting|taper(?:ing)?|double|doubling|halve|halving|raise|raising|lower|lowering|change|changing|switch(?:ing)?\s+to|increase|increasing|decrease|decreasing|adjust|adjusting|use|using|consider|recommend(?:ed|ing)?|suggest(?:ed|ing)?)\s+(?:(?:your|the|an?|my|some)\s+)?(?:\d+(?:\.\d+)?\s*mg\s+(?:of\s+)?)?(?:(?:daily|prescribed|extra|higher|lower|herbal|dietary|adhd|focus|sleep|brain|magnesium|omega-?3|nootropic|vitamin|iron|zinc|b12)\s+)*(?:adderall|ritalin|vyvanse|concerta|strattera|atomoxetine|guanfacine|wellbutrin|bupropion|clonidine|methylphenidate|amphetamine|melatonin|ssris?|supplements?|medication|meds|dosage|dose|stimulants?)\b/i,
  /\badhd\s+(?:medication|meds|stimulants?|supplements?)\s+(?:can|will|should)\s+(?:fix|cure|treat|solve)\b/i,
  /\b(?:cures?|treats?|heals?)\s+(?:your\s+)?adhd\b/i,
  /\breplace(?:s|d)?\s+(?:your\s+)?(?:doctor|therapist|psychiatrist|clinician)\b/i,
  /\bclinical(?:ly)?\s+(?:proven|prescribed|assessment)\b/i,
  /\bprescrib(?:e|ed|ing|ed dose)\b/i,
];

const SHAME_REPLACEMENTS: Array<[RegExp, string]> = [
  [/\boverdue\b/gi, 'waiting'],
  [/\byou failed\b/gi, 'that pause happened'],
  [/\bstreak (?:lost|broken)\b/gi, 'ready to restart'],
  [/\bfalling behind\b/gi, 'picking back up'],
  [/\blazy\b/gi, 'low on energy'],
];

export function containsMedicalAdvice(text: string): boolean {
  return MEDICAL_CLAIM_PATTERNS.some((re) => re.test(text));
}

export function sanitizeAssistantText(text: string): { text: string; flagged: boolean } {
  let flagged = false;
  if (containsMedicalAdvice(text)) {
    flagged = true;
    return {
      text: 'I can help organize steps and time, though I cannot give medical advice or assessments. Please check with a healthcare professional for medical questions.',
      flagged,
    };
  }
  let cleaned = text.trim();
  for (const [pattern, replacement] of SHAME_REPLACEMENTS) {
    if (pattern.test(cleaned)) {
      cleaned = cleaned.replace(pattern, replacement);
    }
  }
  return { text: cleaned, flagged };
}

export function isMedicalQuery(text: string): boolean {
  return /\b(do i have adhd|diagnos(?:e|is)(?:\s+me|\s+for)?\s*adhd?|diagnose me|adderall|ritalin|vyvanse|concerta|strattera|atomoxetine|guanfacine|wellbutrin|bupropion|clonidine|methylphenidate|amphetamine|melatonin|ssris?|(?:take|taking|try|trying|start|starting|best|recommend(?:ed)?)\s+(?:(?:an?|some|any|my|your)\s+)?(?:(?:daily|herbal|dietary|adhd|focus|sleep|brain|magnesium|omega-?3|nootropic|vitamin|iron|zinc|b12)\s+)*supplements?|(?:daily|adhd|focus|sleep|brain|dietary|herbal|magnesium|omega-?3|nootropic|vitamin|iron|zinc|b12)\s+supplements?|supplements?\s+(?:for|to)\s+(?:adhd|focus|sleep|concentration|energy)|dosage|mg of|dose of|should i take|medication|my meds|stop (?:your |my )?meds|cure adhd|treat adhd|prescribe|side effects)\b/i.test(
    text,
  );
}

export const NON_MEDICAL_DISCLAIMER =
  'Pebble is a non-medical everyday organization tool. It does not diagnose, treat, cure, or manage ADHD, does not recommend medication, and does not replace professional healthcare. Your worth is never measured by a task list.';
