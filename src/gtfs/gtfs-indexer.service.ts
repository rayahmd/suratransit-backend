import { Injectable } from '@nestjs/common';
import { ExpandedTrip } from './gtfs-expander.service';

export interface RoutePattern {
  routeId: string;
  patternKey: string;        // signature urutan stop, buat group trip yang stop-nya sama
  stopIds: string[];         // urutan stop tetap
  trips: ExpandedTrip[];     // sorted by departure time di stop pertama
}

@Injectable()
export class GtfsIndexerService {
  buildRoutePatterns(expandedTrips: ExpandedTrip[]): RoutePattern[] {
    const patternMap = new Map<string, RoutePattern>();

    for (const trip of expandedTrips) {
      const stopIds = trip.stopTimes.map(st => st.stopId);
      const patternKey = `${trip.routeId}::${stopIds.join(',')}`;

      if (!patternMap.has(patternKey)) {
        patternMap.set(patternKey, {
          routeId: trip.routeId,
          patternKey,
          stopIds,
          trips: [],
        });
      }
      patternMap.get(patternKey)!.trips.push(trip);
    }

    const patterns = Array.from(patternMap.values());

    // sort trips dalam tiap pattern by departure time di stop pertama
    for (const pattern of patterns) {
      pattern.trips.sort((a, b) => a.stopTimes[0].departure - b.stopTimes[0].departure);
    }

    return patterns;
  }

  buildStopToRoutesIndex(patterns: RoutePattern[]): Map<string, string[]> {
    const index = new Map<string, string[]>();

    for (const pattern of patterns) {
      for (const stopId of pattern.stopIds) {
        if (!index.has(stopId)) {
          index.set(stopId, []);
        }
        const routeList = index.get(stopId)!;
        if (!routeList.includes(pattern.patternKey)) {
          routeList.push(pattern.patternKey);
        }
      }
    }

    return index;
  }
}