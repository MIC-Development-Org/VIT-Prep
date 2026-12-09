import type {
  ResourceSourceFilter,
  ResourceSourceTag,
} from '@/types';

type ResourceWithSource = {
  source?: ResourceSourceTag;
};

export function filterResourcesBySource<T extends ResourceWithSource>(
  resources: readonly T[],
  source: ResourceSourceFilter,
): T[] {
  if (source === 'all') return [...resources];
  if (source === 'mongodb-b2' || source === 'postgres-b2') {
    return resources.filter(
      (resource) =>
        resource.source === 'mongodb-b2' ||
        resource.source === 'postgres-b2' ||
        resource.source === 's3',
    );
  }
  return resources.filter((resource) => resource.source === source);
}
