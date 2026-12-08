/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { EuiProvider } from '@elastic/eui';
import { LocationsView } from './locations_view';

const mockApi = {
  fetchLocations: jest.fn(),
  fetchSites: jest.fn(),
  fetchGeo: jest.fn(),
  saveLocations: jest.fn(),
  deleteLocation: jest.fn(),
};
const mockToasts = { addSuccess: jest.fn(), addDanger: jest.fn() };

jest.mock('../hooks/use_api', () => ({ useApi: () => mockApi }));
jest.mock('@kbn/kibana-react-plugin/public', () => ({
  useKibana: () => ({ services: { notifications: { toasts: mockToasts } } }),
}));

const sites = (...entries: Array<[string, number]>) => ({
  sites: entries.map(([site, deviceCount]) => ({ site, deviceCount })),
});

const renderView = () =>
  render(
    <EuiProvider>
      <LocationsView from="now-15m" to="now" refreshKey={0} />
    </EuiProvider>
  );

beforeEach(() => {
  jest.resetAllMocks();
  mockApi.fetchLocations.mockResolvedValue({
    entries: [
      { kind: 'site', name: 'HQ-DC1', lat: 39.0438, lon: -77.4874 },
      { kind: 'device', name: 'hq-fw-01', lat: 39.047, lon: -77.492 },
    ],
  });
  mockApi.fetchSites.mockResolvedValue(sites(['HQ-DC1', 14], ['Field-Unmapped', 3]));
  mockApi.fetchGeo.mockResolvedValue({ devices: [{ id: 'a' }], unplaced: [{ id: 'b' }] });
  mockApi.saveLocations.mockResolvedValue({ updated: 1 });
  mockApi.deleteLocation.mockResolvedValue(undefined);
});

describe('LocationsView', () => {
  it('lists stored locations and the observed sites that still need coordinates', async () => {
    renderView();
    expect(await screen.findByTestId('locationRow-site:Field-Unmapped')).toHaveTextContent(
      'Not mapped'
    );
    expect(screen.getByTestId('locationRow-site:HQ-DC1')).toHaveTextContent('39.04380');
    expect(screen.getByTestId('locationRow-site:HQ-DC1')).toHaveTextContent('14');
    expect(screen.getByTestId('locationRow-device:hq-fw-01')).toHaveTextContent(
      'Device override'
    );
    expect(screen.getByTestId('locationsUnmapped')).toHaveTextContent(
      '1 site has devices but no coordinates'
    );
    expect(screen.getByRole('heading', { name: 'Locations' })).toBeInTheDocument();
  });

  it('offers "Set location" for an unmapped site and saves what is entered', async () => {
    renderView();
    const row = await screen.findByTestId('locationRow-site:Field-Unmapped');
    fireEvent.click(within(row).getByTestId('locationRowEdit'));

    expect(await screen.findByText('Set location for Field-Unmapped')).toBeInTheDocument();
    fireEvent.change(screen.getByTestId('locationFormLat'), { target: { value: '35.0844' } });
    fireEvent.change(screen.getByTestId('locationFormLon'), { target: { value: '-106.6504' } });
    fireEvent.click(screen.getByTestId('locationFormSave'));

    await waitFor(() =>
      expect(mockApi.saveLocations).toHaveBeenCalledWith([
        { kind: 'site', name: 'Field-Unmapped', lat: 35.0844, lon: -106.6504 },
      ])
    );
    await waitFor(() => expect(mockToasts.addSuccess).toHaveBeenCalled());
    // The table reloads after a save.
    await waitFor(() => expect(mockApi.fetchLocations).toHaveBeenCalledTimes(2));
  });

  it('asks before removing, then removes by kind and name', async () => {
    renderView();
    const row = await screen.findByTestId('locationRow-device:hq-fw-01');
    fireEvent.click(within(row).getByTestId('locationRowDelete'));

    const modal = await screen.findByTestId('locationsDeleteConfirm');
    expect(modal).toHaveTextContent('Remove the location for hq-fw-01?');
    expect(mockApi.deleteLocation).not.toHaveBeenCalled();
    fireEvent.click(within(modal).getByText('Remove'));

    await waitFor(() => expect(mockApi.deleteLocation).toHaveBeenCalledWith('device', 'hq-fw-01'));
  });

  it('does nothing when removal is cancelled', async () => {
    renderView();
    const row = await screen.findByTestId('locationRow-device:hq-fw-01');
    fireEvent.click(within(row).getByTestId('locationRowDelete'));
    fireEvent.click(within(await screen.findByTestId('locationsDeleteConfirm')).getByText('Keep it'));
    expect(mockApi.deleteLocation).not.toHaveBeenCalled();
  });

  it('does not offer removal for a site that has no stored location', async () => {
    renderView();
    const row = await screen.findByTestId('locationRow-site:Field-Unmapped');
    expect(within(row).queryByTestId('locationRowDelete')).not.toBeInTheDocument();
  });

  it('explains missing privileges and disables editing when access is forbidden', async () => {
    mockApi.fetchLocations.mockRejectedValue({ body: { statusCode: 403, message: 'no' } });
    renderView();
    expect(await screen.findByTestId('locationsForbidden')).toBeInTheDocument();
    expect(screen.getByTestId('locationsAdd')).toBeDisabled();
    expect(screen.getByTestId('locationsImport')).toBeDisabled();
    expect(screen.queryByTestId('locationsUnmapped')).not.toBeInTheDocument();
  });

  it('shows other load errors without hiding the page', async () => {
    mockApi.fetchLocations.mockRejectedValue({ body: { statusCode: 500, message: 'boom' } });
    renderView();
    expect(await screen.findByText('boom')).toBeInTheDocument();
    expect(screen.getByTestId('locationsAdd')).toBeEnabled();
  });

  it('still lists stored locations when observed sites cannot be loaded', async () => {
    mockApi.fetchSites.mockRejectedValue(new Error('down'));
    renderView();
    expect(await screen.findByTestId('locationRow-site:HQ-DC1')).toBeInTheDocument();
    expect(screen.queryByTestId('locationsUnmapped')).not.toBeInTheDocument();
  });

  it('opens the import flyout and imports through the API', async () => {
    renderView();
    fireEvent.click(await screen.findByTestId('locationsImport'));
    fireEvent.change(screen.getByTestId('locationsImportText'), {
      target: { value: 'Field-Unmapped,35,-106' },
    });
    fireEvent.click(screen.getByTestId('locationsImportSubmit'));
    await waitFor(() =>
      expect(mockApi.saveLocations).toHaveBeenCalledWith([
        { kind: 'site', name: 'Field-Unmapped', lat: 35, lon: -106 },
      ])
    );
  });

  it('only loads device names for suggestions once the form is opened', async () => {
    renderView();
    await screen.findByTestId('locationsAdd');
    expect(mockApi.fetchGeo).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('locationsAdd'));
    await waitFor(() => expect(mockApi.fetchGeo).toHaveBeenCalledTimes(1));
  });
});
