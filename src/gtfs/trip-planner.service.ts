import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { GtfsLoaderService } from './gtfs-loader.service';
import { GeocodingService } from './geocoding.service';
import { NearestStopService } from './neareststop.service';
import { McRaptorFullService, Journey, JourneyLeg } from './mc-raptor-full.service';
import { sliceShapeBetweenStops } from './gtfs-shape-utils';
import { haversineDistanceMeters } from './geo-utils';

export interface EnrichedLeg extends JourneyLeg {
  fromStopName: string;
  toStopName: string;
  routeShortName?: string;
  fromLat: number | null;
  fromLon: number | null;
  toLat: number | null;
  toLon: number | null;
  shape: Array<[number, number]> | null;
}

export interface EnrichedJourney {
  arrivalTime: number;
  numTransfers: number;
  legs: EnrichedLeg[];
}

export interface PlanTripResult {
  origin: { query: string; resolvedName: string; nearestStop: string; walkToStopSeconds: number };
  destination: { query: string; resolvedName: string; nearestStop: string; walkToStopSeconds: number };
  journeys: EnrichedJourney[];
}

export interface NearbyStop {
  stopId: string;
  stopName: string;
  lat: number;
  lon: number;
  distanceMeters: number;
}

export interface GeocodeResult {
  displayName: string;
  lat: number;
  lon: number;
}

@Injectable()
export class TripPlannerService {
  constructor(
    private readonly gtfsLoader: GtfsLoaderService,
    private readonly geocoding: GeocodingService,
    private readonly nearestStop: NearestStopService,
    private readonly mcRaptor: McRaptorFullService,
  ) { }

  async planTrip(fromQuery: string, toQuery: string, timeString: string): Promise<PlanTripResult> {
    const departureTime = this.parseTimeToSeconds(timeString);
    const stops = this.gtfsLoader.getStops();

    const [fromPlaces, toPlaces] = await Promise.all([
      this.geocoding.geocode(fromQuery),
      this.geocoding.geocode(toQuery),
    ]);

    if (fromPlaces.length === 0) {
      throw new NotFoundException(`Lokasi asal "${fromQuery}" tidak ditemukan`);
    }
    if (toPlaces.length === 0) {
      throw new NotFoundException(`Lokasi tujuan "${toQuery}" tidak ditemukan`);
    }

    const fromPlace = fromPlaces[0];
    const toPlace = toPlaces[0];

    const [fromNearest, toNearest] = await Promise.all([
      this.nearestStop.findNearestStop(fromPlace.lat, fromPlace.lon, stops),
      this.nearestStop.findNearestStop(toPlace.lat, toPlace.lon, stops),
    ]);

    if (!fromNearest) {
      throw new NotFoundException('Tidak ada halte yang ditemukan dekat lokasi asal');
    }
    if (!toNearest) {
      throw new NotFoundException('Tidak ada halte yang ditemukan dekat lokasi tujuan');
    }

    const effectiveDepartureTime = departureTime + fromNearest.walkingDurationSeconds;

    const journeys = this.mcRaptor.findParetoOptimalJourneys(
      this.gtfsLoader.getPatterns(),
      this.gtfsLoader.getStopToRoutes(),
      this.gtfsLoader.getTransfers(),
      fromNearest.stopId,
      toNearest.stopId,
      effectiveDepartureTime,
    );

    return {
      origin: {
        query: fromQuery,
        resolvedName: fromPlace.displayName,
        nearestStop: fromNearest.stopName,
        walkToStopSeconds: fromNearest.walkingDurationSeconds,
      },
      destination: {
        query: toQuery,
        resolvedName: toPlace.displayName,
        nearestStop: toNearest.stopName,
        walkToStopSeconds: toNearest.walkingDurationSeconds,
      },
      journeys: journeys.map((j) => this.enrichJourney(j)),
    };
  }

  getNearbyStops(lat: number, lon: number, limit = 5): NearbyStop[] {
    const stops = this.gtfsLoader.getStops();

    return stops
      .map((stop) => ({
        stopId: stop.stop_id,
        stopName: stop.stop_name,
        lat: stop.stop_lat,
        lon: stop.stop_lon,
        distanceMeters: haversineDistanceMeters(lat, lon, stop.stop_lat, stop.stop_lon),
      }))
      .sort((a, b) => a.distanceMeters - b.distanceMeters)
      .slice(0, limit);
  }

  async searchPlaces(query: string, limit = 8): Promise<GeocodeResult[]> {
    const places = await this.geocoding.geocode(query);
    return places.slice(0, limit).map((p) => ({
      displayName: p.displayName,
      lat: p.lat,
      lon: p.lon,
    }));
  }

  private enrichJourney(journey: Journey): EnrichedJourney {
    return {
      arrivalTime: journey.arrivalTime,
      numTransfers: journey.numTransfers,
      legs: journey.legs.map((leg) => {
        const fromCoord = this.gtfsLoader.getStopCoord(leg.fromStop);
        const toCoord = this.gtfsLoader.getStopCoord(leg.toStop);

        let shape: Array<[number, number]> | null = null;
        if (leg.type === 'transit' && leg.shapeId && fromCoord && toCoord) {
          const fullShape = this.gtfsLoader.getShapePoints(leg.shapeId);
          shape = sliceShapeBetweenStops(fullShape, fromCoord, toCoord);
        }

        return {
          ...leg,
          fromStopName: this.gtfsLoader.getStopName(leg.fromStop),
          toStopName: this.gtfsLoader.getStopName(leg.toStop),
          routeShortName: leg.routeId ? this.gtfsLoader.getRouteShortName(leg.routeId) : undefined,
          fromLat: fromCoord?.[0] ?? null,
          fromLon: fromCoord?.[1] ?? null,
          toLat: toCoord?.[0] ?? null,
          toLon: toCoord?.[1] ?? null,
          shape,
        };
      }),
    };
  }

  private parseTimeToSeconds(time: string): number {
    const match = /^(\d{1,2}):(\d{2})$/.exec(time);
    if (!match) {
      throw new BadRequestException(
        `Format waktu tidak valid: "${time}". Gunakan format HH:mm, misal "14:30".`,
      );
    }
    const hours = parseInt(match[1], 10);
    const minutes = parseInt(match[2], 10);

    if (hours < 0 || hours > 47 || minutes < 0 || minutes > 59) {
      throw new BadRequestException(`Waktu tidak valid: "${time}"`);
    }

    return hours * 3600 + minutes * 60;
  }
}