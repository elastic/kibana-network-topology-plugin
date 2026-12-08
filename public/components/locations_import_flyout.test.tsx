/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { EuiProvider } from '@elastic/eui';
import type { LocationEntry } from '../../common';
import { LocationsImportFlyout } from './locations_import_flyout';

const renderImport = (existing: LocationEntry[] = []) => {
  const onImport = jest.fn().mockResolvedValue(undefined);
  render(
    <EuiProvider>
      <LocationsImportFlyout existing={existing} onImport={onImport} onClose={jest.fn()} />
    </EuiProvider>
  );
  return { onImport };
};

const paste = (text: string) =>
  fireEvent.change(screen.getByTestId('locationsImportText'), { target: { value: text } });

describe('LocationsImportFlyout', () => {
  it('previews nothing and cannot import until there is input', () => {
    renderImport();
    expect(screen.queryByTestId('locationsImportPreview')).not.toBeInTheDocument();
    expect(screen.getByTestId('locationsImportSubmit')).toBeDisabled();
  });

  it('counts what will be imported, split by kind', () => {
    renderImport();
    paste('HQ,39,-77\nB,40,-74\ndevice,fw,1,2');
    const preview = screen.getByTestId('locationsImportPreview');
    expect(preview).toHaveTextContent('3 to import');
    expect(preview).toHaveTextContent('2 sites, 1 device override');
    expect(screen.getByTestId('locationsImportSubmit')).toHaveTextContent('Import 3');
  });

  it('lists skipped rows with their line numbers and still imports the good ones', async () => {
    const { onImport } = renderImport();
    paste('name,lat,lon\nHQ,39,-77\nBad,95,0');
    expect(screen.getByTestId('locationsImportPreview')).toHaveTextContent('1 skipped');
    expect(screen.getByTestId('locationsImportIssues')).toHaveTextContent('Line 3: Latitude');

    fireEvent.click(screen.getByTestId('locationsImportSubmit'));
    await waitFor(() =>
      expect(onImport).toHaveBeenCalledWith([{ kind: 'site', name: 'HQ', lat: 39, lon: -77 }])
    );
  });

  it('warns how many stored locations an import would replace', () => {
    renderImport([
      { kind: 'site', name: 'HQ', lat: 1, lon: 1 },
      { kind: 'device', name: 'HQ', lat: 1, lon: 1 }, // same name, different kind: not replaced
    ]);
    paste('HQ,39,-77\nOther,1,1');
    expect(screen.getByTestId('locationsImportOverwrite')).toHaveTextContent(
      '1 existing location will be replaced'
    );
  });

  it('does not warn when nothing is replaced', () => {
    renderImport([{ kind: 'site', name: 'Elsewhere', lat: 1, lon: 1 }]);
    paste('HQ,39,-77');
    expect(screen.queryByTestId('locationsImportOverwrite')).not.toBeInTheDocument();
  });

  it('reports repeated names', () => {
    renderImport();
    paste('HQ,1,1\nHQ,2,2');
    expect(screen.getByTestId('locationsImportPreview')).toHaveTextContent('1 repeated name');
  });

  it('shows the server message and stays open when the import fails', async () => {
    const onImport = jest.fn().mockRejectedValue({ body: { message: 'forbidden' } });
    render(
      <EuiProvider>
        <LocationsImportFlyout existing={[]} onImport={onImport} onClose={jest.fn()} />
      </EuiProvider>
    );
    paste('HQ,39,-77');
    fireEvent.click(screen.getByTestId('locationsImportSubmit'));
    expect(await screen.findByText('forbidden')).toBeInTheDocument();
    expect(screen.getByTestId('locationsImportSubmit')).toBeEnabled();
  });
});
