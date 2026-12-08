/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import type { LocationEntry } from '../../common';
import { LOCATIONS_LIMITS } from '../../common';
import { parseLatitude, parseLongitude } from './coordinates';

export interface CsvIssue {
  /** 1-based line in the pasted or uploaded text. */
  line: number;
  message: string;
}

export interface ParsedLocationsCsv {
  entries: LocationEntry[];
  /** Rows that were skipped, with why. */
  issues: CsvIssue[];
  /** Rows dropped because a later row had the same kind and name. */
  duplicateCount: number;
}

const MAX_NAME_LENGTH = 512;
/** Characters a spreadsheet may treat as the start of a formula. */
const FORMULA_START = /^[=+\-@\t\r]/;

interface Row {
  line: number;
  cells: string[];
}

/** Splits CSV or TSV text into rows, honouring quoted cells, escaped quotes and CRLF. */
const splitRows = (text: string, delimiter: string): Row[] => {
  const rows: Row[] = [];
  let cells: string[] = [];
  let cell = '';
  let inQuotes = false;
  let line = 1;
  let rowLine = 1;

  const endCell = () => {
    cells.push(cell);
    cell = '';
  };
  const endRow = () => {
    endCell();
    if (cells.some((value) => value.trim() !== '')) rows.push({ line: rowLine, cells });
    cells = [];
  };

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (inQuotes) {
      if (char === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        if (char === '\n') line++;
        cell += char;
      }
    } else if (char === '"' && cell === '') {
      inQuotes = true;
    } else if (char === delimiter) {
      endCell();
    } else if (char === '\r' && text[i + 1] === '\n') {
      // The \n that follows ends the row.
    } else if (char === '\n' || char === '\r') {
      endRow();
      line++;
      rowLine = line;
    } else {
      cell += char;
    }
  }
  endRow();
  return rows;
};

const COLUMN_ALIASES: Record<'kind' | 'name' | 'lat' | 'lon', string[]> = {
  kind: ['kind', 'type'],
  name: ['name', 'site', 'device', 'host', 'hostname'],
  lat: ['lat', 'latitude'],
  lon: ['lon', 'lng', 'long', 'longitude'],
};

type Columns = Partial<Record<keyof typeof COLUMN_ALIASES, number>>;

/** A header row has no numeric cell and at least one recognised column name. */
const readHeader = (cells: string[]): Columns | undefined => {
  const names = cells.map((cell) => cell.trim().toLowerCase());
  const columns: Columns = {};
  for (const [key, aliases] of Object.entries(COLUMN_ALIASES)) {
    const index = names.findIndex((name) => aliases.includes(name));
    if (index >= 0) columns[key as keyof Columns] = index;
  }
  const looksLikeData = cells.some((cell) => parseLatitude(cell) !== undefined);
  return !looksLikeData && columns.lat !== undefined && columns.lon !== undefined
    ? columns
    : undefined;
};

/** Undoes the apostrophe that `locationsToCsv` adds in front of a formula-like name. */
const unescapeName = (name: string): string =>
  name.startsWith("'") && FORMULA_START.test(name.slice(1)) ? name.slice(1) : name;

/**
 * Parses locations from CSV or tab-separated text (a spreadsheet paste works).
 *
 * Accepts `name,lat,lon` (a site) or `kind,name,lat,lon` where kind is `site` or `device`.
 * An optional header row with named columns (kind, name/site/device, lat/latitude,
 * lon/lng/longitude) may list them in any order. Bad rows are skipped and reported; when a
 * kind and name repeat, the last row wins.
 */
export const parseLocationsCsv = (text: string): ParsedLocationsCsv => {
  const body = text.replace(/^﻿/, '');
  const firstLine = body.split(/\r?\n/).find((line) => line.trim() !== '') ?? '';
  const delimiter = firstLine.includes('\t') && !firstLine.includes(',') ? '\t' : ',';
  const rows = splitRows(body, delimiter);

  const issues: CsvIssue[] = [];
  const byKey = new Map<string, { entry: LocationEntry; order: number }>();
  let duplicateCount = 0;
  let overLimit = 0;

  const header = rows.length > 0 ? readHeader(rows[0].cells) : undefined;
  const dataRows = header ? rows.slice(1) : rows;

  dataRows.forEach(({ line, cells }, order) => {
    const columns: Columns | undefined =
      header ??
      (cells.length === 3
        ? { name: 0, lat: 1, lon: 2 }
        : cells.length === 4
        ? { kind: 0, name: 1, lat: 2, lon: 3 }
        : undefined);
    if (!columns) {
      issues.push({ line, message: `Expected 3 or 4 columns, found ${cells.length}` });
      return;
    }
    const at = (key: keyof Columns): string =>
      columns[key] === undefined ? '' : (cells[columns[key] as number] ?? '').trim();

    const kindText = at('kind').toLowerCase();
    if (kindText !== '' && kindText !== 'site' && kindText !== 'device') {
      issues.push({ line, message: `Kind must be "site" or "device", found "${at('kind')}"` });
      return;
    }
    const name = unescapeName(at('name'));
    if (name === '') {
      issues.push({ line, message: 'Name is empty' });
      return;
    }
    if (name.length > MAX_NAME_LENGTH) {
      issues.push({ line, message: `Name is longer than ${MAX_NAME_LENGTH} characters` });
      return;
    }
    const lat = parseLatitude(at('lat'));
    if (lat === undefined) {
      issues.push({ line, message: `Latitude must be a number from -90 to 90, found "${at('lat')}"` });
      return;
    }
    const lon = parseLongitude(at('lon'));
    if (lon === undefined) {
      issues.push({
        line,
        message: `Longitude must be a number from -180 to 180, found "${at('lon')}"`,
      });
      return;
    }

    const kind = kindText === 'device' ? 'device' : 'site';
    const key = `${kind}\u0000${name}`;
    if (byKey.has(key)) duplicateCount++;
    else if (byKey.size >= LOCATIONS_LIMITS.maxEntriesPerWrite) {
      overLimit++;
      return;
    }
    byKey.set(key, { entry: { kind, name, lat, lon }, order });
  });

  if (overLimit > 0) {
    issues.push({
      line: 0,
      message: `Only the first ${LOCATIONS_LIMITS.maxEntriesPerWrite} locations are imported; ${overLimit} more were ignored`,
    });
  }

  const entries = [...byKey.values()].sort((a, b) => a.order - b.order).map(({ entry }) => entry);
  return { entries, issues, duplicateCount };
};

const quote = (value: string): string =>
  /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;

/** Serialises entries as `kind,name,lat,lon` with a header, ready for `parseLocationsCsv`. */
export const locationsToCsv = (entries: readonly LocationEntry[]): string => {
  const lines = entries.map(({ kind, name, lat, lon }) => {
    // Spreadsheets run cells that begin with = + - @ as formulas, and names come from device data.
    const safeName = FORMULA_START.test(name) ? `'${name}` : name;
    return [kind, quote(safeName), lat, lon].join(',');
  });
  return ['kind,name,lat,lon', ...lines].join('\n') + '\n';
};
