// src/gtfs/transfer-candidate.service.ts
import { Injectable } from '@nestjs/common';
import { GtfsStop } from './interfaces/gtfs-raw.interface';

@Injectable()
export class TransferCandidateService {
  private readonly MAX_RADIUS_METERS = 750;

  findCandidatePairs(stops: GtfsStop[]): { from: string; to: string }[] {
    const pairs: { from: string; to: string }[] = [];

    for (let i = 0; i < stops.length; i++) {
      for (let j = 0; j < stops.length; j++) {
        if (i === j) continue;
        const dist = this.haversineDistance(
          stops[i].stop_lat, stops[i].stop_lon,
          stops[j].stop_lat, stops[j].stop_lon,
        );
        if (dist <= this.MAX_RADIUS_METERS) {
          pairs.push({ from: stops[i].stop_id, to: stops[j].stop_id });
        }
      }
    }
    return pairs;
  }

  private haversineDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const R = 6371000; // radius bumi meter
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat / 2) ** 2 +
      Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
      Math.sin(dLon / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }
}