import { fetchIrrigationAdvice } from '@/api/field-advisory';
import { irrigationFields } from '@/features/field-advisory/form';
import { IrrigationResult } from '@/features/field-advisory/results';
import { irrigationWeather } from '@/features/field-advisory/weather-context';
import { FieldWorkflow } from '@/features/field-advisory/workflow';
import { useWeather } from '@/features/weather/provider';

export default function IrrigationAdvisoryScreen() {
  const { state } = useWeather();
  const offer = irrigationWeather(state.location, state.snapshot, !!state.weatherIssue, state.checkedAt);
  return <FieldWorkflow title="irrigation" intro="fieldIrrigationIntro" fields={irrigationFields} send={fetchIrrigationAdvice}
    weather={{ offer, temperature: 'temperature', humidity: 'humidity' }}
    renderResult={(input, result) => <IrrigationResult input={input} result={result} />} />;
}
