/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { EuiProvider } from '@elastic/eui';
import { LocationFormFlyout } from './location_form_flyout';

const suggestions = { site: ['HQ-DC1', 'Field'], device: ['hq-fw-01'] };

const renderForm = (props: Partial<React.ComponentProps<typeof LocationFormFlyout>> = {}) => {
  const onSave = jest.fn().mockResolvedValue(undefined);
  const onClose = jest.fn();
  render(
    <EuiProvider>
      <LocationFormFlyout suggestions={suggestions} onSave={onSave} onClose={onClose} {...props} />
    </EuiProvider>
  );
  return { onSave, onClose };
};

const lat = () => screen.getByTestId('locationFormLat') as HTMLInputElement;
const lon = () => screen.getByTestId('locationFormLon') as HTMLInputElement;
const save = () => fireEvent.click(screen.getByTestId('locationFormSave'));

describe('LocationFormFlyout', () => {
  it('fixes the kind and name when editing, and saves the changed coordinates', async () => {
    const { onSave } = renderForm({ initial: { kind: 'site', name: 'HQ-DC1', lat: 1, lon: 2 } });
    expect(screen.getByText('Edit HQ-DC1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Site' })).toBeDisabled();

    fireEvent.change(lat(), { target: { value: '39.0438' } });
    fireEvent.change(lon(), { target: { value: '-77.4874' } });
    save();

    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({
        kind: 'site',
        name: 'HQ-DC1',
        lat: 39.0438,
        lon: -77.4874,
      })
    );
  });

  it('titles a row with no coordinates "Set location"', () => {
    renderForm({ initial: { kind: 'site', name: 'Field' } });
    expect(screen.getByText('Set location for Field')).toBeInTheDocument();
    expect(lat().value).toBe('');
  });

  it('shows what is wrong, and does not save, when the form is invalid', () => {
    const { onSave } = renderForm({ initial: { kind: 'site', name: 'Field' } });
    fireEvent.change(lat(), { target: { value: '95' } });
    fireEvent.change(lon(), { target: { value: 'west' } });
    save();

    expect(screen.getByText('Enter a latitude from -90 to 90')).toBeInTheDocument();
    expect(screen.getByText('Enter a longitude from -180 to 180')).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('does not nag before the first save attempt', () => {
    renderForm({ initial: { kind: 'site', name: 'Field' } });
    fireEvent.change(lat(), { target: { value: 'oops' } });
    expect(screen.queryByText('Enter a latitude from -90 to 90')).not.toBeInTheDocument();
  });

  it('fills both boxes from a "latitude, longitude" pair pasted into either', () => {
    renderForm({ initial: { kind: 'site', name: 'Field' } });
    fireEvent.change(lon(), { target: { value: '38.9072, -77.0369' } });
    expect(lat().value).toBe('38.9072');
    expect(lon().value).toBe('-77.0369');
  });

  it('adds a new location by typing a name that is not in the suggestions', async () => {
    const { onSave } = renderForm();
    expect(screen.getByText('Add a location')).toBeInTheDocument();

    const input = within(screen.getByTestId('locationFormName')).getByRole('combobox');
    fireEvent.change(input, { target: { value: 'New-Site' } });
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter', keyCode: 13 });
    fireEvent.change(lat(), { target: { value: '10' } });
    fireEvent.change(lon(), { target: { value: '20' } });
    save();

    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({ kind: 'site', name: 'New-Site', lat: 10, lon: 20 })
    );
  });

  it('requires a name when adding', () => {
    const { onSave } = renderForm();
    fireEvent.change(lat(), { target: { value: '10' } });
    fireEvent.change(lon(), { target: { value: '20' } });
    save();
    expect(screen.getByText('Enter a name')).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('keeps the form open and shows the server message when saving fails', async () => {
    const onSave = jest
      .fn()
      .mockRejectedValue({ body: { message: 'index_not_found: no create_index privilege' } });
    renderForm({ initial: { kind: 'device', name: 'hq-fw-01', lat: 1, lon: 2 }, onSave });
    save();
    expect(await screen.findByTestId('locationFormError')).toHaveTextContent('no create_index');
    expect(screen.getByTestId('locationFormSave')).toBeEnabled();
  });
});
