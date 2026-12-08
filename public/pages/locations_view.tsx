/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  EuiBadge,
  EuiButton,
  EuiButtonEmpty,
  EuiCallOut,
  EuiConfirmModal,
  EuiFlexGroup,
  EuiFlexItem,
  EuiHealth,
  EuiInMemoryTable,
  EuiLoadingSpinner,
  EuiSpacer,
  EuiText,
  EuiTitle,
  type EuiBasicTableColumn,
} from '@elastic/eui';
import { useKibana } from '@kbn/kibana-react-plugin/public';
import type { CoreStart } from '@kbn/core/public';
import type { LocationEntry, SiteHealth } from '../../common';
import { useApi } from '../hooks/use_api';
import {
  LocationFormFlyout,
  type LocationFormInitial,
} from '../components/location_form_flyout';
import { LocationsImportFlyout } from '../components/locations_import_flyout';
import { buildLocationRows, type LocationRow } from '../utils/location_rows';
import { locationsToCsv } from '../utils/locations_csv';

interface Props {
  from: string;
  to: string;
  refreshKey: number;
}

interface HttpError {
  body?: { statusCode?: number; message?: string };
  message?: string;
}

const errorMessage = (err: unknown): string => {
  const e = err as HttpError;
  return e.body?.message ?? e.message ?? 'Unknown error';
};

const COORDINATE_DECIMALS = 5;
const formatCoordinate = (value?: number): string =>
  value === undefined ? '—' : value.toFixed(COORDINATE_DECIMALS);

const downloadCsv = (filename: string, text: string): void => {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
};

export const LocationsView: React.FC<Props> = ({ from, to, refreshKey }) => {
  const api = useApi();
  const { notifications } = useKibana<CoreStart>().services;
  const [stored, setStored] = useState<LocationEntry[]>([]);
  const [observedSites, setObservedSites] = useState<SiteHealth[]>([]);
  const [deviceNames, setDeviceNames] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [editing, setEditing] = useState<LocationFormInitial | 'new' | null>(null);
  const [importing, setImporting] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<LocationRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const reload = useCallback(() => setReloadKey((key) => key + 1), []);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    Promise.allSettled([api.fetchLocations(), api.fetchSites({ from, to })]).then(
      ([locations, sites]) => {
        if (cancelled) return;
        if (locations.status === 'fulfilled') {
          setStored(locations.value.entries);
          setForbidden(false);
        } else if ((locations.reason as HttpError).body?.statusCode === 403) {
          setStored([]);
          setForbidden(true);
        } else {
          setError(errorMessage(locations.reason));
        }
        // Without the observed sites the table still works; it just cannot list unmapped ones.
        setObservedSites(sites.status === 'fulfilled' ? sites.value.sites : []);
        setLoading(false);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [api, from, to, refreshKey, reloadKey]);

  // Device names are only needed to suggest names in the form, so they load on first use.
  const loadDeviceNames = useCallback(() => {
    if (deviceNames.length > 0) return;
    api
      .fetchGeo({ from, to })
      .then(({ devices, unplaced }) =>
        setDeviceNames([...devices.map(({ id }) => id), ...unplaced.map(({ id }) => id)].sort())
      )
      .catch(() => {
        // Suggestions are a convenience; a name can still be typed.
      });
  }, [api, from, to, deviceNames.length]);

  const rows = useMemo(() => buildLocationRows(stored, observedSites), [stored, observedSites]);
  const unmappedCount = rows.filter(({ status }) => status === 'unmapped').length;

  const suggestions = useMemo(
    () => ({
      site: [...new Set([...observedSites.map(({ site }) => site), ...stored
        .filter(({ kind }) => kind === 'site')
        .map(({ name }) => name)])].sort(),
      device: [
        ...new Set([
          ...deviceNames,
          ...stored.filter(({ kind }) => kind === 'device').map(({ name }) => name),
        ]),
      ].sort(),
    }),
    [observedSites, stored, deviceNames]
  );

  const openForm = (initial: LocationFormInitial | 'new') => {
    loadDeviceNames();
    setEditing(initial);
  };

  const handleSave = async (entry: LocationEntry) => {
    await api.saveLocations([entry]);
    notifications.toasts.addSuccess(`Saved the location for ${entry.name}`);
    setEditing(null);
    reload();
  };

  const handleImport = async (entries: LocationEntry[]) => {
    await api.saveLocations(entries);
    notifications.toasts.addSuccess(
      `Imported ${entries.length} location${entries.length === 1 ? '' : 's'}`
    );
    setImporting(false);
    reload();
  };

  const handleDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await api.deleteLocation(pendingDelete.kind, pendingDelete.name);
      notifications.toasts.addSuccess(`Removed the location for ${pendingDelete.name}`);
      reload();
    } catch (err) {
      notifications.toasts.addDanger({
        title: `Could not remove ${pendingDelete.name}`,
        text: errorMessage(err),
      });
    } finally {
      setDeleting(false);
      setPendingDelete(null);
    }
  };

  const columns: Array<EuiBasicTableColumn<LocationRow>> = [
    { field: 'name', name: 'Name', sortable: true, truncateText: true },
    {
      field: 'kind',
      name: 'Applies to',
      sortable: true,
      render: (kind: LocationRow['kind']) => (
        <EuiBadge color="hollow">{kind === 'site' ? 'Site' : 'Device override'}</EuiBadge>
      ),
    },
    {
      field: 'lat',
      name: 'Latitude',
      align: 'right',
      sortable: true,
      render: (lat?: number) => formatCoordinate(lat),
    },
    {
      field: 'lon',
      name: 'Longitude',
      align: 'right',
      sortable: true,
      render: (lon?: number) => formatCoordinate(lon),
    },
    {
      field: 'deviceCount',
      name: 'Devices seen',
      align: 'right',
      sortable: true,
      render: (count?: number) => (count === undefined ? '—' : count),
    },
    {
      field: 'status',
      name: 'Status',
      sortable: true,
      render: (status: LocationRow['status']) =>
        status === 'mapped' ? (
          <EuiHealth color="success">Mapped</EuiHealth>
        ) : (
          <EuiHealth color="warning">Not mapped</EuiHealth>
        ),
    },
    {
      name: 'Actions',
      actions: [
        {
          name: (row) => (row.status === 'mapped' ? 'Edit' : 'Set location'),
          description: (row) =>
            row.status === 'mapped' ? `Edit ${row.name}` : `Set a location for ${row.name}`,
          icon: 'pencil',
          type: 'icon',
          isPrimary: true,
          onClick: (row) =>
            openForm({ kind: row.kind, name: row.name, lat: row.lat, lon: row.lon }),
          'data-test-subj': 'locationRowEdit',
        },
        {
          name: 'Remove',
          description: (row) => `Remove the location for ${row.name}`,
          icon: 'trash',
          color: 'danger',
          type: 'icon',
          available: (row) => row.status === 'mapped',
          onClick: (row) => setPendingDelete(row),
          'data-test-subj': 'locationRowDelete',
        },
      ],
    },
  ];

  if (loading) {
    return (
      <EuiFlexGroup justifyContent="center" style={{ minHeight: 300 }}>
        <EuiFlexItem grow={false}>
          <EuiLoadingSpinner size="xl" />
        </EuiFlexItem>
      </EuiFlexGroup>
    );
  }

  return (
    <>
      <EuiFlexGroup alignItems="center" gutterSize="m" responsive={false} wrap>
        <EuiFlexItem>
          <EuiTitle size="s">
            <h2>Locations</h2>
          </EuiTitle>
        </EuiFlexItem>
        <EuiFlexItem grow={false}>
          <EuiFlexGroup gutterSize="s" responsive={false}>
            <EuiFlexItem grow={false}>
              <EuiButtonEmpty
                iconType="exportAction"
                size="s"
                isDisabled={stored.length === 0}
                onClick={() => downloadCsv('network-topology-locations.csv', locationsToCsv(stored))}
                data-test-subj="locationsExport"
              >
                Export CSV
              </EuiButtonEmpty>
            </EuiFlexItem>
            <EuiFlexItem grow={false}>
              <EuiButtonEmpty
                iconType="importAction"
                size="s"
                isDisabled={forbidden}
                onClick={() => setImporting(true)}
                data-test-subj="locationsImport"
              >
                Import CSV
              </EuiButtonEmpty>
            </EuiFlexItem>
            <EuiFlexItem grow={false}>
              <EuiButton
                fill
                size="s"
                iconType="plusInCircle"
                isDisabled={forbidden}
                onClick={() => openForm('new')}
                data-test-subj="locationsAdd"
              >
                Add location
              </EuiButton>
            </EuiFlexItem>
          </EuiFlexGroup>
        </EuiFlexItem>
      </EuiFlexGroup>
      <EuiSpacer size="s" />
      <EuiText size="s" color="subdued">
        <p>
          Where sites and devices are on the Geographic Map. A device uses its own override, then
          the position it reports, then its site&apos;s location. Devices with none are not shown on
          the map.
        </p>
      </EuiText>
      <EuiSpacer size="m" />

      {error && (
        <>
          <EuiCallOut title="Error loading locations" color="danger" role="alert">
            <p>{error}</p>
          </EuiCallOut>
          <EuiSpacer size="m" />
        </>
      )}
      {forbidden && (
        <>
          <EuiCallOut
            title="You do not have access to stored locations"
            color="warning"
            iconType="lock"
            data-test-subj="locationsForbidden"
          >
            <p>
              Stored locations live in the <code>.network-topology-locations</code> index. Viewing
              them needs the <code>read</code> index privilege on it; saving needs{' '}
              <code>create_index</code> and <code>write</code>.
            </p>
          </EuiCallOut>
          <EuiSpacer size="m" />
        </>
      )}
      {!forbidden && unmappedCount > 0 && (
        <>
          <EuiCallOut
            size="s"
            color="warning"
            iconType="mapMarker"
            title={`${unmappedCount} site${unmappedCount === 1 ? ' has' : 's have'} devices but no coordinates`}
            data-test-subj="locationsUnmapped"
          >
            <p>
              Devices in {unmappedCount === 1 ? 'it' : 'them'} are not shown on the map unless they
              report their own position.
            </p>
          </EuiCallOut>
          <EuiSpacer size="m" />
        </>
      )}

      <EuiInMemoryTable<LocationRow>
        tableCaption="Site and device locations"
        items={rows}
        columns={columns}
        itemId="id"
        rowProps={(row) => ({ 'data-test-subj': `locationRow-${row.id}` })}
        search={{
          box: { incremental: true, placeholder: 'Search sites and devices' },
          filters: [
            {
              type: 'field_value_selection',
              field: 'status',
              name: 'Status',
              multiSelect: false,
              options: [
                { value: 'unmapped', name: 'Not mapped' },
                { value: 'mapped', name: 'Mapped' },
              ],
            },
            {
              type: 'field_value_selection',
              field: 'kind',
              name: 'Applies to',
              multiSelect: false,
              options: [
                { value: 'site', name: 'Site' },
                { value: 'device', name: 'Device override' },
              ],
            },
          ],
        }}
        sorting
        pagination={{ initialPageSize: 20, pageSizeOptions: [20, 50, 100] }}
        message="No locations yet. Add one, or import a CSV."
      />

      {editing && (
        <LocationFormFlyout
          initial={editing === 'new' ? undefined : editing}
          suggestions={suggestions}
          onSave={handleSave}
          onClose={() => setEditing(null)}
        />
      )}
      {importing && (
        <LocationsImportFlyout
          existing={stored}
          onImport={handleImport}
          onClose={() => setImporting(false)}
        />
      )}
      {pendingDelete && (
        <EuiConfirmModal
          title={`Remove the location for ${pendingDelete.name}?`}
          onCancel={() => setPendingDelete(null)}
          onConfirm={handleDelete}
          cancelButtonText="Keep it"
          confirmButtonText="Remove"
          buttonColor="danger"
          isLoading={deleting}
          data-test-subj="locationsDeleteConfirm"
        >
          <p>
            {pendingDelete.kind === 'site'
              ? 'Devices in this site that do not report their own position will no longer be shown on the map.'
              : 'This device returns to the position it reports, or to its site’s location.'}
          </p>
        </EuiConfirmModal>
      )}
    </>
  );
};
