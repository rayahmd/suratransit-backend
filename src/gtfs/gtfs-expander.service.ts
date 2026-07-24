import { Injectable } from '@nestjs/common';
import { GtfsTrip, GtfsStopTime, GtfsFrequency } from './interfaces/gtfs-raw.interface';

export interface ExpandedTrip {
  id: string;
  routeId: string;
  shapeId?: string;
  stopTimes: {
    stopId: string;
    arrival: number;
    departure: number;
    sequence: number;
  }[];
}

@Injectable()
export class GtfsExpanderService {
  expandFrequencies(
    trips: GtfsTrip[],
    stopTimes: GtfsStopTime[],
    frequencies: GtfsFrequency[],
  ): ExpandedTrip[] {
    const expanded: ExpandedTrip[] = [];

    const stopTimesByTrip = new Map<string, GtfsStopTime[]>();
    for (const st of stopTimes) {
      if (!stopTimesByTrip.has(st.trip_id)) {
        stopTimesByTrip.set(st.trip_id, []);
      }
      stopTimesByTrip.get(st.trip_id)!.push(st);
    }
    for (const [tripId, sts] of stopTimesByTrip) {
      sts.sort((a, b) => a.stop_sequence - b.stop_sequence);
    }

    for (const freq of frequencies) {
      const baseTrip = trips.find(t => t.trip_id === freq.trip_id);
      const baseStopTimes = stopTimesByTrip.get(freq.trip_id);
      if (!baseTrip || !baseStopTimes || baseStopTimes.length === 0) continue;

      const startSec = this.parseGtfsTime(freq.start_time);
      const endSec = this.parseGtfsTime(freq.end_time);
      const firstDeparture = this.parseGtfsTime(baseStopTimes[0].departure_time);

      for (let t = startSec; t < endSec; t += freq.headway_secs) {
        const offset = t - firstDeparture;

        expanded.push({
          id: `${freq.trip_id}_${t}`,
          routeId: baseTrip.route_id,
          shapeId: baseTrip.shape_id,
          stopTimes: baseStopTimes.map(st => ({
            stopId: st.stop_id,
            arrival: this.parseGtfsTime(st.arrival_time) + offset,
            departure: this.parseGtfsTime(st.departure_time) + offset,
            sequence: st.stop_sequence,
          })),
        });
      }
    }

    return expanded;
  }

  private parseGtfsTime(time: string): number {
    const [h, m, s] = time.split(':').map(Number);
    return h * 3600 + m * 60 + s;
  }
}