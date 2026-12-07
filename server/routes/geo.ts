/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import type { IRouter, Logger } from '@kbn/core/server';
import { schema } from '@kbn/config-schema';
import type { GeoResponse, LocationEntry, LocationsResponse } from '../../common';
import { API_ROUTES, DEFAULT_SNMP_INDEX, LOCATIONS_LIMITS } from '../../common';
import { buildTopologyFromArpMac } from '../services/topology_builder';
import { resolveGeo } from '../services/geo_resolver';
import {
  deleteLocation,
  ensureLocationsIndex,
  isLocationsForbidden,
  listLocations,
  upsertLocations,
} from '../services/locations_store';
import { delegateAuthzToElasticsearch } from './route_security';

const kindSchema = schema.oneOf([schema.literal('site'), schema.literal('device')]);

export function registerGeoRoutes(router: IRouter, logger: Logger) {
  router.get(
    {
      path: API_ROUTES.GEO,
      ...delegateAuthzToElasticsearch,
      validate: {
        query: schema.object({
          site: schema.maybe(schema.string()),
          from: schema.string({ defaultValue: 'now-30m' }),
          to: schema.string({ defaultValue: 'now' }),
          index: schema.string({ defaultValue: DEFAULT_SNMP_INDEX }),
        }),
      },
    },
    async (context, request, response) => {
      try {
        const { site, from, to, index } = request.query;
        const esClient = (await context.core).elasticsearch.client.asCurrentUser;

        const graph = await buildTopologyFromArpMac(esClient, { index, from, to, site, logger });

        // A user forbidden from the locations index still gets SNMP-reported positions.
        let stored: LocationEntry[] = [];
        let locationsAccessible = true;
        try {
          stored = await listLocations(esClient);
        } catch (err) {
          if (!isLocationsForbidden(err)) throw err;
          locationsAccessible = false;
        }

        const body: GeoResponse = {
          ...resolveGeo(graph, stored),
          locationsAccessible,
          timestamp: new Date().toISOString(),
        };
        return response.ok({ body });
      } catch (err) {
        logger.error(`Geo route error: ${err}`);
        return response.customError({
          statusCode: 500,
          body: { message: `Failed to build geographic view: ${err}` },
        });
      }
    }
  );

  router.get(
    { path: API_ROUTES.GEO_LOCATIONS, ...delegateAuthzToElasticsearch, validate: false },
    async (context, _request, response) => {
      try {
        const esClient = (await context.core).elasticsearch.client.asCurrentUser;
        const body: LocationsResponse = { entries: await listLocations(esClient) };
        return response.ok({ body });
      } catch (err) {
        logger.error(`Locations list error: ${err}`);
        return response.customError({
          statusCode: isLocationsForbidden(err) ? 403 : 500,
          body: { message: `Failed to list locations: ${err}` },
        });
      }
    }
  );

  // One endpoint for single edits and bulk loads: entries are upserted by (kind, name).
  router.put(
    {
      path: API_ROUTES.GEO_LOCATIONS,
      ...delegateAuthzToElasticsearch,
      validate: {
        body: schema.object({
          entries: schema.arrayOf(
            schema.object({
              kind: kindSchema,
              name: schema.string({ minLength: 1, maxLength: 512 }),
              lat: schema.number({ min: -90, max: 90 }),
              lon: schema.number({ min: -180, max: 180 }),
            }),
            { minSize: 1, maxSize: LOCATIONS_LIMITS.maxEntriesPerWrite }
          ),
        }),
      },
    },
    async (context, request, response) => {
      try {
        const esClient = (await context.core).elasticsearch.client.asCurrentUser;
        await ensureLocationsIndex(esClient, logger);
        await upsertLocations(esClient, request.body.entries);
        return response.ok({ body: { updated: request.body.entries.length } });
      } catch (err) {
        logger.error(`Locations write error: ${err}`);
        return response.customError({
          statusCode: isLocationsForbidden(err) ? 403 : 500,
          body: { message: `Failed to store locations: ${err}` },
        });
      }
    }
  );

  router.delete(
    {
      path: API_ROUTES.GEO_LOCATIONS,
      ...delegateAuthzToElasticsearch,
      validate: {
        query: schema.object({ kind: kindSchema, name: schema.string({ minLength: 1 }) }),
      },
    },
    async (context, request, response) => {
      try {
        const esClient = (await context.core).elasticsearch.client.asCurrentUser;
        const { kind, name } = request.query;
        const deleted = await deleteLocation(esClient, kind, name);
        return deleted
          ? response.ok({ body: { deleted: true } })
          : response.notFound({ body: { message: `No ${kind} location named "${name}"` } });
      } catch (err) {
        logger.error(`Locations delete error: ${err}`);
        return response.customError({
          statusCode: isLocationsForbidden(err) ? 403 : 500,
          body: { message: `Failed to delete location: ${err}` },
        });
      }
    }
  );
}
