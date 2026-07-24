import { Injectable } from '@nestjs/common';
import { RoutePattern } from './gtfs-indexer.service';
import { Transfer } from './osrm-table.service';

const MAX_ROUNDS = 4;

export interface Label {
  arrivalTime: number;
  numTransfers: number;
}

type Trip = RoutePattern['trips'][number];

interface ActiveBoarding {
  trip: Trip;
  boardSeq: number; // seq tempat boarding terjadi
  transfers: number; // numTransfers yang akan dimiliki label hasil naik trip ini
}

@Injectable()
export class McRaptorBagsService {
  findParetoOptimalArrivals(
    patterns: RoutePattern[],
    stopToRoutes: Map<string, string[]>,
    transfers: Transfer[],
    originStop: string,
    destinationStop: string,
    departureTime: number,
  ): Label[] {
    const patternByKey = new Map(patterns.map((p) => [p.patternKey, p]));

    const transfersByStop = new Map<string, Transfer[]>();
    for (const t of transfers) {
      if (!transfersByStop.has(t.fromStop)) {
        transfersByStop.set(t.fromStop, []);
      }
      transfersByStop.get(t.fromStop)!.push(t);
    }

    const bags = new Map<string, Label[]>();
    bags.set(originStop, [{ arrivalTime: departureTime, numTransfers: 0 }]);

    // newLabelsByStop[stopId] = label-label yang BARU ditambahkan di round ini
    // (bukan akumulasi dari seluruh bag). Ini penting agar footpath relaxation
    // hanya me-relax dari label yang benar-benar baru, bukan label lama yang
    // sudah pernah di-relax di round sebelumnya.
    let markedStops = new Set<string>([originStop]);

    for (let round = 1; round <= MAX_ROUNDS; round++) {
      if (markedStops.size === 0) break;

      // Track label BARU yang ditambahkan di round ini per stop
      const newLabelsThisRound = new Map<string, Label[]>();

      const addNewLabel = (stopId: string, label: Label): boolean => {
        const wasAdded = this.tryAddLabel(bags, stopId, label);
        if (wasAdded) {
          if (!newLabelsThisRound.has(stopId)) {
            newLabelsThisRound.set(stopId, []);
          }
          newLabelsThisRound.get(stopId)!.push(label);
        }
        return wasAdded;
      };

      // ===== ROUTE SCANNING =====
      const patternsToScan = new Set<string>();
      for (const stopId of markedStops) {
        for (const key of stopToRoutes.get(stopId) ?? []) {
          patternsToScan.add(key);
        }
      }

      for (const patternKey of patternsToScan) {
        const pattern = patternByKey.get(patternKey);
        if (!pattern) continue;

        // Daftar active boardings yang saling non-dominated, dievaluasi
        // berdasarkan arrival aktual di stop saat ini (forward-looking).
        let activeBoardings: ActiveBoarding[] = [];

        for (let seq = 0; seq < pattern.stopIds.length; seq++) {
          const stopId = pattern.stopIds[seq];

          // ── PROPAGATE: update bag dari semua active boarding ──
          for (const boarding of activeBoardings) {
            const arrival = boarding.trip.stopTimes[seq].arrival;
            addNewLabel(stopId, { arrivalTime: arrival, numTransfers: boarding.transfers });
          }

          // Prune active boardings berdasarkan arrival aktual di seq ini
          // (trip tidak menyalip → kalau A lebih awal di sini, A lebih awal
          //  di semua stop setelah ini juga)
          activeBoardings = this.pruneBoarding(activeBoardings, seq);

          // ── BOARDING: coba naik dari label yang ada di stop ini ──
          if (markedStops.has(stopId)) {
            const labelsHere = bags.get(stopId) ?? [];

            for (const label of labelsHere) {
              const candidateTrip = this.findEarliestCatchableTrip(
                pattern.trips,
                seq,
                label.arrivalTime,
              );
              if (!candidateTrip) continue;

              const newBoarding: ActiveBoarding = {
                trip: candidateTrip,
                boardSeq: seq,
                transfers: label.numTransfers + 1,
              };

              activeBoardings = this.tryAddBoarding(activeBoardings, newBoarding, seq);
            }
          }
        }
      }

      // ===== FOOTPATH RELAXATION =====
      // KRITIS: relax hanya dari label yang BARU ditambahkan di round ini,
      // bukan dari seluruh isi bag. Ini mencegah footpath di-relax berulang
      // dari label lama (yang sudah di-relax di round sebelumnya), yang akan
      // menghasilkan label dengan numTransfers terlalu besar.
      const stopsWithNewLabels = new Set(newLabelsThisRound.keys());

      for (const stopId of stopsWithNewLabels) {
        const newLabelsHere = newLabelsThisRound.get(stopId)!;
        const nearbyTransfers = transfersByStop.get(stopId) ?? [];

        for (const label of newLabelsHere) {
          for (const transfer of nearbyTransfers) {
            const newLabel: Label = {
              arrivalTime: label.arrivalTime + transfer.durationSeconds,
              numTransfers: label.numTransfers,
            };
            addNewLabel(transfer.toStop, newLabel);
          }
        }
      }

      // markedStops untuk round berikutnya = semua stop yang dapat label baru
      markedStops = new Set(newLabelsThisRound.keys());
    }

    return bags.get(destinationStop) ?? [];
  }

  /**
   * Prune daftar boarding berdasarkan arrival aktual di `seq` saat ini.
   * Boarding A mendominasi B kalau:
   *   - arrival trip A di seq <= arrival trip B di seq
   *   - transfers A <= transfers B
   *   - strict di salah satu
   *
   * Karena trip tidak menyalip dalam satu pattern, dominasi di seq ini
   * berlaku untuk semua seq setelah ini juga.
   */
  private pruneBoarding(boardings: ActiveBoarding[], seq: number): ActiveBoarding[] {
    return boardings.filter((a) => {
      const arrA = a.trip.stopTimes[seq].arrival;
      return !boardings.some((b) => {
        if (b === a) return false;
        const arrB = b.trip.stopTimes[seq].arrival;
        const notWorse = arrB <= arrA && b.transfers <= a.transfers;
        const strictlyBetter = arrB < arrA || b.transfers < a.transfers;
        return notWorse && strictlyBetter;
      });
    });
  }

  /**
   * Coba tambah boarding baru ke daftar active boardings.
   * Dominasi dievaluasi berdasarkan arrival di `atSeq`.
   */
  private tryAddBoarding(
    boardings: ActiveBoarding[],
    candidate: ActiveBoarding,
    atSeq: number,
  ): ActiveBoarding[] {
    const candidateArr = candidate.trip.stopTimes[atSeq].arrival;

    for (const b of boardings) {
      const bArr = b.trip.stopTimes[atSeq].arrival;
      const notWorse = bArr <= candidateArr && b.transfers <= candidate.transfers;
      const strictlyBetter = bArr < candidateArr || b.transfers < candidate.transfers;
      if (notWorse && strictlyBetter) {
        return boardings; // candidate didominasi, tolak
      }
    }

    const filtered = boardings.filter((b) => {
      const bArr = b.trip.stopTimes[atSeq].arrival;
      const notWorse = candidateArr <= bArr && candidate.transfers <= b.transfers;
      const strictlyBetter = candidateArr < bArr || candidate.transfers < b.transfers;
      return !(notWorse && strictlyBetter);
    });

    filtered.push(candidate);
    return filtered;
  }

  private tryAddLabel(bags: Map<string, Label[]>, stopId: string, newLabel: Label): boolean {
    const existing = bags.get(stopId) ?? [];

    for (const label of existing) {
      if (this.dominates(label, newLabel)) return false;
    }

    const filtered = existing.filter((label) => !this.dominates(newLabel, label));
    filtered.push(newLabel);
    bags.set(stopId, filtered);
    return true;
  }

  private dominates(a: Label, b: Label): boolean {
    const notWorse = a.arrivalTime <= b.arrivalTime && a.numTransfers <= b.numTransfers;
    const strictlyBetter = a.arrivalTime < b.arrivalTime || a.numTransfers < b.numTransfers;
    return notWorse && strictlyBetter;
  }

  private findEarliestCatchableTrip(trips: Trip[], boardSeq: number, earliestDeparture: number) {
    for (const trip of trips) {
      if (trip.stopTimes[boardSeq].departure >= earliestDeparture) {
        return trip;
      }
    }
    return null;
  }
}