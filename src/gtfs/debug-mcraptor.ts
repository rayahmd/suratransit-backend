// Debug v5: trace RAPTOR+footpath vs McRAPTOR untuk jalur ke 41864
// Fokus: cari tau stop mana yang jadi transfer point dan berapa round di RAPTOR
import { GtfsParserService } from './gtfs-parser.service';
import { GtfsExpanderService } from './gtfs-expander.service';
import { GtfsIndexerService } from './gtfs-indexer.service';
import { TransferCandidateService } from './transfer-candidate.service';
import { OsrmTableService } from './osrm-table.service';
import { findTransferTestCase } from './find-transfer-testcase';
import { RoutePattern } from './gtfs-indexer.service';
import { Transfer } from './osrm-table.service';

const INFINITY = Number.MAX_SAFE_INTEGER;

interface Label { arrivalTime: number; numTransfers: number; }
type Trip = RoutePattern['trips'][number];

function formatTime(s: number): string {
  if (s === INFINITY) return '∞';
  return `${Math.floor(s/3600)}:${String(Math.floor((s%3600)/60)).padStart(2,'0')}`;
}

function findEarliestCatchableTrip(trips: Trip[], boardSeq: number, earliestDep: number) {
  for (const trip of trips) {
    if (trip.stopTimes[boardSeq].departure >= earliestDep) return trip;
  }
  return null;
}

async function main() {
  const parser = new GtfsParserService();
  const data = parser.parseZip('./suratransit_gtfs.zip');
  const expander = new GtfsExpanderService();
  const expandedTrips = expander.expandFrequencies(data.trips, data.stopTimes, data.frequencies);
  const indexer = new GtfsIndexerService();
  const patterns = indexer.buildRoutePatterns(expandedTrips);
  const stopToRoutes = indexer.buildStopToRoutesIndex(patterns);
  const candidateService = new TransferCandidateService();
  const candidatePairs = candidateService.findCandidatePairs(data.stops);
  const osrmTable = new OsrmTableService();
  const transfers = await osrmTable.buildTransferMatrix(data.stops, candidatePairs);
  const testCase = findTransferTestCase(patterns)!;

  const originStop = testCase.origin;
  const destinationStop = testCase.destination;
  const departureTime = 18000;

  const patternByKey = new Map(patterns.map((p) => [p.patternKey, p]));
  const transfersByStop = new Map<string, Transfer[]>();
  for (const t of transfers) {
    if (!transfersByStop.has(t.fromStop)) transfersByStop.set(t.fromStop, []);
    transfersByStop.get(t.fromStop)!.push(t);
  }

  // ===== RAPTOR+footpath dengan tracking predecessor =====
  // tau = best arrival per stop
  // prev = predecessor info untuk reconstruct path
  const tau = new Map<string, number>();
  const prev = new Map<string, { type: 'transit' | 'footpath', from: string, trip?: Trip, boardStop?: string, round: number }>();
  tau.set(originStop, departureTime);
  let markedStops = new Set<string>([originStop]);

  for (let round = 1; round <= 4; round++) {
    if (markedStops.size === 0) break;

    const newlyMarked = new Set<string>();
    const patternsToScan = new Set<string>();
    for (const s of markedStops) {
      for (const k of stopToRoutes.get(s) ?? []) patternsToScan.add(k);
    }

    for (const patternKey of patternsToScan) {
      const pattern = patternByKey.get(patternKey)!;
      let currentTrip: Trip | null = null;
      let boardedAt = '';

      for (let seq = 0; seq < pattern.stopIds.length; seq++) {
        const stopId = pattern.stopIds[seq];

        if (currentTrip) {
          const arrival = currentTrip.stopTimes[seq].arrival;
          const best = tau.get(stopId) ?? INFINITY;
          if (arrival < best) {
            tau.set(stopId, arrival);
            prev.set(stopId, { type: 'transit', from: boardedAt, trip: currentTrip, boardStop: boardedAt, round });
            newlyMarked.add(stopId);
          }
        }

        if (markedStops.has(stopId)) {
          const arr = tau.get(stopId) ?? INFINITY;
          if (arr === INFINITY) continue;
          const cTrip = findEarliestCatchableTrip(pattern.trips, seq, arr);
          if (cTrip && (!currentTrip || cTrip.stopTimes[seq].departure < currentTrip.stopTimes[seq].departure)) {
            currentTrip = cTrip;
            boardedAt = stopId;
          }
        }
      }
    }

    // Footpath
    for (const stopId of newlyMarked) {
      const arrHere = tau.get(stopId)!;
      for (const transfer of transfersByStop.get(stopId) ?? []) {
        const arrViaWalk = arrHere + transfer.durationSeconds;
        const best = tau.get(transfer.toStop) ?? INFINITY;
        if (arrViaWalk < best) {
          tau.set(transfer.toStop, arrViaWalk);
          prev.set(transfer.toStop, { type: 'footpath', from: stopId, round });
          newlyMarked.add(transfer.toStop);
        }
      }
    }

    markedStops = newlyMarked;
    console.log(`Round ${round}: dest=${destinationStop} arr=${formatTime(tau.get(destinationStop) ?? INFINITY)}`);
    // Print stops yang relevan untuk path 41864
    ['46256','37140','37138','44866','37137','37139'].forEach(s => {
      const a = tau.get(s);
      if (a) console.log(`  tau[${s}] = ${formatTime(a)} (${a})`);
    });
  }

  console.log(`\nDest arrival: ${formatTime(tau.get(destinationStop) ?? INFINITY)}`);

  // Reconstruct path ke destinationStop
  console.log('\n=== PATH RECONSTRUCTION ===');
  let cur = destinationStop;
  const path: string[] = [cur];
  while (prev.has(cur)) {
    const p = prev.get(cur)!;
    console.log(`${cur} <- ${p.type} from ${p.from} (round ${p.round})`);
    cur = p.from;
    path.unshift(cur);
    if (cur === originStop) break;
  }
  console.log('Path:', path.join(' -> '));
}

main().catch(console.error);
