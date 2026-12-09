/** Multi-select filters — aligned with Survey-WebSite multiScopeFilter.ts */

export const UNASSIGNED_ASSEMBLY_SCOPE = '__unassigned__';
export const UNASSIGNED_WARD_SCOPE = '__unassigned__';

export type MultiFilterValue = {
  mode: 'all' | 'none' | 'partial';
  selected: string[];
};

export const MULTI_FILTER_ALL: MultiFilterValue = { mode: 'all', selected: [] };

export function singleAssemblyToMultiFilter(assemblyId: string, allToken = '__all__', unassignedToken = '__unassigned__'): MultiFilterValue {
  if (!assemblyId || assemblyId === allToken) return MULTI_FILTER_ALL;
  if (assemblyId === unassignedToken) return { mode: 'partial', selected: [UNASSIGNED_ASSEMBLY_SCOPE] };
  return { mode: 'partial', selected: [assemblyId] };
}

export function singleWardToMultiFilter(wardId: string, allToken = '__all__', unassignedToken = '__unassigned__'): MultiFilterValue {
  if (!wardId || wardId === allToken) return MULTI_FILTER_ALL;
  if (wardId === unassignedToken) return { mode: 'partial', selected: [UNASSIGNED_WARD_SCOPE] };
  return { mode: 'partial', selected: [wardId] };
}