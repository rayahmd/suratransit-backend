import { Injectable } from '@nestjs/common';
import { RoutePattern } from './gtfs-indexer.service';
import { Transfer } from './osrm-table.service';

const INFINITY = Number.MAX_SAFE_INTEGER;
const MAX_ROUNDS = 4;

export interface RaptorResult {
  destinationStop: string;
  earliestArrival: number;
  reachedInRound: number;
}

@Injectable()
export class RaptorWithFootpathsService {
  findEarliestArrival(
    patterns: RoutePattern[],
    stopToRoutes: Map<string, string[]>,
    transfers: Transfer[],
    originStop: string,
    destinationStop: string,
    departureTime: number,
  ): RaptorResult {
    const patternByKey = new Map(patterns.map((p) => [p.patternKey, p]));

    // Index transfer by fromStop, biar gampang lookup "dari sini bisa jalan kaki ke mana aja"
    const transfersByStop = new Map<string, Transfer[]>();
    for (const t of transfers) {
      if (!transfersByStop.has(t.fromStop)) {
        transfersByStop.set(t.fromStop, []);
      }
      transfersByStop.get(t.fromStop)!.push(t);
    }

    const tau = new Map<string, number>();
    tau.set(originStop, departureTime);

    let markedStops = new Set<string>([originStop]);
    let reachedInRound = -1;

    for (let round = 1; round <= MAX_ROUNDS; round++) {
      if (markedStops.size === 0) break;

      const newlyMarkedByTransit = new Set<string>();

      // ===== BAGIAN 1: ROUTE SCANNING (sama seperti Step 3.1) =====
      const patternsToScan = new Set<string>();
      for (const stopId of markedStops) {
        const routeKeys = stopToRoutes.get(stopId) ?? [];
        for (const key of routeKeys) {
          patternsToScan.add(key);
        }
      }

      for (const patternKey of patternsToScan) {
        const pattern = patternByKey.get(patternKey);
        if (!pattern) continue;

        let currentTrip = null as typeof pattern.trips[number] | null;
        let boardedAtSequence = -1;

        for (let seq = 0; seq < pattern.stopIds.length; seq++) {
          const stopId = pattern.stopIds[seq];

          if (currentTrip) {
            const arrival = currentTrip.stopTimes[seq].arrival;
            const bestSoFar = tau.get(stopId) ?? INFINITY;

            if (arrival < bestSoFar) {
              tau.set(stopId, arrival);
              newlyMarkedByTransit.add(stopId);
            }
          }

          if (markedStops.has(stopId)) {
            const arrivalAtThisStop = tau.get(stopId) ?? INFINITY;
            if (arrivalAtThisStop === INFINITY) continue;

            const candidateTrip = this.findEarliestCatchableTrip(
              pattern.trips,
              seq,
              arrivalAtThisStop,
            );

            if (
              candidateTrip &&
              (!currentTrip ||
                candidateTrip.stopTimes[seq].departure <
                  currentTrip.stopTimes[boardedAtSequence].departure)
            ) {
              currentTrip = candidateTrip;
              boardedAtSequence = seq;
            }
          }
        }
      }

      // ===== BAGIAN 2: FOOTPATH RELAXATION (bagian baru) =====
      // Dari SEMUA stop yang baru di-update via transit di round ini,
      // cek apakah jalan kaki ke stop tetangga bisa kasih arrival time lebih cepat.
      //
      // PENTING: kita relax dari newlyMarkedByTransit, BUKAN dari markedStops awal.
      // Ini karena footpath cuma worth dicek dari stop yang arrival time-nya
      // baru saja berubah di round ini -- stop yang sudah stabil dari round
      // sebelumnya sudah pernah di-relax waktu itu juga.
      const newlyMarkedByWalking = new Set<string>();

      for (const stopId of newlyMarkedByTransit) {
        const arrivalAtThisStop = tau.get(stopId)!;
        const nearbyTransfers = transfersByStop.get(stopId) ?? [];

        for (const transfer of nearbyTransfers) {
          const arrivalViaWalking = arrivalAtThisStop + transfer.durationSeconds;
          const bestSoFar = tau.get(transfer.toStop) ?? INFINITY;

          if (arrivalViaWalking < bestSoFar) {
            tau.set(transfer.toStop, arrivalViaWalking);
            newlyMarkedByWalking.add(transfer.toStop);
          }
        }
      }

      // Gabungkan hasil update dari transit + walking sebagai markedStops
      // buat round berikutnya
      const combinedNewlyMarked = new Set<string>([
        ...newlyMarkedByTransit,
        ...newlyMarkedByWalking,
      ]);

      if (
        reachedInRound === -1 &&
        combinedNewlyMarked.has(destinationStop)
      ) {
        reachedInRound = round;
      }

      markedStops = combinedNewlyMarked;
    }

    return {
      destinationStop,
      earliestArrival: tau.get(destinationStop) ?? INFINITY,
      reachedInRound,
    };
  }

  private findEarliestCatchableTrip(
    trips: RoutePattern['trips'],
    boardSeq: number,
    earliestDeparture: number,
  ) {
    for (const trip of trips) {
      const departureAtBoardStop = trip.stopTimes[boardSeq].departure;
      if (departureAtBoardStop >= earliestDeparture) {
        return trip;
      }
    }
    return null;
  }
}