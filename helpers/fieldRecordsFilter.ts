import type { SurveyResponseRow } from './fieldRecords';

export const FIELD_RECORDS_UNASSIGNED_ASSEMBLY = '__unassigned_assembly__';
export const FIELD_RECORDS_UNASSIGNED_WARD = '__unassigned_ward__';

export function isFieldRecordsRealWard(selectedWard: string): boolean {
  return (
    Boolean(selectedWard) &&
    selectedWard !== FIELD_RECORDS_UNASSIGNED_ASSEMBLY &&
    selectedWard !== FIELD_RECORDS_UNASSIGNED_WARD
  );
}

export function filterFieldRecordsByWard(
  responses: SurveyResponseRow[],
  selectedWard: string
): SurveyResponseRow[] {
  if (!selectedWard) return responses;
  if (selectedWard === FIELD_RECORDS_UNASSIGNED_ASSEMBLY) {
    return responses.filter((row) => !row.assembly?.trim());
  }
  if (selectedWard === FIELD_RECORDS_UNASSIGNED_WARD) {
    return responses.filter((row) => !row.gba_ward?.trim());
  }
  return responses.filter((row) => row.gba_ward === selectedWard);
}

export function countUnassignedAssembly(responses: SurveyResponseRow[]): number {
  return responses.filter((row) => !row.assembly?.trim()).length;
}

export function countUnassignedWard(responses: SurveyResponseRow[]): number {
  return responses.filter((row) => !row.gba_ward?.trim()).length;
}