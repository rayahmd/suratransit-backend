// src/gtfs/osrm-table.service.ts
import { Injectable } from '@nestjs/common';
import { GtfsStop } from './interfaces/gtfs-raw.interface';

export interface Transfer {
  fromStop: string;
  toStop: string;
  durationSeconds: number;
}

@Injectable()
export class OsrmTableService {
  private readonly OSRM_BASE_URL = process.env.OSRM_URL || 'http://localhost:5000';

  async buildTransferMatrix(
    stops: GtfsStop[],
    candidatePairs: { from: string; to: string }[],
  ): Promise<Transfer[]> {
    const stopById = new Map(stops.map(s => [s.stop_id, s]));

    // Group kandidat by 'from' stop
    const groupedByFrom = new Map<string, string[]>();
    for (const pair of candidatePairs) {
      if (!groupedByFrom.has(pair.from)) {
        groupedByFrom.set(pair.from, []);
      }
      groupedByFrom.get(pair.from)!.push(pair.to);
    }

    const transfers: Transfer[] = [];

    for (const [fromStopId, toStopIds] of groupedByFrom) {
      const fromStop = stopById.get(fromStopId);
      if (!fromStop) continue;

      const destStops = toStopIds
        .map(id => stopById.get(id))
        .filter((s): s is GtfsStop => s !== undefined);

      if (destStops.length === 0) continue;

      // OSRM /table format: coordinates lon,lat dipisah ';', source index 0 = fromStop
      const coords = [
        `${fromStop.stop_lon},${fromStop.stop_lat}`,
        ...destStops.map(s => `${s.stop_lon},${s.stop_lat}`),
      ].join(';');

      const url = `${this.OSRM_BASE_URL}/table/v1/foot/${coords}?sources=0&annotations=duration`;

      try {
        const res = await fetch(url);
        const json = await res.json();

        if (json.code !== 'Ok') {
          console.warn(`OSRM error untuk stop ${fromStopId}:`, json.message);
          continue;
        }

        const durations: number[] = json.durations[0]; // baris pertama, karena sources=0

        destStops.forEach((destStop, idx) => {
          const duration = durations[idx + 1]; // +1 karena index 0 di durations adalah fromStop sendiri
          if (duration !== null && duration !== undefined) {
            transfers.push({
              fromStop: fromStopId,
              toStop: destStop.stop_id,
              durationSeconds: Math.round(duration),
            });
          }
        });
      } catch (err) {
        console.error(`Gagal fetch OSRM buat stop ${fromStopId}:`, err);
      }
    }

    return transfers;
  }
}