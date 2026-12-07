/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import type { ElasticsearchClient, Logger } from '@kbn/core/server';
import type { LocationEntry } from '../../common';
import { LOCATIONS_INDEX, LOCATIONS_LIMITS } from '../../common';

interface LocationDocument {
  kind: LocationEntry['kind'];
  name: string;
  location: { lat: number; lon: number };
  updated_at: string;
}

const documentId = (kind: LocationEntry['kind'], name: string): string => `${kind}:${name}`;

/**
 * Creates the hidden locations index with its explicit mapping if it does not exist.
 * Called before the first write, as the current user: Kibana's internal user cannot create
 * arbitrary indices on a secured cluster, and an unmapped write would auto-create the index
 * with dynamic mappings (coordinates as `long`). Writers therefore need `create_index`.
 */
export const ensureLocationsIndex = async (
  esClient: ElasticsearchClient,
  logger: Logger
): Promise<void> => {
  const exists = await esClient.indices.exists({ index: LOCATIONS_INDEX });
  if (exists) return;

  try {
    await esClient.indices.create({
      index: LOCATIONS_INDEX,
      settings: { hidden: true, number_of_shards: 1, auto_expand_replicas: '0-1' },
      mappings: {
        dynamic: 'strict',
        properties: {
          kind: { type: 'keyword' },
          name: { type: 'keyword' },
          location: { type: 'geo_point' },
          updated_at: { type: 'date' },
        },
      },
    });
    logger.info(`Created ${LOCATIONS_INDEX}`);
  } catch (err) {
    // Another Kibana node may have created it between the check and the create.
    if ((err as { meta?: { body?: { error?: { type?: string } } } }).meta?.body?.error?.type !== 'resource_already_exists_exception') {
      throw err;
    }
  }
};

/** Lists stored locations; a missing index is simply an empty store. */
export const listLocations = async (esClient: ElasticsearchClient): Promise<LocationEntry[]> => {
  const result = await esClient.search<LocationDocument>({
    index: LOCATIONS_INDEX,
    ignore_unavailable: true,
    allow_no_indices: true,
    size: LOCATIONS_LIMITS.maxEntriesPerRead,
    sort: [{ name: 'asc' }],
    query: { match_all: {} },
  });
  return result.hits.hits.flatMap((hit) => {
    const doc = hit._source;
    if (!doc) return [];
    return [{ kind: doc.kind, name: doc.name, lat: doc.location.lat, lon: doc.location.lon }];
  });
};

/** Inserts or replaces entries in one bulk request; throws if any item fails. */
export const upsertLocations = async (
  esClient: ElasticsearchClient,
  entries: readonly LocationEntry[]
): Promise<void> => {
  if (entries.length === 0) return;
  const updatedAt = new Date().toISOString();
  const operations = entries.flatMap(({ kind, name, lat, lon }) => [
    { index: { _index: LOCATIONS_INDEX, _id: documentId(kind, name) } },
    { kind, name, location: { lat, lon }, updated_at: updatedAt } satisfies LocationDocument,
  ]);
  const result = await esClient.bulk({ operations, refresh: 'wait_for' });
  if (result.errors) {
    const failed = result.items.find((item) => item.index?.error)?.index?.error;
    throw new Error(`Failed to store locations: ${failed?.reason ?? 'unknown error'}`);
  }
};

/** Returns true when an entry was removed. */
export const deleteLocation = async (
  esClient: ElasticsearchClient,
  kind: LocationEntry['kind'],
  name: string
): Promise<boolean> => {
  const result = await esClient.delete(
    { index: LOCATIONS_INDEX, id: documentId(kind, name), refresh: 'wait_for' },
    { ignore: [404] }
  );
  return result.result === 'deleted';
};

/** True when Elasticsearch refused the request because the user lacks index privileges. */
export const isLocationsForbidden = (err: unknown): boolean =>
  (err as { meta?: { statusCode?: number } }).meta?.statusCode === 403;
