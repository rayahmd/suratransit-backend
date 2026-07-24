import { Injectable } from '@nestjs/common';
import { RoutePattern } from './gtfs-indexer.service';
import { Transfer } from './osrm-table.service';

const MAX_ROUNDS = 4;

type Trip = RoutePattern['trips'][number];

// Predecessor nyimpen REFERENSI LANGSUNG ke Label sebelumnya (bukan cuma
// nama stop). Ini bikin backtrack tinggal ikutin pointer, nggak perlu
// lookup ulang ke bags -- dan otomatis benar walau 1 stop punya banyak label.
type Predecessor =
  | { kind: 'origin' }
  | { kind: 'transit'; sourceLabel: Label; trip: Trip; boardSeq: number; alightSeq: number }
  | { kind: 'footpath'; sourceLabel: Label; durationSeconds: number };

export interface Label {
  arrivalTime: number;
  numTransfers: number;
  stopId: string;
  predecessor: Predecessor;
}

export interface JourneyLeg {
  type: 'transit' | 'walk';
  fromStop: string;
  toStop: string;
  departureTime?: number;
  arrivalTime: number;
  routeId?: string;
  shapeId?: string;
}

export interface Journey {
  arrivalTime: number;
  numTransfers: number;
  legs: JourneyLeg[];
}

interface ActiveBoarding {
  trip: Trip;
  boardStop: string;
  boardSeq: number;
  transfers: number;
  boardingLabel: Label; // label di stop keberangkatan, buat predecessor chain
}

@Injectable()
export class McRaptorFullService {
  findParetoOptimalJourneys(
    patterns: RoutePattern[],
    stopToRoutes: Map<string, string[]>,
    transfers: Transfer[],
    originStop: string,
    destinationStop: string,
    departureTime: number,
  ): Journey[] {
    const patternByKey = new Map(patterns.map((p) => [p.patternKey, p]));

    const transfersByStop = new Map<string, Transfer[]>();
    for (const t of transfers) {
      if (!transfersByStop.has(t.fromStop)) transfersByStop.set(t.fromStop, []);
      transfersByStop.get(t.fromStop)!.push(t);
    }

    const bags = new Map<string, Label[]>();
    const originLabel: Label = {
      arrivalTime: departureTime,
      numTransfers: 0,
      stopId: originStop,
      predecessor: { kind: 'origin' },
    };
    bags.set(originStop, [originLabel]);

    let markedStops = new Set<string>([originStop]);

    for (let round = 1; round <= MAX_ROUNDS; round++) {
      if (markedStops.size === 0) break;

      const newLabelsThisRound = new Map<string, Label[]>();

      const addNewLabel = (label: Label): boolean => {
        const wasAdded = this.tryAddLabel(bags, label.stopId, label);
        if (wasAdded) {
          if (!newLabelsThisRound.has(label.stopId)) newLabelsThisRound.set(label.stopId, []);
          newLabelsThisRound.get(label.stopId)!.push(label);
        }
        return wasAdded;
      };

      const patternsToScan = new Set<string>();
      for (const stopId of markedStops) {
        for (const key of stopToRoutes.get(stopId) ?? []) patternsToScan.add(key);
      }

      for (const patternKey of patternsToScan) {
        const pattern = patternByKey.get(patternKey);
        if (!pattern) continue;

        let activeBoardings: ActiveBoarding[] = [];

        for (let seq = 0; seq < pattern.stopIds.length; seq++) {
          const stopId = pattern.stopIds[seq];

          for (const boarding of activeBoardings) {
            const arrival = boarding.trip.stopTimes[seq].arrival;
            addNewLabel({
              arrivalTime: arrival,
              numTransfers: boarding.transfers,
              stopId,
              predecessor: {
                kind: 'transit',
                sourceLabel: boarding.boardingLabel,
                trip: boarding.trip,
                boardSeq: boarding.boardSeq,
                alightSeq: seq,
              },
            });
          }

          activeBoardings = this.pruneBoarding(activeBoardings, seq);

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
                boardStop: stopId,
                boardSeq: seq,
                transfers: label.numTransfers + 1,
                boardingLabel: label,
              };

              activeBoardings = this.tryAddBoarding(activeBoardings, newBoarding, seq);
            }
          }
        }
      }

      // ===== FOOTPATH RELAXATION =====
      // PENTING: snapshot ISI array label per stop (bukan cuma keys-nya),
      // SEBELUM loop relaxation mulai jalan.
      //
      // Kenapa ini krusial: addNewLabel() melakukan
      // `newLabelsThisRound.get(stopId)!.push(label)` -- kalau kita cuma
      // nyimpen Set of keys lalu re-fetch array-nya lewat
      // `newLabelsThisRound.get(stopId)` di DALAM loop, maka begitu stop A
      // (diproses lebih awal, sesuai urutan insert) berhasil relax jalan
      // kaki ke stop B -- dan stop B KEBETULAN juga sudah ada di
      // `newLabelsThisRound` (misal dapat label transit di round yang
      // sama, dari pattern lain atau dari bus yang sama yang terus jalan
      // tanpa berhenti) -- maka pas loop nyampe ke stop B, array yang
      // di-fetch ulang itu SUDAH KETAMBAHAN label footpath baru dari stop
      // A. Label itu ikut ke-relax lagi ke tetangga stop B, menghasilkan
      // DUA leg jalan kaki berturut-turut tanpa transit di antaranya
      // dalam SATU round yang sama -- padahal niatnya footpath relaxation
      // cuma boleh satu hop per round.
      //
      // Dengan men-snapshot (`.slice()`) isi array di titik ini, label
      // yang ditambahkan oleh stop lain di tengah loop tidak akan pernah
      // ikut terbaca sebagai "newLabelsHere" untuk stop yang diproses
      // belakangan pada round yang sama.
      const snapshotEntries: Array<[string, Label[]]> = Array.from(
        newLabelsThisRound.entries(),
      ).map(([stopId, labels]) => [stopId, labels.slice()]);

      for (const [stopId, newLabelsHere] of snapshotEntries) {
        const nearbyTransfers = transfersByStop.get(stopId) ?? [];

        for (const label of newLabelsHere) {
          for (const transfer of nearbyTransfers) {
            addNewLabel({
              arrivalTime: label.arrivalTime + transfer.durationSeconds,
              numTransfers: label.numTransfers,
              stopId: transfer.toStop,
              predecessor: {
                kind: 'footpath',
                sourceLabel: label,
                durationSeconds: transfer.durationSeconds,
              },
            });
          }
        }
      }

      markedStops = new Set(newLabelsThisRound.keys());
    }

    const finalLabels = bags.get(destinationStop) ?? [];
    return finalLabels
      .map((label) => this.reconstructJourney(label))
      .sort((a, b) => a.arrivalTime - b.arrivalTime);
  }

  /** Backtrack rantai predecessor dari label tujuan sampai ke origin. */
  private reconstructJourney(destinationLabel: Label): Journey {
    const legs: JourneyLeg[] = [];
    let current: Label = destinationLabel;

    while (current.predecessor.kind !== 'origin') {
      const pred = current.predecessor;

      if (pred.kind === 'transit') {
        legs.unshift({
          type: 'transit',
          fromStop: pred.sourceLabel.stopId,
          toStop: current.stopId,
          departureTime: pred.trip.stopTimes[pred.boardSeq].departure,
          arrivalTime: pred.trip.stopTimes[pred.alightSeq].arrival,
          routeId: pred.trip.routeId,
          shapeId: pred.trip.shapeId,
        });
        current = pred.sourceLabel;
      } else {
        legs.unshift({
          type: 'walk',
          fromStop: pred.sourceLabel.stopId,
          toStop: current.stopId,
          arrivalTime: current.arrivalTime,
        });
        current = pred.sourceLabel;
      }
    }

    return {
      arrivalTime: destinationLabel.arrivalTime,
      numTransfers: destinationLabel.numTransfers,
      legs,
    };
  }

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
      if (notWorse && strictlyBetter) return boardings;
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
      if (trip.stopTimes[boardSeq].departure >= earliestDeparture) return trip;
    }
    return null;
  }
}