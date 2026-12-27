import { describe, expect, it } from 'vitest';
import {
  BATTERY_PASS_FIELDS,
  MANDATORY_GUIDANCE_V2_COUNT,
  PASSPORT_CATEGORY_IDS,
} from '@/core/types.ts';
import {
  DEMO_EV_NMC_PASSPORT,
  DEMO_INDUSTRIAL_BESS_PASSPORT,
  DEMO_LMT_LFP_PASSPORT,
  DEMO_SAMPLE_PASSPORTS,
} from '@/core/samples.ts';
import {
  formatDiagnosticMessage,
  projectPassportByAccessTier,
  validateBatteryPassport,
} from '@/core/validator.ts';

const DIAGNOSTIC_FORMAT_REGEX = /^\[[A-Z0-9-]+\] — .+\. Expected: .+\. Fix: .+\.$/;

function clone<T>(value: T): T {
  return structuredClone(value);
}

describe('validateBatteryPassport — DEMO Sample Packs', () => {
  it('validates all 3 DEMO sample packs with isValid=true, 0 issues, and 100% completeness', () => {
    expect(DEMO_SAMPLE_PASSPORTS).toHaveLength(3);

    for (const sample of DEMO_SAMPLE_PASSPORTS) {
      const report = validateBatteryPassport(sample.passport);

      expect(report.isValid, `${sample.id} should be valid`).toBe(true);
      expect(report.issues).toEqual([]);
      expect(report.mandatoryCompleted).toBe(71);
      expect(report.mandatoryTotal).toBe(MANDATORY_GUIDANCE_V2_COUNT);
      expect(report.completenessPercent).toBe(100);
      expect(report.totalCompleted).toBe(92);
      expect(report.totalAttributes).toBe(92);

      for (const categoryId of PASSPORT_CATEGORY_IDS) {
        const catSummary = report.categoryBreakdown[categoryId];
        expect(catSummary.completed).toBe(catSummary.total);
        expect(catSummary.mandatoryCompleted).toBe(catSummary.mandatoryTotal);
        expect(catSummary.errorCount).toBe(0);
        expect(catSummary.warningCount).toBe(0);
        expect(catSummary.completenessPercent).toBe(100);
      }

      expect(report.tierSummary.public.compliant).toBe(true);
      expect(report.tierSummary.legitimate_interest.compliant).toBe(true);
      expect(report.tierSummary.authorities.compliant).toBe(true);
    }
  });

  it('passes with 100% mandatory completeness when all 21 optional attributes are omitted', () => {
    const minimal = clone(DEMO_LMT_LFP_PASSPORT);
    for (const field of BATTERY_PASS_FIELDS) {
      if (!field.mandatory) {
        const [categoryKey, leafKey] = field.path.split('.') as [keyof typeof minimal, string];
        delete (minimal[categoryKey] as unknown as Record<string, unknown>)[leafKey];
      }
    }

    const report = validateBatteryPassport(minimal);
    expect(report.isValid).toBe(true);
    expect(report.issues.filter((i) => i.severity === 'error')).toHaveLength(0);
    expect(report.mandatoryCompleted).toBe(71);
    expect(report.completenessPercent).toBe(100);
    expect(report.totalCompleted).toBe(71);
  });
});

describe('validateBatteryPassport — Missing Mandatory Fields & Formatting', () => {
  it('formats diagnostics strictly as [Field/Rule ID] — What failed. Expected: X. Fix: Y.', () => {
    const msg = formatDiagnosticMessage(
      'BP-GEN-01',
      'Missing mandatory field.',
      'Non-empty string.',
      'Supply ID.',
    );
    expect(msg).toBe('[BP-GEN-01] — Missing mandatory field. Expected: Non-empty string. Fix: Supply ID.');
    expect(msg).toMatch(DIAGNOSTIC_FORMAT_REGEX);
  });

  it('reports exact Field ID, category, tier, and reduced mandatoryCompleted when mandatory fields are missing', () => {
    const broken = clone(DEMO_EV_NMC_PASSPORT);
    delete (broken.generalProductInfo as unknown as Record<string, unknown>).batteryUniqueIdentifier;
    delete (broken.circularityRecycledContent as unknown as Record<string, unknown>).dismantlingManualUrl;
    delete (broken.generalProductInfo as unknown as Record<string, unknown>).economicOperatorId;

    const report = validateBatteryPassport(broken);

    expect(report.isValid).toBe(false);
    expect(report.mandatoryCompleted).toBe(68);
    expect(report.mandatoryTotal).toBe(71);
    expect(report.completenessPercent).toBe(95.8);

    const ids = report.issues.map((issue) => issue.fieldId);
    expect(ids).toContain('BP-GEN-01');
    expect(ids).toContain('BP-CIR-06');
    expect(ids).toContain('BP-GEN-09');

    for (const issue of report.issues) {
      expect(issue.severity).toBe('error');
      expect(issue.message).toMatch(DIAGNOSTIC_FORMAT_REGEX);
      expect(issue.message.startsWith(`[${issue.fieldId}] — `)).toBe(true);
    }

    expect(report.categoryBreakdown.generalProductInfo.mandatoryCompleted).toBe(12);
    expect(report.categoryBreakdown.circularityRecycledContent.mandatoryCompleted).toBe(11);
    expect(report.tierSummary.public.compliant).toBe(false);
    expect(report.tierSummary.legitimate_interest.compliant).toBe(false);
    expect(report.tierSummary.authorities.compliant).toBe(false);
  });
});

describe('validateBatteryPassport — Domain Checks & Out-of-Range Values', () => {
  it('rejects out-of-range recycled percentages (>100%) and negative capacity', () => {
    const broken = clone(DEMO_EV_NMC_PASSPORT);
    broken.circularityRecycledContent.recycledCobaltSharePct = 105;
    broken.performanceDurability.ratedCapacityAh = -12;

    const report = validateBatteryPassport(broken);

    expect(report.isValid).toBe(false);
    expect(report.mandatoryCompleted).toBe(69);

    const cirIssue = report.issues.find((i) => i.fieldId === 'BP-CIR-01');
    const prfIssue = report.issues.find((i) => i.fieldId === 'BP-PRF-01');
    expect(cirIssue?.severity).toBe('error');
    expect(cirIssue?.message).toMatch(DIAGNOSTIC_FORMAT_REGEX);
    expect(prfIssue?.severity).toBe('error');
    expect(prfIssue?.message).toMatch(DIAGNOSTIC_FORMAT_REGEX);
  });

  it('rejects invalid ISO dates, commissioning before manufacturing, and empty economicOperatorId', () => {
    const broken = clone(DEMO_LMT_LFP_PASSPORT);
    broken.generalProductInfo.manufacturingDate = '2026-02-30';
    broken.generalProductInfo.economicOperatorId = '   ';
    broken.generalProductInfo.manufacturerName = '';

    const report = validateBatteryPassport(broken);
    expect(report.isValid).toBe(false);

    const fieldIds = report.issues.map((i) => i.fieldId);
    expect(fieldIds).toContain('BP-GEN-12');
    expect(fieldIds).toContain('BP-GEN-09');
    expect(fieldIds).toContain('BP-GEN-06');

    const dateOrderBroken = clone(DEMO_LMT_LFP_PASSPORT);
    dateOrderBroken.generalProductInfo.manufacturingDate = '2026-12-01';
    dateOrderBroken.generalProductInfo.puttingIntoServiceDate = '2026-11-15';

    const orderReport = validateBatteryPassport(dateOrderBroken);
    expect(orderReport.isValid).toBe(false);
    expect(orderReport.issues.some((i) => i.fieldId === 'BP-GEN-15' && i.severity === 'error')).toBe(
      true,
    );
  });

  it('rejects invalid battery chemistry, zero lithium in lithium cells, and chemical mass > pack weight', () => {
    const badChem = clone(DEMO_EV_NMC_PASSPORT) as unknown as {
      materialComposition: Record<string, unknown>;
      generalProductInfo: Record<string, unknown>;
    };
    badChem.materialComposition.batteryChemistry = 'LEAD_ACID';

    const chemReport = validateBatteryPassport(badChem);
    expect(chemReport.isValid).toBe(false);
    expect(chemReport.issues.some((i) => i.fieldId === 'BP-MAT-01')).toBe(true);

    const badMass = clone(DEMO_LMT_LFP_PASSPORT);
    badMass.materialComposition.lithiumMassKg = 0;
    badMass.generalProductInfo.batteryWeightKg = 1.0;

    const massReport = validateBatteryPassport(badMass);
    expect(massReport.isValid).toBe(false);
    const ids = massReport.issues.map((i) => i.fieldId);
    expect(ids).toContain('BP-MAT-08');
    expect(ids).toContain('BP-GEN-13');
  });

  it('enforces CE marking, separate collection symbol, carbon stage sum, voltage envelope, and GS1 Modulo-10 check digit', () => {
    const broken = clone(DEMO_INDUSTRIAL_BESS_PASSPORT);
    broken.labelsCertifications.separateCollectionSymbol = false;
    broken.labelsCertifications.ceMarkingPresent = false;
    broken.carbonFootprint.rawMaterialStageSharePct = 10;
    broken.performanceDurability.minimumVoltageV = 55;
    broken.performanceDurability.ratedEnergyKwh = 1.5;
    broken.passportGovernance.gs1DigitalLinkUri =
      'https://pass.hansegrid-demo.example.eu/01/04260551900039/21/DEMO-HG-IND-000512';

    const report = validateBatteryPassport(broken);
    expect(report.isValid).toBe(false);

    const ids = report.issues.map((i) => i.fieldId);
    expect(ids).toContain('BP-LBL-01');
    expect(ids).toContain('BP-LBL-03');
    expect(ids).toContain('BP-CFP-03');
    expect(ids).toContain('BP-PRF-04');
    expect(ids).toContain('BP-PRF-02');
    expect(ids).toContain('BP-GOV-01');

    for (const issue of report.issues) {
      expect(issue.message).toMatch(DIAGNOSTIC_FORMAT_REGEX);
    }
  });

  it('rejects GS1 Digital Link URIs whose serial or GTIN does not match the battery record', () => {
    const serialMismatch = clone(DEMO_EV_NMC_PASSPORT);
    serialMismatch.passportGovernance.gs1DigitalLinkUri =
      'https://id.rheinvolt-demo.example.eu/01/04260781230010/21/OTHER-SERIAL-999';
    const serialReport = validateBatteryPassport(serialMismatch);
    expect(serialReport.isValid).toBe(false);
    expect(serialReport.issues.some((i) => i.fieldId === 'BP-GOV-01' && i.message.includes('serial'))).toBe(
      true,
    );

    const gtinMismatch = clone(DEMO_EV_NMC_PASSPORT);
    gtinMismatch.generalProductInfo.batteryUniqueIdentifier = '04006381333931';
    gtinMismatch.generalProductInfo.serialOrBatchNumber = '04006381333931';
    gtinMismatch.passportGovernance.gs1DigitalLinkUri =
      'https://id.rheinvolt-demo.example.eu/01/04260781230010/21/04006381333931';
    const gtinReport = validateBatteryPassport(gtinMismatch);
    expect(gtinReport.isValid).toBe(false);
    expect(gtinReport.issues.some((i) => i.fieldId === 'BP-GOV-01' && i.message.includes('GTIN'))).toBe(
      true,
    );
  });

  it('emits non-blocking warnings without flipping isValid when optional compliance readiness targets lag', () => {
    const warnPack = clone(DEMO_EV_NMC_PASSPORT);
    warnPack.circularityRecycledContent.recycledCobaltSharePct = 12;
    warnPack.supplyChainDueDiligence.thirdPartyVerificationStatus = 'pending_audit';

    const report = validateBatteryPassport(warnPack);
    expect(report.isValid).toBe(true);
    expect(report.mandatoryCompleted).toBe(71);
    expect(report.issues.some((i) => i.fieldId === 'BP-CIR-01' && i.severity === 'warning')).toBe(
      true,
    );
    expect(report.issues.some((i) => i.fieldId === 'BP-SCD-03' && i.severity === 'warning')).toBe(
      true,
    );
    expect(report.tierSummary.public.compliant).toBe(true);
    expect(report.tierSummary.public.warningCount).toBe(2);
  });
});

describe('validateBatteryPassport & projectPassportByAccessTier — Access Tier Integrity', () => {
  it('isolates tier compliance errors accurately across public, legitimate_interest, and authorities', () => {
    const broken = clone(DEMO_EV_NMC_PASSPORT);
    broken.performanceDurability.stateOfHealthPct = 140; // legitimate_interest only

    const report = validateBatteryPassport(broken);
    expect(report.isValid).toBe(false);

    expect(report.tierSummary.public.errorCount).toBe(0);
    expect(report.tierSummary.public.compliant).toBe(true);

    expect(report.tierSummary.legitimate_interest.errorCount).toBe(1);
    expect(report.tierSummary.legitimate_interest.compliant).toBe(false);

    expect(report.tierSummary.authorities.errorCount).toBe(0);
    expect(report.tierSummary.authorities.compliant).toBe(true);

    const totalFieldsAcrossTiers =
      report.tierSummary.public.total +
      report.tierSummary.legitimate_interest.total +
      report.tierSummary.authorities.total;
    const totalMandatoryAcrossTiers =
      report.tierSummary.public.mandatoryTotal +
      report.tierSummary.legitimate_interest.mandatoryTotal +
      report.tierSummary.authorities.mandatoryTotal;

    expect(totalFieldsAcrossTiers).toBe(92);
    expect(totalMandatoryAcrossTiers).toBe(71);
  });

  it('projects passport visibility cleanly by Annex XIII cumulative tier hierarchy', () => {
    const publicView = projectPassportByAccessTier(DEMO_EV_NMC_PASSPORT, 'public');
    expect(publicView.data.generalProductInfo?.economicOperatorId).toBeUndefined();
    expect(publicView.data.performanceDurability?.stateOfHealthPct).toBeUndefined();
    expect(publicView.data.generalProductInfo?.manufacturerName).toBe(
      DEMO_EV_NMC_PASSPORT.generalProductInfo.manufacturerName,
    );
    expect(publicView.redactedFieldIds).toContain('BP-GEN-09');
    expect(publicView.redactedFieldIds).toContain('BP-PRF-11');
    expect(publicView.visibleFieldCount + publicView.redactedFieldCount).toBe(92);

    const legitimateView = projectPassportByAccessTier(DEMO_EV_NMC_PASSPORT, 'legitimate_interest');
    expect(legitimateView.data.performanceDurability?.stateOfHealthPct).toBe(99.4);
    expect(legitimateView.data.generalProductInfo?.economicOperatorId).toBeUndefined();
    expect(legitimateView.redactedFieldIds).toContain('BP-GEN-09');
    expect(legitimateView.redactedFieldIds).not.toContain('BP-PRF-11');

    const authoritiesView = projectPassportByAccessTier(DEMO_EV_NMC_PASSPORT, 'authorities');
    expect(authoritiesView.redactedFieldCount).toBe(0);
    expect(authoritiesView.visibleFieldCount).toBe(92);
    expect(authoritiesView.data.generalProductInfo?.economicOperatorId).toBe(
      DEMO_EV_NMC_PASSPORT.generalProductInfo.economicOperatorId,
    );
  });
});

describe('validateBatteryPassport — Empty & Malformed Inputs', () => {
  it('never throws on null, undefined, primitives, arrays, or empty objects', () => {
    for (const malformed of [null, undefined, '', 42, true, ['bad']]) {
      const report = validateBatteryPassport(malformed);
      expect(report.isValid).toBe(false);
      expect(report.mandatoryCompleted).toBe(0);
      expect(report.mandatoryTotal).toBe(71);
      expect(report.completenessPercent).toBe(0);
      expect(report.issues[0]?.fieldId).toBe('BP-SCHEMA-01');
      expect(report.issues[0]?.message).toMatch(DIAGNOSTIC_FORMAT_REGEX);
    }

    const emptyReport = validateBatteryPassport({});
    expect(emptyReport.isValid).toBe(false);
    expect(emptyReport.mandatoryCompleted).toBe(0);
    expect(emptyReport.mandatoryTotal).toBe(71);
    expect(emptyReport.completenessPercent).toBe(0);
    expect(emptyReport.issues).toHaveLength(71);
    for (const issue of emptyReport.issues) {
      expect(issue.message).toMatch(DIAGNOSTIC_FORMAT_REGEX);
    }
    for (const categoryId of PASSPORT_CATEGORY_IDS) {
      expect(emptyReport.categoryBreakdown[categoryId].completenessPercent).toBe(0);
    }
  });

  it('handles malformed non-object category sections gracefully without throwing', () => {
    const broken = {
      generalProductInfo: 'not-an-object',
      extraUnknownSection: { foo: 'bar' },
    };

    const report = validateBatteryPassport(broken);
    expect(report.isValid).toBe(false);
    expect(report.mandatoryCompleted).toBe(0);
    expect(report.issues.some((i) => i.fieldId === 'BP-SCHEMA-02')).toBe(true);
    expect(report.issues.some((i) => i.fieldId === 'BP-GEN-01')).toBe(true);
    for (const issue of report.issues) {
      expect(issue.message).toMatch(DIAGNOSTIC_FORMAT_REGEX);
    }
  });
});
