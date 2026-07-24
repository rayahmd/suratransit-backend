import { Injectable } from '@nestjs/common';
import AdmZip from 'adm-zip';
import { parse } from 'csv-parse/sync';
import { GtfsStop, GtfsRoute, GtfsTrip, GtfsStopTime, GtfsFrequency, GtfsShape } from './interfaces/gtfs-raw.interface';

@Injectable()
export class GtfsParserService {
    parseZip(zipPath: string) {
        const zip = new AdmZip(zipPath);

        const readCsv = <T>(filename: string): T[] => {
            const entry = zip.getEntry(filename);
            if (!entry) return [];
            const content = entry.getData().toString('utf-8');
            return parse(content, {
                columns: true,
                skip_empty_lines: true,
                cast: (value, context) => {
                    if (
                        context.column === 'stop_lat' || context.column === 'stop_lon' ||
                        context.column === 'headway_secs' || context.column === 'stop_sequence' ||
                        context.column === 'shape_pt_lat' || context.column === 'shape_pt_lon' ||
                        context.column === 'shape_pt_sequence'
                    ) {
                        return parseFloat(value);
                    }
                    return value;
                },
            }) as T[];
        };

        return {
            stops: readCsv<GtfsStop>('stops.txt'),
            routes: readCsv<GtfsRoute>('routes.txt'),
            trips: readCsv<GtfsTrip>('trips.txt'),
            stopTimes: readCsv<GtfsStopTime>('stop_times.txt'),
            frequencies: readCsv<GtfsFrequency>('frequencies.txt'),
            shapes: readCsv<GtfsShape>('shapes.txt'),
        };
    }
}