import { fetchFertilizerAdvice } from '@/api/field-advisory';
import { soilFields } from '@/features/field-advisory/form';
import { SoilResult } from '@/features/field-advisory/results';
import { FieldWorkflow } from '@/features/field-advisory/workflow';

export default function SoilAdvisoryScreen() {
  return <FieldWorkflow soil title="fieldSoilTitle" intro="fieldSoilIntro" fields={soilFields} send={fetchFertilizerAdvice}
    renderResult={(input, result) => <SoilResult input={input} result={result} />} />;
}
