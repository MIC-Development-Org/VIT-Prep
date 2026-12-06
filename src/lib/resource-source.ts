import type { ResourceSource, ResourceSourceFilter } from '@/types';

type ResourceWithSource = {
  source?: ResourceSource;
};

export function filterResourcesBySource<T extends ResourceWithSource>(
  resources: readonly T[],
  source: ResourceSourceFilter,
): T[] {
  if (source === 'all') return [...resources];
  return resources.filter((resource) => resource.source === source);
}
