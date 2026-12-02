import * as admin from 'firebase-admin';
import * as logger from 'firebase-functions/logger';
import { z } from 'zod';

const firestore = admin.firestore();
const FieldValue = admin.firestore.FieldValue;

const DispatchConfigSchema = z.object({
  maxRadiusKm: z.number().default(5),
  vehicleType: z.enum(['car', 'motorcycle', 'bicycle', 'truck', 'van']).optional(),
  priority: z.enum(['speed', 'cost', 'fairness']).default('fairness'),
  orderId: z.string(),
  pickupLat: z.number(),
  pickupLng: z.number(),
  deliveryLat: z.number(),
  deliveryLng: z.number(),
});

export type DispatchConfig = z.infer<typeof DispatchConfigSchema>;

interface AvailableDriver {
  uid: string;
  displayName: string;
  phoneNumber: string;
  currentLat: number;
  currentLng: number;
  vehicleType: string;
  rating: number;
  totalDeliveries: number;
  currentLoad: number;
  maxLoad: number;
  earningsBalance: number;
  isActive: boolean;
  isAvailable: boolean;
  distanceKm: number;
}

export interface DispatchResult {
  driverId: string | null;
  method: 'auto_assign' | 'partner_courier' | 'not_found';
  distanceKm: number;
  estimatedArrivalMinutes: number;
  reason?: string;
}

function haversineDistance(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function calculateFairnessScore(driver: AvailableDriver): number {
  const maxEarnings = 10000;
  const earningsRatio = driver.earningsBalance / maxEarnings;
  const fairnessWeight = 0.3;
  return earningsRatio * fairnessWeight;
}

function calculateSpeedScore(driver: AvailableDriver): number {
  const distanceWeight = 0.6;
  const loadWeight = 0.4;
  const loadRatio = driver.maxLoad > 0 ? driver.currentLoad / driver.maxLoad : 1;
  return driver.distanceKm * distanceWeight + loadRatio * loadWeight;
}

function sortByFairness(drivers: AvailableDriver[]): AvailableDriver[] {
  return drivers.sort((a, b) => {
    const fairnessDiff = calculateFairnessScore(a) - calculateFairnessScore(b);
    if (Math.abs(fairnessDiff) > 0.05) return fairnessDiff;
    return a.distanceKm - b.distanceKm;
  });
}

function sortBySpeed(drivers: AvailableDriver[]): AvailableDriver[] {
  return drivers.sort((a, b) => calculateSpeedScore(a) - calculateSpeedScore(b));
}

function sortByCost(drivers: AvailableDriver[]): AvailableDriver[] {
  return drivers.sort((a, b) => a.distanceKm - b.distanceKm);
}

export async function dispatchDriver(config: DispatchConfig): Promise<DispatchResult> {
  const validatedConfig = DispatchConfigSchema.parse(config);

  try {
    const snapshot = await firestore
      .collection('users')
      .where('role', '==', 'driver')
      .where('isActive', '==', true)
      .where('isAvailable', '==', true)
      .get();

    if (snapshot.empty) {
      logger.warn('No available drivers found for dispatch', { orderId: validatedConfig.orderId });
      return {
        driverId: null,
        method: 'partner_courier',
        distanceKm: 0,
        estimatedArrivalMinutes: 0,
        reason: 'No available drivers in the system',
      };
    }

    const availableDrivers: AvailableDriver[] = [];

    for (const doc of snapshot.docs) {
      const data = doc.data();

      if (!data.currentLat || !data.currentLng) continue;

      const distance = haversineDistance(
        data.currentLat,
        data.currentLng,
        validatedConfig.pickupLat,
        validatedConfig.pickupLng
      );

      if (distance > validatedConfig.maxRadiusKm) continue;

      if (
        validatedConfig.vehicleType &&
        data.vehicleType !== validatedConfig.vehicleType
      ) {
        continue;
      }

      availableDrivers.push({
        uid: doc.id,
        displayName: data.displayName || '',
        phoneNumber: data.phoneNumber || '',
        currentLat: data.currentLat,
        currentLng: data.currentLng,
        vehicleType: data.vehicleType || 'car',
        rating: data.rating || 0,
        totalDeliveries: data.totalDeliveries || 0,
        currentLoad: data.currentLoad || 0,
        maxLoad: data.maxLoad || 5,
        earningsBalance: data.earningsBalance || 0,
        isActive: data.isActive,
        isAvailable: data.isAvailable,
        distanceKm: distance,
      });
    }

    if (availableDrivers.length === 0) {
      logger.warn('No drivers found within radius', {
        orderId: validatedConfig.orderId,
        radiusKm: validatedConfig.maxRadiusKm,
      });
      return {
        driverId: null,
        method: 'partner_courier',
        distanceKm: 0,
        estimatedArrivalMinutes: 0,
        reason: `No drivers within ${validatedConfig.maxRadiusKm}km radius`,
      };
    }

    let sortedDrivers: AvailableDriver[];

    switch (validatedConfig.priority) {
      case 'speed':
        sortedDrivers = sortBySpeed(availableDrivers);
        break;
      case 'cost':
        sortedDrivers = sortByCost(availableDrivers);
        break;
      case 'fairness':
      default:
        sortedDrivers = sortByFairness(availableDrivers);
        break;
    }

    const bestMatch = sortedDrivers[0];

    const averageSpeedKmph = 30;
    const estimatedArrivalMinutes = Math.round(
      (bestMatch.distanceKm / averageSpeedKmph) * 60
    );

    await firestore.collection('orders').doc(validatedConfig.orderId).update({
      assignedDriver: bestMatch.uid,
      dispatchMethod: 'auto_assign',
      dispatchDistanceKm: bestMatch.distanceKm,
      estimatedArrivalMinutes,
      dispatchTimestamp: FieldValue.serverTimestamp(),
      dispatchPriority: validatedConfig.priority,
    });

    logger.info('Driver dispatched successfully', {
      orderId: validatedConfig.orderId,
      driverId: bestMatch.uid,
      distance: bestMatch.distanceKm,
      estimatedArrival: estimatedArrivalMinutes,
    });

    return {
      driverId: bestMatch.uid,
      method: 'auto_assign',
      distanceKm: bestMatch.distanceKm,
      estimatedArrivalMinutes,
    };
  } catch (error) {
    logger.error('Dispatch algorithm failed', {
      error,
      orderId: validatedConfig.orderId,
    });

    return {
      driverId: null,
      method: 'partner_courier',
      distanceKm: 0,
      estimatedArrivalMinutes: 0,
      reason: 'Dispatch algorithm error, falling back to partner courier',
    };
  }
}
